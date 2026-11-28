import * as THREE from 'three'
import { MeshBVH, SAH } from 'three-mesh-bvh'
import { afterFrame, sliceDue, timeSlicer } from '../../time-slice.ts'

export type TracedMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>

const minimumExtent = 4
const averageSize = 8
const box = new THREE.Box3()
const extent = new THREE.Vector3()

const traceable = (object: THREE.Object3D): object is TracedMesh =>
  object instanceof THREE.Mesh &&
  !(object instanceof THREE.SkinnedMesh) &&
  !(object instanceof THREE.InstancedMesh) &&
  !(object instanceof THREE.BatchedMesh) &&
  object.material instanceof THREE.MeshStandardMaterial &&
  !object.material.transparent &&
  object.material.opacity === 1 &&
  object.material.userData.isolatedFromWorld !== true &&
  object.layers.mask !== 0 &&
  object.geometry.getAttribute('position') != null

const gatherVisible = (object: THREE.Object3D, meshes: TracedMesh[]): void => {
  if (!object.visible) {
    return
  }
  if (traceable(object)) {
    meshes.push(object)
  }
  for (const child of object.children) {
    gatherVisible(child, meshes)
  }
}

export const collectStaticSurfaces = (scene: THREE.Object3D): TracedMesh[] => {
  const surfaces: TracedMesh[] = []
  for (const root of scene.children) {
    if (!root.visible) {
      continue
    }
    for (const entity of root.children) {
      const meshes: TracedMesh[] = []
      gatherVisible(entity, meshes)
      const bounds = new THREE.Box3()
      for (const mesh of meshes) {
        if (mesh.geometry.boundingBox == null) {
          mesh.geometry.computeBoundingBox()
        }
        if (mesh.geometry.boundingBox == null) {
          continue
        }
        bounds.union(box.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld))
        bounds.getSize(extent)
        if (Math.max(extent.x, extent.y, extent.z) >= minimumExtent) {
          surfaces.push(...meshes)
          break
        }
      }
    }
  }
  return surfaces
}

export const surfaceSignature = (meshes: readonly TracedMesh[]): number => {
  let hash = meshes.length
  for (const mesh of meshes) {
    hash = (Math.imul(hash, 31) + mesh.id + mesh.geometry.getAttribute('position').count) | 0
  }
  return hash
}

const VERTICES_PER_STEP = 8192

const tracedGeometryBuilder = (meshes: readonly TracedMesh[], albedoOf: (mesh: TracedMesh) => THREE.Color): { advance: () => boolean; finish: () => THREE.BufferGeometry } => {
  let vertexCount = 0
  let indexCount = 0
  for (const mesh of meshes) {
    const count = mesh.geometry.getAttribute('position').count
    vertexCount += count
    indexCount += mesh.geometry.index?.count ?? count
  }
  const positions = new Float32Array(vertexCount * 3)
  const surface = new Uint8Array(vertexCount * 4)
  const indices = new Uint32Array(indexCount)
  const vertex = new THREE.Vector3()
  let vertexOffset = 0
  let indexOffset = 0
  let next = 0
  const advance = (): boolean => {
    let pending = 0
    while (next < meshes.length && pending < VERTICES_PER_STEP) {
      const mesh = meshes[next]
      ++next
      const position = mesh.geometry.getAttribute('position')
      const index = mesh.geometry.index
      const albedo = albedoOf(mesh)
      const flipped = mesh.matrixWorld.determinant() < 0 !== (mesh.material.side === THREE.BackSide)
      const doubleSided = mesh.material.side === THREE.DoubleSide ? 255 : 0
      const red = Math.round(THREE.MathUtils.clamp(albedo.r, 0, 1) * 255)
      const green = Math.round(THREE.MathUtils.clamp(albedo.g, 0, 1) * 255)
      const blue = Math.round(THREE.MathUtils.clamp(albedo.b, 0, 1) * 255)
      for (let n = 0; n < position.count; ++n) {
        vertex
          .fromBufferAttribute(position, n)
          .applyMatrix4(mesh.matrixWorld)
          .toArray(positions, (vertexOffset + n) * 3)
        const texel = (vertexOffset + n) * 4
        surface[texel] = red
        surface[texel + 1] = green
        surface[texel + 2] = blue
        surface[texel + 3] = doubleSided
      }
      const count = index?.count ?? position.count
      for (let n = 0; n + 2 < count; n += 3) {
        const a = index?.getX(n) ?? n
        const b = index?.getX(n + 1) ?? n + 1
        const c = index?.getX(n + 2) ?? n + 2
        indices[indexOffset + n] = vertexOffset + a
        indices[indexOffset + n + 1] = vertexOffset + (flipped ? c : b)
        indices[indexOffset + n + 2] = vertexOffset + (flipped ? b : c)
      }
      vertexOffset += position.count
      indexOffset += count
      pending += position.count
    }
    return next < meshes.length
  }
  const finish = (): THREE.BufferGeometry => {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('surface', new THREE.BufferAttribute(surface, 4, true))
    geometry.setIndex(new THREE.BufferAttribute(indices, 1))
    return geometry
  }
  return { advance, finish }
}

