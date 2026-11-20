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
import { type Composer, Render2D } from '../effect/composer'
import { getEnvironmentGenerator } from '../effect/environment.ts'
import { TransparentEdgeBlurEffect } from '../effect/transparent-edge-blur'
import { engine, RESOLUTION_RATIO } from '../engine'
import { BuildingInterior, getBuildingInteriorAsset } from '../interiors/building-interior.ts'
import { FixedRoomRender } from '../interiors/fixed-room-render.ts'
import { isInfoCenterView, rotundaToView } from '../interiors/infocenter-views.ts'
import { createRoomShell, roomProfiles } from '../interiors/room-shell.ts'
import { radio } from '../radio.ts'
import { getSettings } from '../settings'
import { switchWorld } from '../switch-world'
import type { CharacterName } from './character'
import { configureShadow } from './lighting.ts'
import type { NormalWorld, World, WorldSpawn } from './world'

export class Building {
  private _fixedRoom: FixedRoomRender | null = null
  private _world: World | null = null
  private _backgroundMusic?: AudioAction
  private _render = new Render2D()
  private _controls = new ControlsCollection(this._render)
  private readonly _interior = new BuildingInterior()
  private _exitSpawnPoint?: {
    world: WorldSpawn
    control: string
    animation?: RunAnimationAction
  }

  private _exiting = false
  private _exitImmediatelyIfRunning = false

  constructor() {
    this._render.addEffect(new TransparentEdgeBlurEffect())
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
            void switchWorld(spawn)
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

    world.buildingInteriorPreference = getSettings().interiors3d
    this._world = world
    world.fixedAspectRatio = true

    this._backgroundMusic = backgroundMusic

    world.onDispose(() => {
      this._interior.clear()
      this._fixedRoom?.dispose()
      this._render.dispose()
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
      if (isImageAction(child) && (child.name.endsWith('Background_Bitmap') || child.name.endsWith('Background')) && !interior) {
        const profile = roomProfiles[world.name]
        let roomTexture: THREE.Texture | null = null
        if (profile != null && world.buildingInteriorPreference) {
          roomTexture = await createTextureAsync(child)
          this._fixedRoom = new FixedRoomRender(createRoomShell(roomTexture, profile))
          world.fixedAspectRatio = false
          world.fovReferenceAspect = RESOLUTION_RATIO
          this._render.letterbox = true
        } else {
          const background = createImageSprite(child)
          background.position.z = -1
          background.material.transparent = true
          this._render.scene.add(background)
        }

        if (getSettings().graphics.pbrMaterials) {
          initPromises.push(
            (roomTexture == null ? createTextureAsync(child) : Promise.resolve(roomTexture)).then(async texture => {
              world.replaceEnvironment(getEnvironmentGenerator(engine.renderer).fromEquirectangular(texture), 0.1)
              const cubeRenderTarget = new THREE.WebGLCubeRenderTarget()
              try {
                cubeRenderTarget.fromEquirectangularTexture(engine.renderer, texture)
                world.scene.add(await LightProbeGenerator.fromCubeRenderTarget(engine.renderer, cubeRenderTarget))
              } finally {
                cubeRenderTarget.dispose()
                if (roomTexture == null) {
                  texture.dispose()
                }
              }
            }),
          )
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
    if (interior) {
      world.replaceEnvironment(getEnvironmentGenerator(engine.renderer).fromScene(world.scene, 0.03, 0.05, 100, { position: world.camera.position }), 0.35)
    }
  }

  private async showInterior(world: World): Promise<boolean> {
    const url = getBuildingInteriorAsset(world.name, getSettings().interiors3d)
    if (url == null) {
      return false
    }
    try {
      const model = await this._interior.show(url, getSettings().graphics.shadows)
      if (isInfoCenterView(world.name)) {
        model.applyMatrix4(rotundaToView(world.name))
        this._interior.setImage('infomain.45', engine.currentSaveGame.act !== 1)
      }
      world.scene.add(model)
    } catch (error) {
      console.warn('Could not load the 3D interior; using the original background.', error)
      this._interior.clear()
      return false
    }
    world.fixedAspectRatio = false
    world.fovReferenceAspect = RESOLUTION_RATIO
    this._render.letterbox = true
    this._render.scene.onBeforeRender = () => this.syncInterior()
    return true
  }

  private syncInterior(): void {
    const scope = this._world?.name ?? ''
    for (const control of this._controls.controls) {
      const name = this._interior.hasControl(`${scope}:${control.name}`) ? `${scope}:${control.name}` : control.name
      if (this._interior.hasControl(name)) {
        control.sprite.material.visible = false
        this._interior.setControl(name, { visible: control.visible, pressed: control.pressed })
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

  public get scene(): THREE.Scene {
    return this._render.scene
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

  public get hasInterior(): boolean {
    return this._interior.model != null
  }

  public activateWithWorld(composer: Composer, activateWorld: () => void): void {
    if (this.hasInterior) {
      activateWorld()
      this.activate(composer)
    } else {
      this.activate(composer)
      activateWorld()
    }
  }

  public activate(composer: Composer): void {
    this._exiting = false
    this.pointerUp() // Reset control state
    if (this._fixedRoom != null) {
      composer.add(this._fixedRoom)
    }
    composer.add(this._render)
    if (this._backgroundMusic != null) {
      void engine.switchBackgroundMusic(this._backgroundMusic)
    }
  }

  public pointerDown(normalizedX: number, normalizedY: number): boolean {
    return this._controls.pointerDown(normalizedX, normalizedY)
  }

  public pointerUp(): void {
    this._controls.pointerUp()
  }
}
