import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { bakeScene } from '../src/lib/world/gi/bake.ts'
import { octahedralDecode, octahedralEncode, sphericalFibonacci, texelDirection, wrapBorderTexel } from '../src/lib/world/gi/probe-math.ts'
import { placeProbe } from '../src/lib/world/gi/probe-placement.ts'
import { buildTracedGeometry, collectStaticSurfaces, type PackedScene, packedWidth, packScene, tracedBvhOptions } from '../src/lib/world/gi/traced-scene.ts'

const grey = () => new THREE.Color(0.5, 0.5, 0.5)

const tracedBox = (size: number, side: THREE.Side = THREE.FrontSide) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshStandardMaterial({ side }))
  mesh.updateMatrixWorld(true)
  const geometry = buildTracedGeometry([mesh], grey)
  return { geometry, bvh: new MeshBVH(geometry) }
}

test('octahedral mapping round-trips every direction', () => {
  for (let n = 0; n < 500; ++n) {
    const direction = sphericalFibonacci(n, 500)
    const encoded = octahedralEncode(direction)
    assert.ok(Math.abs(encoded.x) <= 1.000001 && Math.abs(encoded.y) <= 1.000001)
    assert.ok(octahedralDecode(encoded).distanceTo(direction) < 0.00001)
  }
})

test('spherical fibonacci directions are unit length and cover the sphere evenly', () => {
  const sum = new THREE.Vector3()
  for (let n = 0; n < 64; ++n) {
    const direction = sphericalFibonacci(n, 64)
    assert.ok(Math.abs(direction.length() - 1) < 0.00001)
    sum.add(direction)
  }
  assert.ok(sum.length() / 64 < 0.02)
})

test('border texels repeat the interior texel that continues the octahedral map across the edge', () => {
  for (const size of [8, 16]) {
    for (let y = 0; y < size; ++y) {
      for (let x = 0; x < size; ++x) {
        const wrapped = wrapBorderTexel(x, y, size)
        const interior = x > 0 && y > 0 && x < size - 1 && y < size - 1
        if (interior) {
          assert.deepEqual(wrapped, { x, y })
          continue
        }
        assert.ok(wrapped.x > 0 && wrapped.y > 0 && wrapped.x < size - 1 && wrapped.y < size - 1)
        const outside = new THREE.Vector2(((x - 0.5) / (size - 2)) * 2 - 1, ((y - 0.5) / (size - 2)) * 2 - 1)
        const mirrored = outside.clone()
        if (Math.abs(mirrored.x) > 1) {
          mirrored.set(Math.sign(mirrored.x) * (2 - Math.abs(mirrored.x)), -mirrored.y)
        }
        if (Math.abs(mirrored.y) > 1) {
          mirrored.set(-mirrored.x, Math.sign(mirrored.y) * (2 - Math.abs(mirrored.y)))
        }
        assert.ok(texelDirection(x, y, size).distanceTo(octahedralDecode(mirrored)) < 0.00001, `${size}: ${x},${y}`)
      }
    }
  }
})

test('traced geometry is merged in world space with outward winding for mirrored and back-sided meshes', () => {
  const front = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshStandardMaterial())
  front.position.set(10, 0, 0)
  const mirrored = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshStandardMaterial())
  mirrored.position.set(-10, 0, 0)
  mirrored.scale.set(-1, 1, 1)
  const inward = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshStandardMaterial({ side: THREE.BackSide }))
  inward.position.set(0, 0, 10)
  for (const mesh of [front, mirrored, inward]) {
    mesh.updateMatrixWorld(true)
  }
  const geometry = buildTracedGeometry([front, mirrored, inward], mesh => (mesh === front ? new THREE.Color(1, 0, 0) : grey()))
  const bvh = new MeshBVH(geometry)
  const facing = (origin: THREE.Vector3, direction: THREE.Vector3): number => {
    const hit = bvh.raycastFirst(new THREE.Ray(origin, direction), THREE.DoubleSide)
    assert.ok(hit?.face != null)
    return hit.face.normal.dot(direction)
  }
  assert.ok(facing(new THREE.Vector3(10, 0, 5), new THREE.Vector3(0, 0, -1)) < 0)
  assert.ok(facing(new THREE.Vector3(-10, 0, 5), new THREE.Vector3(0, 0, -1)) < 0)
  assert.ok(facing(new THREE.Vector3(0, 0, 15), new THREE.Vector3(0, 0, -1)) > 0)
  assert.ok(facing(new THREE.Vector3(0, 0, 10), new THREE.Vector3(0, 0, -1)) < 0)
  const surface = geometry.getAttribute('surface')
  assert.deepEqual([surface.getX(0), surface.getY(0), surface.getZ(0)], [1, 0, 0])
  assert.equal(surface.getW(0), 0)
})

