import * as THREE from 'three'
import { LightProbeGenerator } from 'three/examples/jsm/lights/LightProbeGenerator.js'
import {
  type ActionBase,
  type ActorAction,
  type AnimationAction,
  type AudioAction,
  type ControlAction,
  type EntityAction,
  getExtraValue,
  getExtraValues,
  type ImageAction,
  isActorAction,
  isAnimationAction,
  isControlAction,
  isImageAction,
  type ParallelAction,
  type RunAnimationAction,
  type SerialAction,
} from '../action-types'
import { parse3DAnimation } from '../assets/animation'
import { createImageSprite } from '../assets/canvas-sprite'
import { type Control, type ControlEvent, ControlsCollection } from '../assets/control'
import { getAction } from '../assets/load'
import { getWorld } from '../assets/model'
import type { SpawnLocation } from '../assets/spawn-location'
import { createTextureAsync } from '../assets/texture'
import type { Composer } from '../effect/composer'
import { programSkips, withoutLinkWaits } from '../effect/deferred-programs.ts'
import { environmentInSteps, getEnvironmentGenerator } from '../effect/environment.ts'
import { engine, getURLParam, type NormalizedMouseEvent } from '../engine'
import { takeWalkArrival } from '../interiors/arrivals.ts'
import { BuildingInterior, hasBuildingInterior } from '../interiors/building-interior.ts'
import { CabinRender, findCabin } from '../interiors/cabin-render.ts'
import { captureOwnWallsInSteps, lightFromCapture } from '../interiors/kit/indoor.ts'
import { OverlayRender } from '../interiors/overlay-surfaces.ts'
import { captureCabinLight, lightCabin } from '../interiors/rooms/elevator/cabin.ts'
import { shareHallEnvironment } from '../interiors/rooms/rotunda/environment.ts'
import { isRotundaView } from '../interiors/rooms/rotunda/view-camera.ts'
import { radio } from '../radio.ts'
import { getSettings } from '../settings'
import { switchWorld } from '../switch-world'
import { gpuSettled, programsLinked, warmInSlices, warmPrograms, warmTextures } from '../warm-up.ts'
import type { CharacterName } from './character'
import { configureShadow } from './lighting.ts'
import type { NormalWorld, World, WorldName, WorldSpawn } from './world'

const isTriple = (value: unknown): value is [number, number, number] => Array.isArray(value) && value.length === 3 && value.every(entry => typeof entry === 'number')

const isRoomCamera = (value: unknown): value is { position: [number, number, number]; target: [number, number, number]; fov: number; shift?: number; roll?: number } =>
  value != null && typeof value === 'object' && 'position' in value && 'target' in value && 'fov' in value && isTriple(value.position) && isTriple(value.target) && typeof value.fov === 'number'

interface Stance {
  position: THREE.Vector3
  quaternion: THREE.Quaternion
}

const STROLL_STEP = 0.05
const ARRIVAL_DURATION = 1.1
const DEPARTURE_DURATION = 0.9
const DOOR_REACH = 0.9
const ARRIVAL_DISTANCE: Partial<Record<WorldName, number>> = { police: 2.6, garage: 3, hospital: 2.4, copter: 2, dunecar: 2, jetski: 2, racecar: 2 }

let captureTarget: THREE.WebGLRenderTarget | null = null
let cabinLight: Promise<THREE.WebGLRenderTarget> | null = null

const compileForCapture = async (scene: THREE.Object3D, camera: THREE.Camera): Promise<void> => {
  const renderer = engine.renderer
  captureTarget ??= new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
  const target = renderer.getRenderTarget()
  renderer.setRenderTarget(captureTarget)
  const compiled = renderer.compileAsync(scene, camera)
  renderer.setRenderTarget(target)
  await compiled
  await warmPrograms(renderer)
  await warmTextures(renderer, scene)
}

const CAPTURE_ATTEMPTS = 3

const captureWhenLinked = async (capture: () => THREE.WebGLRenderTarget): Promise<THREE.WebGLRenderTarget> => {
  const renderer = engine.renderer
  for (let n = 0; n < CAPTURE_ATTEMPTS; ++n) {
    const skips = programSkips()
    const target = withoutLinkWaits(capture)
    if (programSkips() === skips) {
      return target
    }
    target.dispose()
    await programsLinked(renderer)
    await warmPrograms(renderer)
    await gpuSettled(renderer)
  }
  return capture()
}

