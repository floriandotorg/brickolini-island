import { Actor } from '../actor'
import type { ClickAction } from '../world'
import { Pizzeria } from './pizzeria'

export class Pizza extends Actor {
  public override clickAction(): ClickAction | null {
    return this._isle.getActor('pizza', Pizzeria).pizzaClickAction()
  }
}