test('double sided surfaces are flagged so they never count as back faces', () => {
  const { geometry } = tracedBox(2, THREE.DoubleSide)
  assert.equal(geometry.getAttribute('surface').getW(0), 1)
})

test('static surface collection keeps large visible scenery and drops small movable props, characters and hidden templates', () => {
  const scene = new THREE.Scene()
  const world = new THREE.Group()
  const building = new THREE.Group()
  building.add(new THREE.Mesh(new THREE.BoxGeometry(8, 6, 8), new THREE.MeshStandardMaterial()))
  const bike = new THREE.Group()
  bike.add(new THREE.Mesh(new THREE.BoxGeometry(2, 1, 0.5), new THREE.MeshStandardMaterial()))
  const template = new THREE.Group()
  template.visible = false
  template.add(new THREE.Mesh(new THREE.BoxGeometry(9, 9, 9), new THREE.MeshStandardMaterial()))
  const glass = new THREE.Group()
  glass.add(new THREE.Mesh(new THREE.BoxGeometry(9, 9, 9), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.4 })))
  const unlit = new THREE.Group()
  unlit.add(new THREE.Mesh(new THREE.BoxGeometry(9, 9, 9), new THREE.MeshBasicMaterial()))
  world.add(building, bike, template, glass, unlit)
  const character = new THREE.Group()
  character.add(new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshStandardMaterial()))
  scene.add(world, character)
  scene.updateMatrixWorld(true)
  assert.deepEqual(collectStaticSurfaces(scene), building.children)
})

test('a probe in open space next to geometry stays where it is', () => {
  const { bvh } = tracedBox(4)
  const placement = placeProbe(bvh, new THREE.Vector3(5, 0, 0), new THREE.Vector3(6, 4, 6))
  assert.equal(placement.state, 'active')
  assert.ok(placement.position.distanceTo(new THREE.Vector3(5, 0, 0)) < 0.00001)
})

test('a probe far from any geometry is idle', () => {
  const { bvh } = tracedBox(4)
  assert.equal(placeProbe(bvh, new THREE.Vector3(40, 0, 0), new THREE.Vector3(6, 4, 6)).state, 'idle')
})

test('a probe just inside a wall is pushed out to the nearest open side', () => {
  const { bvh } = tracedBox(4)
  const placement = placeProbe(bvh, new THREE.Vector3(1.5, 0, 0), new THREE.Vector3(6, 4, 6))
  assert.equal(placement.state, 'active')
  assert.ok(placement.position.x > 2.2, `${placement.position.x}`)
  assert.ok(Math.abs(placement.position.x - 1.5) <= 0.45 * 6 + 0.00001)
})

test('a probe buried deeper than it may move is disabled', () => {
  const { bvh } = tracedBox(12)
  assert.equal(placeProbe(bvh, new THREE.Vector3(0, 0, 0), new THREE.Vector3(6, 4, 6)).state, 'buried')
})

test('a probe hugging a wall from outside is nudged away to keep clearance', () => {
  const { bvh } = tracedBox(4)
  const placement = placeProbe(bvh, new THREE.Vector3(2.1, 0, 0), new THREE.Vector3(6, 4, 6))
  assert.equal(placement.state, 'active')
  assert.ok(placement.position.x >= 2.59, `${placement.position.x}`)
})

