import * as THREE from 'three'
import { Render, type Render3D } from '../effect/composer.ts'
import { programSkips, skippingUnusedPrograms, withoutLinkWaits } from '../effect/deferred-programs.ts'
import { getEnvironmentGenerator } from '../effect/environment.ts'
import { WorldShadingEffect, type WorldShadingOptions } from '../effect/world-shading.ts'
import { getSettings } from '../settings.ts'
import type { VehicleType } from '../vehicle-types.ts'
import { frameBreak, programsLinked, pumpPrograms, quietly, warmPrograms, warmTextures } from '../warm-up.ts'
import { COCKPIT_FOV, configureInteriorCamera, type InteriorOptions, VehicleInterior, WORLD_SHADOW_CASCADES } from './vehicle-interior.ts'

const WARM_MESHES = 6

const createSkyEnvironment = (renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget => {
  const scene = new THREE.Scene()
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(10, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: 'varying vec3 vDirection; void main() { vDirection = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vDirection;
void main() {
  vec3 ground = vec3(0.16, 0.15, 0.12);
  vec3 horizon = vec3(1.1, 1.08, 1.0);
  vec3 zenith = vec3(0.35, 0.55, 0.95);
  float height = vDirection.y;
  vec3 color = height < 0.0 ? mix(horizon * 0.5, ground, smoothstep(0.0, 0.25, -height)) : mix(horizon, zenith, smoothstep(0.0, 0.6, height));
  gl_FragColor = vec4(color, 1.0);
}`,
    }),
  )
  scene.add(sky)
  const target = getEnvironmentGenerator(renderer).fromScene(scene, 0.02)
  sky.geometry.dispose()
  sky.material.dispose()
  return target
}

const interiorShading = (): WorldShadingOptions => {
  const graphics = getSettings().graphics
  return { ambientOcclusion: false, toneMapping: graphics.toneMapping === 'filmic', plasticEdges: graphics.plasticEdges, contactShadows: graphics.shadows && graphics.screenSpaceShadows, autoExposure: false }
}

export class InteriorRender extends Render {
  public readonly scene = new THREE.Scene()
  public readonly camera = new THREE.PerspectiveCamera(COCKPIT_FOV, 4 / 3, 0.01, 10)
  public readonly interior = new VehicleInterior()
  private readonly _depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType)
  private readonly _target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthTexture: this._depth, stencilBuffer: false, samples: 4 })
  private readonly _sun = new THREE.DirectionalLight(0xfff4df, 2.4)
  private readonly _fill = new THREE.HemisphereLight(0xcddfff, 0x716052, 0.4)
  private readonly _scale = new THREE.Vector3()
  private readonly _lightDirection = new THREE.Vector3()
  private _width = 1
  private _height = 1
  private _world: Render3D | null = null
  private readonly _clearColor = new THREE.Color()
  private readonly _shading = new WorldShadingEffect(this.camera, this._depth, interiorShading())
  private _skyEnvironment: THREE.WebGLRenderTarget | null = null
  private readonly _spares = new THREE.Group()
  private _warmTarget: THREE.WebGLRenderTarget | null = null
  private _warming: Promise<void> = Promise.resolve()
  private readonly _warmed = new WeakSet<THREE.Object3D>()

  public constructor() {
    super()
    this._sun.castShadow = true
    this._sun.shadow.mapSize.set(1024, 1024)
    this._sun.shadow.camera.left = -1.8
    this._sun.shadow.camera.right = 1.8
    this._sun.shadow.camera.top = 1.8
    this._sun.shadow.camera.bottom = -1.8
    this._sun.shadow.camera.near = 0.1
    this._sun.shadow.camera.far = 12
    this._sun.shadow.bias = -0.0001
    this._sun.shadow.normalBias = 0.002
    this._spares.visible = false
    this.camera.add(this._spares)
    this.scene.add(this.camera, this._sun, this._sun.target, this._fill)
    this.addEffect(this._shading)
  }

  public setWorld(world: Render3D): void {
    this._world = world
  }

  private _bindWorldShadows(): void {
    const lighting = this.interior.lighting
    const lights = getSettings().graphics.shadows ? (this._world?.shadowLights ?? []) : []
    const maps = [lighting.worldShadowMap0, lighting.worldShadowMap1, lighting.worldShadowMap2]
    let count = 0
    for (let n = 0; n < WORLD_SHADOW_CASCADES; ++n) {
      const shadow = lights[n]?.shadow
      const map = shadow?.map?.depthTexture ?? null
      maps[n].value = map
      if (shadow == null || map == null || count !== n) {
        continue
      }
      lighting.worldShadowMatrices.value[n].copy(shadow.matrix)
      lighting.worldShadowTexel.value.setComponent(n, Math.max(shadow.radius * 0.5, 1) / shadow.mapSize.x)
      if (n === 0) {
        lighting.worldShadowBias.value.set(shadow.bias, shadow.normalBias)
      }
      ++count
    }
    lighting.worldShadowCount.value = count
  }

  private _hook(model: THREE.Object3D): void {
    model.traverse(object => {
      if (object instanceof THREE.Mesh) {
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          if (material instanceof THREE.MeshStandardMaterial) {
            this._world?.irradiance?.hook(material, false)
          }
        }
      }
    })
  }

  public async show(type: VehicleType, enabled: boolean, options?: InteriorOptions, renderer?: THREE.WebGLRenderer): Promise<boolean> {
    if (enabled && renderer != null) {
      this.interior.clear()
      const generation = this.interior.generation
      const spare = this.interior.spareModel(type, options)
      if (spare == null || !this._warmed.has(spare)) {
        this.prepare(renderer, type, options)
        await this._warming
      }
      if (generation !== this.interior.generation) {
        return false
      }
    }
    const shown = await this.interior.show(type, enabled, options)
    const model = this.interior.model
    if (shown && model != null) {
      this.camera.add(model)
      this._hook(model)
      this._warmed.add(model)
      configureInteriorCamera(this.camera, this._width, this._height, this.interior.frameWidth)
    }
    return shown
  }

  public prepare(renderer: THREE.WebGLRenderer, type: VehicleType, options?: InteriorOptions): void {
    this._warming = this._warming
      .then(() =>
        quietly(async () => {
          const model = (await this.interior.prepare(type, options)) ?? this.interior.spareModel(type, options)
          if (model != null && !this._warmed.has(model)) {
            await this._warm(renderer, model)
          }
        }),
      )
      .catch(error => console.warn(`Preparing the ${type} interior failed`, error))
  }

  private async _warm(renderer: THREE.WebGLRenderer, model: THREE.Group): Promise<void> {
    const waiting = (): boolean => this.interior.isSpare(model) && model.parent === this._spares
    this._spares.add(model)
    this._hook(model)
    await frameBreak(renderer)
    await warmTextures(renderer, model)
    const meshes: THREE.Mesh[] = []
    const variants: { object: THREE.Object3D; visible: boolean }[] = []
    model.traverse(object => {
      if (object instanceof THREE.Mesh) {
        meshes.push(object)
      }
      if (typeof object.userData.variant === 'string') {
        variants.push({ object, visible: object.visible })
      }
    })
    this._warmTarget ??= new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(16, 16, THREE.UnsignedIntType), stencilBuffer: false, samples: 4 })
    const masks = meshes.map(mesh => mesh.layers.mask)
    for (let next = 0; next < meshes.length && waiting(); next += WARM_MESHES) {
      const culled = meshes.map(mesh => mesh.frustumCulled)
      try {
        meshes.forEach((mesh, n) => {
          mesh.layers.mask = n >= next && n < next + WARM_MESHES ? masks[n] : 0
          mesh.frustumCulled = false
        })
        this._spares.visible = true
        for (const { object } of variants) {
          object.visible = true
        }
        this._update(renderer)
        this._draw(renderer, this._warmTarget, () => withoutLinkWaits(() => renderer.render(this.scene, this.camera)))
      } finally {
        this._spares.visible = false
        for (const { object, visible } of variants) {
          object.visible = visible
        }
        meshes.forEach((mesh, n) => {
          mesh.layers.mask = masks[n]
          mesh.frustumCulled = culled[n]
        })
      }
      await frameBreak(renderer)
    }
    await programsLinked(renderer)
    await warmPrograms(renderer)
    if (waiting()) {
      this._warmed.add(model)
    }
    if (model.parent === this._spares) {
      model.removeFromParent()
    }
  }

  public override get empty(): boolean {
    return this.interior.model == null
  }

  public get texture(): THREE.Texture {
    return this._target.texture
  }

  public resize(width: number, height: number): void {
    this._width = width
    this._height = height
    this._target.setSize(width, height)
    configureInteriorCamera(this.camera, width, height, this.interior.frameWidth)
  }

  private _update(renderer: THREE.WebGLRenderer): void {
    const worldScene = this._world?.scene ?? null
    if (this._world != null) {
      this._world.camera.updateMatrixWorld()
      this._world.camera.matrixWorld.decompose(this.camera.position, this.camera.quaternion, this._scale)
    }
    this.camera.updateMatrixWorld(true)
    this.interior.updateMeters()
    this._sun.target.position.set(0, -0.4, -1.4).applyMatrix4(this.camera.matrixWorld)
    const source = worldScene?.children.find(object => object instanceof THREE.DirectionalLight && object.intensity > 0)
    if (source instanceof THREE.DirectionalLight) {
      this._lightDirection.subVectors(source.position, source.target.position).normalize()
      this._sun.color.copy(source.color)
      this._sun.intensity = Math.max(0.35, source.intensity * 1.25)
    } else {
      this._lightDirection.set(-3, 4, 1).normalize().transformDirection(this.camera.matrixWorld)
    }
    this._sun.position.copy(this._sun.target.position).addScaledVector(this._lightDirection, 5)
    this._bindWorldShadows()
    this.scene.userData.dayPhase = worldScene?.userData.dayPhase ?? 0.5
    const worldEnvironment = worldScene?.environment ?? null
    if (worldEnvironment == null && this._skyEnvironment == null) {
      this._skyEnvironment = createSkyEnvironment(renderer)
    }
    this.scene.environment = worldEnvironment ?? this._skyEnvironment?.texture ?? null
    this.scene.environmentIntensity = worldEnvironment == null ? 0.5 : Math.max(0.3, (worldScene?.environmentIntensity ?? 0.4) * 1.1)
    this.scene.environmentRotation.copy(worldScene?.environmentRotation ?? this.scene.environmentRotation)
  }

  private _draw(renderer: THREE.WebGLRenderer, into: THREE.WebGLRenderTarget, draw: () => void): void {
    const target = renderer.getRenderTarget()
    const shadows = renderer.shadowMap.enabled
    const autoUpdate = renderer.shadowMap.autoUpdate
    const clipping = renderer.localClippingEnabled
    const alpha = renderer.getClearAlpha()
    renderer.getClearColor(this._clearColor)
    try {
      renderer.shadowMap.enabled = true
      renderer.shadowMap.autoUpdate = true
      renderer.localClippingEnabled = true
      renderer.setClearColor(0x000000, 0)
      renderer.setRenderTarget(into)
      draw()
    } finally {
      renderer.setRenderTarget(target)
      renderer.setClearColor(this._clearColor, alpha)
      renderer.shadowMap.enabled = shadows
      renderer.shadowMap.autoUpdate = autoUpdate
      renderer.localClippingEnabled = clipping
    }
  }

  public render(renderer: THREE.WebGLRenderer): void {
    this._update(renderer)
    this._draw(renderer, this._target, () => {
      const skips = programSkips()
      skippingUnusedPrograms('scene', () => renderer.render(this.scene, this.camera))
      if (programSkips() !== skips) {
        pumpPrograms(renderer)
      }
      this._shading.updateSun(this.scene)
      this._shading.configure(interiorShading())
      this._shading.exposureTexture = this._world?.exposureTexture ?? null
    })
  }

  public override dispose(): void {
    this.interior.dispose()
    this._warmTarget?.depthTexture?.dispose()
    this._warmTarget?.dispose()
    this._sun.shadow.dispose()
    this._skyEnvironment?.dispose()
    this._target.dispose()
    this._depth.dispose()
    this._shading.dispose()
    super.dispose()
  }
}