export const buildTracedGeometry = (meshes: readonly TracedMesh[], albedoOf: (mesh: TracedMesh) => THREE.Color): THREE.BufferGeometry => {
  const builder = tracedGeometryBuilder(meshes, albedoOf)
  while (builder.advance()) {}
  return builder.finish()
}

const averages = new WeakMap<THREE.Texture, THREE.Color>()

const averageColor = (texture: THREE.Texture): THREE.Color | null => {
  const cached = averages.get(texture)
  if (cached != null) {
    return cached
  }
  const image: unknown = texture.image
  if (typeof HTMLImageElement === 'undefined' || !(image instanceof HTMLImageElement || image instanceof HTMLCanvasElement || image instanceof ImageBitmap) || (image instanceof HTMLImageElement && (!image.complete || image.naturalWidth === 0))) {
    return null
  }
  const canvas = document.createElement('canvas')
  canvas.width = averageSize
  canvas.height = averageSize
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (context == null) {
    return null
  }
  context.drawImage(image, 0, 0, averageSize, averageSize)
  const pixels = context.getImageData(0, 0, averageSize, averageSize).data
  const sum = new THREE.Color(0, 0, 0)
  const pixel = new THREE.Color()
  let weight = 0
  for (let n = 0; n < pixels.length; n += 4) {
    const alpha = pixels[n + 3] / 255
    pixel.setRGB(pixels[n] / 255, pixels[n + 1] / 255, pixels[n + 2] / 255, texture.colorSpace === THREE.SRGBColorSpace ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace)
    sum.r += pixel.r * alpha
    sum.g += pixel.g * alpha
    sum.b += pixel.b * alpha
    weight += alpha
  }
  const average = weight > 0 ? sum.multiplyScalar(1 / weight) : sum.setRGB(0.5, 0.5, 0.5)
  averages.set(texture, average)
  return average
}

export const packedWidth = 1024
export const tracedBvhOptions = { strategy: SAH, targetLeafSize: 4, maxDepth: 30 }
const stackDepth = tracedBvhOptions.maxDepth + 2
const maximumSteps = 384
const wordsPerNode = 8
const leafFlag = 0xffff

export type PackedScene = { nodes: Float32Array; triangles: Float32Array; stackDepth: number; maximumSteps: number }

const padded = (texels: number): Float32Array => new Float32Array(Math.max(1, Math.ceil(texels / packedWidth)) * packedWidth * 4)

const packTriangles = (geometry: THREE.BufferGeometry, triangles: Float32Array): void => {
  const position = geometry.getAttribute('position')
  const surface = geometry.getAttribute('surface')
  const index = geometry.index
  if (index == null) {
    throw new Error('Traced geometry is not indexed')
  }
  const first = new THREE.Vector3()
  const edge1 = new THREE.Vector3()
  const edge2 = new THREE.Vector3()
  const normal = new THREE.Vector3()
  for (let n = 0; n < index.count / 3; ++n) {
    const a = index.getX(n * 3)
    first.fromBufferAttribute(position, a)
    edge1.fromBufferAttribute(position, index.getX(n * 3 + 1)).sub(first)
    edge2.fromBufferAttribute(position, index.getX(n * 3 + 2)).sub(first)
    normal.crossVectors(edge1, edge2).normalize()
    triangles.set([first.x, first.y, first.z, surface.getX(a), edge1.x, edge1.y, edge1.z, surface.getY(a), edge2.x, edge2.y, edge2.z, surface.getZ(a), normal.x, normal.y, normal.z, surface.getW(a)], n * 16)
  }
}

export const packScene = (bvh: MeshBVH): PackedScene => {
  const root = MeshBVH.serialize(bvh, { cloneBuffers: false }).roots[0]
  const floats = new Float32Array(root)
  const words = new Uint32Array(root)
  const halves = new Uint16Array(root)
  const nodeCount = words.length / wordsPerNode
  const nodes = padded(nodeCount * 2)
  for (let n = 0; n < nodeCount; ++n) {
    const offset = n * wordsPerNode
    const leaf = halves[offset * 2 + 15] === leafFlag
    nodes.set([floats[offset], floats[offset + 1], floats[offset + 2], leaf ? words[offset + 6] : n + words[offset + 6], floats[offset + 3], floats[offset + 4], floats[offset + 5], leaf ? halves[offset * 2 + 14] : -1 - words[offset + 7]], n * 8)
  }
  const triangles = padded(((bvh.geometry.index?.count ?? 0) / 3) * 4)
  packTriangles(bvh.geometry, triangles)
  return { nodes, triangles, stackDepth, maximumSteps }
}

