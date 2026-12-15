import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { alignRoadMarkings, alignRoadTiles, classifyMarking, densityOutliers, fitMarkingAlignment, type Marking, type MarkingRun, markingRuns, type RoadSurface } from '../src/lib/world/road-alignment.ts'

const close = (actual: number, expected: number, tolerance = 0.03) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`)

test('marking classification separates white and green paint from grey road', () => {
  assert.equal(classifyMarking(240, 240, 240), 'white')
  assert.equal(classifyMarking(10, 120, 50), 'green')
  assert.equal(classifyMarking(128, 128, 128), null)
  assert.equal(classifyMarking(140, 150, 140), null)
})

test('marking runs report centers in world units and skip runs cut by the range', () => {
  const samples: (Marking | null)[] = ['white', null, null, 'green', 'green', null, 'white', 'white', 'white', null, 'green']
  const runs = markingRuns(samples, 10, 0.5)
  assert.deepEqual(runs, [
    { kind: 'green', center: 11.75, length: 1 },
    { kind: 'white', center: 13.5, length: 1.5 },
  ])
})

const run = (kind: Marking, center: number): MarkingRun => ({ kind, center, length: 0.2 })

test('alignment fit recovers offsets, scales and ignores outliers', () => {
  const reference = [run('white', 0.3), run('green', 0.7), run('white', 2.8), run('green', 4.9), run('white', 5.3)]
  const shifted = fitMarkingAlignment(
    reference.map(r => ({ ...r, center: r.center + 0.15 })),
    reference,
  )
  assert.ok(shifted != null)
  close(shifted.scale, 1, 0.001)
  close(shifted.offset, 0.15, 0.001)
  const scaled = fitMarkingAlignment(
    reference.map(r => ({ ...r, center: r.center * 1.04 - 0.1 })),
    reference,
  )
  assert.ok(scaled != null)
  close(scaled.scale, 1.04, 0.001)
  close(scaled.offset, -0.1, 0.001)
  const withOutlier = fitMarkingAlignment(
    reference.map(r => ({ ...r, center: r.center + (r.center === 2.8 ? 0.45 : 0.1) })),
    reference,
  )
  assert.ok(withOutlier != null)
  close(withOutlier.scale, 1, 0.001)
  close(withOutlier.offset, 0.1, 0.001)
  assert.equal(fitMarkingAlignment([run('green', 1)], [run('white', 1)]), null)
})

const stripes =
  (lines: readonly { kind: Marking; from: number; to: number }[]) =>
  (_u: number, v: number): Marking | null =>
    lines.find(line => v >= line.from && v <= line.to)?.kind ?? null

const quad = (x0: number, x1: number, uvs: RoadSurface['uvs'], marking: RoadSurface['marking']): RoadSurface => ({
  positions: [
    [x0, 0, 0],
    [x1, 0, 0],
    [x1, 0, 4],
    [x0, 0, 4],
  ],
  uvs,
  indices: [0, 1, 2, 0, 2, 3],
  marking,
})

const roadLines = (shift: number, greenInset = 0.1) =>
  stripes([
    { kind: 'white', from: 0.1 + shift, to: 0.15 + shift },
    { kind: 'green', from: 0.1 + greenInset + shift, to: 0.14 + greenInset + shift },
    { kind: 'green', from: 0.86 - greenInset + shift, to: 0.9 - greenInset + shift },
    { kind: 'white', from: 0.85 + shift, to: 0.9 + shift },
  ])

const seamRuns = (surface: RoadSurface, from: readonly [number, number], to: readonly [number, number]) => {
  const samples: (Marking | null)[] = []
  for (let n = 0; n <= 200; ++n) {
    const t = n / 200
    samples.push(surface.marking(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t))
  }
  return markingRuns(samples, 0, 4 / 200)
}

test('aligning a tile moves its seam markings onto the reference markings', () => {
  const reference = quad(
    -5,
    0,
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    roadLines(0),
  )
  const tileUvs: RoadSurface['uvs'] = [
    [1, 0],
    [0, 0],
    [0, 1],
    [1, 1],
  ]
  const tile = quad(0, 5, tileUvs, roadLines(0.05))
  const aligned = alignRoadMarkings(reference, tile)
  assert.ok(aligned != null)
  const fit = fitMarkingAlignment(seamRuns(tile, aligned[0], aligned[3]), seamRuns(reference, [1, 0], [1, 1]))
  assert.ok(fit != null)
  close(fit.offset, 0, 0.03)
  close(fit.scale, 1, 0.01)
  close(aligned[0][1], 0.05, 0.01)
  close(aligned[3][1], 1.05, 0.01)
  assert.deepEqual(aligned[1], tileUvs[1])
  assert.deepEqual(aligned[2], tileUvs[2])
})

test('tiles without a shared seam are left untouched', () => {
  const reference = quad(
    -5,
    -1,
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    roadLines(0),
  )
  const tile = quad(
    0,
    5,
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    roadLines(0.05),
  )
  assert.equal(alignRoadMarkings(reference, tile), null)
})

const mixedDensityRoad = (): RoadSurface => {
  const quad = (x: number, width: number, depth: number, uvWidth: number, uvDepth: number) => ({
    positions: [
      [x, 0, 0],
      [x + width, 0, 0],
      [x + width, 0, depth],
      [x, 0, depth],
    ] as const,
    uvs: [
      [0, 0],
      [uvWidth, 0],
      [uvWidth, uvDepth],
      [0, uvDepth],
    ] as const,
  })
  const pieces = [quad(0, 10, 2.8, 2, 0.6), quad(20, 10, 2.8, 2, 0.6), quad(40, 5, 5.6, 0.9, 0.6)]
  return {
    positions: pieces.flatMap(piece => piece.positions),
    uvs: pieces.flatMap(piece => piece.uvs),
    indices: pieces.flatMap((_, n) => [0, 1, 2, 0, 2, 3].map(index => index + n * 4)),
    marking: () => null,
  }
}

test('density outliers pick triangles mapped at a different texel density than the rest', () => {
  assert.deepEqual(densityOutliers(mixedDensityRoad(), 512, 512), [4, 5])
})

test('the bank road stays complete and aligned with the three-way junction on repeat visits', t => {
  class Image {
    width = 64
    height = 64
    data = new Uint8ClampedArray(this.width * this.height * 4)
  }
  const image = new Image()
  const context = { drawImage: () => {}, getImageData: () => image }
  Object.assign(globalThis, { HTMLImageElement: Image, document: { createElement: () => ({ getContext: () => context }) } })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'HTMLImageElement')
    Reflect.deleteProperty(globalThis, 'document')
  })
  const road = mixedDensityRoad()
  const cached = new THREE.BufferGeometry()
  cached.setAttribute('position', new THREE.Float32BufferAttribute(road.positions.flat(), 3))
  cached.setAttribute('uv', new THREE.Float32BufferAttribute(road.uvs.flat(), 2))
  cached.setIndex([...road.indices])
  const junction = new THREE.BufferGeometry()
  junction.setAttribute('position', new THREE.Float32BufferAttribute([45, 0, 0, 50, 0, 0, 50, 0, 5.6, 45, 0, 5.6], 3))
  junction.setAttribute('uv', new THREE.Float32BufferAttribute([1, 0.01, 0, 0.01, 0, 0.59, 1, 0.59], 2))
  junction.setIndex([0, 1, 2, 0, 2, 3])
  const material = (name: string) => new THREE.MeshBasicMaterial({ name, map: new THREE.Texture(image) })
  for (let n = 0; n < 2; ++n) {
    const island = new THREE.Group()
    const tile = new THREE.Mesh(cached, material('road one way'))
    island.add(new THREE.Mesh(new THREE.PlaneGeometry(), material('road straight')), tile, new THREE.Mesh(junction, material('road 3way')))
    alignRoadTiles(island)
    const indices: number[] = []
    tile.traverse(child => {
      if (child instanceof THREE.Mesh) {
        indices.push(...child.geometry.index.array)
      }
    })
    assert.deepEqual(indices, road.indices)
    const bank = tile.children[0]
    assert.ok(bank instanceof THREE.Mesh)
    const uv = bank.geometry.attributes.uv
    for (const vertex of [8, 9, 10, 11]) {
      close(uv.getY(vertex), vertex < 10 ? 0.01 : 0.59, 1e-6)
      assert.equal(uv.getX(vertex), cached.attributes.uv.getX(vertex))
    }
    assert.deepEqual(tile.geometry.attributes.uv.array, cached.attributes.uv.array)
  }
})

test('density outliers are empty when every triangle shares one texel density', () => {
  const surface: RoadSurface = {
    positions: [
      [0, 0, 0],
      [4, 0, 0],
      [4, 0, 4],
      [0, 0, 4],
    ],
    uvs: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    indices: [0, 1, 2, 0, 2, 3],
    marking: () => null,
  }
  assert.deepEqual(densityOutliers(surface, 512, 512), [])
})
