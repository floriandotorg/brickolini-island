import { _StartUp } from '../actions/elevbott'
import { InformationCenter_Music } from '../actions/jukebox'
import type { Composer } from '../lib/effect/composer'
import type { NormalizedMouseEvent } from '../lib/engine'
import { turnToInfoCenterView } from '../lib/interiors/infocenter-turn.ts'
import { switchWorld } from '../lib/switch-world'
import { Building } from '../lib/world/building'
import { Plants } from '../lib/world/plants'
import { ElevatorEntrance, World } from '../lib/world/world'

export class ElevBott extends World {
  private readonly _building = new Building()

  constructor() {
    super('elevbott')
  }

  public override escape(): boolean {
    this.skipAllRunningAnimations(true)
    return true
  }

  public override async init(): Promise<void> {
    await super.init()
    await this._building.init({
      world: this,
      startUpAction: _StartUp,
      backgroundMusic: InformationCenter_Music,
    })

    this.scene.add(await Plants.place(this, Plants.World.IELEV))

    this._building.onButtonClicked = buttonName => {
      switch (buttonName) {
        case 'ElevBott_Elevator_Ctl':
          void switchWorld({ floor: ElevatorEntrance.First })
          return true
        case 'LeftArrow_Ctl':
          void turnToInfoCenterView(this, this._building, 'infodoor')
          return true
        case 'RightArrow_Ctl':
          void turnToInfoCenterView(this, this._building, 'infomain')
          return true
      }
      return false
    }
  }

  public override activate(composer: Composer): void {
    this._building.activateWithWorld(composer, () => super.activate(composer))
  }

  public override async pointerDown(event: NormalizedMouseEvent): Promise<void> {
    if (this._building.pointerDown(event.normalizedX, event.normalizedY)) {
      return
    }
    await super.pointerDown(event)
  }

  public override pointerUp(_event: NormalizedMouseEvent): void {
    this._building.pointerUp()
  }
}