export const traceShader = `
uniform sampler2D islandNodes;
uniform sampler2D islandTriangles;

bool islandIntersect(vec3 origin, vec3 direction, float far, bool anyHit, out float hitDistance, out int hitTriangle, out float hitSide) {
  vec3 safe = mix(direction, vec3(0.0000001), lessThan(abs(direction), vec3(0.0000001)));
  vec3 inverse = 1.0 / safe;
  int stack[${stackDepth}];
  int pointer = 0;
  stack[0] = 0;
  float closest = far;
  hitTriangle = -1;
  hitSide = 1.0;
  for (int steps = 0; steps < ${maximumSteps} && pointer >= 0; ++steps) {
    int node = stack[pointer];
    --pointer;
    ivec2 address = ivec2((node << 1) & ${packedWidth - 1}, node >> ${Math.log2(packedWidth) - 1});
    vec4 lower = texelFetch(islandNodes, address, 0);
    vec4 upper = texelFetch(islandNodes, address + ivec2(1, 0), 0);
    vec3 near = (lower.xyz - origin) * inverse;
    vec3 distant = (upper.xyz - origin) * inverse;
    vec3 entering = min(near, distant);
    vec3 leaving = max(near, distant);
    float enter = max(max(entering.x, entering.y), max(entering.z, 0.0));
    float leave = min(min(leaving.x, leaving.y), leaving.z);
    if (!(leave >= enter && enter <= closest)) {
      continue;
    }
    if (upper.w > 0.0) {
      int first = int(lower.w);
      int last = first + int(upper.w);
      for (int n = first; n < last; ++n) {
        ivec2 triangle = ivec2((n << 2) & ${packedWidth - 1}, n >> ${Math.log2(packedWidth) - 2});
        vec3 edge1 = texelFetch(islandTriangles, triangle + ivec2(1, 0), 0).xyz;
        vec3 edge2 = texelFetch(islandTriangles, triangle + ivec2(2, 0), 0).xyz;
        vec3 p = cross(direction, edge2);
        float determinant = dot(edge1, p);
        if (abs(determinant) < 0.000000000001) {
          continue;
        }
        vec3 s = origin - texelFetch(islandTriangles, triangle, 0).xyz;
        float reciprocal = 1.0 / determinant;
        float u = dot(s, p) * reciprocal;
        vec3 q = cross(s, edge1);
        float v = dot(direction, q) * reciprocal;
        float t = dot(edge2, q) * reciprocal;
        if (u >= -0.00001 && v >= -0.00001 && u + v <= 1.00001 && t > 0.0 && t < closest) {
          closest = t;
          hitTriangle = n;
          hitSide = determinant;
          if (anyHit) {
            hitDistance = closest;
            return true;
          }
        }
      }
    } else if (pointer < ${stackDepth - 2}) {
      int right = int(lower.w);
      bool forward = direction[int(-upper.w) - 1] >= 0.0;
      ++pointer;
      stack[pointer] = forward ? right : node + 1;
      ++pointer;
      stack[pointer] = forward ? node + 1 : right;
    }
  }
  hitDistance = closest;
  return hitTriangle >= 0;
}

bool islandTrace(vec3 origin, vec3 direction, float far, out float hitDistance, out vec3 hitNormal, out vec3 hitAlbedo, out bool hitBackface) {
  int triangle;
  float side;
  if (!islandIntersect(origin, direction, far, false, hitDistance, triangle, side)) {
    return false;
  }
  ivec2 address = ivec2((triangle << 2) & ${packedWidth - 1}, triangle >> ${Math.log2(packedWidth) - 2});
  vec4 surface = texelFetch(islandTriangles, address + ivec2(3, 0), 0);
  hitNormal = side > 0.0 ? surface.xyz : -surface.xyz;
  hitAlbedo = vec3(texelFetch(islandTriangles, address, 0).w, texelFetch(islandTriangles, address + ivec2(1, 0), 0).w, texelFetch(islandTriangles, address + ivec2(2, 0), 0).w);
  hitBackface = side < 0.0 && surface.w < 0.5;
  return true;
}

bool islandOccluded(vec3 origin, vec3 direction, float far) {
  float hitDistance;
  int triangle;
  float side;
  return islandIntersect(origin, direction, far, true, hitDistance, triangle, side);
}`

const createPackedTexture = (pixels: Float32Array): THREE.DataTexture => {
  const texture = new THREE.DataTexture(pixels, packedWidth, pixels.length / (packedWidth * 4), THREE.RGBAFormat, THREE.FloatType)
  texture.needsUpdate = true
  return texture
}

