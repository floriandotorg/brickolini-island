import * as THREE from 'three'

export type TerrainSplat = { width: number; height: number; bounds: THREE.Vector4; weights: Float32Array }
export type TerrainProximity = { width: number; height: number; data: Float32Array }

const TEXEL_SIZE = 0.1
const MARGIN = 4
const BLUR_RADIUS = 0.25
const PROXIMITY_FACTOR = 4
const PROXIMITY_RADIUS = 1.4
const BAKE_LAYER = 30

const gaussianKernel = (radius: number): Float32Array => {
  const reach = Math.max(1, Math.ceil(radius * 2.5))
  const kernel = new Float32Array(reach * 2 + 1)
  let total = 0
  for (let n = -reach; n <= reach; ++n) {
    kernel[n + reach] = Math.exp(-(n * n) / (2 * radius * radius))
    total += kernel[n + reach]
  }
  return kernel.map(value => value / total)
}

const blurPass = (source: Float32Array, target: Float32Array, width: number, height: number, channels: number, kernel: Float32Array, horizontal: boolean): void => {
  const reach = (kernel.length - 1) / 2
  const length = horizontal ? width : height
  for (let y = 0; y < height; ++y) {
    for (let x = 0; x < width; ++x) {
      const along = horizontal ? x : y
      const from = Math.max(0, along - reach)
      const to = Math.min(length - 1, along + reach)
      let norm = 0
      for (let k = from; k <= to; ++k) {
        norm += kernel[k - along + reach]
      }
      for (let c = 0; c < channels; ++c) {
        let sum = 0
        for (let k = from; k <= to; ++k) {
          const index = horizontal ? y * width + k : k * width + x
          sum += source[index * channels + c] * kernel[k - along + reach]
        }
        target[(y * width + x) * channels + c] = sum / norm
      }
    }
  }
}

export const blurChannels = (data: Float32Array, width: number, height: number, channels: number, radius: number): Float32Array => {
  const kernel = gaussianKernel(radius)
  const intermediate = new Float32Array(data.length)
  const result = new Float32Array(data.length)
  blurPass(data, intermediate, width, height, channels, kernel, true)
  blurPass(intermediate, result, width, height, channels, kernel, false)
  return result
}

export const downsampleChannels = (data: Float32Array, width: number, height: number, channels: number, factor: number): { width: number; height: number; data: Float32Array } => {
  const targetWidth = Math.ceil(width / factor)
  const targetHeight = Math.ceil(height / factor)
  const result = new Float32Array(targetWidth * targetHeight * channels)
  for (let y = 0; y < targetHeight; ++y) {
    for (let x = 0; x < targetWidth; ++x) {
      const toX = Math.min(width, (x + 1) * factor)
      const toY = Math.min(height, (y + 1) * factor)
      const count = (toX - x * factor) * (toY - y * factor)
      for (let c = 0; c < channels; ++c) {
        let sum = 0
        for (let sourceY = y * factor; sourceY < toY; ++sourceY) {
          for (let sourceX = x * factor; sourceX < toX; ++sourceX) {
            sum += data[(sourceY * width + sourceX) * channels + c]
          }
        }
        result[(y * targetWidth + x) * channels + c] = sum / count
      }
    }
  }
  return { width: targetWidth, height: targetHeight, data: result }
}

export const sampleSplat = (splat: TerrainSplat, x: number, z: number, layer: number): number => {
  const column = Math.floor(((x - splat.bounds.x) / splat.bounds.z) * splat.width)
  const row = Math.floor(((splat.bounds.y - z) / splat.bounds.w) * splat.height)
  if (column < 0 || row < 0 || column >= splat.width || row >= splat.height) {
    return 0
  }
  return splat.weights[(row * splat.width + column) * 4 + layer]
}

