import { _StartUp } from '../actions/elevbott'
import { InformationCenter_Music } from '../actions/jukebox'
import type { Composer } from '../lib/effect/composer'
import type { NormalizedMouseEvent } from '../lib/engine'
import { preloadWorld, switchWorld } from '../lib/switch-world'
import { Building } from '../lib/world/building'
import { RotundaWalker } from '../lib/world/rotunda-walker'
import { ElevatorEntrance, World } from '../lib/world/world'

export class ElevBott extends World {
  private readonly _building = new Building()
  private readonly _walker = new RotundaWalker(this, 'elevbott')
  private _boarding = false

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

    await this._walker.enable(this._building.interior.model)
    this._walker.onPress = (name, state) => this._building.pressControl(name, state)
    this._walker.onRelease = () => this._building.pointerUp()
    this.motionBlurAlways = this._walker.enabled

    this._building.onButtonClicked = buttonName => {
      switch (buttonName) {
        case 'ElevBott_Elevator_Ctl':
          void this.board()
          return true
        case 'LeftArrow_Ctl':
          if (!this._walker.turnTo('infodoor')) {
            void switchWorld('infodoor')
          }
          return true
        case 'RightArrow_Ctl':
          if (!this._walker.turnTo('infomain')) {
            void switchWorld({ ending: null })
          }
          return true
      }
      return false
    }
  }

  private async board(): Promise<void> {
    const ride = { floor: ElevatorEntrance.First }
    if (!this._walker.enabled) {
      await switchWorld(ride)
      return
    }
    if (this._boarding) {
      return
    }
    this._boarding = true
    preloadWorld(ride, true)
    await this._walker.leaveThrough('elevator')
    await switchWorld(ride, { transition: 'seamless' })
  }

  public override activate(composer: Composer): void {
    this._boarding = false
    this._building.activate(composer)
    super.activate(composer)
    this._walker.activate()
  }

  public override async pointerDown(event: NormalizedMouseEvent): Promise<void> {
    if (this._walker.busy || this._building.pointerDown(event) || this._walker.pointerDown(event)) {
      return
    }
    await super.pointerDown(event)
  }

  public override pointerUp(_event: NormalizedMouseEvent): void {
    this._building.pointerUp()
  }

  protected override update(delta: number): void {
    super.update(delta)
    this._walker.update(delta)
  }

  public override deactivate(): void {
    this._walker.deactivate()
    super.deactivate()
  }
}
