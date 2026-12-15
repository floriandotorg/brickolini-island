import * as THREE from 'three'
import { awaitedPrograms, programSkips, withoutLinkWaits } from './effect/deferred-programs.ts'
import { afterFrame, framesLive, sliceDue } from './time-slice.ts'

const FRAME_BUDGET = 4

const warmed = new WeakSet<object>()

const isLinked = (program: object): boolean => !('isReady' in program) || typeof program.isReady !== 'function' || program.isReady() === true

const THROTTLED_BUDGET = 48
const THROTTLED_WAIT = 100

let budget = FRAME_BUDGET

export const nextFrame = async (): Promise<void> => {
  const waiting = performance.now()
  await new Promise<void>(resolve => {
    const timer = setTimeout(() => resolve(), THROTTLED_WAIT * 2)
    requestAnimationFrame(() => {
      clearTimeout(timer)
      resolve()
    })
  })
  budget = performance.now() - waiting > THROTTLED_WAIT ? THROTTLED_BUDGET : FRAME_BUDGET
}

const LINK_POLL = 10

export const programsLinked = async (renderer: THREE.WebGLRenderer): Promise<void> => {
  markGpuWork(renderer)
  if (!renderer.extensions.has('KHR_parallel_shader_compile')) {
    await new Promise(resolve => setTimeout(resolve, LINK_POLL))
    return
  }
  while (!(renderer.info.programs ?? []).every(isLinked)) {
    await new Promise(resolve => setTimeout(resolve, LINK_POLL))
  }
}

const warmSlice = (renderer: THREE.WebGLRenderer, milliseconds: number): void => {
  const start = performance.now()
  for (const program of renderer.info.programs ?? []) {
    if (warmed.has(program) || !isLinked(program)) {
      continue
    }
    warmed.add(program)
    program.getUniforms()
    program.getAttributes()
    if (performance.now() - start > milliseconds) {
      return
    }
  }
}

const STALE_FRAME = 50
const URGENT_WINDOW = 100
const BUSY_FRAMES = 3

let urgentUntil = 0
let busyFrames = 0

let frameFence: WebGLSync | null = null
let lastFrameWarm = 0

export const warmProgramsBeforeFrame = (renderer: THREE.WebGLRenderer): void => {
  const gl = renderer.getContext()
  if (!(gl instanceof WebGL2RenderingContext)) {
    return
  }
  const idle = (renderer.info.programs ?? []).every(isLinked) && (frameFence == null || gl.clientWaitSync(frameFence, 0, 0) !== gl.TIMEOUT_EXPIRED)
  busyFrames = idle || performance.now() >= urgentUntil ? 0 : busyFrames + 1
  if (idle) {
    lastFrameWarm = performance.now()
    warmSlice(renderer, FRAME_BUDGET)
  } else if (busyFrames > BUSY_FRAMES) {
    const start = performance.now()
    for (const program of awaitedPrograms()) {
      if (!warmed.has(program) && isLinked(program) && performance.now() - start < FRAME_BUDGET) {
        warmed.add(program)
        program.getUniforms()
        program.getAttributes()
      }
    }
  }
}

export const markGpuWork = (renderer: THREE.WebGLRenderer): void => {
  const gl = renderer.getContext()
  if (!(gl instanceof WebGL2RenderingContext)) {
    return
  }
  if (frameFence != null) {
    gl.deleteSync(frameFence)
  }
  frameFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
}

export const markFrameEnd = markGpuWork

const linkedProgramsWarm = (renderer: THREE.WebGLRenderer): boolean => (renderer.info.programs ?? []).every(program => warmed.has(program) || !isLinked(program))

export const warmPrograms = async (renderer: THREE.WebGLRenderer): Promise<void> => {
  while (!linkedProgramsWarm(renderer)) {
    await nextFrame()
    if (performance.now() - lastFrameWarm > STALE_FRAME) {
      await gpuSettled(renderer)
      warmSlice(renderer, budget)
    }
  }
}

const BACKGROUND_UPLOADS = 8
const BACKGROUND_PIXELS = 1_000_000
const URGENT_UPLOADS = 16
const URGENT_PIXELS = 2_000_000

const texturePixels = (texture: THREE.Texture): number => {
  const image: unknown = texture.image
  return typeof image === 'object' && image != null && 'width' in image && 'height' in image && typeof image.width === 'number' && typeof image.height === 'number' ? image.width * image.height : 0
}