export const bakeTerrainSplat = (renderer: THREE.WebGLRenderer, layers: readonly (readonly THREE.Mesh[])[]): { splat: TerrainSplat; proximity: TerrainProximity } | null => {
  const scene = new THREE.Scene()
  const area = new THREE.Box3()
  const materials = layers.map(
    (_, n) =>
      new THREE.ShaderMaterial({
        uniforms: { channel: { value: new THREE.Vector4(n === 0 ? 1 : 0, n === 1 ? 1 : 0, n === 2 ? 1 : 0, n === 3 ? 1 : 0) } },
        vertexShader: 'void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec4 channel; void main() { gl_FragColor = channel; }',
        side: THREE.DoubleSide,
      }),
  )
  layers.forEach((meshes, n) => {
    for (const mesh of meshes) {
      mesh.updateWorldMatrix(true, false)
      const proxy = new THREE.Mesh(mesh.geometry, materials[n])
      proxy.matrixAutoUpdate = false
      proxy.matrix.copy(mesh.matrixWorld)
      proxy.layers.set(BAKE_LAYER)
      scene.add(proxy)
      mesh.geometry.computeBoundingBox()
      area.union(new THREE.Box3().copy(mesh.geometry.boundingBox ?? new THREE.Box3()).applyMatrix4(mesh.matrixWorld))
    }
  })
  if (area.isEmpty()) {
    for (const material of materials) {
      material.dispose()
    }
    return null
  }
  area.expandByVector(new THREE.Vector3(MARGIN, 0, MARGIN))
  const width = Math.ceil((area.max.x - area.min.x) / TEXEL_SIZE)
  const height = Math.ceil((area.max.z - area.min.z) / TEXEL_SIZE)
  const spanX = width * TEXEL_SIZE
  const spanZ = height * TEXEL_SIZE
  const camera = new THREE.OrthographicCamera(-spanX / 2, spanX / 2, spanZ / 2, -spanZ / 2, 0.1, area.max.y - area.min.y + 20)
  camera.position.set(area.min.x + spanX / 2, area.max.y + 10, area.min.z + spanZ / 2)
  camera.up.set(0, 0, -1)
  camera.lookAt(camera.position.x, area.min.y, camera.position.z)
  camera.updateMatrixWorld()
  camera.layers.set(BAKE_LAYER)
  const target = new THREE.WebGLRenderTarget(width, height)
  const pixels = new Uint8Array(width * height * 4)
  const previousTarget = renderer.getRenderTarget()
  const previousClear = renderer.getClearColor(new THREE.Color())
  const previousAlpha = renderer.getClearAlpha()
  try {
    renderer.setClearColor(0x000000, 0)
    renderer.setRenderTarget(target)
    renderer.clear()
    renderer.render(scene, camera)
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels)
  } finally {
    renderer.setClearColor(previousClear, previousAlpha)
    renderer.setRenderTarget(previousTarget)
    target.dispose()
    for (const material of materials) {
      material.dispose()
    }
  }
  const raw = new Float32Array(pixels.length)
  for (let n = 0; n < pixels.length; ++n) {
    raw[n] = pixels[n] / 255
  }
  const coarse = downsampleChannels(raw, width, height, 4, PROXIMITY_FACTOR)
  return {
    splat: { width, height, bounds: new THREE.Vector4(area.min.x, area.min.z + spanZ, spanX, spanZ), weights: blurChannels(raw, width, height, 4, BLUR_RADIUS / TEXEL_SIZE) },
    proximity: { ...coarse, data: blurChannels(coarse.data, coarse.width, coarse.height, 4, PROXIMITY_RADIUS / (TEXEL_SIZE * PROXIMITY_FACTOR)) },
  }
}

export const createWeightTexture = (weights: Float32Array, width: number, height: number): THREE.DataTexture => {
  const bytes = new Uint8Array(weights.length)
  for (let n = 0; n < bytes.length; ++n) {
    bytes[n] = Math.round(THREE.MathUtils.clamp(weights[n], 0, 1) * 255)
  }
  const texture = new THREE.DataTexture(bytes, width, height, THREE.RGBAFormat)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}
