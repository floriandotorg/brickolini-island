import { PoliDoor as PoliDoor_StartUp } from '../actions/isle'
import { PoliceStation_Music } from '../actions/jukebox'
import type { Composer } from '../lib/effect/composer'
import type { NormalizedMouseEvent } from '../lib/engine'
import { switchWorld } from '../lib/switch-world'
import { Building } from '../lib/world/building'
import { clearRoomFootprint, FootprintGuard } from '../lib/world/room-footprint.ts'
import { ViewPivot } from '../lib/world/view-pivot.ts'
import { Isle } from './isle'

export class PoliDoor extends Isle {
  private readonly _building = new Building()
  private readonly _guard = new FootprintGuard(this)
  private readonly _pivot = new ViewPivot(this, 'police', 'door')

  constructor() {
    super('polidoor', true)
  }

  public override async init(): Promise<void> {
    await super.init()

    await this._building.init({
      world: this,
      startUpAction: PoliDoor_StartUp,
      backgroundMusic: PoliceStation_Music,
      exitSpawnPoint: { spawn: 'policeExited' },
    })

    if (this._building.hasInterior) {
      this._pivot.enable(this._building.interior.model)
    }

    this._building.onButtonClicked = buttonName => {
      switch (buttonName) {
        case 'PoliDoor_LeftArrow_Ctl':
        case 'PoliDoor_RightArrow_Ctl':
          if (!this._pivot.turn(buttonName === 'PoliDoor_LeftArrow_Ctl' ? 'left' : 'right')) {
            void switchWorld('police')
          }
          return true
      }
      return false
    }

    this.getRoi('policsta').visible = false

    this._updateCameraProjection([-73.70144, 2.25, -88.91317], [0.911398, 0.0, 0.411526], [0.0, 1.0, 0.0], 90)
  }

  public override async activate(composer: Composer, _param?: unknown): Promise<void> {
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