const decoded = async (texture: THREE.Texture): Promise<void> => {
  const image: unknown = texture.image
  if (typeof HTMLImageElement !== 'undefined' && image instanceof HTMLImageElement) {
    await image.decode().catch(() => {})
  }
}

const scannedMaterials = new WeakMap<object, number>()

const versionOf = (material: object): number => ('version' in material && typeof material.version === 'number' ? material.version : 0)

export const warmTextures = async (renderer: THREE.WebGLRenderer, scene: THREE.Object3D): Promise<void> => {
  const materials = new Set<object>()
  scene.traverse(object => {
    if (!('material' in object)) {
      return
    }
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material != null && typeof material === 'object' && scannedMaterials.get(material) !== versionOf(material)) {
        materials.add(material)
      }
    }
  })
  const textures = new Set<THREE.Texture>()
  const scans: { material: object; version: number; textures: THREE.Texture[] }[] = []
  for (const material of materials) {
    if (sliceDue()) {
      await afterFrame()
    }
    const found: THREE.Texture[] = []
    for (const value of Object.values(material)) {
      if (value instanceof THREE.Texture) {
        textures.add(value)
        found.push(value)
      }
    }
    if (material instanceof THREE.ShaderMaterial) {
      for (const uniform of Object.values(material.uniforms)) {
        const value: unknown = uniform?.value
        if (value instanceof THREE.Texture) {
          textures.add(value)
          found.push(value)
        }
      }
    }
    scans.push({ material, version: versionOf(material), textures: found })
  }
  const pending = [...textures].filter(texture => !warmed.has(texture) && texture.image != null && !texture.isRenderTargetTexture && !(texture instanceof THREE.VideoTexture))
  await Promise.all(pending.map(decoded))
  if (pending.length > 0 && sliceDue()) {
    await afterFrame()
  }
  let sliceStart = performance.now()
  let uploads = 0
  let pixels = 0
  for (const texture of pending) {
    if (warmed.has(texture)) {
      continue
    }
    if (uploads > 0 && (performance.now() - sliceStart > budget || sliceDue() || uploads >= (inBackground() ? BACKGROUND_UPLOADS : URGENT_UPLOADS) || pixels + texturePixels(texture) > (inBackground() ? BACKGROUND_PIXELS : URGENT_PIXELS))) {
      await frameBreak(renderer)
      sliceStart = performance.now()
      uploads = 0
      pixels = 0
      if (warmed.has(texture)) {
        continue
      }
    }
    warmed.add(texture)
    renderer.initTexture(texture)
    pixels += texturePixels(texture)
    ++uploads
  }
  for (const { material, version, textures: found } of scans) {
    if (found.every(texture => warmed.has(texture) || texture.isRenderTargetTexture || texture instanceof THREE.VideoTexture)) {
      scannedMaterials.set(material, version)
    }
  }
}

const SETTLE_POLL = 4
const SETTLE_TIMEOUT = 2000

const settlePause = (): Promise<void> => (framesLive() ? afterFrame() : new Promise(resolve => setTimeout(resolve, SETTLE_POLL)))

export const gpuSettled = async (renderer: THREE.WebGLRenderer): Promise<void> => {
  const gl = renderer.getContext()
  if (!(gl instanceof WebGL2RenderingContext)) {
    return
  }
  markGpuWork(renderer)
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  if (sync == null) {
    return
  }
  gl.flush()
  const deadline = performance.now() + SETTLE_TIMEOUT
  try {
    do {
      await settlePause()
    } while (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() < deadline)
  } finally {
    gl.deleteSync(sync)
  }
}

export const frameBreak = async (renderer: THREE.WebGLRenderer): Promise<void> => {
  markGpuWork(renderer)
  do {
    await nextFrame()
  } while (performance.now() < urgentUntil && inBackground())
  await gpuSettled(renderer)
}

const RENDER_ATTEMPTS = 3

export const renderWhenLinked = async (renderer: THREE.WebGLRenderer, render: () => void, stillWanted: () => boolean = () => true): Promise<void> => {
  for (let n = 0; n < RENDER_ATTEMPTS; ++n) {
    const skips = programSkips()
    withoutLinkWaits(render)
    if (programSkips() === skips) {
      return
    }
    await programsLinked(renderer)
    await warmPrograms(renderer)
    await gpuSettled(renderer)
    if (!stillWanted()) {
      return
    }
  }
  render()
}

