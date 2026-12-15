import * as THREE from 'three'
import { type MarkingMeasurement, measureMarkings, repaintMarkings, type SeamLine, warpSeam } from './road-paint.ts'

export type Marking = 'white' | 'green'
export type MarkingRun = { kind: Marking; center: number; length: number }
export type MarkingAlignment = { scale: number; offset: number }
type Vec2 = readonly [number, number]
type Vec3 = readonly [number, number, number]
export type RoadSurface = { positions: readonly Vec3[]; uvs: readonly Vec2[]; indices: readonly number[]; marking: (u: number, v: number) => Marking | null }

const SAMPLE_STEP = 0.02
const SEAM_TOLERANCE = 0.03
const MIN_OVERLAP = 0.2
const MAX_PAIR_DISTANCE = 0.6
const MAX_RESIDUAL = 0.06
const MAX_SCALE_DEVIATION = 0.1
const SEAM_BAND = 1
const SEAM_MAX_SHIFT = 1.5
const MAX_LENGTH_RATIO = 2.5
const MIN_REPAINT_SIZE = 512
const FOOTPRINT_SLACK = 0.01
const FOOTPRINT_MARGIN = 1.5
const MAX_DENSITY_DEVIATION = 0.25
const MIN_DENSITY_AREA = 0.01

export const classifyMarking = (red: number, green: number, blue: number): Marking | null => {
  if (red > 190 && green > 190 && blue > 190) {
    return 'white'
  }
  if (green > red + 40 && green > blue + 20) {
    return 'green'
  }
  return null
}

export const markingRuns = (samples: readonly (Marking | null)[], start: number, step: number): MarkingRun[] => {
  const runs: MarkingRun[] = []
  let n = 0
  while (n < samples.length) {
    const kind = samples[n]
    if (kind == null) {
      ++n
      continue
    }
    let end = n
    while (end < samples.length && samples[end] === kind) {
      ++end
    }
    if (n > 0 && end < samples.length) {
      runs.push({ kind, center: start + ((n + end - 1) / 2) * step, length: (end - n) * step })
    }
    n = end
  }
  return runs
}

type RunPair = { reference: MarkingRun; tile: MarkingRun }

const matchRuns = (tile: readonly MarkingRun[], reference: readonly MarkingRun[]): RunPair[] => {
  const candidates: { tile: number; reference: number; distance: number }[] = []
  tile.forEach((tileRun, tileIndex) => {
    reference.forEach((referenceRun, referenceIndex) => {
      const distance = Math.abs(tileRun.center - referenceRun.center)
      const ratio = Math.max(tileRun.length, referenceRun.length) / Math.max(Math.min(tileRun.length, referenceRun.length), 1e-6)
      if (tileRun.kind === referenceRun.kind && distance < MAX_PAIR_DISTANCE && ratio <= MAX_LENGTH_RATIO) {
        candidates.push({ tile: tileIndex, reference: referenceIndex, distance })
      }
    })
  })
  candidates.sort((a, b) => a.distance - b.distance)
  const usedTile = new Set<number>()
  const usedReference = new Set<number>()
  const pairs: RunPair[] = []
  for (const candidate of candidates) {
    if (usedTile.has(candidate.tile) || usedReference.has(candidate.reference)) {
      continue
    }
    usedTile.add(candidate.tile)
    usedReference.add(candidate.reference)
    pairs.push({ reference: reference[candidate.reference], tile: tile[candidate.tile] })
  }
  return pairs
}

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

const fitLine = (pairs: readonly [number, number][]): MarkingAlignment => {
  if (pairs.length < 2) {
    return { scale: 1, offset: median(pairs.map(([reference, tile]) => tile - reference)) }
  }
  const meanX = pairs.reduce((sum, [x]) => sum + x, 0) / pairs.length
  const meanY = pairs.reduce((sum, [, y]) => sum + y, 0) / pairs.length
  const covariance = pairs.reduce((sum, [x, y]) => sum + (x - meanX) * (y - meanY), 0)
  const variance = pairs.reduce((sum, [x]) => sum + (x - meanX) ** 2, 0)
  const scale = variance > 1e-6 ? covariance / variance : 1
  if (Math.abs(scale - 1) > MAX_SCALE_DEVIATION) {
    return { scale: 1, offset: median(pairs.map(([reference, tile]) => tile - reference)) }
  }
  return { scale, offset: meanY - scale * meanX }
}

