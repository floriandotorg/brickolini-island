import { _StartUp } from '../actions/elevbott'
import { InformationCenter_Music } from '../actions/jukebox'
import { setCursor } from '../lib/cursor.ts'
import type { Composer } from '../lib/effect/composer'
import { engine, type NormalizedMouseEvent } from '../lib/engine'
import { refreshCabinView } from '../lib/interiors/rooms/elevator/view.ts'
import { preloadWorld, switchWorld, whenPreloaded } from '../lib/switch-world'
import { Building } from '../lib/world/building'
import { Plants } from '../lib/world/plants'
import { RotundaWalker } from '../lib/world/rotunda-walker'
import { ElevatorEntrance, World } from '../lib/world/world'

const RIDE_PRELOAD_DELAY_MS = 1500
const RIDE_READY_TIMEOUT_MS = 20_000
const RIDE_SETTLE_TIMEOUT_MS = 120_000
const SMOOTH_TIMEOUT_MS = 3000
const SMOOTH_FRAMES = 6
const SMOOTH_FRAME_MS = 120

const smoothFrames = async (): Promise<void> => {
  const deadline = performance.now() + SMOOTH_TIMEOUT_MS
  let last = performance.now()
  let smooth = 0
  while (smooth < SMOOTH_FRAMES && last < deadline) {
    await new Promise(requestAnimationFrame)
    const now = performance.now()
    smooth = now - last < SMOOTH_FRAME_MS ? smooth + 1 : 0
    last = now
  }
}

export class ElevBott extends World {
  private readonly _building = new Building()
  private readonly _walker = new RotundaWalker(this, 'elevbott')
  private _boarding = false
  private _watching = false
  private _settling = false
  private _visit = 0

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
    this._walker.enable(this._building.interior.model)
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
    preloadWorld(ride)
    if (!this._walker.enabled) {
      await switchWorld(ride)
      return
    }
    if (this._boarding) {
      return
    }
    this._boarding = true
    engine.holdInput()
    setCursor('busy')
    this._watching = (await whenPreloaded(ride, RIDE_READY_TIMEOUT_MS)) && refreshCabinView() !== 'none'
    await this._walker.callElevator()
    await smoothFrames()
    await this._walker.leaveThrough('elevator')
    await switchWorld(ride, this._watching ? { transition: 'seamless' } : {})
  }

  public override activate(composer: Composer): void {
    ++this._visit
    this._boarding = false
    this._watching = false
    this._settling = false
    this._building.activate(composer)
    super.activate(composer)
    this._walker.activate()
    if (this._walker.enabled) {
      void this.wait(RIDE_PRELOAD_DELAY_MS).then(async active => {
        if (active) {
          const visit = this._visit
          preloadWorld({ floor: ElevatorEntrance.First })
          this._settling = (await whenPreloaded({ floor: ElevatorEntrance.First }, RIDE_SETTLE_TIMEOUT_MS)) && visit === this._visit
        }
      })
    }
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
    if (this._watching) {
      refreshCabinView()
    } else if (this._settling) {
      this._settling = refreshCabinView() === 'settling'
    }
  }

  public override deactivate(): void {
    ++this._visit
    this._watching = false
    this._settling = false
    this._walker.deactivate()
    super.deactivate()
  }
}
