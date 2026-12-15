import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { type LetterboxAnchor, letterboxBounds, RESOLUTION_RATIO } from '../engine'
import { getSettings } from '../settings.ts'
import { timeSlicer } from '../time-slice.ts'
import { frameBreak, inBackground, markFrameEnd, programsLinked, pumpPrograms, warmPrograms, warmProgramsBeforeFrame, warmTextures } from '../warm-up.ts'
import { CascadedShadows } from '../world/cascaded-shadows.ts'
import { warmSurfaceAlbedo } from '../world/gi/traced-scene.ts'
import { IrradianceGrid } from '../world/irradiance-grid.ts'
import { isShadowCaster, updateFocusedShadow } from '../world/lighting.ts'
import { ReflectionProbes } from '../world/reflection-probes.ts'
import { ignoreRoomLamps } from '../world/room-lamps.ts'
import { Bloom, BloomEffect } from './bloom.ts'
import { deferProgramUse, programSkips, resetSkippedPrograms, skippedPrograms, skippingUnusedPrograms, waitingForPrograms, withoutLinkWaits } from './deferred-programs.ts'
import { DepthOfField } from './depth-of-field.ts'
import type { Effect } from './effect.ts'
import { MotionBlur } from './motion-blur.ts'
import { RenderBatches, warmMaterialSignatures } from './render-batches.ts'
import effectFrag from './shader/effect.glsl'
import { compileFragmentShader } from './shader-pipeline.ts'
import { TemporalAntiAliasing } from './temporal-anti-aliasing.ts'
import { WaterDepth } from './water-depth.ts'
import { WorldShadingEffect, type WorldShadingOptions } from './world-shading.ts'

export { Effect } from './effect.ts'

const COMPILE_SLICE_SIZE = 48
const COMPILE_SLICE_BUDGET = 6
const COMPILE_BACKGROUND_CHUNK = 8
const COMPILE_BACKGROUND_PROGRAMS = 1
const POP_IN_PROGRAMS = 12
const SETTLE_FRAMES = 3
const MAX_HELD_FRAMES = 60
const WARM_SLICE_SIZE = 96
const WARM_SLICE_LIMIT = 1024
const WARM_SLICES = 16
const WARM_FRESH_MATERIALS = 4
const WARM_SLOW_BREAK = 40
const WARM_SLOW_SLICE = 16
const WARM_FULL_RENDERS = 6

const isDrawable = (object: THREE.Object3D): boolean => object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line || object instanceof THREE.Sprite

class CompileSlice extends THREE.Object3D {
  public drawables: THREE.Object3D[] = []

  public override traverse(callback: (object: THREE.Object3D) => void): void {
    for (const drawable of this.drawables) {
      callback(drawable)
    }
  }

  public override traverseVisible(): void {}
}

type VideoSurface = THREE.MeshBasicMaterial | THREE.MeshLambertMaterial | THREE.MeshStandardMaterial

const videoSurface = (material: unknown): VideoSurface | null =>
  (material instanceof THREE.MeshBasicMaterial || material instanceof THREE.MeshLambertMaterial || material instanceof THREE.MeshStandardMaterial) && material.userData.playsVideo === true && material.map != null && !(material.map instanceof THREE.VideoTexture) ? material : null

const materialsOf = (object: THREE.Object3D): THREE.Material[] => {
  if (!('material' in object)) {
    return []
  }
  const materials: unknown[] = Array.isArray(object.material) ? object.material : [object.material]
  return materials.filter(material => material instanceof THREE.Material)
}

const revealHidden = (object: THREE.Object3D, concealed: boolean, changed: { object: THREE.Object3D; visible: boolean }[]): void => {
  const hidden = concealed || !object.visible
  if (object instanceof THREE.Light) {
    if (hidden && object.visible) {
      changed.push({ object, visible: true })
      object.visible = false
    }
  } else if (!object.visible) {
    changed.push({ object, visible: false })
    object.visible = true
  }
  for (const child of object.children) {
    revealHidden(child, hidden, changed)
  }
}

const collectDrawables = (scene: THREE.Scene): THREE.Object3D[] => {
  const drawables: THREE.Object3D[] = []
  scene.traverse(object => {
    if (isDrawable(object)) {
      drawables.push(object)
    }
  })
  return drawables
}

export abstract class Render {
  private _effects: Effect[] = []
  private _effectsRevision = 0

  public material = new THREE.ShaderMaterial()

  public abstract get scene(): THREE.Scene
  public abstract get camera(): THREE.Camera
  public abstract get texture(): THREE.Texture

  public get empty(): boolean {
    return false
  }

