import { switchWorld } from '../../switch-world'
import type { ClickAction } from '../world'
import { EnterableBuilding } from './enterable-building'

export class InfoCenter extends EnterableBuilding {
  protected override world = { ending: null } as const

  override clickAction(): ClickAction {
    return () => {
      this._isle.abortMission()
      this._isle.toggleManagedAnimations(false)
      this._isle.currentVehicle?.exit()
      void switchWorld(this.world)
    }
  }
}
