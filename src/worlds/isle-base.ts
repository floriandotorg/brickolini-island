import * as THREE from 'three'
import { Sky } from 'three/addons/objects/Sky.js'
import { Water } from 'three/addons/objects/Water.js'
import { Chptr_Model } from '../actions/copter'
import { DuneBugy_Model } from '../actions/dunecar'
import { NoPizaz_Texture, NoPizza_Texture } from '../actions/isle'
import { Jsuser_Model } from '../actions/jetski'
import { Rcuser_Model } from '../actions/racecar'
import { act1State } from '../lib/act1-state'
import {
  type ActionBase,
  type ActorAction,
  type AnimationAction,
  type AudioAction,
  type EntityAction,
  getExtraValue,
  isActorAction,
  isAnimationAction,
  isAudioAction,
  isBoundaryAction,
  isEntityAction,
  isPositionalAudioAction,
  isRunAnimationAction,
  type ModelAction,
  type ParallelAction,
  type RunAnimationAction,
  type SerialAction,
} from '../lib/action-types'
import { type Boundary, type Edge, getBoundaries } from '../lib/assets/boundary'
import { type DTA, type DtaWorldName, loadAnimationInfoFromDTA } from '../lib/assets/dta'
import { manager } from '../lib/assets/load'
import { calculateTransformationMatrix, getModel, getWorld, Roi3D, type WdbWorldName } from '../lib/assets/model'
import type { SpawnLocation } from '../lib/assets/spawn-location'
import { createTexture } from '../lib/assets/texture'
import type { Composer } from '../lib/effect/composer'
import { prefilterInSteps, reserveEnvironment } from '../lib/effect/environment.ts'
import { engine, getURLParam, type NormalizedMouseEvent } from '../lib/engine'
import { needsJailedBrickster } from '../lib/extras-policy.ts'
import type { GamepadBindings } from '../lib/gamepad.ts'
import { type Location, locations } from '../lib/locations'
import { applyLights, NUM_ORIGINAL_LIGHTS } from '../lib/original-lights'
import { getSettings } from '../lib/settings'
import { fadeSkyMood, type SkyMood, skyMood } from '../lib/sky-color.ts'
import { breathe as breatheWhenDue, timeSlicer } from '../lib/time-slice.ts'
import { frameBreak, renderWhenLinked, warmPrograms, warmTextures } from '../lib/warm-up.ts'
import { type Actor, ColliderType } from '../lib/world/actor'
import { PathActor } from '../lib/world/actors/path-actor'
import type { Vehicle } from '../lib/world/actors/vehicle'
import { AmbientManager } from '../lib/world/ambient-manager'
import { type Character, type CharacterName, isCharacterName } from '../lib/world/character'
import { CityLights } from '../lib/world/city-lights.ts'
import { ContactShadows } from '../lib/world/contact-shadows.ts'
import { Dashboard, type VehicleType } from '../lib/world/dashboard'
import type { Entity } from '../lib/world/entity'
import { ExtrasManager } from '../lib/world/extras-manager'
import { Grass } from '../lib/world/grass.ts'
import { IslandBuildings } from '../lib/world/island-buildings'
import { applySkyMood, enhanceSky, luminance, moodLight, moodSkyColor, worldLight } from '../lib/world/island-sky.ts'
import { configureShadow } from '../lib/world/lighting.ts'
import { Plants } from '../lib/world/plants'
import type { PlayerMovement } from '../lib/world/player-movement'
import { renderCubeFace } from '../lib/world/probe-capture.ts'
import { alignRoadTiles } from '../lib/world/road-alignment.ts'
import { bakeShoreline, type Shoreline } from '../lib/world/shoreline.ts'
import { lightProbeFromFaces } from '../lib/world/sky-probe.ts'
import { Terrain } from '../lib/world/terrain.ts'
import { waterSurfaceLevel } from '../lib/world/water.ts'
import { World, type WorldName } from '../lib/world/world'

const APPROACH_PUSH = 7
const APPROACH_EYE = 1.25
const APPROACH_NEAR = 18
const APPROACH_SPEED = 6
const APPROACH_FRONT = 0.5
const APPROACH_STOP = 0.9
const APPROACH_REACH = 8
const APPROACH_NOSE = 0.3
const APPROACH_RUN_UPS = [10, 8, 6, 4, 2] as const
const APPROACH_LEADS = [3, 2, 1] as const

const pizzaSignTextures = new Map<number, THREE.Texture>()

export type IsleParam = {
  music?: import('../lib/action-types').AudioAction
  camLocation?: number
  spawn?: SpawnLocation
  position: {
    boundaryName: string
    source: number
    sourceScale: number
    destination: number
    destinationScale: number
  }
}
const SECONDS_PER_DAY = 24 * 60
const SKY_EXPOSURE = 0.08
const ENVIRONMENT_INTENSITY = 0.96
const SUN_INTENSITY = 4
const LINEAR_FOG_RANGE = [100, 380]
const ATMOSPHERIC_FOG_RANGE = [1e9, 2e9]
const ATMOSPHERIC_FOG_RADIANCE = 0.72
const WATER_SUN_INTENSITY = 1.6
const MINIMUM_LIGHT_HEIGHT = Math.sin(THREE.MathUtils.degToRad(18))
const SUN_PEAK_ELEVATION = THREE.MathUtils.degToRad(62)
const SUN_NOON_AZIMUTH = THREE.MathUtils.degToRad(135)
const SUN_NOON = new THREE.Vector3(Math.sin(SUN_NOON_AZIMUTH) * Math.cos(SUN_PEAK_ELEVATION), Math.sin(SUN_PEAK_ELEVATION), Math.cos(SUN_NOON_AZIMUTH) * Math.cos(SUN_PEAK_ELEVATION))
const SUN_RISE = new THREE.Vector3(Math.cos(SUN_NOON_AZIMUTH), 0, -Math.sin(SUN_NOON_AZIMUTH))
const SKY_MOOD_RATE = 3.5

export type CarBuildVehicleType = 'dunecar' | 'helicopter' | 'jetski' | 'racecar'
export const CAR_BUILD_VEHICLES: { readonly type: CarBuildVehicleType; readonly model: ModelAction; readonly spawn: SpawnLocation; readonly createActor: (model: Roi3D, islebase: IsleBase) => Promise<Actor> }[] = [
  {
    type: 'dunecar',
    model: DuneBugy_Model,
    spawn: 'dunebuggySpawn',
    createActor: async (model: Roi3D, islebase: IsleBase) => new (await import('../lib/world/actors/dunebugy')).DuneBugy(model, islebase),
  },
  {
    type: 'helicopter',
    model: Chptr_Model,
    spawn: 'helicopterSpawn',
    createActor: async (model: Roi3D, islebase: IsleBase) => new (await import('../lib/world/actors/helicopter')).Helicopter(model, islebase),
  },
  {
    type: 'jetski',
    model: Jsuser_Model,
    spawn: 'jetskiSpawn',
    createActor: async (model: Roi3D, islebase: IsleBase) => new (await import('../lib/world/actors/jetski')).Jetski(model, islebase),
  },
  {
    type: 'racecar',
    model: Rcuser_Model,
    spawn: 'racecarSpawn',
    createActor: async (model: Roi3D, islebase: IsleBase) => new (await import('../lib/world/actors/racecar')).RaceCar(model, islebase),
  },
]