const fitPairs = (matched: readonly RunPair[]): MarkingAlignment | null => {
  let pairs = matched.map((pair): [number, number] => [pair.reference.center, pair.tile.center])
  if (pairs.length === 0) {
    return null
  }
  const shift = median(pairs.map(([x, y]) => y - x))
  const consistent = pairs.filter(([x, y]) => Math.abs(y - x - shift) <= MAX_RESIDUAL * 2)
  if (consistent.length > 0) {
    pairs = consistent
  }
  let fit = fitLine(pairs)
  for (let n = 0; n < 3; ++n) {
    const inliers = pairs.filter(([x, y]) => Math.abs(fit.scale * x + fit.offset - y) <= MAX_RESIDUAL)
    if (inliers.length === pairs.length || inliers.length === 0) {
      break
    }
    pairs = inliers
    fit = fitLine(pairs)
  }
  return fit
}

export const fitMarkingAlignment = (tile: readonly MarkingRun[], reference: readonly MarkingRun[]): MarkingAlignment | null => fitPairs(matchRuns(tile, reference))

export const densityOutliers = (surface: RoadSurface, width: number, height: number): number[] => {
  const densities: (number | null)[] = []
  for (let n = 0; n + 2 < surface.indices.length; n += 3) {
    const [a, b, c] = [surface.indices[n], surface.indices[n + 1], surface.indices[n + 2]]
    const [pa, pb, pc] = [surface.positions[a], surface.positions[b], surface.positions[c]]
    const [ua, ub, uc] = [surface.uvs[a], surface.uvs[b], surface.uvs[c]]
    const worldArea = Math.abs((pb[0] - pa[0]) * (pc[2] - pa[2]) - (pc[0] - pa[0]) * (pb[2] - pa[2]))
    const uvArea = Math.abs((ub[0] - ua[0]) * (uc[1] - ua[1]) - (uc[0] - ua[0]) * (ub[1] - ua[1]))
    densities.push(worldArea < MIN_DENSITY_AREA ? null : Math.sqrt((uvArea * width * height) / worldArea))
  }
  const valid = densities.filter(density => density != null)
  if (valid.length === 0) {
    return []
  }
  const typical = median(valid)
  return densities.flatMap((density, triangle) => (density != null && Math.abs(density / typical - 1) > MAX_DENSITY_DEVIATION ? [triangle] : []))
}

const subtract = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const positionKey = (position: Vec3): string => position.map(value => value.toFixed(2)).join(',')

const boundaryEdges = (surface: RoadSurface): [number, number, number][] => {
  const counts = new Map<string, number>()
  const edges: { key: string; from: number; to: number; opposite: number }[] = []
  for (let n = 0; n + 2 < surface.indices.length; n += 3) {
    for (let corner = 0; corner < 3; ++corner) {
      const from = surface.indices[n + corner]
      const to = surface.indices[n + ((corner + 1) % 3)]
      const fromKey = positionKey(surface.positions[from])
      const toKey = positionKey(surface.positions[to])
      const key = fromKey < toKey ? `${fromKey}|${toKey}` : `${toKey}|${fromKey}`
      counts.set(key, (counts.get(key) ?? 0) + 1)
      edges.push({ key, from, to, opposite: surface.indices[n + ((corner + 2) % 3)] })
    }
  }
  return edges.filter(edge => counts.get(edge.key) === 1).map(edge => [edge.from, edge.to, edge.opposite])
}

type Overlap = { tileRuns: MarkingRun[]; referenceRuns: MarkingRun[] }