  public abstract resize(width: number, height: number): void
  public abstract render(renderer: THREE.WebGLRenderer): void

  public addEffect(effect: Effect): void {
    this._effects.push(effect)
    ++this._effectsRevision
  }

  protected setEffects(effects: Effect[]): void {
    this._effects = effects
    ++this._effectsRevision
  }

  public get effects(): readonly Effect[] {
    return this._effects
  }

  public get effectsRevision(): number {
    return this._effectsRevision
  }

  public get shader(): string {
    return compileFragmentShader(effectFrag, this._effects)
  }

  public bindEffects(): void {
    for (const effect of this._effects) {
      effect.material = this.material
      Object.assign(this.material.uniforms, effect.uniforms)
    }
  }

  public dispose(): void {
    this.material.dispose()
  }
}

export class Render3D extends Render {
  public scene = new THREE.Scene()
  public camera = new THREE.PerspectiveCamera(75, RESOLUTION_RATIO)

  private _depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType)
  private _renderTarget = new THREE.WebGLRenderTarget(1, 1, {
    format: THREE.RGBAFormat,
    type: THREE.HalfFloatType,
    depthTexture: this._depth,
    stencilBuffer: false,
    samples: 4,
  })
  private readonly _batches = new RenderBatches()
  private readonly _waterDepth = new WaterDepth()
  private _dof: DepthOfField | null = null
  private readonly _motionBlur = new MotionBlur(this._depth)
  private _processed: THREE.Texture | null = null
  private _bloom: { bloom: Bloom; effect: BloomEffect } | null = null
  private _temporal: TemporalAntiAliasing | null = null
  private _worldEffects: Effect[] = []
  private _shadeMaterial: THREE.ShaderMaterial | null = null
  private readonly _shaded = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false })
  private readonly _shadeQuad = new FullScreenQuad()
  private _width = 1
  private _height = 1

  public set probeDebug(value: boolean) {
    this._probes?.irradiance.showDebug(this.scene, this.camera, value)
  }

  public get probeStatus(): string {
    if (!this._probesAvailable) {
      return 'off (needs PBR materials)'
    }
    return this._globalIllumination ? (this._probes?.irradiance.status ?? 'off') : 'off (disabled in settings)'
  }

  public set motionBlur(value: boolean) {
    this._motionBlurRequested = value
    this._motionBlur.enabled = value && this._motionBlurAllowed
  }

  public set autoExposure(value: boolean) {
    if (this._autoExposure !== value) {
      this._autoExposure = value
      this.applyGraphicsSettings()
    }
  }

  private _autoExposure = true
  private _motionBlurRequested = false
  private _motionBlurAllowed = false
  private _probesAvailable = false
  private _probesCompiled = false
  private _globalIllumination = false

  public set cinematic(value: boolean) {
    this._cinematic = value
    if (this._dof) {
      this._dof.cinematic = value
    }
  }
  private _cinematic = false
  private _focusedShadows = false
  private _cascades: CascadedShadows | null = null
  private _shadows: boolean | null = null

  constructor() {
    super()
    this.scene.add(this.camera)
    this.camera.name = 'camera'
    this.camera.rotation.order = 'YXZ'
    this.applyGraphicsSettings()
  }

  public applyGraphicsSettings(): void {
    const graphics = getSettings().graphics
    this._focusedShadows = graphics.preset !== 'original'
    this._applyShadows(graphics.shadows, this._focusedShadows)
    this._motionBlurAllowed = graphics.motionBlur
    this._motionBlur.enabled = this._motionBlurRequested && graphics.motionBlur
    this._applyGlobalIllumination(graphics.globalIllumination)
    this._applyDepthOfField(graphics.depthOfField)
    const bloomChanged = this._applyBloom(graphics.bloom)
    const shadingChanged = this._applyWorldShading({
      ambientOcclusion: graphics.ambientOcclusion,
      toneMapping: graphics.toneMapping === 'filmic',
      plasticEdges: graphics.plasticEdges,
      contactShadows: graphics.shadows && graphics.screenSpaceShadows,
      autoExposure: this._autoExposure && graphics.toneMapping === 'filmic' && graphics.sun,
    })
    const temporalChanged = this._applyTemporalAntiAliasing(graphics.temporalAntiAliasing)
    if (bloomChanged || shadingChanged || temporalChanged) {
      this._worldEffects = [this._bloom?.effect, this._worldShading].filter(effect => effect != null)
      this._shadeMaterial?.dispose()
      this._shadeMaterial = null
      this.setEffects(this._temporal == null ? this._worldEffects : [])
    }
  }

  private _applyTemporalAntiAliasing(enabled: boolean): boolean {
    if (enabled === (this._temporal != null)) {
      return false
    }
    this._temporal?.dispose()
    this._temporal = null
    this._renderTarget.samples = enabled ? 2 : 4
    this._renderTarget.dispose()
    if (enabled) {
      this._temporal = new TemporalAntiAliasing(this._depth)
      this._temporal.resize(this._width, this._height)
      this._shaded.setSize(this._width, this._height)
    }
    return true
  }

  private _shade(renderer: THREE.WebGLRenderer, source: THREE.Texture): THREE.Texture {
    if (this._worldEffects.length === 0) {
      return source
    }
    if (this._shadeMaterial == null) {
      this._shadeMaterial = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        fragmentShader: compileFragmentShader(effectFrag, this._worldEffects),
        uniforms: { tDiffuse: { value: source }, uTime: { value: 0 } },
        depthTest: false,
        depthWrite: false,
      })
      for (const effect of this._worldEffects) {
        effect.material = this._shadeMaterial
        Object.assign(this._shadeMaterial.uniforms, effect.uniforms)
      }
    }
    this._shadeMaterial.uniforms.tDiffuse.value = source
    this._shadeQuad.material = this._shadeMaterial
    renderer.setRenderTarget(this._shaded)
    this._shadeQuad.render(renderer)
    return this._shaded.texture
  }

  private _applyGlobalIllumination(enabled: boolean): void {
    this._globalIllumination = enabled && this._probesAvailable
    if (this._globalIllumination && this._probes == null) {
      this._probes = { irradiance: new IrradianceGrid(), reflections: new ReflectionProbes() }
      this._probes.irradiance.resize(this._width, this._height)
      this._preparedMaterials = new WeakSet()
    }
    if (!this._globalIllumination) {
      this._probes?.irradiance.suspend()
      this._probes?.reflections.suspend()
    }
  }

  public resetShadows(): void {
    this._cascades?.dispose()
    this._cascades = this._shadows === true && this._focusedShadows ? new CascadedShadows() : null
    this._preparedMaterials = new WeakSet()
  }

  private _applyShadows(enabled: boolean, cascaded: boolean): void {
    if (this._shadows === enabled) {
      return
    }
    const initial = this._shadows == null
    this._shadows = enabled
    this._cascades?.dispose()
    this._cascades = enabled && cascaded ? new CascadedShadows() : null
    this._preparedMaterials = new WeakSet()
    if (initial) {
      return
    }
    this.scene.traverse(object => {
      if (isShadowCaster(object)) {
        object.castShadow = enabled
      }
      if (object instanceof THREE.Mesh) {
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          if (material instanceof THREE.Material) {
            material.needsUpdate = true
          }
        }
      }
    })
  }

  private _applyBloom(enabled: boolean): boolean {
    if (enabled === (this._bloom != null)) {
      return false
    }
    this._bloom?.bloom.dispose()
    this._bloom = null
    if (enabled) {
      const bloom = new Bloom(this._depth)
      bloom.setSize(this._width, this._height)
      this._bloom = { bloom, effect: new BloomEffect(bloom) }
    }
    return true
  }

  private _applyDepthOfField(enabled: boolean): void {
    if (enabled === (this._dof != null)) {
      return
    }
    this._dof?.dispose()
    this._dof = null
    if (enabled) {
      this._dof = new DepthOfField(this.camera, this._depth)
      this._dof.resize(this._width, this._height)
      this._dof.cinematic = this._cinematic
    }
  }

  private _applyWorldShading(options: WorldShadingOptions): boolean {
    this._worldShading?.configure(options)
    const enabled = options.ambientOcclusion || options.toneMapping || options.plasticEdges || options.contactShadows
    if (enabled === (this._worldShading != null)) {
      return false
    }
    this._worldShading?.dispose()
    this._worldShading = null
    if (enabled) {
      this._worldShading = new WorldShadingEffect(this.camera, this._depth, options)
      this._worldShading.resize(this._width, this._height)
    }
    return true
  }

  private _worldShading: WorldShadingEffect | null = null
  private _probes: { irradiance: IrradianceGrid; reflections: ReflectionProbes } | null = null

  public get irradiance(): IrradianceGrid | null {
    return this._probes?.irradiance ?? null
  }

  public get exposureTexture(): THREE.Texture | null {
    return this._worldShading?.exposureTexture ?? null
  }

  public adoptExposure(renderer: THREE.WebGLRenderer, source: Render3D): void {
    if (source._worldShading != null) {
      this._worldShading?.adoptExposure(renderer, source._worldShading)
    }
  }

  public get shadowLights(): readonly THREE.DirectionalLight[] {
    if (this._cascades != null) {
      return this._cascades.lights
    }
    return this.scene.children.filter((object): object is THREE.DirectionalLight => object instanceof THREE.DirectionalLight && object.castShadow)
  }

  public enableProbes(): void {
    this._probesAvailable = getSettings().graphics.pbrMaterials
    this._applyGlobalIllumination(getSettings().graphics.globalIllumination)
  }

  public get texture(): THREE.Texture {
    return this._processed ?? this._renderTarget.texture
  }

  public resize(width: number, height: number): void {
    this._width = width
    this._height = height
    this._renderTarget.setSize(width, height)
    this._waterDepth.resize(width, height)
    this._dof?.resize(width, height)
    this._motionBlur.resize(width, height)
    this._temporal?.resize(width, height)
    if (this._temporal != null) {
      this._shaded.setSize(width, height)
    }
    this._bloom?.bloom.setSize(width, height)
    this._worldShading?.resize(width, height)
    this._probes?.irradiance.resize(width, height)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
  }

  private _preparedMaterials = new WeakSet<THREE.Material>()

  private _hookMaterial(material: unknown): void {
    if (!(material instanceof THREE.Material) || this._preparedMaterials.has(material)) {
      return
    }
    this._preparedMaterials.add(material)
    if (material.userData.isolatedFromWorld === true) {
      return
    }
    this._cascades?.setupMaterial(material)
    if (material instanceof THREE.MeshStandardMaterial && material.userData.isolatedFromProbes !== true) {
      this._probes?.irradiance.hook(material)
      this._probes?.reflections.hook(material)
      if (this._probes != null && material.userData.interior !== true) {
        ignoreRoomLamps(material)
      }
    }
  }

  private readonly _hookObject = (object: THREE.Object3D): void => {
    if (!(object instanceof THREE.Mesh)) {
      return
    }
    if (!Array.isArray(object.material)) {
      this._hookMaterial(object.material)
      return
    }
    for (const material of object.material) {
      this._hookMaterial(material)
    }
  }

  private _hookMaterials(): void {
    if (this._cascades == null && this._probes == null) {
      return
    }
    this.scene.traverse(this._hookObject)
  }

  private _hookFrame = 0

  private _prepareMaterials(): void {
    const created = this._cascades?.update(this.scene, this.camera) ?? false
    if (created) {
      this._preparedMaterials = new WeakSet()
    }
    if (created || this._hookFrame++ % 4 === 0) {
      this._hookMaterials()
    }
    if (this._globalIllumination) {
      this._probes?.irradiance.prepare(this.scene)
      this._probes?.reflections.prepare(this.scene, this.camera)
    }
  }

  public async precompile(renderer: THREE.WebGLRenderer, warmHidden: () => boolean = () => true): Promise<void> {
    const breathe = timeSlicer()
    if (this._globalIllumination) {
      await warmSurfaceAlbedo(this.scene)
    }
    this._prepareMaterials()
    await breathe()
    this._hookMaterials()
    await breathe()
    const batching = renderer.extensions.has('WEBGL_multi_draw')
    if (batching) {
      await warmMaterialSignatures(this.scene, breathe)
    }
    const slice = new CompileSlice()
    let drawables: THREE.Object3D[] = []
    if (batching) {
      await this._batches.prepareInSteps(this.scene, breathe)
    }
    try {
      if (batching && this._batches.prepare(this.scene)) {
        this._hookMaterials()
      }
      drawables = collectDrawables(this.scene)
    } finally {
      this._batches.restore()
    }
    let next = 0
    while (next < drawables.length) {
      await breathe()
      const target = renderer.getRenderTarget()
      const started = performance.now()
      const background = inBackground()
      const chunk = background ? COMPILE_BACKGROUND_CHUNK : COMPILE_SLICE_SIZE
      let created = 0
      try {
        if (batching && this._batches.prepare(this.scene)) {
          this._hookMaterials()
        }
        renderer.setRenderTarget(this._renderTarget)
        do {
          const programs = renderer.info.programs?.length ?? 0
          slice.drawables = drawables.slice(next, next + chunk)
          next += chunk
          renderer.compile(slice, this.camera, this.scene)
          created += (renderer.info.programs?.length ?? 0) - programs
        } while (next < drawables.length && performance.now() - started < COMPILE_SLICE_BUDGET && (!background || created < COMPILE_BACKGROUND_PROGRAMS))
      } finally {
        renderer.setRenderTarget(target)
        this._batches.restore()
      }
      if (background && created > 0) {
        await frameBreak(renderer)
      }
    }
    await breathe()
    this._compileVideoVariants(renderer, drawables)
    this._waterDepth.compile(renderer)
    if (this._globalIllumination && !this._probesCompiled) {
      await breathe()
      this._probes?.irradiance.compile(renderer)
      this._probesCompiled = true
    }
    await programsLinked(renderer)
    await warmTextures(renderer, this.scene)
    await this._warmSlices(renderer, warmHidden)
    await programsLinked(renderer)
  }

  private _warmTarget: THREE.WebGLRenderTarget | null = null
  private readonly _warmMaterials = new WeakSet<THREE.Material>()

  private _warmSlice(renderer: THREE.WebGLRenderer, start: number, size: number, fresh: number): { total: number; next: number } {
    this._prepareMaterials()
    if (this._warmTarget == null || this._warmTarget.samples !== this._renderTarget.samples) {
      this._warmTarget?.depthTexture?.dispose()
      this._warmTarget?.dispose()
      this._warmTarget = new THREE.WebGLRenderTarget(16, 16, { format: THREE.RGBAFormat, type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(16, 16, THREE.UnsignedIntType), stencilBuffer: false, samples: this._renderTarget.samples })
    }
    const masked: { object: THREE.Object3D; mask: number; culled: boolean }[] = []
    const revealed: { object: THREE.Object3D; visible: boolean }[] = []
    const target = renderer.getRenderTarget()
    let total = 0
    let next = start
    let unseen = 0
    try {
      revealHidden(this.scene, false, revealed)
      if (renderer.extensions.has('WEBGL_multi_draw') && this._batches.prepare(this.scene)) {
        this._hookMaterials()
      }
      this.scene.traverseVisible(object => {
        if (!isDrawable(object)) {
          return
        }
        const index = total++
        masked.push({ object, mask: object.layers.mask, culled: object.frustumCulled })
        if (index === next && index < start + size && unseen <= fresh) {
          for (const material of materialsOf(object)) {
            if (!this._warmMaterials.has(material)) {
              this._warmMaterials.add(material)
              ++unseen
            }
          }
          ++next
          object.frustumCulled = false
        } else {
          object.layers.mask = 0
        }
      })
      renderer.setRenderTarget(this._warmTarget)
      withoutLinkWaits(() => renderer.render(this.scene, this.camera))
    } finally {
      for (const { object, mask, culled } of masked) {
        object.layers.mask = mask
        object.frustumCulled = culled
      }
      renderer.setRenderTarget(target)
      this._batches.restore()
      for (const { object, visible } of revealed) {
        object.visible = visible
      }
    }
    return { total, next }
  }

  private async _warmSlices(renderer: THREE.WebGLRenderer, wanted: () => boolean): Promise<void> {
    let start = 0
    let total = 1
    let size = WARM_SLICE_SIZE
    let fresh = WARM_FRESH_MATERIALS
    while (start < total && wanted()) {
      const background = inBackground()
      const began = performance.now()
      const slice = this._warmSlice(renderer, start, size, background ? fresh : Number.POSITIVE_INFINITY)
      const drawn = performance.now()
      total = slice.total
      start = slice.next
      await frameBreak(renderer)
      if (background) {
        fresh = performance.now() - drawn > WARM_SLOW_BREAK ? Math.max(WARM_FRESH_MATERIALS, fresh / 2) : Math.min(WARM_SLICE_LIMIT, fresh * 2)
        size = drawn - began > WARM_SLOW_SLICE ? Math.max(WARM_SLICE_SIZE, size / 2) : Math.min(WARM_SLICE_LIMIT, size * 2)
      } else {
        size = Math.max(WARM_SLICE_SIZE, Math.ceil(total / WARM_SLICES))
      }
    }
    this._refreshShadows()
  }

  public async warmUp(renderer: THREE.WebGLRenderer, wanted: () => boolean): Promise<void> {
    for (let n = 0; n < WARM_FULL_RENDERS && wanted(); ++n) {
      this.render(renderer)
      const complete = !this.incomplete
      this.incomplete = false
      this._held = 0
      await programsLinked(renderer)
      await warmPrograms(renderer)
      await frameBreak(renderer)
      if (complete && this._probes?.reflections.capturing !== true) {
        break
      }
    }
  }

  public incomplete = false
  private _settle = SETTLE_FRAMES
  private _held = 0

  public settle(): void {
    this._settle = SETTLE_FRAMES
    this._held = 0
  }

  private _passes(renderer: THREE.WebGLRenderer, probes: { irradiance: IrradianceGrid; reflections: ReflectionProbes } | null): void {
    if (probes != null) {
      const before = programSkips()
      skippingUnusedPrograms('pass', () => probes.reflections.capture(renderer, this.scene))
      if (programSkips() !== before) {
        probes.reflections.repeat()
      }
      waitingForPrograms(() => probes.irradiance.update(renderer, this.scene))
    }
    this._temporal?.jitter(this.camera)
    skippingUnusedPrograms('pass', () => this._waterDepth.render(renderer, this.scene, this.camera, this._renderTarget.texture, this._depth))
    renderer.setRenderTarget(this._renderTarget)
    if (this._focusedShadows && this._cascades == null) {
      if (renderer.extensions.has('WEBGL_multi_draw')) {
        for (const light of this._batches.directionalLights) {
          if (light.castShadow) {
            updateFocusedShadow(light, this.camera)
          }
        }
      } else {
        this.scene.traverse(object => {
          if (object instanceof THREE.DirectionalLight && object.castShadow) {
            updateFocusedShadow(object, this.camera)
          }
        })
      }
    }
    skippingUnusedPrograms('scene', () => renderer.render(this.scene, this.camera))
    waitingForPrograms(() => probes?.irradiance.gather(renderer, this._depth, this.camera))
    this._worldShading?.measureExposure(renderer, this._renderTarget.texture)
    this._worldShading?.updateSun(this.scene)
    this._worldShading?.updateSunShadows(this.shadowLights)
    this._worldShading?.renderScreenSpace(renderer)
    this._bloom?.bloom.render(renderer, this._renderTarget.texture)
    const focused = this._dof?.render(renderer, this._renderTarget.texture, this._temporal != null) ?? null
    this._processed = this._motionBlur.render(renderer, focused ?? this._renderTarget.texture, this.camera) ?? focused
    if (this._temporal != null) {
      this._processed = this._temporal.resolve(renderer, this._shade(renderer, this.texture), this.camera)
    }
    if (this.material.uniforms.tDiffuse) {
      this.material.uniforms.tDiffuse.value = this.texture
    }
  }

  private _refreshShadows(): void {
    this.scene.traverse(object => {
      if (object instanceof THREE.DirectionalLight || object instanceof THREE.SpotLight || object instanceof THREE.PointLight) {
        object.shadow.needsUpdate = true
      }
    })
  }

  private _compileVideoVariants(renderer: THREE.WebGLRenderer, drawables: readonly THREE.Object3D[]): void {
    const screens = drawables.filter(object => object instanceof THREE.Mesh && videoSurface(object.material) != null)
    if (screens.length === 0) {
      return
    }
    const placeholder = new THREE.VideoTexture(document.createElement('video'))
    placeholder.colorSpace = THREE.SRGBColorSpace
    const restored = new Map<VideoSurface, THREE.Texture | null>()
    for (const screen of screens) {
      const material = screen instanceof THREE.Mesh ? videoSurface(screen.material) : null
      if (material != null && !restored.has(material)) {
        restored.set(material, material.map)
        material.map = placeholder
        material.needsUpdate = true
      }
    }
    const slice = new CompileSlice()
    slice.drawables = screens
    const target = renderer.getRenderTarget()
    try {
      renderer.setRenderTarget(this._renderTarget)
      renderer.compile(slice, this.camera, this.scene)
    } finally {
      renderer.setRenderTarget(target)
      for (const [material, map] of restored) {
        material.map = map
        material.needsUpdate = true
      }
      placeholder.dispose()
    }
  }

  public batched<T>(renderer: THREE.WebGLRenderer, draw: () => T): T {
    try {
      if (renderer.extensions.has('WEBGL_multi_draw') && this._batches.prepare(this.scene)) {
        this._hookMaterials()
      }
      return draw()
    } finally {
      this._batches.restore()
    }
  }

  public render(renderer: THREE.WebGLRenderer): void {
    this._prepareMaterials()
    const probes = this._globalIllumination ? this._probes : null
    const strict = this._held >= MAX_HELD_FRAMES
    resetSkippedPrograms()
    try {
      if (renderer.extensions.has('WEBGL_multi_draw') && this._batches.prepare(this.scene)) {
        this._hookMaterials()
      }
      if (strict) {
        waitingForPrograms(() => this._passes(renderer, probes))
      } else {
        skippingUnusedPrograms('pass', () => this._passes(renderer, probes))
      }
    } finally {
      this._temporal?.restore(this.camera)
      this._batches.restore()
      renderer.setRenderTarget(null)
    }
    const scene = skippedPrograms('scene')
    const passes = skippedPrograms('pass')
    const shadows = skippedPrograms('shadow')
    if (shadows > 0) {
      this._refreshShadows()
    }
    if (scene + passes + shadows > 0) {
      pumpPrograms(renderer)
    }
    this.incomplete = passes > 0 || scene > (this._settle > 0 ? 0 : POP_IN_PROGRAMS)
    if (this.incomplete) {
      ++this._held
    } else {
      this._held = 0
      this._settle = Math.max(0, this._settle - 1)
    }
  }

  public override dispose(): void {
    super.dispose()
    this._worldShading?.dispose()
    this._cascades?.dispose()
    this._bloom?.bloom.dispose()
    this._waterDepth.dispose()
    this._dof?.dispose()
    this._motionBlur.dispose()
    this._temporal?.dispose()
    this._shadeMaterial?.dispose()
    this._shaded.dispose()
    this._shadeQuad.dispose()
    this._probes?.reflections.dispose()
    this._probes?.irradiance.dispose()
    this._batches.dispose()
    this._renderTarget.dispose()
    this._warmTarget?.depthTexture?.dispose()
    this._warmTarget?.dispose()
    this._depth.dispose()
  }
}

