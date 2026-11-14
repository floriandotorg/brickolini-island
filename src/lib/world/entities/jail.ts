import type { IsleBase } from '../../../worlds/isle-base'
import type { Roi3D } from '../../assets/model'
import { Entity } from '../entity'
import type { ClickAction } from '../world'

export class JailEntity extends Entity {
  constructor(
    roi: Roi3D,
    private readonly _world: IsleBase,
  ) {
    super(roi)
  }

  public override clickAction(): ClickAction | null {
    if (!this._world.canExit) {
      return null
    }
    return async () => {
      this._world.toggleManagedAnimations(false)
      await this._world.ambient.cameraTrigger(18)
    }
  }
}