const seamOverlaps = (reference: RoadSurface, referenceEdges: readonly (readonly number[])[], tile: RoadSurface, from: number, to: number, length: number): Overlap[] => {
  const start = tile.positions[from]
  const delta = subtract(tile.positions[to], start)
  const direction: Vec3 = [delta[0] / length, delta[1] / length, delta[2] / length]
  const offLine = (point: Vec3): number => {
    const relative = subtract(point, start)
    const along = dot(relative, direction)
    return Math.sqrt(Math.max(0, dot(relative, relative) - along * along))
  }
  const overlaps: Overlap[] = []
  for (const [referenceFrom, referenceTo] of referenceEdges) {
    const referenceStart = reference.positions[referenceFrom]
    const referenceEnd = reference.positions[referenceTo]
    if (offLine(referenceStart) > SEAM_TOLERANCE || offLine(referenceEnd) > SEAM_TOLERANCE) {
      continue
    }
    const startAlong = dot(subtract(referenceStart, start), direction)
    const endAlong = dot(subtract(referenceEnd, start), direction)
    const low = Math.max(0, Math.min(startAlong, endAlong))
    const high = Math.min(length, Math.max(startAlong, endAlong))
    if (high - low < MIN_OVERLAP) {
      continue
    }
    const tileSamples: (Marking | null)[] = []
    const referenceSamples: (Marking | null)[] = []
    for (let along = low; along <= high; along += SAMPLE_STEP) {
      tileSamples.push(tile.marking(...lerp(tile.uvs[from], tile.uvs[to], along / length)))
      referenceSamples.push(reference.marking(...lerp(reference.uvs[referenceFrom], reference.uvs[referenceTo], (along - startAlong) / (endAlong - startAlong))))
    }
    overlaps.push({ tileRuns: markingRuns(tileSamples, low, SAMPLE_STEP), referenceRuns: markingRuns(referenceSamples, low, SAMPLE_STEP) })
  }
  return overlaps
}

export const alignRoadMarkings = (reference: RoadSurface, tile: RoadSurface): Vec2[] | null => {
  const referenceEdges = boundaryEdges(reference)
  const shifts = new Map<string, [number, number]>()
  const addShift = (vertex: number, du: number, dv: number) => {
    const key = positionKey(tile.positions[vertex])
    const shift = shifts.get(key) ?? [0, 0]
    shifts.set(key, [shift[0] + du, shift[1] + dv])
  }
  for (const [from, to] of boundaryEdges(tile)) {
    const delta = subtract(tile.positions[to], tile.positions[from])
    const length = Math.sqrt(dot(delta, delta))
    if (length < MIN_OVERLAP) {
      continue
    }
    const overlaps = seamOverlaps(reference, referenceEdges, tile, from, to, length)
    const tileRuns = overlaps.flatMap(overlap => overlap.tileRuns).sort((a, b) => a.center - b.center)
    const referenceRuns = overlaps.flatMap(overlap => overlap.referenceRuns).sort((a, b) => a.center - b.center)
    const fit = fitMarkingAlignment(tileRuns, referenceRuns)
    if (fit == null || (Math.abs(fit.offset) < 0.005 && Math.abs(fit.scale - 1) < 0.002)) {
      continue
    }
    const du = tile.uvs[to][0] - tile.uvs[from][0]
    const dv = tile.uvs[to][1] - tile.uvs[from][1]
    const startShift = fit.offset / length
    const endShift = fit.scale + startShift - 1
    addShift(from, du * startShift, dv * startShift)
    addShift(to, du * endShift, dv * endShift)
  }
  if (shifts.size === 0) {
    return null
  }
  return tile.uvs.map((uv, vertex): Vec2 => {
    const shift = shifts.get(positionKey(tile.positions[vertex]))
    return shift == null ? uv : [uv[0] + shift[0], uv[1] + shift[1]]
  })
}

const ROAD_REFERENCE = 'road straight'
const ROAD_TILES: readonly string[] = ['road 4way', 'road one way', 'road 3way', 'road 3way new', 'road 3way3', 'se curve', 'nw curve', 'w curve', 'piz curve', 'tight curve', 'gas road']

type TexturedMesh = THREE.Mesh<THREE.BufferGeometry, THREE.Material & { map: THREE.Texture | null }>

const isTexturedMesh = (object: THREE.Object3D): object is TexturedMesh => object instanceof THREE.Mesh && !Array.isArray(object.material) && 'map' in object.material && object.material.map instanceof THREE.Texture

type TexturePixels = { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D; image: ImageData }

const readTexture = (texture: THREE.Texture): TexturePixels | null => {
  const source: unknown = texture.image
  if (!(source instanceof HTMLImageElement || source instanceof ImageBitmap || source instanceof HTMLCanvasElement) || source.width === 0 || source.height === 0) {
    return null
  }
  const canvas = document.createElement('canvas')
  canvas.width = source.width
  canvas.height = source.height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (context == null) {
    return null
  }
  context.drawImage(source, 0, 0)
  return { canvas, context, image: context.getImageData(0, 0, source.width, source.height) }
}

