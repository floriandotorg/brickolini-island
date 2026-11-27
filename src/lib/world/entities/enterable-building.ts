import * as THREE from 'three'
import type { IsleBase } from '../../../worlds/isle-base'
import type { Roi3D } from '../../assets/model'
import { hasRoom } from '../../interiors/rooms/index.ts'
import { switchWorld } from '../../switch-world'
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

export abstract class EnterableBuilding extends Entity {
  protected abstract readonly world: WorldSpawn | NormalWorld

  constructor(
    roi: Roi3D,
    protected readonly _isle: IsleBase,
  ) {
    super(roi)
  }

  override clickAction(): ClickAction | null {
    if (!this._isle.canExit) {
      return null
    }
    return async () => {
      const approach = this._isle.currentVehicle == null && hasRoom(worldName(this.world)) ? this._isle.approach(new THREE.Box3().setFromObject(this.roi.model).getCenter(new THREE.Vector3())) : Promise.resolve()
      this._isle.currentVehicle?.exit()
      this._isle.toggleManagedAnimations(false)
      await approach
      void switchWorld(this.world)
    }
  }
}