test('double sided geometry never buries a probe', () => {
  const { bvh } = tracedBox(40, THREE.DoubleSide)
  assert.equal(placeProbe(bvh, new THREE.Vector3(0, 0, 15), new THREE.Vector3(6, 4, 6)).state, 'active')
})

const tracePacked = (packed: PackedScene, origin: THREE.Vector3, direction: THREE.Vector3, far: number): { distance: number; triangle: number; side: number } | null => {
  const inverse = new THREE.Vector3(1 / direction.x, 1 / direction.y, 1 / direction.z)
  const stack = [0]
  let closest = far
  let triangle = -1
  let side = 0
  let steps = 0
  const lower = new THREE.Vector3()
  const upper = new THREE.Vector3()
  const first = new THREE.Vector3()
  const edge1 = new THREE.Vector3()
  const edge2 = new THREE.Vector3()
  while (stack.length > 0) {
    const node = stack.pop() ?? 0
    assert.ok(stack.length < packed.stackDepth)
    assert.ok(++steps <= packed.maximumSteps)
    lower.fromArray(packed.nodes, node * 8)
    upper.fromArray(packed.nodes, node * 8 + 4)
    const lowerData = packed.nodes[node * 8 + 3]
    const upperData = packed.nodes[node * 8 + 7]
    const near = lower.clone().sub(origin).multiply(inverse)
    const distant = upper.clone().sub(origin).multiply(inverse)
    const enter = Math.max(Math.min(near.x, distant.x), Math.min(near.y, distant.y), Math.min(near.z, distant.z), 0)
    const exit = Math.min(Math.max(near.x, distant.x), Math.max(near.y, distant.y), Math.max(near.z, distant.z))
    if (!(exit >= enter && enter <= closest)) {
      continue
    }
    if (upperData > 0) {
      for (let n = lowerData; n < lowerData + upperData; ++n) {
        first.fromArray(packed.triangles, n * 16)
        edge1.fromArray(packed.triangles, n * 16 + 4)
        edge2.fromArray(packed.triangles, n * 16 + 8)
        const p = direction.clone().cross(edge2)
        const determinant = edge1.dot(p)
        if (Math.abs(determinant) < 1e-12) {
          continue
        }
        const s = origin.clone().sub(first)
        const u = s.dot(p) / determinant
        const q = s.clone().cross(edge1)
        const v = direction.dot(q) / determinant
        const distance = edge2.dot(q) / determinant
        if (u >= -0.00001 && v >= -0.00001 && u + v <= 1.00001 && distance > 0 && distance < closest) {
          closest = distance
          triangle = n
          side = determinant
        }
      }
      continue
    }
    const axis = -upperData - 1
    const forward = direction.getComponent(axis) >= 0
    stack.push(forward ? lowerData : node + 1, forward ? node + 1 : lowerData)
  }
  return triangle < 0 ? null : { distance: closest, triangle, side }
}