const markingSampler =
  (texture: THREE.Texture, { data, width, height }: ImageData) =>
  (u: number, v: number): Marking | null => {
    const fractionU = u - Math.floor(u)
    const fractionV = v - Math.floor(v)
    const x = Math.min(width - 1, Math.floor(fractionU * width))
    const y = Math.min(height - 1, Math.floor((texture.flipY ? 1 - fractionV : fractionV) * height))
    const index = (y * width + x) * 4
    return classifyMarking(data[index], data[index + 1], data[index + 2])
  }

const texelsPerWorld = (surface: RoadSurface, width: number, height: number): { u: number; v: number } => {
  const gradientsU: number[] = []
  const gradientsV: number[] = []
  for (let n = 0; n + 2 < surface.indices.length; n += 3) {
    const [a, b, c] = [surface.indices[n], surface.indices[n + 1], surface.indices[n + 2]]
    const [ax, , az] = surface.positions[a]
    const e1 = [surface.positions[b][0] - ax, surface.positions[b][2] - az]
    const e2 = [surface.positions[c][0] - ax, surface.positions[c][2] - az]
    const determinant = e1[0] * e2[1] - e2[0] * e1[1]
    if (Math.abs(determinant) < 0.01) {
      continue
    }
    for (const [axis, size, target] of [
      [0, width, gradientsU],
      [1, height, gradientsV],
    ] as const) {
      const d1 = surface.uvs[b][axis] - surface.uvs[a][axis]
      const d2 = surface.uvs[c][axis] - surface.uvs[a][axis]
      const gradientX = (d1 * e2[1] - d2 * e1[1]) / determinant
      const gradientZ = (d2 * e1[0] - d1 * e2[0]) / determinant
      target.push(Math.hypot(gradientX, gradientZ) * size)
    }
  }
  const median = (values: number[]) => values.sort((x, y) => x - y)[Math.floor(values.length / 2)] ?? 0
  return { u: median(gradientsU), v: median(gradientsV) }
}

const toSurface = (mesh: TexturedMesh, marking: RoadSurface['marking']): RoadSurface | null => {
  const { position, uv } = mesh.geometry.attributes
  if (position == null || uv == null) {
    return null
  }
  mesh.updateWorldMatrix(true, false)
  const point = new THREE.Vector3()
  const positions: Vec3[] = []
  const uvs: Vec2[] = []
  for (let n = 0; n < position.count; ++n) {
    point.fromBufferAttribute(position, n).applyMatrix4(mesh.matrixWorld)
    positions.push([point.x, point.y, point.z])
    uvs.push([uv.getX(n), uv.getY(n)])
  }
  const indices = mesh.geometry.index != null ? Array.from(mesh.geometry.index.array) : positions.map((_, n) => n)
  return { positions, uvs, indices, marking }
}

const uvFootprint = (surface: RoadSurface, width: number, height: number, flipY: boolean): Uint8Array | null => {
  if (surface.uvs.some(([u, v]) => u < -FOOTPRINT_SLACK || v < -FOOTPRINT_SLACK || u > 1 + FOOTPRINT_SLACK || v > 1 + FOOTPRINT_SLACK)) {
    return null
  }
  const footprint = new Uint8Array(width * height)
  const toPixel = ([u, v]: Vec2): Vec2 => [u * width, (flipY ? 1 - v : v) * height]
  for (let n = 0; n + 2 < surface.indices.length; n += 3) {
    const corners = [surface.indices[n], surface.indices[n + 1], surface.indices[n + 2]].map(index => toPixel(surface.uvs[index]))
    const area = (corners[1][0] - corners[0][0]) * (corners[2][1] - corners[0][1]) - (corners[2][0] - corners[0][0]) * (corners[1][1] - corners[0][1])
    if (Math.abs(area) < 1e-6) {
      continue
    }
    const edges = [0, 1, 2].map(corner => {
      const [ax, ay] = corners[corner]
      const [bx, by] = corners[(corner + 1) % 3]
      const length = Math.hypot(bx - ax, by - ay)
      return (x: number, y: number) => (Math.sign(area) * ((bx - ax) * (y - ay) - (by - ay) * (x - ax))) / length
    })
    const left = Math.max(0, Math.floor(Math.min(...corners.map(corner => corner[0])) - FOOTPRINT_MARGIN))
    const right = Math.min(width - 1, Math.ceil(Math.max(...corners.map(corner => corner[0])) + FOOTPRINT_MARGIN))
    const top = Math.max(0, Math.floor(Math.min(...corners.map(corner => corner[1])) - FOOTPRINT_MARGIN))
    const bottom = Math.min(height - 1, Math.ceil(Math.max(...corners.map(corner => corner[1])) + FOOTPRINT_MARGIN))
    for (let y = top; y <= bottom; ++y) {
      for (let x = left; x <= right; ++x) {
        if (edges.every(edge => edge(x + 0.5, y + 0.5) >= -FOOTPRINT_MARGIN)) {
          footprint[y * width + x] = 1
        }
      }
    }
  }
  return footprint
}

