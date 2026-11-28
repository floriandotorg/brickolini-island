import * as THREE from 'three'
import { renderWhenLinked, sliceBreak } from '../warm-up.ts'

const generators = new WeakMap<THREE.WebGLRenderer, THREE.PMREMGenerator>()

export const getEnvironmentGenerator = (renderer: THREE.WebGLRenderer): THREE.PMREMGenerator => {
  let generator = generators.get(renderer)
  if (generator == null) {
    generator = new THREE.PMREMGenerator(renderer)
    generators.set(renderer, generator)
  }
  return generator
}

export interface CubePass {
  target: THREE.WebGLCubeRenderTarget
  level: number
  material: THREE.ShaderMaterial
  values: [string, unknown][]
}

export interface Recording {
  filtered: THREE.WebGLRenderTarget
  passes: CubePass[]
  box: THREE.Mesh
  camera: THREE.CubeCamera
}

interface Stepper {
  generator: THREE.PMREMGenerator
  queue: Promise<unknown>
}

const FACES = 6
const STEPPED_FACE_SIZE = 128
const TILED_FACE_SIZE = 512
const TILES = 2
const SCENE_SIZE = 256

const steppers = new WeakMap<THREE.WebGLRenderer, Map<number, Stepper>>()

const stepperOf = (renderer: THREE.WebGLRenderer, size: number): Stepper => {
  const sizes = steppers.get(renderer) ?? new Map<number, Stepper>()
  steppers.set(renderer, sizes)
  const stepper = sizes.get(size) ?? { generator: new THREE.PMREMGenerator(renderer), queue: Promise.resolve() }
  sizes.set(size, stepper)
  return stepper
}

const inTurn = <T>(stepper: Stepper, work: () => Promise<T>): Promise<T> => {
  const result = stepper.queue.then(work)
  stepper.queue = result.catch(() => {})
  return result
}

let warned = false

const unsupported = (missing: string): null => {
  if (!warned) {
    warned = true
    console.warn(`PMREMGenerator.${missing} is missing in this three.js version; environments are filtered in one frame`)
  }
  return null
}

export const recordFilter = (generator: THREE.PMREMGenerator, filter: () => THREE.WebGLRenderTarget): Recording | null => {
  if (typeof Reflect.get(generator, '_renderCube') !== 'function') {
    return unsupported('_renderCube')
  }
  const passes: CubePass[] = []
  let complete = true
  Reflect.set(generator, '_renderCube', (target: unknown, level: unknown, material: unknown) => {
    if (target instanceof THREE.WebGLCubeRenderTarget && typeof level === 'number' && material instanceof THREE.ShaderMaterial) {
      passes.push({ target, level, material, values: Object.entries(material.uniforms).map(([name, uniform]) => [name, uniform.value]) })
    } else {
      complete = false
    }
  })
  let filtered: THREE.WebGLRenderTarget
  try {
    filtered = filter()
  } finally {
    Reflect.deleteProperty(generator, '_renderCube')
  }
  const box: unknown = Reflect.get(generator, '_boxMesh')
  const camera: unknown = Reflect.get(generator, '_cubeCamera')
  if (!complete || passes.length === 0 || !(box instanceof THREE.Mesh) || !(camera instanceof THREE.CubeCamera)) {
    filtered.dispose()
    return unsupported(!(box instanceof THREE.Mesh) ? '_boxMesh' : !(camera instanceof THREE.CubeCamera) ? '_cubeCamera' : '_renderCube(target, level, material)')
  }
  return { filtered, passes, box, camera }
}

const isFiltering = (pass: CubePass): boolean => pass.values.some(([name, value]) => name === 'roughness' && typeof value === 'number' && value > 0)

const tilesOf = (pass: CubePass): number => (isFiltering(pass) && pass.target.width >> pass.level >= TILED_FACE_SIZE ? TILES : 1)

