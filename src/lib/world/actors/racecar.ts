import { switchWorld } from '../../switch-world'
import { Actor } from '../actor'
import type { ClickAction } from '../world'

export class RaceCar extends Actor {
  public override clickAction(): ClickAction | null {
    if (!this._isle.canExit) {
      return null
    }
    return () => {
      this._isle.currentVehicle?.exit()
      void switchWorld({ world: 'carrace' })
    }
  }
}