const warpSeams = (data: Uint8ClampedArray, width: number, height: number, tile: RoadSurface, reference: RoadSurface, flipY: boolean, pxPerWorld: number): void => {
  const toPixel = ([u, v]: Vec2): [number, number] => [u * width, (flipY ? 1 - v : v) * height]
  const referenceEdges = boundaryEdges(reference)
  for (const [from, to, opposite] of boundaryEdges(tile)) {
    const delta = subtract(tile.positions[to], tile.positions[from])
    const length = Math.sqrt(dot(delta, delta))
    if (length < MIN_OVERLAP) {
      continue
    }
    const lines = seamOverlaps(reference, referenceEdges, tile, from, to, length).flatMap(overlap => overlap.referenceRuns)
    if (lines.length === 0) {
      continue
    }
    const start = toPixel(tile.uvs[from])
    const end = toPixel(tile.uvs[to])
    const inner = toPixel(tile.uvs[opposite])
    const pixelLength = Math.hypot(end[0] - start[0], end[1] - start[1])
    const normal: [number, number] = [-(end[1] - start[1]) / pixelLength, (end[0] - start[0]) / pixelLength]
    const side = Math.sign((inner[0] - start[0]) * normal[0] + (inner[1] - start[1]) * normal[1])
    const toAlong = (world: number) => (world / length) * pixelLength
    warpSeam(data, width, height, {
      from: start,
      to: end,
      inward: [normal[0] * side, normal[1] * side],
      band: SEAM_BAND * pxPerWorld,
      maxShift: SEAM_MAX_SHIFT * pxPerWorld,
      reference: lines.map((line): SeamLine => ({ kind: line.kind, start: toAlong(line.center - line.length / 2), end: toAlong(line.center + line.length / 2) })),
    })
  }
}

const repaintTexture = (mesh: TexturedMesh, texture: THREE.Texture, pixels: TexturePixels, surface: RoadSurface, reference: MarkingMeasurement, referenceSurface: RoadSurface): boolean => {
  const { width, height, data } = pixels.image
  if (width < MIN_REPAINT_SIZE) {
    return false
  }
  const scale = texelsPerWorld(surface, width, height)
  const footprint = uvFootprint(surface, width, height, texture.flipY) ?? undefined
  const pxPerWorld = (scale.u + scale.v) / 2
  if (!repaintMarkings(data, width, height, { pxPerWorld, whiteWidth: reference.whiteWidth, greenWidth: reference.greenWidth, gap: reference.gap, green: reference.green }, footprint)) {
    return false
  }
  warpSeams(data, width, height, surface, referenceSurface, texture.flipY, pxPerWorld)
  pixels.context.putImageData(pixels.image, 0, 0)
  const repainted = new THREE.CanvasTexture(pixels.canvas)
  repainted.name = texture.name
  repainted.colorSpace = texture.colorSpace
  repainted.flipY = texture.flipY
  repainted.wrapS = texture.wrapS
  repainted.wrapT = texture.wrapT
  repainted.magFilter = texture.magFilter
  repainted.minFilter = texture.minFilter
  repainted.anisotropy = texture.anisotropy
  repainted.generateMipmaps = texture.generateMipmaps
  mesh.material.map = repainted
  mesh.material.needsUpdate = true
  return true
}