export class Building {
  private _world: World | null = null
  private _backgroundMusic?: AudioAction
  private _render = new OverlayRender()
  private readonly _cabin = new CabinRender()
  private _controls = new ControlsCollection(this._render)
  private readonly _interior = new BuildingInterior()
  private _exitSpawnPoint?: {
    world: WorldSpawn
    control: string
    animation?: RunAnimationAction
  }

  private _exiting = false
  private _stroll: { elapsed: number; duration: number; from: Stance; to: Stance; easing: (t: number) => number; done: () => void } | null = null
  private _arrival = 0
  private _exitImmediatelyIfRunning = false

  constructor() {
    this._controls.onButtonClicked = (buttonName, event) => {
      if (this._exitSpawnPoint != null && buttonName.endsWith(this._exitSpawnPoint.control)) {
        if (this._exiting) {
          this._world?.skipAllRunningAnimations(true)
          return true
        }
        this._exiting = true
        const spawn = this._exitSpawnPoint.world
        const hadRunning = this._world?.hasRunningAnimations ?? false
        this._world?.skipAllRunningAnimations(true)
        const animation = hadRunning && this._exitImmediatelyIfRunning ? null : this._exitSpawnPoint.animation
        const promise = animation != null && this._world != null ? this._world.playAnimation(animation) : Promise.resolve()
        void promise.then(() => {
          if (this._exiting) {
            void this.leaveThroughDoor(spawn, buttonName)
          }
        })
        return true
      }

      if (buttonName.endsWith('Radio_Ctl')) {
        this.onRadioToggle()
        radio.toggle(() => this.getControl(buttonName)?.resetToggle())
        return true
      }

      return this.onButtonClicked(buttonName, event)
    }
  }

  public onRadioToggle: () => void = () => {}

  public onButtonClicked: (buttonName: string, event: ControlEvent) => boolean = _buttonName => false

  public getControl(name: string): Control | null {
    return this._controls.getControl(name)
  }

  public async init({
    world,
    startUpAction,
    backgroundMusic,
    exitSpawnPoint,
    noLights,
    skipWdbWorld,
    exitImmediatelyIfRunning = false,
  }: {
    world: World
    startUpAction:
      | ParallelAction<ActorAction | EntityAction | ImageAction | AnimationAction | ControlAction | AudioAction | ActionBase, 'LegoWorldPresenter'>
      | SerialAction<ActorAction | EntityAction | ImageAction | AnimationAction | ControlAction | AudioAction, 'LegoWorldPresenter'>
      | ParallelAction<ActorAction | EntityAction | ImageAction | AnimationAction | ControlAction | AudioAction, null>
    backgroundMusic?: AudioAction
    exitSpawnPoint?:
      | {
          spawn: SpawnLocation
          control?: string
          animation?: RunAnimationAction
        }
      | {
          world: NormalWorld
          control?: string
          animation?: RunAnimationAction
        }
    exitImmediatelyIfRunning?: boolean
    skipWdbWorld?: boolean
    noLights?: boolean
  }): Promise<void> {
    this._exitImmediatelyIfRunning = exitImmediatelyIfRunning
    this._exitSpawnPoint =
      exitSpawnPoint == null
        ? undefined
        : (() => {
            const control = exitSpawnPoint?.control ?? 'Door_Ctl'
            return { world: exitSpawnPoint, control, animation: exitSpawnPoint.animation }
          })()

    this._world = world
    this._backgroundMusic = backgroundMusic
    world.onDispose(() => {
      this._interior.clear()
      this._render.dispose()
      this._cabin.dispose()
    })
    world.onUpdate(delta => this.updateStroll(delta))
    world.onPrecompile(() => {
      if (this.hasInterior && !this.roomInIsland) {
        this.isolateRoomLighting()
      }
    })
    const interior = await this.showInterior(world)

    const worldName = getExtraValue(startUpAction, 'World')?.trim()
    if (worldName != null && !skipWdbWorld) {
      world.worldGroup = await getWorld(worldName as Parameters<typeof getWorld>[0])
      if (!getSettings().graphics.pbrMaterials && !interior) {
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.8)
        world.scene.add(ambientLight)
      }

      if (noLights !== true && !interior) {
        const sunLight = new THREE.PointLight(0xffffff, 1, 1000, 0)
        world.scene.add(sunLight)
        const directionalLight = new THREE.DirectionalLight(0xffffff)
        configureShadow(directionalLight, getSettings().graphics.shadows)
        world.scene.add(directionalLight)
      }
    }