const faceView = (camera: THREE.CubeCamera, face: number): THREE.Camera => {
  const view = camera.children[face]
  if (!(view instanceof THREE.Camera)) {
    throw new Error('Cube camera face is missing')
  }
  return view
}

const alignCamera = (renderer: THREE.WebGLRenderer, camera: THREE.CubeCamera): void => {
  if (camera.coordinateSystem !== renderer.coordinateSystem) {
    camera.coordinateSystem = renderer.coordinateSystem
    camera.updateCoordinateSystem()
  }
  camera.updateMatrixWorld()
}

const intoFace = (renderer: THREE.WebGLRenderer, target: THREE.WebGLCubeRenderTarget, face: number, level: number, clear: boolean, draw: () => void): void => {
  const previous = renderer.getRenderTarget()
  const activeFace = renderer.getActiveCubeFace()
  const activeLevel = renderer.getActiveMipmapLevel()
  const xr = renderer.xr.enabled
  const autoClear = renderer.autoClear
  renderer.xr.enabled = false
  renderer.autoClear = clear
  try {
    renderer.setRenderTarget(target, face, level)
    draw()
  } finally {
    renderer.xr.enabled = xr
    renderer.autoClear = autoClear
    renderer.setRenderTarget(previous, activeFace, activeLevel)
  }
}

const renderTile = (renderer: THREE.WebGLRenderer, recording: Recording, pass: CubePass, face: number, tile: number): void => {
  const size = pass.target.width >> pass.level
  const tiles = tilesOf(pass)
  const step = size / tiles
  const mipmaps = pass.target.texture.mipmapsAutoUpdate
  for (const [name, value] of pass.values) {
    pass.material.uniforms[name].value = value
  }
  recording.box.material = pass.material
  pass.target.viewport.set(0, 0, size, size)
  pass.target.scissor.set((tile % tiles) * step, Math.floor(tile / tiles) * step, step, step)
  pass.target.scissorTest = tiles > 1
  pass.target.texture.mipmapsAutoUpdate = mipmaps && face === FACES - 1 && tile === tiles * tiles - 1
  try {
    intoFace(renderer, pass.target, face, pass.level, false, () => renderer.render(recording.box, faceView(recording.camera, face)))
  } finally {
    pass.target.viewport.set(0, 0, pass.target.width, pass.target.height)
    pass.target.scissor.set(0, 0, pass.target.width, pass.target.height)
    pass.target.scissorTest = false
    pass.target.texture.mipmapsAutoUpdate = mipmaps
  }
}

const replay = async (renderer: THREE.WebGLRenderer, recording: Recording, wanted: () => boolean): Promise<THREE.WebGLRenderTarget | null> => {
  alignCamera(renderer, recording.camera)
  for (const pass of recording.passes) {
    const tiles = tilesOf(pass) ** 2
    const stepped = pass.target.width >> pass.level >= STEPPED_FACE_SIZE
    for (let face = 0; face < FACES; ++face) {
      for (let tile = 0; tile < tiles; ++tile) {
        await renderWhenLinked(renderer, () => renderTile(renderer, recording, pass, face, tile), wanted)
        if (stepped) {
          await sliceBreak(renderer)
        }
        if (!wanted()) {
          recording.filtered.dispose()
          return null
        }
      }
    }
    if (!stepped) {
      await sliceBreak(renderer)
    }
  }
  return recording.filtered
}

export const prefilterInSteps = (renderer: THREE.WebGLRenderer, cubemap: THREE.CubeTexture, wanted: () => boolean = () => true): Promise<THREE.WebGLRenderTarget | null> => {
  const image: unknown = cubemap.image
  const stepper = stepperOf(renderer, cubemap.isRenderTargetTexture && typeof image === 'object' && image != null && 'width' in image && typeof image.width === 'number' ? image.width : 0)
  return inTurn(stepper, async () => {
    const recording = recordFilter(stepper.generator, () => stepper.generator.fromCubemap(cubemap))
    return recording == null ? getEnvironmentGenerator(renderer).fromCubemap(cubemap) : replay(renderer, recording, wanted)
  })
}

