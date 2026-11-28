import { GaraDoor as GaraDoor_StartUp } from '../actions/isle'
import { JBMusic2 } from '../actions/jukebox'
import type { Composer } from '../lib/effect/composer'
import type { NormalizedMouseEvent } from '../lib/engine'
import { switchWorld } from '../lib/switch-world'
import { Building } from '../lib/world/building'
import { clearRoomFootprint, FootprintGuard } from '../lib/world/room-footprint.ts'
import { ViewPivot } from '../lib/world/view-pivot.ts'
import { Isle } from './isle'

export class GarDoor extends Isle {
  private readonly _building = new Building()
  private readonly _guard = new FootprintGuard(this)
  private readonly _pivot = new ViewPivot(this, 'garage', 'door')

  constructor() {
    super('garadoor', true)
  }

  public override async init(): Promise<void> {
    await super.init()

    await this._building.init({
      world: this,
      startUpAction: GaraDoor_StartUp,
      backgroundMusic: JBMusic2,
      exitSpawnPoint: { spawn: 'garageExited' },
    })

    if (this._building.hasInterior) {
      this._pivot.enable(this._building.interior.model)
    }

    this._building.onButtonClicked = buttonName => {
      switch (buttonName) {
        case 'GaraDoor_LeftArrow_Ctl':
        case 'GaraDoor_RightArrow_Ctl':
          if (!this._pivot.turn(buttonName === 'GaraDoor_LeftArrow_Ctl' ? 'left' : 'right')) {
            void switchWorld('garage')
          }
          return true
      }
      return false
    }

    this.getRoi('gas').visible = false

    this._updateCameraProjection([-31.694365, 1.25, -2.814015], [0.650445, 0.0, 0.759553], [0.0, 1.0, 0.0], 90)
  }

  public override async activate(composer: Composer): Promise<void> {
    await super.activate(composer)
    clearRoomFootprint(this, this._building.interior.model)
    this._guard.watch(this._building.interior.model)
    this._building.activate(composer)
    this._pivot.activate()
  }

  public override update(delta: number): void {
    super.update(delta)
    this._guard.update(delta)
    this._pivot.update(delta)
  }

  public override deactivate(): void {
    this._pivot.deactivate()
    this._guard.release()
    super.deactivate()
  }

  public override async pointerDown(event: NormalizedMouseEvent): Promise<void> {
    if (this._pivot.busy || this._building.pointerDown(event)) {
      return
    }
    await super.pointerDown(event)
  }

  public override pointerUp(_event: NormalizedMouseEvent): void {
    this._building.pointerUp()
  }
}