    const initPromises: Promise<void>[] = []
    for (const child of startUpAction.children) {
      if (isImageAction(child) && (child.name.endsWith('Background_Bitmap') || child.name.endsWith('Background')) && interior) {
        this.addReferenceOverlay(child)
      } else if (isImageAction(child) && (child.name.endsWith('Background_Bitmap') || child.name.endsWith('Background'))) {
        const background = createImageSprite(child)
        background.position.z = -1
        background.material.transparent = true
        this._render.scene.add(background)

        if (getSettings().graphics.pbrMaterials) {
          void createTextureAsync(child).then(async texture => {
            world.replaceEnvironment(getEnvironmentGenerator(engine.renderer).fromEquirectangular(texture), 0.1)
            const cubeRenderTarget = new THREE.WebGLCubeRenderTarget()
            try {
              cubeRenderTarget.fromEquirectangularTexture(engine.renderer, texture)
              world.scene.add(await LightProbeGenerator.fromCubeRenderTarget(engine.renderer, cubeRenderTarget))
            } finally {
              cubeRenderTarget.dispose()
            }
          })
        }
      }

      if (isAnimationAction(child) && child.name === 'ConfigAnimation') {
        initPromises.push(
          getAction(child).then(action => {
            const animation = parse3DAnimation(action)
            world.setupCameraForAnimation(animation.tree)
          }),
        )
      }

      if (isControlAction(child)) {
        initPromises.push(this._controls.addControl(child))
      }

      if (isActorAction(child)) {
        const extraValues = getExtraValues(child.children[0])
        const actorName = extraValues.get('AUTO_CREATE')
        extraValues.delete('AUTO_CREATE')
        const visibility = extraValues.get('Visibility')
        extraValues.delete('Visibility')
        if (extraValues.size > 0) {
          throw new Error(`Invalid keys for actor ${child.children[0]} found`)
        }
        if (actorName != null) {
          const actor = await this._world.getCharacter(actorName.toLowerCase() as CharacterName)
          actor.visible = visibility?.toLowerCase() !== 'false'
        }
      }
    }