export class Render2D extends Render {
  public scene = new THREE.Scene()
  public camera = new THREE.OrthographicCamera()
  public letterbox = false
  public letterboxAnchor: LetterboxAnchor = 'center'
  private _bounds = { left: -1, right: 1, top: 1, bottom: -1 }

  private _renderTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    stencilBuffer: false,
  })

  public override get empty(): boolean {
    return this.scene.background == null && this.scene.children.every(object => object === this.camera)
  }

  public get texture(): THREE.Texture {
    return this._renderTarget.texture
  }

  constructor() {
    super()
    this.scene.add(this.camera)
  }

  public render(renderer: THREE.WebGLRenderer): void {
    renderer.setRenderTarget(this._renderTarget)
    renderer.render(this.scene, this.camera)
    renderer.setRenderTarget(null)
  }

  public resize(width: number, height: number): void {
    this._renderTarget.setSize(width, height)
    if (this.letterbox) {
      this._bounds = letterboxBounds(width, height, RESOLUTION_RATIO, this.letterboxAnchor)
      this.camera.left = this._bounds.left
      this.camera.right = this._bounds.right
      this.camera.top = this._bounds.top
      this.camera.bottom = this._bounds.bottom
      this.camera.updateProjectionMatrix()
    }
  }

  public override dispose(): void {
    super.dispose()
    this._renderTarget.dispose()
  }

  public contentNDC(ndcX: number, ndcY: number): [number, number] {
    const { left, right, top, bottom } = this._bounds
    const x = ((ndcX + 1) / 2) * (right - left) + left
    const y = ((ndcY + 1) / 2) * (top - bottom) + bottom
    return [x, y]
  }
}