export interface SceneCapture {
  position: THREE.Vector3
  blur: number
  near: number
  far: number
}

const empty = new THREE.Scene()
const clearColor = new THREE.Color()

const renderSceneFace = (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.CubeCamera, face: number, mipmaps: boolean): void => {
  const target = camera.renderTarget
  const background = scene.background
  const shadows = renderer.shadowMap.autoUpdate
  const autoClearColor = renderer.autoClearColor
  const autoClearDepth = renderer.autoClearDepth
  const autoClearStencil = renderer.autoClearStencil
  const autoUpdate = target.texture.mipmapsAutoUpdate
  renderer.shadowMap.autoUpdate = shadows && face === 0
  renderer.autoClearColor = true
  renderer.autoClearDepth = true
  renderer.autoClearStencil = true
  scene.background = background ?? renderer.getClearColor(clearColor)
  target.texture.mipmapsAutoUpdate = mipmaps && face === FACES - 1
  try {
    intoFace(renderer, target, face, 0, true, () => renderer.render(scene, faceView(camera, face)))
  } finally {
    renderer.shadowMap.autoUpdate = shadows
    renderer.autoClearColor = autoClearColor
    renderer.autoClearDepth = autoClearDepth
    renderer.autoClearStencil = autoClearStencil
    scene.background = background
    target.texture.mipmapsAutoUpdate = autoUpdate
  }
}

export const environmentInSteps = (renderer: THREE.WebGLRenderer, scene: THREE.Scene, capture: SceneCapture, wanted: () => boolean = () => true): Promise<THREE.WebGLRenderTarget | null> => {
  const stepper = stepperOf(renderer, SCENE_SIZE)
  return inTurn(stepper, async () => {
    const whole = (): THREE.WebGLRenderTarget => getEnvironmentGenerator(renderer).fromScene(scene, capture.blur, capture.near, capture.far, { size: SCENE_SIZE, position: capture.position })
    const recording = recordFilter(stepper.generator, () => stepper.generator.fromScene(empty, capture.blur, capture.near, capture.far, { size: SCENE_SIZE, position: capture.position }))
    const source: unknown = Reflect.get(stepper.generator, '_sourceTarget')
    if (recording == null || !(source instanceof THREE.WebGLCubeRenderTarget)) {
      recording?.filtered.dispose()
      unsupported('_sourceTarget')
      return whole()
    }
    const camera = new THREE.CubeCamera(capture.near, capture.far, source)
    camera.position.copy(capture.position)
    alignCamera(renderer, camera)
    for (let face = 0; face < FACES; ++face) {
      await renderWhenLinked(renderer, () => renderSceneFace(renderer, scene, camera, face, capture.blur <= 0), wanted)
      await sliceBreak(renderer)
      if (!wanted()) {
        recording.filtered.dispose()
        return null
      }
    }
    return replay(renderer, recording, wanted)
  })
}

export const reserveEnvironment = (renderer: THREE.WebGLRenderer, size: number): THREE.WebGLRenderTarget => {
  const generator = new THREE.PMREMGenerator(renderer)
  const setSize: unknown = Reflect.get(generator, '_setSize')
  const allocate: unknown = Reflect.get(generator, '_allocateTarget')
  if (typeof setSize === 'function' && typeof allocate === 'function') {
    setSize.call(generator, size)
    const reserved: unknown = allocate.call(generator)
    if (reserved instanceof THREE.WebGLRenderTarget) {
      renderer.initRenderTarget(reserved)
      return reserved
    }
  }
  unsupported(typeof setSize === 'function' ? '_allocateTarget' : '_setSize')
  const environment = generator.fromScene(empty, 0, 0.1, 1, { size })
  generator.dispose()
  return environment
}
