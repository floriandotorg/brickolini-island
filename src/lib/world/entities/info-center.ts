import { arriveThrough } from '../../interiors/arrivals.ts'
import { getSettings } from '../../settings'
import { preloadWorld } from '../../switch-world'
import type { ClickAction } from '../world'
import { EnterableBuilding } from './enterable-building'

export class InfoCenter extends EnterableBuilding {
  protected override world = { ending: null } as const
  protected override exit = 'infocenterExited' as const

  override clickAction(): ClickAction {
    return async () => {
      if (getSettings().buildingInteriors3d) {
        preloadWorld(this.world)
      }
      const approach = this._isle.currentVehicle == null ? this._isle.approach(this.roi.model, this.exit) : Promise.resolve(false)
      this._isle.abortMission()
      this._isle.toggleManagedAnimations(false)
      this._isle.currentVehicle?.exit()
      arriveThrough(getSettings().buildingInteriors3d ? 'door' : null)
      await this.enter(approach)
    }
  }
}