type AlbedoRange = { mesh: TracedMesh; start: number; count: number; textured: boolean }

export type TracedSource = { signature: number; ranges: AlbedoRange[]; positions: Float32Array; surface: Uint8Array; indices: Uint32Array }

export type TracedBuffers = { positions: Float32Array; surface: Uint8Array; indices: Uint32Array; nodes: Float32Array; triangles: Float32Array; bounds: number[] }

const surfaceAlbedo = (mesh: TracedMesh): { color: THREE.Color; settled: boolean } => {
  const color = mesh.material.color.clone()
  const map = mesh.material.map
  if (map == null) {
    return { color, settled: true }
  }
  const average = averageColor(map)
  return average == null ? { color: color.multiplyScalar(0.5), settled: false } : { color: color.multiply(average), settled: true }
}

export const warmSurfaceAlbedo = async (scene: THREE.Object3D): Promise<void> => {
  const breathe = timeSlicer(4)
  for (const mesh of collectStaticSurfaces(scene)) {
    const map = mesh.material.map
    if (map != null && !averages.has(map)) {
      averageColor(map)
      await breathe()
    }
  }
}

export const traceSource = async (meshes: readonly TracedMesh[], signature: number): Promise<TracedSource> => {
  const ranges: AlbedoRange[] = []
  const colors = new Map<TracedMesh, THREE.Color>()
  let start = 0
  for (const mesh of meshes) {
    if (sliceDue()) {
      await afterFrame()
    }
    const count = mesh.geometry.getAttribute('position').count
    const { color, settled } = surfaceAlbedo(mesh)
    colors.set(mesh, color)
    ranges.push({ mesh, start, count, textured: settled })
    start += count
  }
  const builder = tracedGeometryBuilder(meshes, mesh => colors.get(mesh) ?? surfaceAlbedo(mesh).color)
  while (builder.advance()) {
    if (sliceDue()) {
      await afterFrame()
    }
  }
  const geometry = builder.finish()
  const positions = geometry.getAttribute('position').array
  const surface = geometry.getAttribute('surface').array
  const indices = geometry.index?.array
  if (!(positions instanceof Float32Array) || !(surface instanceof Uint8Array) || !(indices instanceof Uint32Array)) {
    throw new Error('Traced geometry has unexpected buffers')
  }
  return { signature, ranges, positions, surface, indices }
}

export class TracedScene {
  public readonly bounds = new THREE.Box3()
  public readonly signature: number
  public readonly triangles: number
  private readonly _geometry: THREE.BufferGeometry
  private readonly _packedTriangles: Float32Array
  private readonly _nodes: THREE.DataTexture
  private readonly _triangles: THREE.DataTexture
  private readonly _ranges: AlbedoRange[]
  public readonly uniforms: { islandNodes: { value: THREE.Texture }; islandTriangles: { value: THREE.Texture } }

  public constructor(source: TracedSource, buffers: TracedBuffers) {
    this.signature = source.signature
    this._ranges = source.ranges
    this._geometry = new THREE.BufferGeometry()
    this._geometry.setAttribute('position', new THREE.BufferAttribute(buffers.positions, 3))
    this._geometry.setAttribute('surface', new THREE.BufferAttribute(buffers.surface, 4, true))
    this._geometry.setIndex(new THREE.BufferAttribute(buffers.indices, 1))
    this.triangles = buffers.indices.length / 3
    this.bounds.min.fromArray(buffers.bounds, 0)
    this.bounds.max.fromArray(buffers.bounds, 3)
    this._packedTriangles = buffers.triangles
    this._nodes = createPackedTexture(buffers.nodes)
    this._triangles = createPackedTexture(buffers.triangles)
    this.uniforms = { islandNodes: { value: this._nodes }, islandTriangles: { value: this._triangles } }
  }

  public get settled(): boolean {
    return this._ranges.every(range => range.textured)
  }

  public refreshAlbedo(): void {
    const surface = this._geometry.getAttribute('surface')
    let changed = false
    for (const range of this._ranges) {
      if (range.textured) {
        continue
      }
      const { color, settled } = surfaceAlbedo(range.mesh)
      if (!settled) {
        continue
      }
      range.textured = true
      changed = true
      for (let n = range.start; n < range.start + range.count; ++n) {
        surface.setXYZ(n, THREE.MathUtils.clamp(color.r, 0, 1), THREE.MathUtils.clamp(color.g, 0, 1), THREE.MathUtils.clamp(color.b, 0, 1))
      }
    }
    if (changed) {
      packTriangles(this._geometry, this._packedTriangles)
      this._triangles.needsUpdate = true
    }
  }

  public dispose(): void {
    this._nodes.dispose()
    this._triangles.dispose()
    this._geometry.dispose()
  }
}