const SKY_PROBE = 'isle-sky-probe'
const SKY_PROBE_SIZE = 16
const ENVIRONMENT_SIZE = 1024

export abstract class IsleBase extends World {
  protected _groundGroup: THREE.Object3D[] = []
  protected _plantGroup: THREE.Group = new THREE.Group()
  protected _dashboard = new Dashboard()
  protected _sun:
    | {
        type: 'original'
        sunLight: THREE.PointLight
        directionalLight: THREE.DirectionalLight
      }
    | {
        type: 'modern'
        sky: Sky
        sunLight: THREE.DirectionalLight
      }
    | {
        type: 'none'
      } = { type: 'none' }
  protected _ambientLight: THREE.AmbientLight | null = null
  private readonly _waters = new Set<Water>()
  private _contactShadows: ContactShadows | null = null
  private _grass: Grass | null = null
  private _terrain: Terrain | null = null
  private _shoreline: Shoreline | null = null
  private _temporarySkyColor: { h: number; s: number; l: number } | null = null
  protected _isleMesh: THREE.Object3D | null = null

  protected get freeRoamObstacles(): THREE.Object3D[] {
    return [this.worldGroup]
  }
  protected _bikeRoi: Roi3D | null = null
  protected _motobkRoi: Roi3D | null = null
  protected _skateRoi: Roi3D | null = null
  protected _ambulanceRoi: Roi3D | null = null
  protected _towtruckRoi: Roi3D | null = null
  private _animationInfos: DTA.AnimationInfo[] = []
  private readonly _wdbWorldName: WdbWorldName | null
  private readonly _dtaWorldName: DtaWorldName | null
  private _currentVehicle: Vehicle | null = null
  private readonly _transitionSounds = new Map<string, AudioAction>()
  private _cachedAnimations = new Map<string, AnimationAction>()
  protected _cameraAnimationPlaying = false
  protected _jukeboxEntity: import('../lib/world/entities/jukebox').JukeBoxEntity | null = null

  public get currentVehicle(): Vehicle | null {
    return this._currentVehicle
  }

  public set currentVehicle(vehicle: Vehicle | null) {
    this._currentVehicle = vehicle
  }

  public override get drivingVehicle(): boolean {
    return this._currentVehicle != null
  }

  public get canExit(): boolean {
    const vehicleType = this._currentVehicle?.type
    if (['elevride', 'elevopen', 'seaview', 'observe', 'elevdown', 'garadoor', 'polidoor'].includes(this.name) || vehicleType === 'ambul' || vehicleType === 'towtk') {
      return false
    }
    return act1State.value !== 'pizza' && act1State.value !== 'ambulance' && act1State.value !== 'towtrack'
  }

  public setFlightMode(flying: boolean): void {
    if (this.playerMovement?.flightInfo != null) {
      this.playerMovement.flightMode = flying
    }
  }

  public abortMission(): void {}

  public get dashboard(): Dashboard {
    return this._dashboard
  }

  public cameraAnimationTriggerEnabled = true

  public set water(water: Water) {
    this._waters.add(water)
  }

  public get animationInfos(): DTA.AnimationInfo[] {
    return this._animationInfos
  }

  public getCachedAnimation(name: string): AnimationAction {
    const animation = this._cachedAnimations.get(name.toLowerCase())
    if (animation == null) {
      throw new Error(`Animation not found: ${name}`)
    }
    return animation
  }

  constructor(
    name: WorldName,
    {
      wdbWorldName,
      dtaWorldName,
      ignoreEntityClick,
    }: {
      wdbWorldName?: WdbWorldName
      dtaWorldName?: DtaWorldName
      ignoreEntityClick?: boolean
    } = {},
  ) {
    super(name, ignoreEntityClick ?? false)
    this._render.enableProbes()
    this._wdbWorldName = wdbWorldName ?? null
    this._dtaWorldName = dtaWorldName ?? null
  }

  protected async handleStartUpAction(action: SerialAction<ActionBase> | ParallelAction<ActionBase>, cb: ((child: ActionBase) => Promise<boolean>) | null = null): Promise<void> {
    for (const child of action.children) {
      if (cb != null && (await cb(child))) {
        continue
      }

      if (isBoundaryAction(child)) {
        this.boundaryManager.loadBoundaries(await getBoundaries(child))
      } else if (isActorAction(child) || isEntityAction(child)) {
        await this.handleActorAction(child)
      } else if (isAnimationAction(child)) {
        this._cachedAnimations.set(child.name.toLowerCase(), child)
      } else if (isAudioAction(child) && child.name.startsWith('TransitionSound')) {
        this._transitionSounds.set(child.name, child)
      } else if (child.name === 'SoundAndAnim') {
      } else if (child.presenter === 'LegoLoadCacheSoundPresenter' && isPositionalAudioAction(child)) {
        await this.cachePositionalAudio(child)
      } else {
        console.warn('Unknown action type:', child)
      }
    }
  }

