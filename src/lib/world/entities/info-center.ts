import * as THREE from 'three'
import { switchWorld } from '../../switch-world'
import type { ClickAction } from '../world'
import { EnterableBuilding } from './enterable-building'

export class InfoCenter extends EnterableBuilding {
  protected override world = { ending: null } as const

  override clickAction(): ClickAction {
    return async () => {
      const approach = this._isle.currentVehicle == null ? this._isle.approach(new THREE.Box3().setFromObject(this.roi.model).getCenter(new THREE.Vector3())) : Promise.resolve()
      this._isle.abortMission()
      this._isle.toggleManagedAnimations(false)
      this._isle.currentVehicle?.exit()
      await approach
      void switchWorld(this.world)
    }
  }
}
