import * as THREE from 'three'
import type { IsleBase } from '../../../worlds/isle-base'
import type { Roi3D } from '../../assets/model'
import type { SpawnLocation } from '../../assets/spawn-location'
import { arriveWalking } from '../../interiors/arrivals.ts'
import { hasRoom } from '../../interiors/rooms/index.ts'
import { getSettings } from '../../settings'
import { preloadWorld, switchWorld, whenPreloaded } from '../../switch-world'
import { Entity } from '../entity'
import type { ClickAction, NormalWorld, WorldName, WorldSpawn } from '../world'

export const worldName = (spawn: WorldSpawn | NormalWorld): WorldName => {
  if (typeof spawn === 'string') {
    return spawn
  }
  if ('world' in spawn) {
    return spawn.world
  }
  if ('floor' in spawn) {
    return 'elevride'
  }
  return 'spawn' in spawn ? 'act1' : 'infomain'
}

const PRELOAD_INTERVAL = 0.5
const PRELOAD_DISTANCE = 45
const DOOR_WAIT_MS = 2500

export abstract class EnterableBuilding extends Entity {
  protected abstract readonly world: WorldSpawn | NormalWorld
  protected readonly exit: SpawnLocation | null = null

  private _watch = 0
  private _preloaded = false

  constructor(
    roi: Roi3D,
    protected readonly _isle: IsleBase,
  ) {
    super(roi)
    _isle.onUpdate(delta => this.preloadWhenNear(delta))
  }

  private preloadWhenNear(delta: number): void {
    this._watch -= delta
    if (this._preloaded || this._watch > 0) {
      return
    }
    this._watch = PRELOAD_INTERVAL
    if (getSettings().buildingInteriors3d && this._isle.canExit && hasRoom(worldName(this.world)) && this._isle.camera.getWorldPosition(new THREE.Vector3()).distanceTo(this.roi.model.getWorldPosition(new THREE.Vector3())) < PRELOAD_DISTANCE) {
      this._preloaded = true
      preloadWorld(this.world)
    }
  }

  protected async enter(approach: Promise<boolean>): Promise<void> {
    if ((await approach) && (await whenPreloaded(this.world, DOOR_WAIT_MS))) {
      void switchWorld(this.world, { transition: 'seamless' })
    } else {
      void switchWorld(this.world)
    }
  }

  override clickAction(): ClickAction | null {
    if (!this._isle.canExit) {
      return null
    }
    return async () => {
      if (getSettings().buildingInteriors3d) {
        preloadWorld(this.world)
      }
      const approach = this._isle.currentVehicle == null && hasRoom(worldName(this.world)) ? this._isle.approach(this.roi.model, this.exit) : Promise.resolve(false)
      this._isle.currentVehicle?.exit()
      this._isle.toggleManagedAnimations(false)
      arriveWalking()
      await this.enter(approach)
    }
  }
}