export class Composer {
  private _renderer: THREE.WebGLRenderer
  private _scene = new THREE.Scene()
  private _camera = new THREE.OrthographicCamera()

  private _postScene = new THREE.Scene()
  private _postCamera = new THREE.OrthographicCamera()
  private _postMaterial: THREE.ShaderMaterial
  private _postMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private readonly _fused = new Map<Render3D, THREE.ShaderMaterial>()
  private _directFrame = false
  private _directCompositionEnabled = true

  private _pipeline: Render[] = []
  private readonly _layers = new Map<Render, THREE.Mesh>()
  private readonly _revisions = new Map<Render, number>()
  private _effects: Effect[] = []
  private _width = 1
  private _height = 1

  private _renderTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    stencilBuffer: false,
  })

  public get renderer(): THREE.WebGLRenderer {
    return this._renderer
  }

  constructor(canvas: HTMLCanvasElement, renderer: THREE.WebGLRenderer) {
    this._renderer = renderer
    deferProgramUse(renderer)
    this._width = canvas.width
    this._height = canvas.height

    this._postMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      fragmentShader: compileFragmentShader(effectFrag, this._effects),
      uniforms: {
        tDiffuse: { value: this._renderTarget.texture },
        uTime: { value: 0 },
      },
    })
    this._postMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this._postMaterial)
    this._postMesh.position.z = -1
    this._postScene.add(this._postMesh)
  }

  public heldFrames = 0

  public render(time: number, frozen = false): void {
    warmProgramsBeforeFrame(this._renderer)
    this._compose(time, frozen)
    markFrameEnd(this._renderer)
  }

  private _compose(time: number, frozen: boolean): void {
    this._postMaterial.uniforms.uTime.value = time

    if (!frozen) {
      let single: Render | null = null
      let active = 0
      let held = false
      for (const render of this._pipeline) {
        const layer = this._layers.get(render)
        if (this._revisions.get(render) !== render.effectsRevision) {
          this._bindRender(render)
        }
        if (layer != null) {
          layer.material = render.material
          layer.visible = !render.empty
        }
        if (render.empty) {
          continue
        }
        single = render
        ++active
        render.material.uniforms.uTime.value = time
        render.render(this._renderer)
        held ||= render instanceof Render3D && render.incomplete
      }
      if (held) {
        ++this.heldFrames
        return
      }

      if (this._directCompositionEnabled && active === 1 && single instanceof Render3D) {
        this._renderDirect(single)
        this._directFrame = true
        return
      }
    }
    if (!frozen || this._directFrame) {
      this._renderer.setRenderTarget(this._renderTarget)
      this._renderer.render(this._scene, this._camera)
      this._directFrame = false
    }

    this._renderer.setRenderTarget(null)
    this._renderer.render(this._postScene, this._postCamera)
  }

  private _directShader(render: Render3D): string {
    return compileFragmentShader(effectFrag, [...render.effects, ...this._effects], render.effects.length).replace('fragColor = outputColor;', 'fragColor = linearToOutputTexel(outputColor);')
  }

  private readonly _precompiled = new Map<string, THREE.ShaderMaterial>()

  public precompile(render: Render): void {
    if (!(render instanceof Render3D) || !this._directCompositionEnabled) {
      return
    }
    const fragmentShader = this._directShader(render)
    if (this._precompiled.has(fragmentShader)) {
      return
    }
    const material = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, fragmentShader })
    this._precompiled.set(fragmentShader, material)
    const target = this._renderer.getRenderTarget()
    this._renderer.setRenderTarget(null)
    this._postMesh.material = material
    try {
      this._renderer.compile(this._postScene, this._postCamera)
    } finally {
      this._postMesh.material = this._postMaterial
      this._renderer.setRenderTarget(target)
    }
  }

  private _renderDirect(render: Render3D): void {
    let material = this._fused.get(render)
    if (material == null) {
      material = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        fragmentShader: this._directShader(render),
        uniforms: { ...render.material.uniforms, ...this._postMaterial.uniforms, tDiffuse: { value: render.texture } },
      })
      this._fused.set(render, material)
    }
    material.uniforms.tDiffuse.value = render.texture
    this._renderer.setRenderTarget(null)
    this._postMesh.material = material
    try {
      this._renderer.render(this._postScene, this._postCamera)
    } finally {
      this._postMesh.material = this._postMaterial
    }
  }

  public resize(width: number, height: number): void {
    this._width = width
    this._height = height
    this._renderTarget.setSize(width, height)

    for (const render of this._pipeline) {
      render.resize(width, height)
    }
  }

  private _bindRender(render: Render): void {
    render.material.dispose()
    render.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      fragmentShader: render.shader,
      uniforms: {
        tDiffuse: { value: render.texture },
        uTime: { value: 0 },
      },
      transparent: true,
    })
    render.bindEffects()
    this._revisions.set(render, render.effectsRevision)
    if (render instanceof Render3D) {
      this._fused.get(render)?.dispose()
      this._fused.delete(render)
    }
  }

  public add(render: Render, order = 0): void {
    render.resize(this._width, this._height)
    if (render instanceof Render3D) {
      render.settle()
    }
    this._pipeline.push(render)
    this._bindRender(render)
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), render.material)
    mesh.position.z = -100 + this._pipeline.length + order * 40
    this._scene.add(mesh)
    this._layers.set(render, mesh)
  }

  public resetPipeline(): void {
    for (const object of this._scene.children) {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose()
      }
    }
    this._scene.clear()
    this._pipeline = []
    this._layers.clear()
    this._revisions.clear()
    for (const material of this._fused.values()) {
      material.dispose()
    }
    this._fused.clear()
    this._directFrame = false
  }

  public setEffects(effects: readonly Effect[]): void {
    if (effects.length === this._effects.length && effects.every((effect, n) => effect === this._effects[n])) {
      return
    }
    this._effects = []
    this._postMaterial.uniforms = { tDiffuse: this._postMaterial.uniforms.tDiffuse, uTime: this._postMaterial.uniforms.uTime }
    for (const effect of effects) {
      this.addEffect(effect)
    }
    this._postMaterial.needsUpdate = true
  }

  public addEffect(effect: Effect): void {
    for (const material of this._fused.values()) {
      material.dispose()
    }
    this._fused.clear()
    effect.material = this._postMaterial
    this._effects.push(effect)
    this._postMaterial.uniforms = {
      ...this._postMaterial.uniforms,
      ...effect.uniforms,
    }
    this._postMaterial.fragmentShader = compileFragmentShader(effectFrag, this._effects).replace('fragColor = outputColor;', 'fragColor = linearToOutputTexel(outputColor);')
  }
}