let pumping = false

const everyProgramWarm = (renderer: THREE.WebGLRenderer): boolean => (renderer.info.programs ?? []).every(program => warmed.has(program))

export const pumpPrograms = (renderer: THREE.WebGLRenderer): void => {
  urgentUntil = performance.now() + URGENT_WINDOW
  if (pumping) {
    return
  }
  pumping = true
  void (async () => {
    try {
      const deadline = performance.now() + SETTLE_TIMEOUT * 4
      while (!everyProgramWarm(renderer) && performance.now() < deadline) {
        await warmPrograms(renderer)
        await new Promise(resolve => setTimeout(resolve, LINK_POLL))
      }
    } finally {
      pumping = false
    }
  })()
}

let quiet = 0
let urgentLoads = 0

export const quietly = async <T>(work: () => Promise<T>): Promise<T> => {
  ++quiet
  try {
    return await work()
  } finally {
    --quiet
  }
}

export const urgently = async <T>(work: () => Promise<T>): Promise<T> => {
  ++urgentLoads
  try {
    return await work()
  } finally {
    --urgentLoads
  }
}

export const inBackground = (): boolean => quiet > 0 && urgentLoads === 0

export const sliceBreak = async (renderer: THREE.WebGLRenderer): Promise<void> => {
  if (inBackground()) {
    await frameBreak(renderer)
  } else {
    await afterFrame()
  }
}

const SLICE_BYTES = 3_000_000
const SLICE_MATERIALS = 4
const sliceCamera = new THREE.PerspectiveCamera()
let sliceTarget: THREE.WebGLRenderTarget | null = null

const geometryBytes = (geometry: THREE.BufferGeometry): number => Object.values(geometry.attributes).reduce((sum, attribute) => sum + attribute.array.byteLength, geometry.index?.array.byteLength ?? 0)

const materialsOf = (mesh: THREE.Mesh): THREE.Material[] => (Array.isArray(mesh.material) ? mesh.material : [mesh.material])

export const warmInSlices = async (renderer: THREE.WebGLRenderer, scene: THREE.Scene, stillWanted: () => boolean = () => true): Promise<void> => {
  await warmTextures(renderer, scene)
  const drawables: THREE.Object3D[] = []
  scene.traverseVisible(object => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points || object instanceof THREE.Sprite) {
      drawables.push(object)
    }
  })
  const pending = drawables.filter((object): object is THREE.Mesh => object instanceof THREE.Mesh && !(object instanceof THREE.SkinnedMesh) && object.geometry instanceof THREE.BufferGeometry)
  sliceTarget ??= new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
  let next = 0
  while (next < pending.length && stillWanted()) {
    const slice = new Set<THREE.Object3D>()
    let bytes = 0
    let fresh = 0
    while (next < pending.length && (slice.size === 0 || (bytes < SLICE_BYTES && fresh < SLICE_MATERIALS))) {
      const mesh = pending[next++]
      const materials = materialsOf(mesh).filter(material => !warmed.has(material))
      if (warmed.has(mesh.geometry) && materials.length === 0) {
        continue
      }
      bytes += warmed.has(mesh.geometry) ? 0 : geometryBytes(mesh.geometry)
      fresh += materials.length
      warmed.add(mesh.geometry)
      for (const material of materials) {
        warmed.add(material)
      }
      slice.add(mesh)
    }
    const masks = drawables.map(object => object.layers.mask)
    const culled = [...slice].map(object => object.frustumCulled)
    const target = renderer.getRenderTarget()
    const shadows = renderer.shadowMap.autoUpdate
    const background = scene.background
    try {
      for (const object of drawables) {
        if (slice.has(object)) {
          object.frustumCulled = false
        } else {
          object.layers.mask = 0
        }
      }
      renderer.shadowMap.autoUpdate = false
      scene.background = null
      renderer.setRenderTarget(sliceTarget)
      withoutLinkWaits(() => renderer.render(scene, sliceCamera))
    } finally {
      renderer.setRenderTarget(target)
      renderer.shadowMap.autoUpdate = shadows
      scene.background = background
      drawables.forEach((object, n) => {
        object.layers.mask = masks[n]
      })
      ;[...slice].forEach((object, n) => {
        object.frustumCulled = culled[n]
      })
    }
    await sliceBreak(renderer)
  }
  await programsLinked(renderer)
  await warmPrograms(renderer)
}