  override async init(): Promise<void> {
    await super.init()
    const breathe = timeSlicer(0)

    if (getSettings().graphics.pbrMaterials) {
      void this._loadSkyProbe()
    }

    if (this._wdbWorldName != null) {
      this.worldGroup = await getWorld(this._wdbWorldName)
    }

    await breathe()
    this._plantGroup = await Plants.place(this, this._wdbWorldName === 'ACT2' ? Plants.World.ACT2 : this._wdbWorldName === 'ACT3' ? Plants.World.ACT3 : Plants.World.ACT1)
    await breathe()
    this.scene.add(this._plantGroup)
    if (import.meta.hot) {
      import.meta.hot.accept('../lib/world/plants', async newModule => {
        if (newModule == null) {
          return
        }
        this.scene.remove(this._plantGroup)
        this._plantGroup = await newModule.Plants.place(this, Plants.World.ACT1)
        this.scene.add(this._plantGroup)
      })
    }

    if (this._dtaWorldName != null) {
      this._animationInfos = await loadAnimationInfoFromDTA(this._dtaWorldName)
      for (const animationInfo of this._animationInfos) {
        animationInfo.active = this.name === 'act1'
      }
    }

    if (this._wdbWorldName === 'ACT1' || this._wdbWorldName === 'ACT2' || this._wdbWorldName === 'ACT3') {
      this.islandBuildings.attach()
    }

    if (getURLParam('generate-cubemap') === 'true') {
      await new Promise(resolve => setTimeout(resolve, 1000))

      const ambientLight = new THREE.AmbientLight(new THREE.Color(1, 1, 1), 2)
      this.scene.add(ambientLight)
      this.scene.background = new THREE.Color(1, 1, 1)

      const size = 1024
      const cubeRenderTarget = new THREE.WebGLCubeRenderTarget(size)
      const cubeCamera = new THREE.CubeCamera(0.1, 1000, cubeRenderTarget)
      cubeCamera.position.set(0, 10, 0)
      this.scene.add(cubeCamera)

      cubeCamera.update(engine.renderer, this.scene)

      const save = (canvas: HTMLCanvasElement, name: string): void => {
        canvas.toBlob((blob: Blob | null) => {
          if (blob) {
            const a: HTMLAnchorElement = document.createElement('a')
            a.href = URL.createObjectURL(blob)
            a.download = name
            a.click()
          }
        }, 'image/png')
      }

      ;[...Array(6).keys()].forEach((face: number) => {
        const buffer: Uint8Array = new Uint8Array(4 * size * size)
        engine.renderer.readRenderTargetPixels(cubeRenderTarget, 0, 0, size, size, buffer, face)

        const canvas: HTMLCanvasElement = document.createElement('canvas')
        canvas.width = size
        canvas.height = size

        const context: CanvasRenderingContext2D | null = canvas.getContext('2d')
        if (context) {
          const img = context.createImageData(size, size)
          img.data.set(buffer)
          context.putImageData(img, 0, 0)
        }

        save(canvas, `face_${face}.png`)
      })

      return
    }

    const settings = getSettings()
    this.scene.traverse(object => {
      if (object instanceof Water) {
        this._waters.add(object)
      }
    })
    this._applyFog(settings.graphics.distanceFog, settings.graphics.toneMapping === 'filmic' && settings.graphics.sun)
    this._applyContactShadows(settings.graphics.contactShadows, settings.graphics.shadows)
    this._createSun(settings.graphics.sun, settings.graphics.pbrMaterials)

    await breathe()
    // spell-checker: ignore brdg jailbrdg racebrdg
    for (const name of ['isle_hi', 'isle', 'isle_lo', 'inf-brdg', 'jailbrdg', 'racebrdg']) {
      const object = this.scene.getObjectByName(name)
      if (object == null || !(object instanceof THREE.Object3D)) {
        continue
      }
      if (['isle_hi', 'isle', 'isle_lo'].includes(name) && !object.visible) {
        continue
      }
      this._groundGroup.push(object)
    }
    const terrain = this._groundGroup.filter(object => object.name.startsWith('isle'))
    void manager.whenIdle().then(() => {
      for (const object of terrain) {
        alignRoadTiles(object)
      }
      this._terrain?.hookSurfaces(terrain)
    })
    const level = this._waters.size > 0 ? Math.max(...[...this._waters].map(waterSurfaceLevel)) : null
    if (settings.graphics.terrainDetail) {
      this._terrain = Terrain.create(engine.renderer, terrain, level)
      this._terrain?.hookSurfaces(this._groundGroup)
    }
    await breathe()
    if (settings.graphics.grass && this._grass == null) {
      const grass = await Grass.inSteps(terrain, breatheWhenDue)
      if (this._grass == null && getSettings().graphics.grass) {
        this._grass = grass
        this.scene.add(grass.group)
      } else {
        grass.dispose()
      }
    }
    await breathe()
    this._graphicsReady = true
    if (level != null) {
      this._shoreline = await bakeShoreline(engine.renderer, this.scene, level, terrain)
      for (const water of this._waters) {
        if (this._shoreline != null) {
          water.material.uniforms.islandShore.value = this._shoreline.texture
          water.material.uniforms.islandShoreBounds.value = this._shoreline.bounds
        }
      }
    }
    await breathe()
    this._applyPizzaSign()
    if (settings.graphics.pbrMaterials) {
      await manager.whenIdle()
      this._reserveEnvironment()
      if (settings.buildingInteriors3d && (this.name === 'act1' || this.name === 'elevride' || this.name === 'observe')) {
        this._captureAfterCompile = true
        return
      }
      await this._render.precompile(engine.renderer)
      await warmPrograms(engine.renderer)
      await warmTextures(engine.renderer, this.scene)
      engine.renderer.shadowMap.needsUpdate = true
      await this._captureEnvironment()
    }
  }

  private _captureAfterCompile = false

  public override async precompile(warmHidden?: () => boolean): Promise<void> {
    await super.precompile(warmHidden)
    if (this._captureAfterCompile) {
      engine.renderer.shadowMap.needsUpdate = true
      await this._captureEnvironment()
      this._captureAfterCompile = false
    }
  }

  private _graphicsReady = false
  private _contactShadowsOpacity: number | null = null

  private async _loadSkyProbe(): Promise<void> {
    manager.itemStart(SKY_PROBE)
    try {
      const faces = await Promise.all(
        [...Array(6).keys()].map(async face => {
          const response = await fetch(`hd/isle-cubemap/face_${face}.png`)
          return createImageBitmap(await response.blob(), { resizeWidth: SKY_PROBE_SIZE, resizeHeight: SKY_PROBE_SIZE, resizeQuality: 'high' })
        }),
      )
      const lightProbe = lightProbeFromFaces(faces, SKY_PROBE_SIZE)
      lightProbe.intensity = 0.1
      this.scene.add(lightProbe)
      for (const face of faces) {
        face.close()
      }
    } finally {
      manager.itemEnd(SKY_PROBE)
    }
  }

  private _environmentCapture = 0

  private async _captureEnvironment(): Promise<void> {
    const capture = ++this._environmentCapture
    const renderer = engine.renderer
    const target = new THREE.WebGLCubeRenderTarget(ENVIRONMENT_SIZE, { type: THREE.HalfFloatType })
    const camera = new THREE.CubeCamera(0.1, 1000, target)
    camera.position.set(-15, 10, -1)
    try {
      const wanted = (): boolean => capture === this._environmentCapture
      for (let n = 0; n < 6; ++n) {
        await frameBreak(renderer)
        if (!wanted()) {
          return
        }
        await renderWhenLinked(
          renderer,
          () => {
            const shadows = renderer.shadowMap.autoUpdate
            renderer.shadowMap.autoUpdate = shadows && n === 0
            try {
              this._render.batched(renderer, () => renderCubeFace(renderer, this.scene, camera, n))
            } finally {
              renderer.shadowMap.autoUpdate = shadows
            }
          },
          wanted,
        )
      }
      await frameBreak(renderer)
      const environment = await prefilterInSteps(renderer, target.texture, wanted)
      if (environment != null && wanted()) {
        this.replaceEnvironment(environment, 0.3)
      } else {
        environment?.dispose()
      }
    } finally {
      target.dispose()
    }
  }

  private _reserveEnvironment(): void {
    if (this.scene.environment == null) {
      this.replaceEnvironment(reserveEnvironment(engine.renderer, ENVIRONMENT_SIZE), 0)
    }
  }

  public override applyGraphicsSettings(): void {
    super.applyGraphicsSettings()
    if (!this._graphicsReady) {
      return
    }
    const graphics = getSettings().graphics
    this._applyFog(graphics.distanceFog, graphics.toneMapping === 'filmic' && graphics.sun)
    this._applyContactShadows(graphics.contactShadows, graphics.shadows)
    this._applyGrass(graphics.grass)
    if (graphics.sun !== (this._sun.type === 'modern')) {
      this._removeSun()
      this._createSun(graphics.sun, graphics.pbrMaterials)
      this._render.resetShadows()
      if (graphics.pbrMaterials) {
        void this._captureEnvironment()
      }
    }
  }

