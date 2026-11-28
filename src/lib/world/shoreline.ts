import * as THREE from 'three'
import { breathe } from '../time-slice.ts'
import { renderWhenLinked } from '../warm-up.ts'

const FAR = 1e20
const BAKE_LAYER = 31
const RESOLUTION = 1024
const MARGIN = 16
export const SHORE_MAX_DISTANCE = 12
const STEP_LINES = 64

const transformLine = (input: Float64Array, output: Float64Array, length: number, vertices: Int32Array, boundaries: Float64Array): void => {
  const intersection = (q: number, vertex: number) => (input[q] + q * q - (input[vertex] + vertex * vertex)) / (2 * q - 2 * vertex)
  let k = 0
  vertices[0] = 0
  boundaries[0] = -FAR
  boundaries[1] = FAR
  for (let n = 1; n < length; ++n) {
    let boundary = intersection(n, vertices[k])
    while (boundary <= boundaries[k]) {
      --k
      boundary = intersection(n, vertices[k])
    }
    ++k
    vertices[k] = n
    boundaries[k] = boundary
    boundaries[k + 1] = FAR
  }
  k = 0
  for (let n = 0; n < length; ++n) {
    while (boundaries[k + 1] < n) {
      ++k
    }
    output[n] = (n - vertices[k]) ** 2 + input[vertices[k]]
  }
}

const shoreDistanceSteps = (land: Uint8Array, width: number, height: number, texelSize: number, maxDistance: number): { steps: (() => void)[]; result: () => Float32Array } => {
  const squared = new Float64Array(width * height)
  for (let n = 0; n < width * height; ++n) {
    squared[n] = land[n] ? 0 : FAR
  }
  const size = Math.max(width, height)
  const input = new Float64Array(size)
  const output = new Float64Array(size)
  const vertices = new Int32Array(size)
  const boundaries = new Float64Array(size + 1)
  const steps: (() => void)[] = []
  for (let first = 0; first < width; first += STEP_LINES) {
    steps.push(() => {
      for (let n = first; n < Math.min(width, first + STEP_LINES); ++n) {
        for (let m = 0; m < height; ++m) {
          input[m] = squared[m * width + n]
        }
        transformLine(input, output, height, vertices, boundaries)
        for (let m = 0; m < height; ++m) {
          squared[m * width + n] = output[m]
        }
      }
    })
  }
  for (let first = 0; first < height; first += STEP_LINES) {
    steps.push(() => {
      for (let n = first; n < Math.min(height, first + STEP_LINES); ++n) {
        input.set(squared.subarray(n * width, (n + 1) * width))
        transformLine(input, output, width, vertices, boundaries)
        squared.set(output.subarray(0, width), n * width)
      }
    })
  }
  const distances = new Float32Array(width * height)
  for (let first = 0; first < width * height; first += STEP_TEXELS) {
    steps.push(() => {
      for (let n = first; n < Math.min(width * height, first + STEP_TEXELS); ++n) {
        distances[n] = Math.min(Math.sqrt(squared[n]) * texelSize, maxDistance)
      }
    })
  }
  return { steps, result: () => distances }
}

export const computeShoreDistances = (land: Uint8Array, width: number, height: number, texelSize: number, maxDistance: number): Float32Array => {
  const { steps, result } = shoreDistanceSteps(land, width, height, texelSize, maxDistance)
  for (const step of steps) {
    step()
  }
  return result()
}

const computeShoreDistancesSliced = async (land: Uint8Array, width: number, height: number, texelSize: number, maxDistance: number): Promise<Float32Array> => {
  const { steps, result } = shoreDistanceSteps(land, width, height, texelSize, maxDistance)
  for (const step of steps) {
    await breathe()
    step()
  }
  await breathe()
  return result()
}

export const createOpenSeaTexture = (): THREE.DataTexture => {
  const texture = new THREE.DataTexture(new Uint16Array([THREE.DataUtils.toHalfFloat(SHORE_MAX_DISTANCE)]), 1, 1, THREE.RedFormat, THREE.HalfFloatType)
  texture.needsUpdate = true
  return texture
}

export type Shoreline = { texture: THREE.DataTexture; bounds: THREE.Vector4 }

const STEP_TEXELS = 32768
const bakedShores = new Map<string, { halves: Uint16Array; columns: number; rows: number; bounds: THREE.Vector4 }>()