test('packed scene traversal agrees with the reference raycaster on hits, distances, facing and surface data', () => {
  const meshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = []
  for (let n = 0; n < 40; ++n) {
    const mesh = new THREE.Mesh(n % 3 === 0 ? new THREE.SphereGeometry(1 + (n % 4), 24, 16) : new THREE.BoxGeometry(2 + (n % 5), 1 + (n % 3), 2 + (n % 2)), new THREE.MeshStandardMaterial({ side: n % 7 === 0 ? THREE.DoubleSide : THREE.FrontSide }))
    mesh.position.set(((n * 17.3) % 60) - 30, ((n * 5.1) % 12) - 6, ((n * 11.7) % 60) - 30)
    mesh.rotation.set(n * 0.3, n * 0.7, n * 0.1)
    mesh.updateMatrixWorld(true)
    meshes.push(mesh)
  }
  const geometry = buildTracedGeometry(meshes, mesh => new THREE.Color(((mesh.id * 37) % 255) / 255, 0.5, 0.25))
  const bvh = new MeshBVH(geometry, tracedBvhOptions)
  const packed = packScene(bvh)
  assert.equal(packed.nodes.length % (packedWidth * 4), 0)
  assert.equal(packed.triangles.length % (packedWidth * 4), 0)
  const surface = geometry.getAttribute('surface')
  let hits = 0
  for (let n = 0; n < 400; ++n) {
    const origin = new THREE.Vector3(((n * 7.13) % 80) - 40, ((n * 3.71) % 20) - 10, ((n * 9.37) % 80) - 40)
    const direction = n % 2 === 0 ? sphericalFibonacci(n, 400) : meshes[n % meshes.length].position.clone().sub(origin).normalize()
    const expected = bvh.raycastFirst(new THREE.Ray(origin, direction), THREE.DoubleSide)
    const actual = tracePacked(packed, origin, direction, 1000)
    assert.equal(actual == null, expected == null, `ray ${n}`)
    if (actual == null || expected?.face == null) {
      continue
    }
    ++hits
    assert.ok(Math.abs(actual.distance - expected.distance) < 0.0001, `ray ${n}`)
    assert.equal(actual.side > 0, expected.face.normal.dot(direction) < 0, `ray ${n}`)
    const normal = new THREE.Vector3().fromArray(packed.triangles, actual.triangle * 16 + 12)
    assert.ok(normal.distanceTo(expected.face.normal) < 0.0001, `ray ${n}`)
    assert.ok(Math.abs(packed.triangles[actual.triangle * 16 + 3] - surface.getX(expected.face.a)) < 0.0001)
    assert.ok(Math.abs(packed.triangles[actual.triangle * 16 + 7] - surface.getY(expected.face.a)) < 0.0001)
    assert.ok(Math.abs(packed.triangles[actual.triangle * 16 + 11] - surface.getZ(expected.face.a)) < 0.0001)
    assert.equal(packed.triangles[actual.triangle * 16 + 15] > 0.5, surface.getW(expected.face.a) > 0.5)
  }
  assert.ok(hits > 50)
  assert.equal(tracePacked(packed, new THREE.Vector3(Number.NaN, 0, 0), new THREE.Vector3(0, 1, 0), 1000), null)
  assert.equal(tracePacked(packed, new THREE.Vector3(0, 0, 0), new THREE.Vector3(Number.NaN, Number.NaN, Number.NaN), 1000), null)
})

test('a background bake packs the same scene and probes as the direct path', () => {
  const room = new THREE.Mesh(new THREE.BoxGeometry(20, 8, 20), new THREE.MeshStandardMaterial({ side: THREE.BackSide }))
  room.updateMatrixWorld(true)
  const reference = buildTracedGeometry([room], () => new THREE.Color(0.5, 0.5, 0.5))
  const expected = packScene(new MeshBVH(reference, tracedBvhOptions))
  const geometry = buildTracedGeometry([room], () => new THREE.Color(0.5, 0.5, 0.5))
  const positions = geometry.getAttribute('position').array
  const surface = geometry.getAttribute('surface').array
  const indices = geometry.index?.array
  assert.ok(positions instanceof Float32Array && surface instanceof Uint8Array && indices instanceof Uint32Array)
  const baked = bakeScene({ positions, surface, indices, spacing: [6, 4, 6], dataWidth: 256, atlasColumns: 128 })
  assert.deepEqual(baked.nodes, expected.nodes)
  assert.deepEqual(baked.triangles, expected.triangles)
  assert.deepEqual(baked.indices, reference.index?.array)
  assert.equal(baked.size[0], 6)
  assert.equal(baked.size[2], 6)
  assert.equal(baked.count, baked.size[0] * baked.size[1] * baked.size[2])
  assert.ok(baked.active > 0 && baked.active <= baked.count)
  assert.equal(baked.dataPixels.length, 256 * 4)
  assert.equal(baked.slotPixels.length, 128 * Math.ceil(baked.active / 128) * 4)
  let slots = 0
  for (let n = 0; n < baked.count; ++n) {
    slots += baked.dataPixels[n * 4 + 3] >= 0 ? 1 : 0
  }
  assert.equal(slots, baked.active)
  assert.equal(baked.slotPixels[(baked.active - 1) * 4 + 3], 1)
})