    await Promise.all(initPromises)
    const view: unknown = this._interior.model?.userData.camera
    if (interior && isRoomCamera(view)) {
      world.cameraOverride = view
      world.applyCameraOverride()
    }
    if (interior && !this.roomInIsland) {
      const capture = async () => {
        await warmInSlices(engine.renderer, world.scene)
        return environmentInSteps(engine.renderer, world.scene, { position: world.camera.position.clone(), blur: 0.04, near: 0.05, far: 100 })
      }
      const view = world.name === 'regbook' ? 'infomain' : world.name
      if (isRotundaView(view)) {
        const shared = shareHallEnvironment(engine.currentSaveGame.act, view, capture)
        world.onDispose(shared.release)
        const surroundings = await shared.target
        if (surroundings != null) {
          world.scene.environment = surroundings.texture
          world.scene.environmentRotation.copy(shared.rotation)
          world.scene.environmentIntensity = 0.6
        }
      } else {
        const surroundings = await capture()
        if (surroundings != null) {
          world.replaceEnvironment(surroundings, 0.6)
        }
      }
    }
    const model = this._interior.model
    const center: unknown = model?.userData.environmentCenter
    if (model != null && Array.isArray(center) && center.length === 3 && center.every((value): value is number => typeof value === 'number')) {
      const environment = await captureOwnWallsInSteps(model, engine.renderer, new THREE.Vector3(center[0], center[1], center[2]))
      if (environment != null) {
        lightFromCapture(model, environment)
        world.onDispose(() => environment.dispose())
      }
    }
    const cabin = this._cabin.cabin
    if (cabin != null) {
      cabinLight ??= captureWhenLinked(() => captureCabinLight(engine.renderer))
      lightCabin(cabin, (await cabinLight).texture)
      await compileForCapture(cabin, this._cabin.camera)
    }
  }

  private async showInterior(world: World): Promise<boolean> {
    world.interiorPreference = getSettings().interiors3d
    world.fixedAspectRatio = true
    if (!hasBuildingInterior(world.name, getSettings().interiors3d)) {
      return false
    }
    const model = await this._interior.show(world.name, { act: engine.currentSaveGame.act })
    if (model == null) {
      return false
    }
    world.scene.add(model)
    world.autoExposure = model.userData.fixedExposure !== true
    const isolation: unknown = model.userData.isolateMaterials
    if (isolation === true || isolation === 'probes') {
      model.traverse(object => {
        if (object instanceof THREE.Mesh) {
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
            material.userData[isolation === true ? 'isolatedFromWorld' : 'isolatedFromProbes'] = true
          }
        }
      })
    }
    for (const name of this.hiddenRois) {
      const roi = world.findRoi(name)
      if (roi != null) {
        roi.visible = false
      }
    }
    world.fixedAspectRatio = false
    world.useReferenceFov = true
    this._render.attach(model)
    this._cabin.attach(findCabin(model), world.camera)
    this._render.letterbox = true
    this._render.scene.onBeforeRender = () => this.syncInterior()
    return true
  }

  private addReferenceOverlay(background: ImageAction): void {
    const opacity = import.meta.env.DEV ? Number(getURLParam('ref') ?? 0) : 0
    if (opacity <= 0) {
      return
    }
    const sprite = createImageSprite(background)
    sprite.name = 'reference'
    sprite.position.z = -0.11
    sprite.material.transparent = true
    sprite.material.opacity = opacity
    sprite.material.depthTest = false
    sprite.renderOrder = 1000
    this._render.scene.add(sprite)
  }

  private syncInterior(): void {
    for (const control of this._controls.controls) {
      if (this._interior.hasControl(control.name)) {
        control.sprite.material.visible = false
        this._interior.setControl(control.name, { visible: control.visible, pressed: control.pressed, state: control.pressedState })
      }
    }
    for (const child of this._render.scene.children) {
      const key = child.name.startsWith('image_') ? child.name.slice(6) : null
      if (child instanceof THREE.Sprite && key != null && this._interior.hasImage(key)) {
        child.material.visible = false
        this._interior.setImage(key, child.visible)
      }
    }
  }

  private get roomInIsland(): boolean {
    return this._interior.model?.userData.island === true
  }

  private get hiddenRois(): string[] {
    const hide: unknown = this._interior.model?.userData.hide
    return Array.isArray(hide) ? hide.filter((name): name is string => typeof name === 'string') : []
  }

  public get interior(): BuildingInterior {
    return this._interior
  }

  public get hasInterior(): boolean {
    return this._interior.model != null
  }

  public get scene(): THREE.Scene {
    return this._render.scene
  }

  public get strolling(): boolean {
    return this._stroll != null
  }

  private stroll(to: Stance, duration: number, easing: (t: number) => number): Promise<void> {
    const camera = this._world?.camera
    if (camera == null) {
      return Promise.resolve()
    }
    this._stroll?.done()
    return new Promise(done => {
      this._stroll = { elapsed: 0, duration, from: { position: camera.position.clone(), quaternion: camera.quaternion.clone() }, to, easing, done }
    })
  }

  private updateStroll(elapsed: number): void {
    const world = this._world
    if (world == null) {
      return
    }
    const delta = Math.min(STROLL_STEP, elapsed)
    if (this._arrival > 0) {
      const home = { position: world.camera.position.clone(), quaternion: world.camera.quaternion.clone() }
      const back = new THREE.Vector3(0, 0, 1).applyQuaternion(home.quaternion).setY(0).normalize()
      world.camera.position.addScaledVector(back, this._arrival)
      this._arrival = 0
      world.motionBlurAlways = true
      void this.stroll(home, ARRIVAL_DURATION, t => 1 - (1 - t) ** 3).then(() => {
        world.motionBlurAlways = false
      })
    }
    const stroll = this._stroll
    if (stroll == null) {
      return
    }
    stroll.elapsed += delta
    const progress = Math.min(1, stroll.elapsed / stroll.duration)
    const eased = stroll.easing(progress)
    world.camera.position.lerpVectors(stroll.from.position, stroll.to.position, eased)
    world.camera.quaternion.slerpQuaternions(stroll.from.quaternion, stroll.to.quaternion, eased)
    world.camera.updateMatrixWorld()
    if (progress >= 1) {
      this._stroll = null
      stroll.done()
    }
  }

  public async leaveThroughDoor(spawn: WorldSpawn, control = 'Door_Ctl'): Promise<void> {
    const world = this._world
    const door = this._interior.controlObject(control)
    if (world == null || door == null) {
      void switchWorld(spawn)
      return
    }
    engine.holdInput()
    const camera = world.camera
    const center = new THREE.Box3().setFromObject(door).getCenter(new THREE.Vector3())
    const position = camera.position.clone().lerp(center.clone().setY(camera.position.y), DOOR_REACH)
    const quaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(camera.position, center, camera.up))
    world.motionBlurAlways = true
    await this.stroll({ position, quaternion }, DEPARTURE_DURATION, t => t * t)
    world.motionBlurAlways = false
    void switchWorld(spawn, { transition: 'seamless' })
  }

  public get exiting(): boolean {
    return this._exiting
  }

  public get exitAnimation(): RunAnimationAction | undefined {
    return this._exitSpawnPoint?.animation
  }

  public set exitAnimation(value: RunAnimationAction | undefined) {
    if (this._exitSpawnPoint != null) {
      this._exitSpawnPoint.animation = value
    }
  }

  public activate(composer: Composer): void {
    this._exiting = false
    this._stroll = null
    this._arrival = takeWalkArrival() && this.hasInterior && this._world != null ? (ARRIVAL_DISTANCE[this._world.name] ?? 0) : 0
    this.pointerUp() // Reset control state
    composer.add(this._render, this.hasInterior ? 1 : 0)
    if (this._cabin.cabin != null) {
      composer.add(this._cabin, 0.5)
    }
    if (this.hasInterior && !this.roomInIsland) {
      this.isolateRoomLighting()
    }
    if (this._backgroundMusic != null) {
      void engine.switchBackgroundMusic(this._backgroundMusic)
    }
  }

  private isolateRoomLighting(): void {
    const model = this._interior.model
    if (model == null || this._world == null) {
      return
    }
    const owned = new Set<THREE.Object3D>()
    model.traverse(object => owned.add(object))
    this._world.scene.traverse(object => {
      if (object instanceof THREE.Light && !(object instanceof THREE.LightProbe) && !owned.has(object)) {
        object.visible = false
      }
    })
  }

  public pointerDown(event: NormalizedMouseEvent): boolean {
    if (this._stroll != null) {
      return true
    }
    const picked = this.pickInteriorControl(event)
    if (picked != null) {
      return this._controls.press(picked.name, picked.state)
    }
    return this._controls.pointerDown(event.normalizedX, event.normalizedY, name => this._interior.hasControl(name))
  }

  private pickInteriorControl(event: NormalizedMouseEvent) {
    return this._world == null ? null : this._interior.pick(this._world.camera, event.ndcX, event.ndcY, name => this._controls.getControl(name)?.visible ?? false)
  }

  public pressControlAt(name: string, event: NormalizedMouseEvent): ControlEvent | null {
    const control = this.getControl(name)
    if (this._stroll != null || control == null) {
      return null
    }
    const picked = this.pickInteriorControl(event)
    if (picked != null) {
      return picked.name === name ? control.press(picked.state) : null
    }
    return this._interior.hasControl(name) ? null : control.pointerDown(event.normalizedX, event.normalizedY)
  }

  public hasControlAt(event: NormalizedMouseEvent): boolean {
    return this.pickInteriorControl(event) != null
  }

  public pressControl(name: string, state: number): boolean {
    return this._controls.getControl(name)?.visible === true && this._controls.press(name, state)
  }

  public pointerUp(): void {
    this._controls.pointerUp()
  }
}