const detachTriangles = (mesh: TexturedMesh, triangles: readonly number[]): TexturedMesh => {
  const { geometry } = mesh
  const indices = geometry.index != null ? Array.from(geometry.index.array) : Array.from({ length: geometry.attributes.position.count }, (_, n) => n)
  const detachedTriangles = new Set(triangles)
  const kept: number[] = []
  const moved: number[] = []
  for (let n = 0; n + 2 < indices.length; n += 3) {
    const target = detachedTriangles.has(n / 3) ? moved : kept
    target.push(indices[n], indices[n + 1], indices[n + 2])
  }
  const detachedGeometry = geometry.clone()
  detachedGeometry.setIndex(moved)
  geometry.setIndex(kept)
  const detached = new THREE.Mesh(detachedGeometry, mesh.material.clone())
  detached.name = `${mesh.name}-detached`
  detached.castShadow = mesh.castShadow
  detached.receiveShadow = mesh.receiveShadow
  detached.renderOrder = mesh.renderOrder
  detached.layers.mask = mesh.layers.mask
  mesh.material.needsUpdate = true
  mesh.add(detached)
  return detached
}

const alignMeshUvs = (mesh: TexturedMesh, reference: RoadSurface, sample: RoadSurface['marking']): void => {
  const tile = toSurface(mesh, sample)
  const aligned = tile != null ? alignRoadMarkings(reference, tile) : null
  if (aligned == null) {
    return
  }
  const uv = mesh.geometry.attributes.uv
  for (let n = 0; n < aligned.length; ++n) {
    uv.setXY(n, aligned[n][0], aligned[n][1])
  }
  uv.needsUpdate = true
}

const alignBankRoad = (road: TexturedMesh, junction: TexturedMesh): void => {
  const tile = toSurface(road, () => null)
  const crossroad = toSurface(junction, () => null)
  if (tile == null || crossroad == null) {
    return
  }
  const junctionRows = new Map(crossroad.indices.map(n => [positionKey(crossroad.positions[n]), crossroad.uvs[n][1]]))
  const rows = new Map<string, number>()
  for (const n of tile.indices) {
    const row = junctionRows.get(positionKey(tile.positions[n]))
    if (row != null) {
      rows.set(tile.uvs[n][1].toFixed(3), row)
    }
  }
  const uv = road.geometry.attributes.uv
  for (const n of tile.indices) {
    const row = rows.get(tile.uvs[n][1].toFixed(3))
    if (row != null) {
      uv.setY(n, row)
    }
  }
  uv.needsUpdate = true
}

export const alignRoadTiles = (root: THREE.Object3D): void => {
  const meshes = new Map<string, TexturedMesh>()
  root.traverse(child => {
    if (isTexturedMesh(child) && (child.material.name === ROAD_REFERENCE || ROAD_TILES.includes(child.material.name))) {
      meshes.set(child.material.name, child)
    }
  })
  const referenceMesh = meshes.get(ROAD_REFERENCE)
  const referenceTexture = referenceMesh?.material.map
  const referencePixels = referenceTexture != null ? readTexture(referenceTexture) : null
  if (referenceMesh == null || referenceTexture == null || referencePixels == null) {
    return
  }
  const reference = toSurface(referenceMesh, markingSampler(referenceTexture, referencePixels.image))
  if (reference == null) {
    return
  }
  const { width, height, data } = referencePixels.image
  const referenceScale = texelsPerWorld(reference, width, height)
  const referenceMarkings = measureMarkings(data, width, height, referenceScale.u, referenceScale.v)
  let bankRoad: TexturedMesh | undefined
  for (const name of ROAD_TILES) {
    const mesh = meshes.get(name)
    const texture = mesh?.material.map
    const pixels = texture != null ? readTexture(texture) : null
    if (mesh == null || texture == null || pixels == null) {
      continue
    }
    const sample = markingSampler(texture, pixels.image)
    const whole = toSurface(mesh, sample)
    if (whole == null) {
      continue
    }
    mesh.geometry = mesh.geometry.clone()
    const outliers = densityOutliers(whole, pixels.image.width, pixels.image.height)
    if (outliers.length > 0) {
      const detached = detachTriangles(mesh, outliers)
      alignMeshUvs(detached, reference, sample)
      if (name === 'road one way') {
        bankRoad = detached
      }
    }
    const tile = outliers.length > 0 ? toSurface(mesh, sample) : whole
    if (tile != null && referenceMarkings != null) {
      repaintTexture(mesh, texture, pixels, tile, referenceMarkings, reference)
    }
    alignMeshUvs(mesh, reference, sample)
  }
  const junction = meshes.get('road 3way')
  if (bankRoad != null && junction != null) {
    alignBankRoad(bankRoad, junction)
  }
}
