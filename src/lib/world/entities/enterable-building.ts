import type { IsleBase } from '../../../worlds/isle-base'
import type { Roi3D } from '../../assets/model'
import { switchWorld } from '../../switch-world'
import { Entity } from '../entity'
import type { ClickAction, NormalWorld, WorldSpawn } from '../world'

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
    return () => {
      this._isle.currentVehicle?.exit()
      this._isle.toggleManagedAnimations(false)
      void switchWorld(this.world)
    }
  }
}
