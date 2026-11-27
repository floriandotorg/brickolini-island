import * as THREE from 'three'
import { type LetterboxAnchor, letterboxBounds, RESOLUTION_RATIO } from '../engine'
import { getSettings } from '../settings.ts'
import { CascadedShadows } from '../world/cascaded-shadows.ts'
import { IrradianceGrid } from '../world/irradiance-grid.ts'
import { isShadowCaster, updateFocusedShadow } from '../world/lighting.ts'
import { ReflectionProbes } from '../world/reflection-probes.ts'
import { Bloom, BloomEffect } from './bloom.ts'
import { DepthOfField } from './depth-of-field.ts'
import type { Effect } from './effect.ts'
import { MotionBlur } from './motion-blur.ts'
import { RenderBatches } from './render-batches.ts'
import effectFrag from './shader/effect.glsl'
import { compileFragmentShader } from './shader-pipeline.ts'
import { WaterDepth } from './water-depth.ts'
import { WorldShadingEffect, type WorldShadingOptions } from './world-shading.ts'

export { Effect } from './effect.ts'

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

  private _motionBlurRequested = false
  private _motionBlurAllowed = false
  private _probesAvailable = false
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
    const shadingChanged = this._applyWorldShading({ ambientOcclusion: graphics.ambientOcclusion, toneMapping: graphics.toneMapping === 'filmic', plasticEdges: graphics.plasticEdges, contactShadows: graphics.shadows && graphics.screenSpaceShadows, autoExposure: graphics.toneMapping === 'filmic' && graphics.sun })
    if (bloomChanged || shadingChanged) {
      this.setEffects([this._bloom?.effect, this._worldShading].filter(effect => effect != null))
    }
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
    this._bloom?.bloom.setSize(width, height)
    this._worldShading?.resize(width, height)
    this._probes?.irradiance.resize(width, height)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
  }

  private _preparedMaterials = new WeakSet<THREE.Material>()

  private _hookMaterials(): void {
    if (this._cascades == null && this._probes == null) {
      return
    }
    this.scene.traverse(object => {
      if (!(object instanceof THREE.Mesh)) {
        return
      }
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (!(material instanceof THREE.Material) || this._preparedMaterials.has(material)) {
          continue
        }
        this._preparedMaterials.add(material)
        if (material.userData.isolatedFromWorld === true) {
          continue
        }
        this._cascades?.setupMaterial(material)
        if (material instanceof THREE.MeshStandardMaterial && material.userData.isolatedFromProbes !== true) {
          this._probes?.irradiance.hook(material)
          this._probes?.reflections.hook(material)
        }
      }
    })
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

  public async precompile(renderer: THREE.WebGLRenderer): Promise<void> {
    this._prepareMaterials()
    this._hookMaterials()
    const batching = renderer.extensions.has('WEBGL_multi_draw')
    if (batching && this._batches.prepare(this.scene)) {
      this._hookMaterials()
    }
    const target = renderer.getRenderTarget()
    renderer.setRenderTarget(this._renderTarget)
    try {
      const compiled = renderer.compileAsync(this.scene, this.camera)
      renderer.setRenderTarget(target)
      await compiled
    } finally {
      renderer.setRenderTarget(target)
      this._batches.restore()
    }
  }

  public render(renderer: THREE.WebGLRenderer): void {
    this._prepareMaterials()
    const probes = this._globalIllumination ? this._probes : null
    const batching = renderer.extensions.has('WEBGL_multi_draw')
    try {
      if (batching && this._batches.prepare(this.scene)) {
        this._hookMaterials()
      }
      if (probes != null) {
        probes.reflections.capture(renderer, this.scene)
        probes.irradiance.update(renderer, this.scene)
      }
      this._waterDepth.render(renderer, this.scene, this.camera, this._renderTarget.texture, this._depth)
      renderer.setRenderTarget(this._renderTarget)
      if (this._focusedShadows && this._cascades == null) {
        if (batching) {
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
      renderer.render(this.scene, this.camera)
      probes?.irradiance.gather(renderer, this._depth, this.camera)
      this._worldShading?.measureExposure(renderer, this._renderTarget.texture)
      this._worldShading?.updateSun(this.scene)
      this._worldShading?.renderScreenSpace(renderer)
      this._bloom?.bloom.render(renderer, this._renderTarget.texture)
      const focused = this._dof?.render(renderer, this._renderTarget.texture, this.camera) ?? null
      this._processed = this._motionBlur.render(renderer, focused ?? this._renderTarget.texture, this.camera) ?? focused
      if (this.material.uniforms.tDiffuse) {
        this.material.uniforms.tDiffuse.value = this.texture
      }
    } finally {
      this._batches.restore()
      renderer.setRenderTarget(null)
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
    this._probes?.reflections.dispose()
    this._probes?.irradiance.dispose()
    this._batches.dispose()
    this._renderTarget.dispose()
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

  public render(time: number, frozen = false): void {
    this._postMaterial.uniforms.uTime.value = time

    if (!frozen) {
      let single: Render | null = null
      let active = 0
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

  private _renderDirect(render: Render3D): void {
    let material = this._fused.get(render)
    if (material == null) {
      material = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        fragmentShader: compileFragmentShader(effectFrag, [...render.effects, ...this._effects], render.effects.length).replace('fragColor = outputColor;', 'fragColor = linearToOutputTexel(outputColor);'),
        uniforms: { ...render.material.uniforms, ...this._postMaterial.uniforms, tDiffuse: { value: render.texture } },
      })
      this._fused.set(render, material)
    }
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