  private _applyFog(enabled: boolean, atmospheric: boolean): void {
    this.scene.userData.atmosphericFog = enabled && atmospheric
    if (!enabled) {
      this.scene.fog = null
      return
    }
    const [near, far] = atmospheric ? ATMOSPHERIC_FOG_RANGE : LINEAR_FOG_RANGE
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = near
      this.scene.fog.far = far
      return
    }
    this.scene.fog = new THREE.Fog(0xa8cddd, near, far)
  }

  private _applyContactShadows(enabled: boolean, shadows: boolean): void {
    const opacity = enabled ? (shadows ? 0.12 : 0.25) : null
    if (opacity === this._contactShadowsOpacity) {
      return
    }
    this._contactShadows?.dispose()
    this._contactShadows = opacity == null ? null : new ContactShadows(this.scene, opacity)
    this._contactShadowsOpacity = opacity
  }

  private _applyGrass(enabled: boolean): void {
    if (enabled === (this._grass != null)) {
      return
    }
    this._grass?.dispose()
    this._grass = enabled ? new Grass(this._groundGroup.filter(object => object.name.startsWith('isle'))) : null
    if (this._grass != null) {
      this.scene.add(this._grass.group)
    }
  }

  private _createSun(modern: boolean, pbrMaterials: boolean): void {
    if (modern) {
      const sky = new Sky()
      sky.scale.setScalar(10000)
      this.scene.add(sky)
      enhanceSky(sky)
      sky.material.uniforms.islandSkyExposure.value = SKY_EXPOSURE
      sky.material.uniforms.turbidity.value = 3
      sky.material.uniforms.rayleigh.value = 1.5
      sky.material.uniforms.mieCoefficient.value = 0.005
      sky.material.uniforms.mieDirectionalG.value = 0.8

      if (!pbrMaterials) {
        this._ambientLight = new THREE.AmbientLight()
        this.scene.add(this._ambientLight)
      }

      const sunLight = new THREE.DirectionalLight()
      configureShadow(sunLight, getSettings().graphics.shadows)
      this.scene.add(sunLight)

      this._sun = {
        type: 'modern',
        sunLight,
        sky,
      }
      if (this._temporarySkyColor == null) {
        this.scene.background = null
      }
    } else {
      this._ambientLight = new THREE.AmbientLight(new THREE.Color(0.3, 0.3, 0.3))
      this.scene.add(this._ambientLight)
      const sunLight = new THREE.PointLight(0xffffff, 1, 1000, 0)
      this.scene.add(sunLight)
      const directionalLight = new THREE.DirectionalLight(0xffffff)
      configureShadow(directionalLight, getSettings().graphics.shadows)
      this.scene.add(directionalLight)

      this._sun = {
        type: 'original',
        sunLight,
        directionalLight,
      }
    }
    this._updateSun()
  }

  private _removeSun(): void {
    this._ambientLight?.removeFromParent()
    this._ambientLight?.dispose()
    this._ambientLight = null
    switch (this._sun.type) {
      case 'modern':
        this._sun.sky.removeFromParent()
        this._sun.sky.geometry.dispose()
        this._sun.sky.material.dispose()
        this._sun.sunLight.removeFromParent()
        this._sun.sunLight.dispose()
        break
      case 'original':
        this._sun.sunLight.removeFromParent()
        this._sun.sunLight.dispose()
        this._sun.directionalLight.removeFromParent()
        this._sun.directionalLight.dispose()
        break
      case 'none':
        break
    }
    this._sun = { type: 'none' }
  }

  private readonly _mutedActorSounds = new Map<THREE.PositionalAudio, number>()

  protected setActorSoundsMuted(muted: boolean): void {
    for (const [sound, volume] of this._mutedActorSounds) {
      sound.gain.gain.value = muted ? 0 : volume
    }
  }

  public readonly islandBuildings = new IslandBuildings(this)
  public readonly ambient = new AmbientManager(this)
  public readonly extras = new ExtrasManager(this)
  private readonly _cityLights = new CityLights(this.scene, () => (this.hasWorldGroup ? [this.worldGroup, this._plantGroup] : [this._plantGroup]))

  public get navigationSpeed(): number {
    return this.playerMovement?.linearVelocity ?? 0
  }

  public override deactivate(): void {
    this.ambient.persist()
    this.toggleManagedAnimations(false)
    this.releaseHeldCharacters()
    this.extras.suspend()
    this._dashboard.clear()
    super.deactivate()
  }

  private _allowExtras = true

  public get allowExtras(): boolean {
    return this._allowExtras
  }

  public set allowExtras(value: boolean) {
    this._allowExtras = value
    if (!value) {
      this.extras.purge(true)
    }
  }

  public override async activate(composer: Composer, _param?: unknown): Promise<void> {
    super.activate(composer, _param)

    this._dashboard.activate(composer, this._render)
    this.extras.resume()
    this.ambient.restore()
    this.islandBuildings.refresh()

    this._applyPizzaSign()
  }

  private _applyPizzaSign(): void {
    const noPizzaSign = this.scene.getObjectByName('nopizza')?.children[0]
    if (noPizzaSign instanceof THREE.Mesh) {
      const action = engine.currentSaveGame.playerUnsafe === 'pepper' ? NoPizaz_Texture : NoPizza_Texture
      const texture = pizzaSignTextures.get(action.id) ?? createTexture(action)
      pizzaSignTextures.set(action.id, texture)
      if (noPizzaSign.material.map !== texture) {
        noPizzaSign.material.map = texture
      }
    }
  }

  public getVehicleRoi(vehicle: VehicleType): Roi3D | null {
    switch (vehicle) {
      case 'bike':
        return this._bikeRoi ?? null
      case 'moto':
        return this._motobkRoi ?? null
      case 'skate':
        return this._skateRoi ?? null
      case 'ambul':
        return this._ambulanceRoi ?? null
      case 'towtk':
        return this._towtruckRoi ?? null
      default:
        return null
    }
  }

  public placeVehicle(vehicle: VehicleType, boundaryName: string, src: number, srcScale: number, dst: number, _dstScale: number, ignoreSave = false): void {
    const vehicleRoi = this.getVehicleRoi(vehicle)
    if (vehicleRoi == null) {
      return
    }
    const { position, quaternion } = (() => {
      const vehiclePlacement = ignoreSave ? null : engine.currentSaveGame.getVehiclePlacement(vehicle)
      if (vehiclePlacement != null) {
        return vehiclePlacement
      }
      return this.boundaryManager.getObjectPlacement(boundaryName, src, srcScale, dst, _dstScale)
    })()
    vehicleRoi.moveRoiTo(position, quaternion)
  }

  protected _updateCameraProjection(position: [number, number, number], direction: [number, number, number], up: [number, number, number], fov: number) {
    if (this.applyCameraOverride()) {
      return
    }
    const mat = calculateTransformationMatrix(position, direction, up)
    mat.decompose(this.camera.position, this.camera.quaternion, this.camera.scale)
    this.camera.rotateY(Math.PI)
    if (this.useReferenceFov) {
      this.setReferenceFov(fov)
      return
    }
    this.camera.fov = fov
    this.camera.updateProjectionMatrix()
  }

  protected get _modernDayTime(): number {
    return (engine.elapsedTimeSeconds / SECONDS_PER_DAY + engine.currentSaveGame.sunPosition / NUM_ORIGINAL_LIGHTS) % 1
  }

  protected get _currentSunPosition(): number {
    switch (this._sun.type) {
      case 'original':
        return engine.currentSaveGame.sunPosition
      case 'modern':
        return Math.floor(this._modernDayTime * NUM_ORIGINAL_LIGHTS)
      case 'none':
        throw new Error('Invalid sun type')
    }

    throw new Error('Invalid sun type')
  }

  private _skyMood: SkyMood | null = null

  private get _targetSkyMood(): SkyMood {
    const { h, s } = engine.currentSaveGame.backgroundColor
    return skyMood(h, s)
  }

  private _fadeSkyMood(delta: number): void {
    const target = this._targetSkyMood
    this._skyMood = this._skyMood == null ? target : fadeSkyMood(this._skyMood, target, 1 - Math.exp(-delta * SKY_MOOD_RATE))
  }

  public get skyState(): { night: number; ambient: THREE.Color } {
    const mood = this._skyMood ?? this._targetSkyMood
    const ambient = new THREE.Color(0xa8cddd)
    if (this._sun.type === 'modern') {
      moodSkyColor(ambient, mood).multiplyScalar(1 + mood.glare * 0.3)
    } else if (this.scene.background instanceof THREE.Color) {
      ambient.copy(this.scene.background)
    }
    return { night: mood.night, ambient }
  }

  protected _updateSun(): void {
    this.scene.userData.dayPhase = this._sun.type === 'modern' ? this._modernDayTime : engine.currentSaveGame.sunPosition / (NUM_ORIGINAL_LIGHTS - 1)
    worldLight.value.setRGB(1, 1, 1)
    if (this._temporarySkyColor != null) {
      this._applySkyColor(this._temporarySkyColor)
    }

    switch (this._sun.type) {
      case 'original': {
        const index = engine.currentSaveGame.sunPosition
        applyLights(index, this._sun.sunLight, this._sun.directionalLight)
        if (getSettings().graphics.preset !== 'original') {
          this._sun.directionalLight.target.position.set(0, 0, 0)
          this._sun.directionalLight.position.copy(this._sun.sunLight.position)
        }
        for (const water of this._waters) {
          water.material.uniforms.sunDirection.value.copy(this._sun.sunLight.position).normalize()
        }
        if (this._temporarySkyColor == null) {
          this.applySavedSkyColor()
        }
        break
      }
      case 'modern': {
        const dayTime = this._modernDayTime
        const daylight = Math.sin(Math.PI * dayTime)
        const sunDir = SUN_RISE.clone()
          .multiplyScalar(Math.cos(Math.PI * dayTime))
          .addScaledVector(SUN_NOON, daylight)

        const mood = this._skyMood ?? this._targetSkyMood
        const light = moodLight(mood, worldLight.value)
        this._sun.sky.material.uniforms.sunPosition.value.copy(sunDir)
        this._sun.sky.visible = this._temporarySkyColor == null
        applySkyMood(this._sun.sky, mood, engine.elapsedTimeSeconds)

        const intensity = 0.25 + 0.75 * daylight
        const warm = new THREE.Color(0xff9f46)
        const cold = new THREE.Color(0xfffefa)
        const color = warm
          .clone()
          .lerp(cold, Math.min(1, daylight * 1.6))
          .lerp(cold, mood.night)
          .multiply(light)

        this.scene.environmentIntensity = ENVIRONMENT_INTENSITY * intensity * luminance(light)

        if (this._ambientLight != null) {
          this._ambientLight.intensity = 0.4
          this._ambientLight.color.copy(color)
        }

        const lightDir = sunDir.clone()
        lightDir.y = Math.max(lightDir.y, MINIMUM_LIGHT_HEIGHT)
        lightDir.normalize()

        this._sun.sunLight.target.position.set(0, 0, 0)
        this._sun.sunLight.position.copy(lightDir).multiplyScalar(100)
        this._sun.sunLight.intensity = intensity * (getSettings().graphics.pbrMaterials ? SUN_INTENSITY : 1)
        this._sun.sunLight.color.copy(color)

        const horizon = moodSkyColor(new THREE.Color(0xa8cddd).lerp(warm.lerp(cold, Math.min(1, daylight * 1.6)), 0.12 * (1 - mood.night)), mood).multiplyScalar((0.6 + intensity * 0.4) * (1 + mood.glare * 0.3))
        if (this.scene.fog != null && this._temporarySkyColor == null) {
          this.scene.fog.color.copy(horizon).multiplyScalar(this.scene.userData.atmosphericFog === true ? ATMOSPHERIC_FOG_RADIANCE : 1)
        }
        for (const water of this._waters) {
          water.material.uniforms.sunColor.value.copy(color).multiplyScalar(intensity * WATER_SUN_INTENSITY)
          water.material.uniforms.sunDirection.value.copy(sunDir)
          water.material.uniforms.islandSkyColor.value.copy(horizon)
        }
        break
      }
      case 'none':
        throw new Error('Invalid sun type')
    }
  }

  public setSkyHsv(h: number, s: number, v: number): void {
    engine.currentSaveGame.backgroundColor = { h, s, v }
    this.applySavedSkyColor()
  }

  private applySavedSkyColor = (): void => {
    const { h, s, v } = engine.currentSaveGame.backgroundColor
    this._applySkyColor({ h, s: v, l: s })
  }

  public setTemporarySkyColor(hsl: { h: number; s: number; l: number }): void {
    this._temporarySkyColor = hsl
    this._applySkyColor(hsl)
  }

  public resetTemporarySkyColor(): void {
    this._temporarySkyColor = null
    if (this._sun.type === 'original') {
      this.applySavedSkyColor()
    } else if (this._sun.type === 'modern') {
      this._sun.sky.visible = true
      this.scene.background = null
    }
  }

  private _applySkyColor(hsl: { h: number; s: number; l: number }): void {
    const color = new THREE.Color().setHSL(hsl.h, hsl.s, hsl.l).convertSRGBToLinear()
    this.scene.background = color
    this.scene.fog?.color.copy(color)
    if (this._sun.type === 'original') {
      const lightColor = new THREE.Color(Math.min(color.r * (1 / 0.23), 1), Math.min(color.g * (1 / 0.63), 1), Math.min(color.b * (1 / 0.85), 1))
      this._sun.directionalLight.color = lightColor
      this._sun.sunLight.color = lightColor
    }
  }

  public getGroundPosition(): THREE.Vector3 {
    throw new Error('Not implemented')
  }

  public placeOnGround(_object: THREE.Object3D) {
    throw new Error('Not implemented')
  }

  protected override get playerMovement(): PlayerMovement | null {
    return null
  }

  public override gesture(kind: import('../lib/input.ts').Gesture, event: NormalizedMouseEvent): void {
    super.gesture(kind, event)
    if (this.playerMovement != null && !this.isRunningCameraAnimation && !engine.input.mouseWasd && kind !== 'click') {
      this.playerMovement.navigation.setTargets((event.normalizedX + 1) * 320, (1 - event.normalizedY) * 240, kind !== 'dragEnd')
    }
  }

  protected override handleSkipKey(): void {
    this.toggleManagedAnimations(true)
    this._cameraAnimationPlaying = this.isRunningCameraAnimation
  }

  private readonly _heldCharacters = new Set<CharacterName>()
  private releaseHeldCharacters(): void {
    for (const name of this._heldCharacters) {
      this.findRoi(name)?.actor?.releaseSuspension()
      this.releaseActor(name)
    }
    this._heldCharacters.clear()
  }
  protected override onAnimationCharactersFinished(names: readonly string[], managed: boolean, localActors: boolean): void {
    if (!managed) {
      return
    }
    if (!localActors) {
      for (const name of names) {
        if (isCharacterName(name) && !this._heldCharacters.has(name)) {
          void this.getCharacter(name)
          this._heldCharacters.add(name)
        }
      }
      return
    }
    const held = [...this._heldCharacters]
    for (const name of held) {
      this.findRoi(name)?.actor?.releaseSuspension()
    }
    if (this.allowExtras) {
      this.extras.adoptCharacters([...new Set([...names, ...held])])
      this.extras.borrowForAnimation(held.filter(name => !names.includes(name)))()
    }
    this.releaseHeldCharacters()
  }

  public playHeldCameraAnimation(action: RunAnimationAction): Promise<void> {
    return this.playCameraAnimation(action, undefined, undefined, false, undefined, [], false)
  }

  protected override playAnimationTransitionSound(kind: 'start' | 'end'): void {
    const action = this._transitionSounds.get(kind === 'start' ? 'TransitionSound2' : 'TransitionSound1')
    if (action != null && engine.hasWorld && engine.currentWorld === this) {
      void this.playAudio(action, 'effects')
    }
  }
  public async playDebugAnimation(action: RunAnimationAction, followCamera: boolean): Promise<void> {
    if (followCamera) {
      await this.playCameraAnimation(action, undefined, undefined, false, undefined, [], true, true)
      return
    }
    const info = this.animationInfos.find(info => info.objectId === action.id)
    const finish = info == null ? () => {} : this.ambient.begin(info)
    try {
      await this.playAnimation(action, { managed: true, ignoreCamera: true, transitionSounds: true })
    } finally {
      finish()
    }
  }

  public async getRunAnimation(id: number): Promise<RunAnimationAction | null> {
    const script = this.name === 'act2' ? await import('../actions/act2main') : this._dtaWorldName === 'ACT3' ? await import('../actions/act3') : await import('../actions/isle')
    return Object.values(script).find((action): action is RunAnimationAction => isRunAnimationAction(action) && action.id === id) ?? null
  }

  public async playCameraAnimation(action: RunAnimationAction, animationInfo?: DTA.AnimationInfo, location?: Location, lockOnly = false, anchorRoi?: Roi3D, holdManagedActorNames: readonly string[] = [], localActors = true, transitionSounds = this.name === 'act2' || this.name === 'act3'): Promise<void> {
    if (animationInfo == null) {
      animationInfo = this.animationInfos.find(a => a.objectId === action.id)
      if (animationInfo == null) {
        throw new Error(`Animation info not found for action ${action.name}`)
      }
      location = locations.at(animationInfo.location)
    }

    this.playerMovement?.resetVelocities()

    if (localActors && needsJailedBrickster(this.name, animationInfo.name, animationInfo.modelInfo)) {
      await this.extras.ensureJailedBrickster()
    }
    this._cameraAnimationPlaying = true
    const finish = this.ambient.begin(animationInfo, localActors, holdManagedActorNames)
    const previousPosition = this.camera.position.clone()
    const previousQuaternion = this.camera.quaternion.clone()
    if (location != null) {
      location.animationPlayedAtLocation = true
    }
    const extraTracks = lockOnly
      ? undefined
      : (() => {
          if (location == null || !animationInfo.hasCameraAnimation) {
            return undefined
          }
          const matrix = calculateTransformationMatrix(location.position, location.direction, location.up)
          const position = new THREE.Vector3()
          const quaternion = new THREE.Quaternion()
          matrix.decompose(position, quaternion, new THREE.Vector3())
          // for some reason we need to rotate yaw by 180 degrees
          const rotationQuaternion = new THREE.Quaternion()
          rotationQuaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)
          quaternion.premultiply(rotationQuaternion)
          quaternion.normalize()
          const cameraQuaternion = new THREE.Quaternion()
          cameraQuaternion.copy(this.camera.quaternion)
          cameraQuaternion.normalize()
          // ensure shortest path
          if (cameraQuaternion.dot(quaternion) < 0) {
            quaternion.x *= -1
            quaternion.y *= -1
            quaternion.z *= -1
            quaternion.w *= -1
          }
          return [
            new THREE.VectorKeyframeTrack('camera.position', [0, 1], [this.camera.position.x, this.camera.position.y, this.camera.position.z, position.x, position.y, position.z]),
            new THREE.QuaternionKeyframeTrack('camera.quaternion', [0, 1], [this.camera.quaternion.x, this.camera.quaternion.y, this.camera.quaternion.z, this.camera.quaternion.w, quaternion.x, quaternion.y, quaternion.z, quaternion.w]),
          ]
        })()
    return this.playAnimation(action, {
      managed: true,
      transitionSounds,
      localActors,
      anchorRoi,
      holdManagedActorNames,
      capturesPlayer: lockOnly || animationInfo.hasCameraAnimation,
      animationLocation: animationInfo.location,
      extraTracks,
      lockCamera: lockOnly || extraTracks != null,
    }).finally(() => {
      finish()
      this._cameraAnimationPlaying = false
      if (animationInfo.hasCameraAnimation && this.boundaryManager.getBoundaryFromPosition(this.camera.position.clone().add(new THREE.Vector3(0, 1, 0))) == null) {
        this.camera.position.copy(previousPosition)
        this.camera.quaternion.copy(previousQuaternion)
      }
    })
  }

  public async handleActorAction(action: ActorAction | EntityAction): Promise<Actor | null> {
    let model: Roi3D | Character | null = null
    const modelName = getExtraValue(action.children[0], 'DB_CREATE')
    if (modelName != null) {
      const roi = this.findRoi(modelName)
      if (roi == null) {
        console.warn(`Model not found: ${modelName}`)
        return null
      }
      model = roi
    }
    const characterName = getExtraValue(action.children[0], 'AUTO_CREATE')
    if (characterName != null) {
      if (model != null) {
        throw new Error('Actor action with both model and character is not supported')
      }
      model = await this.getCharacter(characterName.toLowerCase() as CharacterName)
    }
    if (model == null) {
      model = await getModel(action.children[0])
      for (const subModel of model.getAllModels()) {
        this.worldGroup.add(subModel)
      }
    }
    if (model == null) {
      console.warn('Action without model is not supported', action)
      return null
    }
    const visibility = getExtraValue(action, 'Visibility')
    if (visibility != null) {
      model.visible = visibility.toLowerCase() !== 'false'
    }
    let positionalAudio: THREE.PositionalAudio | null = null
    const sound = getExtraValue(action, 'Sound')
    if (sound != null) {
      if (!(model instanceof Roi3D)) {
        console.warn('Cannot attach sound to character', action)
        return null
      }
      try {
        positionalAudio = await this.playPositionalAudio(sound.toLowerCase(), model.model)
      } catch (error) {
        console.warn('Failed to play sound', error)
      }
    }
    const mute = getExtraValue(action, 'Mute')
    if (mute != null && positionalAudio != null) {
      this._mutedActorSounds.set(positionalAudio, positionalAudio.gain.gain.value)
      positionalAudio.gain.gain.value = 0
    }
    const path = getExtraValue(action, 'Path')
    let destination: {
      boundary: Boundary
      edge: Edge
      scale: number
    } | null = null
    if (path != null) {
      const pathMatch = path.match(/^([^;]+);([^;]+);([^;]+);([^;]+);([^;]+)$/)
      if (!pathMatch) {
        console.warn(`Path string does not match expected format: ${path}`)
        return null
      }
      const pathId = pathMatch[1]
      const src = Number.parseFloat(pathMatch[2])
      const srcScale = Number.parseFloat(pathMatch[3])
      const dst = Number.parseFloat(pathMatch[4])
      const dstScale = Number.parseFloat(pathMatch[5])
      const { position, quaternion, ...rest } = this.boundaryManager.getObjectPlacement(pathId, src, srcScale, dst, dstScale)
      model.moveRoiTo(position, quaternion)
      destination = {
        boundary: rest.boundary,
        edge: rest.destinationEdge,
        scale: dstScale,
      }
    }
    const objectScript = getExtraValue(action, 'Object')
    if (objectScript == null) {
      return null
    }
    if (!(model instanceof Roi3D)) {
      console.warn('Cannot attach object script to character', action)
      return null
    }

    let entity: Entity | null = null
    switch (objectScript) {
      case 'CaveEntity':
        entity = new (await import('../lib/world/entities/cave')).CaveEntity(model, this)
        break
      case 'JailEntity':
        entity = new (await import('../lib/world/entities/jail')).JailEntity(model, this)
        break
      case 'GasStationEntity':
        entity = new (await import('../lib/world/entities/gas-station')).GasStation(model, this)
        break
      case 'InfoCenterEntity':
        entity = new (await import('../lib/world/entities/info-center')).InfoCenter(model, this)
        break
      case 'PoliceEntity':
        entity = new (await import('../lib/world/entities/police')).Police(model, this)
        break
      case 'HospitalEntity':
        entity = new (await import('../lib/world/entities/hospital')).Hospital(model, this)
        break
      case 'BeachHouseEntity':
        entity = new (await import('../lib/world/entities/beach-house')).BeachHouseEntity(model, this)
        break
      case 'RaceStandsEntity':
        entity = new (await import('../lib/world/entities/race-stands')).RaceStandsEntity(model, this)
        break
      case 'JukeBoxEntity':
        entity = new (await import('../lib/world/entities/jukebox')).JukeBoxEntity(model, this)
        this._jukeboxEntity = entity as import('../lib/world/entities/jukebox').JukeBoxEntity
        break
    }
    if (entity != null) {
      const matrix = calculateTransformationMatrix([-action.location[0], action.location[1], action.location[2]], [-action.direction[0], action.direction[1], action.direction[2]], [-action.up[0], action.up[1], action.up[2]])
      const position = new THREE.Vector3()
      const quaternion = new THREE.Quaternion()
      matrix.decompose(position, quaternion, new THREE.Vector3())
      model.moveRoiTo(position, quaternion)
      const clickEntity = entity
      this.addClickListener(clickEntity.roi, object => (this.ignoreEntityClick ? null : clickEntity.clickAction(object)))
    }

    let actor: Actor | null = null
    switch (objectScript) {
      case 'Doors':
        actor = new (await import('../lib/world/actors/door')).Door(model, this)
        break
      case 'Bike':
        actor = new (await import('../lib/world/actors/bike')).Bike(model, this)
        break
      case 'SkateBoard':
        actor = new (await import('../lib/world/actors/skateboard')).Skateboard(model, this)
        break
      case 'Motocycle':
        actor = new (await import('../lib/world/actors/motocycle')).Motocycle(model, this)
        break
      case 'Ambulance':
        actor = new (await import('../lib/world/actors/ambulance')).Ambulance(model, this)
        break
      case 'TowTrack':
        actor = new (await import('../lib/world/actors/towtrack')).TowTrack(model, this)
        break
      case 'LegoJetski':
        actor = new (await import('../lib/world/actors/jetski-racer.ts')).JetskiRacer(model, this)
        break
      case 'LegoJetskiRaceActor':
        actor = new (await import('../lib/world/actors/jetski-racer.ts')).JetskiRaceActor(model, this)
        break
      case 'BumpBouy':
        actor = new (await import('../lib/world/actors/bump-buoy.ts')).BumpBuoy(model, this)
        break
      case 'LegoRaceCar':
        actor = new (await import('../lib/world/actors/race-car')).RaceCar(model, this)
        break
      case 'RaceSkel':
        actor = new (await import('../lib/world/actors/race-skel')).RaceSkel(model, this)
        break
      case 'Pizzeria':
        actor = new (await import('../lib/world/actors/pizzeria')).Pizzeria(model, this)
        break
      case 'Pizza':
        actor = new (await import('../lib/world/actors/pizza')).Pizza(model, this)
        break
      case 'Act2PoliceStation':
        entity = new (await import('../lib/world/entities/act2-police')).Act2Police(model)
        break
      case 'Helicopter':
        actor = new (await import('../lib/world/actors/helicopter')).Helicopter(model, this)
        break
      case 'Act3Actor':
        actor = new (await import('../lib/world/actors/act3actor')).Act3Actor(model, this)
        break
      case 'Act3Cop':
        actor = new (await import('../lib/world/actors/act3cop')).Act3Cop(model, this)
        break
      case 'Act3Brickster':
        actor = new (await import('../lib/world/actors/act3brickster')).Act3Brickster(model, this)
        break
      case 'Act3Shark':
        actor = new (await import('../lib/world/actors/act3shark')).Act3Shark(model, this)
        break
      case 'Act2Actor':
        actor = new (await import('../lib/world/actors/act2actor')).Act2Actor(model, this)
        break
      case 'Act2GenActor':
        actor = new (await import('../lib/world/actors/act2gen')).Act2Gen(model, this)
        break
      case 'Act2Brick':
        actor = new (await import('../lib/world/actors/act2brick')).Act2Brick(model, this)
        break
    }

    if (actor == null && entity == null) {
      console.warn(`Actor or entity not found: ${objectScript}`)
      return null
    }

    if (actor instanceof PathActor && destination != null) {
      actor.setCurrentDestination(destination)
    }

    if (getExtraValue(action, 'COLLIDE_BOX') != null) {
      if (actor == null) {
        throw new Error('COLLIDE_BOX can only be used with actors')
      }
      actor.colliderType = ColliderType.Box
    }

    const speed = getExtraValue(action, 'Speed')
    if (speed != null) {
      if (actor == null) {
        throw new Error('Speed can only be used with actors')
      }
      actor.speed = Number.parseFloat(speed)
    }

    const animation = getExtraValue(action, 'Animation')
    if (animation != null) {
      if (actor == null) {
        throw new Error('Animation can only be used with actors')
      }
      const parts = animation
        .split(',')[0]
        .split(/[:;]/)
        .filter(part => part.length > 0)
      for (let n = 0; n + 1 < parts.length; n += 2) {
        const animationName = parts[n]
        const speed = Number.parseFloat(parts[n + 1])
        const animationAction = this._cachedAnimations.get(animationName.toLowerCase())
        if (animationAction == null) {
          continue
        }
        if (Number.isFinite(speed)) {
          await actor.addAnimationAction(speed, animationAction)
        }
      }
    }

    if (actor != null) {
      await this.registerActor(actor)
    }

    return actor
  }

  public override resize(width: number, height: number): void {
    super.resize(width, height)
  }

  public override canCaptureMouse(event: NormalizedMouseEvent): boolean {
    return super.canCaptureMouse(event) && !this._dashboard.test(event)
  }

  public override async pointerDown(event: NormalizedMouseEvent): Promise<void> {
    if (this._dashboard.pointerDown(event)) {
      return
    }
    await super.pointerDown(event)
  }

  public override pointerUp(event: NormalizedMouseEvent): void {
    super.pointerUp(event)
    this._dashboard.pointerUp()
  }

  public override get gamepadBindings(): GamepadBindings {
    if (!this.drivingVehicle) {
      return {}
    }
    const release = () => this._dashboard.pointerUp()
    const flying = this.playerMovement?.flightMode ?? false
    return {
      ...(!flying && this._dashboard.has('exit') ? { b: { label: 'Get out', press: () => this._dashboard.trigger('exit'), release } } : {}),
      ...(this._dashboard.has('horn') ? { y: { label: 'Horn', press: () => this._dashboard.trigger('horn'), release } } : {}),
      ...(this._dashboard.has(flying ? 'land' : 'takeoff') ? { rb: { label: flying ? 'Land' : 'Take off', press: () => this._dashboard.trigger(flying ? 'land' : 'takeoff'), release } } : {}),
    }
  }

  protected override get debugTime(): number | null {
    if (this._sun.type === 'modern') {
      return this._modernDayTime
    }
    return null
  }

  private _approach: { curve: THREE.Curve<THREE.Vector3>; from: THREE.Quaternion; to: THREE.Quaternion; turn: number; elapsed: number; duration: number; entering: boolean; resolve: () => void } | null = null

  private outside(eye: THREE.Vector3, out: THREE.Vector3, distances: readonly number[]): THREE.Vector3 {
    for (const distance of distances) {
      const start = eye.clone().addScaledVector(out, distance)
      if (this.boundaryManager.getBoundaryFromPosition(start) != null) {
        return this.playerMovement?.getGroundPosition(start) ?? start
      }
    }
    return eye.clone()
  }

  public async approach(building: THREE.Object3D, exit: SpawnLocation | null): Promise<boolean> {
    if (!getSettings().buildingInteriors3d || this.currentVehicle != null) {
      return false
    }
    engine.holdInput()
    this._approach?.resolve()
    const camera = this.camera
    camera.updateMatrixWorld()
    const local = (point: THREE.Vector3): THREE.Vector3 => (camera.parent == null ? point : camera.parent.worldToLocal(point))
    if (exit == null) {
      const target = local(new THREE.Box3().setFromObject(building).getCenter(new THREE.Vector3()))
      const reach = Math.min(APPROACH_PUSH, camera.position.distanceTo(target) * 0.5)
      const end = camera.position.clone().addScaledVector(target.clone().sub(camera.position).normalize(), reach)
      const facing = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(camera.position, target, camera.up))
      await this.runApproach(new THREE.LineCurve3(camera.position.clone(), end), camera.quaternion.clone().slerp(facing, 0.6), 1, 0.6, false)
      return false
    }
    const placement = this.boundaryManager.getObjectPlacementFromLocation(exit)
    const out = new THREE.Vector3(0, 0, -1).applyQuaternion(placement.quaternion).setY(0).normalize()
    const door = placement.position.clone().add(new THREE.Vector3(0, APPROACH_EYE, 0))
    const facing = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(door, door.clone().sub(out), camera.up))
    const offset = camera.getWorldPosition(new THREE.Vector3()).sub(door)
    if (offset.length() > APPROACH_NEAR || offset.dot(out) < APPROACH_FRONT) {
      if (exit !== 'infocenterExited') {
        await engine.transition({ keepMusic: true })
      }
      camera.position.copy(local(this.outside(door, out, APPROACH_RUN_UPS)))
      camera.quaternion.copy(facing)
      if (exit !== 'infocenterExited') {
        engine.finishTransition()
        engine.holdInput()
      }
    }
    const lead = local(this.outside(door, out, APPROACH_LEADS))
    const probe = new THREE.Raycaster(door.clone().addScaledVector(out, APPROACH_STOP), out.clone().negate(), 0, APPROACH_REACH)
    probe.camera = camera
    const belongs = (object: THREE.Object3D | null): boolean => object != null && (object === building || (building.name !== '' && object.name.startsWith(building.name)) || belongs(object.parent))
    const facade = probe.intersectObjects(this.scene.children, true).find(hit => hit.object instanceof THREE.Mesh && hit.object.visible && belongs(hit.object))
    const end = local(door.clone().addScaledVector(out, facade == null ? APPROACH_STOP : APPROACH_STOP - facade.distance + APPROACH_NOSE))
    const points = camera.position.distanceTo(lead) < 1 || camera.position.distanceTo(end) < lead.distanceTo(end) ? [camera.position.clone(), end] : [camera.position.clone(), lead, end]
    const curve = points.length === 2 ? new THREE.LineCurve3(points[0], points[1]) : new THREE.CatmullRomCurve3(points, false, 'centripetal')
    await this.runApproach(curve, facing, 0.7, THREE.MathUtils.clamp(curve.getLength() / APPROACH_SPEED, 0.8, 2.4), facade != null)
    return facade != null
  }

  private runApproach(curve: THREE.Curve<THREE.Vector3>, to: THREE.Quaternion, turn: number, duration: number, entering: boolean): Promise<void> {
    return new Promise(resolve => {
      this._approach = { curve, from: this.camera.quaternion.clone(), to, turn, elapsed: 0, duration, entering, resolve }
    })
  }

  private updateApproach(delta: number): void {
    const approach = this._approach
    if (approach == null) {
      return
    }
    approach.elapsed += delta
    const progress = Math.min(1, approach.elapsed / approach.duration)
    const eased = approach.entering ? progress * progress * (2 - progress) : progress * progress * (3 - 2 * progress)
    approach.curve.getPointAt(eased, this.camera.position)
    this.camera.quaternion.slerpQuaternions(approach.from, approach.to, THREE.MathUtils.smoothstep(progress, 0, approach.turn))
    this.motionBlurAlways = true
    if (progress >= 1) {
      this._approach = null
      this.motionBlurAlways = false
      approach.resolve()
    }
  }

  public override continueView(source: World): void {
    super.continueView(source)
    if (source instanceof IsleBase) {
      const time = [...source._waters][0]?.material.uniforms.time.value
      for (const water of this._waters) {
        water.material.uniforms.time.value = time ?? water.material.uniforms.time.value
      }
    }
  }

  public override update(delta: number): void {
    super.update(delta)
    this.updateApproach(delta)

    this._fadeSkyMood(delta)
    this._updateSun()
    this._cityLights.update(delta, (this._skyMood ?? this._targetSkyMood).night, this.camera)
    this.ambient.tick(delta)
    this.extras.tick(delta)

    for (const water of this._waters) {
      water.material.uniforms.time.value += delta * 0.35
    }
    this._grass?.update(this.camera, delta)
    if (this._contactShadows != null) {
      const sources = new Set<Roi3D>([...this.actors.map(actor => actor.roi), ...this.characters])
      for (const vehicle of ['bike', 'moto', 'skate', 'ambul', 'towtk'] as const) {
        const roi = this.getVehicleRoi(vehicle)
        if (roi != null) {
          sources.add(roi)
        }
      }
      this._contactShadows.update(sources, this._groundGroup, this.camera, engine.elapsedTimeSeconds)
    }
  }

  public override dispose(): void {
    this._approach?.resolve()
    this._approach = null
    this._dashboard.dispose()
    this._contactShadows?.dispose()
    this._grass?.dispose()
    this._terrain?.dispose()
    this._shoreline?.texture.dispose()
    this._waters.clear()
    this._cityLights.dispose()
    super.dispose()
  }
}