const shoreTexture = (halves: Uint16Array, columns: number, rows: number): THREE.DataTexture => {
  const texture = new THREE.DataTexture(halves, columns, rows, THREE.RedFormat, THREE.HalfFloatType)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

export const bakeShoreline = async (renderer: THREE.WebGLRenderer, scene: THREE.Scene, level: number, ground: readonly THREE.Object3D[]): Promise<Shoreline | null> => {
  const area = new THREE.Box3()
  const meshes: THREE.Mesh[] = []
  for (const object of ground) {
    object.traverse(child => {
      if (child instanceof THREE.Mesh && !(child.material instanceof THREE.ShaderMaterial)) {
        child.geometry.computeBoundingBox()
        area.union(new THREE.Box3().copy(child.geometry.boundingBox ?? new THREE.Box3()).applyMatrix4(child.matrixWorld))
        child.layers.enable(BAKE_LAYER)
        meshes.push(child)
      }
    })
  }
  if (area.isEmpty()) {
    for (const mesh of meshes) {
      mesh.layers.disable(BAKE_LAYER)
    }
    return null
  }
  area.expandByVector(new THREE.Vector3(MARGIN, 0, MARGIN))
  const bakeKey = [level, ...area.min.toArray(), ...area.max.toArray(), ...meshes.map(mesh => mesh.geometry.uuid)].join(':')
  const baked = bakedShores.get(bakeKey)
  if (baked != null) {
    for (const mesh of meshes) {
      mesh.layers.disable(BAKE_LAYER)
    }
    return { texture: shoreTexture(baked.halves, baked.columns, baked.rows), bounds: baked.bounds.clone() }
  }
  const width = area.max.x - area.min.x
  const depth = area.max.z - area.min.z
  const texelSize = Math.max(width, depth) / RESOLUTION
  const columns = Math.ceil(width / texelSize)
  const rows = Math.ceil(depth / texelSize)
  const top = Math.max(area.max.y, level) + 10
  const camera = new THREE.OrthographicCamera(-width / 2, width / 2, depth / 2, -depth / 2, 0.1, top - level + 10)
  camera.position.set((area.min.x + area.max.x) / 2, top, (area.min.z + area.max.z) / 2)
  camera.up.set(0, 0, -1)
  camera.lookAt(camera.position.x, level, camera.position.z)
  camera.updateMatrixWorld()
  camera.layers.set(BAKE_LAYER)
  const material = new THREE.ShaderMaterial({
    uniforms: { level: { value: level } },
    vertexShader: 'varying float height; void main() { vec4 world = modelMatrix * vec4(position, 1.0); height = world.y; gl_Position = projectionMatrix * viewMatrix * world; }',
    fragmentShader: 'uniform float level; varying float height; void main() { if (height < level + 0.01) { discard; } gl_FragColor = vec4(1.0); }',
    side: THREE.DoubleSide,
  })
  const target = new THREE.WebGLRenderTarget(columns, rows)
  const pixels = new Uint8Array(columns * rows * 4)
  const draw = (): void => {
    const previousTarget = renderer.getRenderTarget()
    const previousClear = renderer.getClearColor(new THREE.Color())
    const previousAlpha = renderer.getClearAlpha()
    const previousOverride = scene.overrideMaterial
    const previousBackground = scene.background
    try {
      scene.overrideMaterial = material
      scene.background = null
      renderer.setClearColor(0x000000, 0)
      renderer.setRenderTarget(target)
      renderer.clear()
      renderer.render(scene, camera)
    } finally {
      scene.overrideMaterial = previousOverride
      scene.background = previousBackground
      renderer.setClearColor(previousClear, previousAlpha)
      renderer.setRenderTarget(previousTarget)
    }
  }
  try {
    await renderWhenLinked(renderer, draw)
    await renderer.readRenderTargetPixelsAsync(target, 0, 0, columns, rows, pixels)
  } finally {
    for (const mesh of meshes) {
      mesh.layers.disable(BAKE_LAYER)
    }
    target.dispose()
    material.dispose()
  }
  const land = new Uint8Array(columns * rows)
  for (let first = 0; first < land.length; first += STEP_TEXELS) {
    await breathe()
    for (let n = first; n < Math.min(land.length, first + STEP_TEXELS); ++n) {
      land[n] = pixels[n * 4] > 127 ? 1 : 0
    }
  }
  const distances = await computeShoreDistancesSliced(land, columns, rows, texelSize, SHORE_MAX_DISTANCE)
  const halves = new Uint16Array(distances.length)
  for (let first = 0; first < distances.length; first += STEP_TEXELS) {
    await breathe()
    for (let n = first; n < Math.min(distances.length, first + STEP_TEXELS); ++n) {
      halves[n] = THREE.DataUtils.toHalfFloat(distances[n])
    }
  }
  const bounds = new THREE.Vector4(area.min.x, area.max.z, width, depth)
  bakedShores.set(bakeKey, { halves, columns, rows, bounds })
  return { texture: shoreTexture(halves, columns, rows), bounds: bounds.clone() }
}
