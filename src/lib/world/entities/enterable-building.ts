import type { IsleBase } from '../../../worlds/isle-base'
import type { Roi3D } from '../../assets/model'
import type { SpawnLocation } from '../../assets/spawn-location'
import { hasRoom } from '../../interiors/rooms/index.ts'
import { getSettings } from '../../settings'
import { preloadWorld, switchWorld } from '../../switch-world'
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
  protected readonly exit: SpawnLocation | null = null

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
      if (getSettings().interiors3d) {
        preloadWorld(this.world)
      }
      const approach = this._isle.currentVehicle == null && hasRoom(worldName(this.world)) ? this._isle.approach(this.roi.model, this.exit) : Promise.resolve()
      this._isle.currentVehicle?.exit()
      this._isle.toggleManagedAnimations(false)
      await approach
      void switchWorld(this.world)
    }
  }
}
