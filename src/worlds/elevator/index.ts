import * as THREE from 'three'
import { Elev1_2_Ride, Elev1_3_Ride, Elev2_1_Ride, Elev2_3_Ride, Elev3_1_Ride, Elev3_2_Ride, ElevRide as ElevRide_StartUp, Floor2, Meter3_Bitmap } from '../../actions/isle'
import { Elevator_Music } from '../../actions/jukebox'
import type { AnimationAction, ImageAction, ParallelActionTuple, VideoAction } from '../../lib/action-types'
import { createImageSprite, setImageSprite } from '../../lib/assets/canvas-sprite'
import { MovieSprite } from '../../lib/assets/movie-sprite'
import type { Composer } from '../../lib/effect/composer'
import { engine, type NormalizedMouseEvent, type Timeout } from '../../lib/engine'
import { arriveOnDeck, arriveThrough } from '../../lib/interiors/arrivals.ts'
import { RIDE_X, RIDE_Z } from '../../lib/interiors/rooms/deck/layout.ts'
import { CABIN_FOV, cabinDoors, setCabinDoors } from '../../lib/interiors/rooms/elevator/cabin.ts'
import { captureCabinView, offerCabinView } from '../../lib/interiors/rooms/elevator/view.ts'
import { FLOOR2_LANDING } from '../../lib/interiors/rooms/elevator.ts'
import { FLOOR_HEIGHTS, syncRideCabin } from '../../lib/interiors/rooms/elevator-sync.ts'
import { cachedWorld, preloadWorld, switchWorld } from '../../lib/switch-world'

import { Building } from '../../lib/world/building'
import { ElevatorEntrance } from '../../lib/world/world'
import { Isle } from '../isle'

const RIDE_BASE_SECONDS = 1.5
const RIDE_SECONDS_PER_UNIT = 0.34
const TURN_SECONDS = 0.9
const DOOR_SECONDS = 0.8
const VIEW_SETTLE_FRAMES = 260
const UP = new THREE.Vector3(0, 1, 0)

const ease = (t: number): number => t * t * (3 - 2 * t)

const approach = (value: number, target: number, step: number): number => (value < target ? Math.min(target, value + step) : Math.max(target, value - step))

enum Floor {
  First = 0,
  Second = 1,
  Third = 2,
}

export class Elevator extends Isle {
  private readonly _building = new Building()
  private _meterSprite = new THREE.Sprite()
  private _floor = Floor.First
  private _busy = false
  private _visit = 0
  private _floor2Still: THREE.Sprite | null = null
  private _floor2Movie: MovieSprite | null = null
  private _floor2Timeout: Timeout | null = null
  private _rideMovie: MovieSprite | null = null
  private _ride: { from: number; to: number; elapsed: number; duration: number } | null = null
  private _landing: THREE.Object3D | null = null
  private _doors: THREE.Object3D[] = []
  private _landingView: 'idle' | 'loading' | 'open' | 'closing' = 'idle'
  private _doorTarget = 0
  private _doorsOpen = 0
  private _turn = 0
  private readonly _panelView = new THREE.Quaternion()
  private _viewFrames = 0
  private _viewWidth = 0
  private _viewHeight = 0
  private readonly _turned = new THREE.Quaternion()

  constructor() {
    super('elevride', true)
  }

  public override async init(): Promise<void> {
    await super.init()

    await this._building.init({
      world: this,
      startUpAction: ElevRide_StartUp,
      backgroundMusic: Elevator_Music,
      exitSpawnPoint: { spawn: 'policeExited' },
    })

    this._building.onButtonClicked = buttonName => {
      switch (buttonName) {
        case 'ElevRide_Info_Ctl':
          this._move(Floor.First)
          return true
        case 'ElevRide_Two_Ctl':
          this._move(Floor.Second)
          return true
        case 'ElevRide_Three_Ctl':
          this._move(Floor.Third)
          return true
      }
      return false
    }

    const infocenter = this.scene.getObjectByName('infocen')
    if (infocenter == null || !(infocenter instanceof THREE.Group)) {
      throw new Error('Infocenter mesh not found')
    }
    infocenter.visible = false

    this._meterSprite.position.z = -0.5
    this._building.scene.add(this._meterSprite)
    const model = this._building.interior.model
    this._landing = model?.getObjectByName(FLOOR2_LANDING) ?? null
    this._doors = model == null ? [] : cabinDoors(model)
    if (this._building.hasInterior) {
      offerCabinView(this.showCabinView)
      this.onDispose(() => offerCabinView(null))
    }
  }

  private showCabinView = (): boolean => {
    const active = engine.hasWorld && engine.currentWorld === this
    if (!active) {
      if (this._viewWidth !== engine.width || this._viewHeight !== engine.height) {
        this._viewWidth = engine.width
        this._viewHeight = engine.height
        this._render.resize(engine.width, engine.height)
      }
      this.stand(Floor.First)
      this.hideInfocenter()
      this.update(0)
    }
    if (!captureCabinView(engine.renderer, this._render, engine.elapsedTimeSeconds, !active)) {
      return false
    }
    return ++this._viewFrames >= VIEW_SETTLE_FRAMES
  }

  private stand(floor: Floor): void {
    const [x, z] = this._building.hasInterior ? [RIDE_X, RIDE_Z] : [-93.37283, -10.382307]
    this._updateCameraProjection([x, FLOOR_HEIGHTS[floor], z], [0.0, 0.0, 1.0], [0.0, 1.0, 0.0], CABIN_FOV)
    this._panelView.copy(this.camera.quaternion)
  }

  private _move(floor: Floor): void {
    if (this._busy) {
      return
    }
    this.stopFloor2()
    if (this._building.hasInterior) {
      this.rideTo(floor)
      return
    }
    switch (this._floor) {
      case Floor.First:
        switch (floor) {
          case Floor.First:
            this._exit()
            break
          case Floor.Second:
            void this._playRide(Elev1_2_Ride)
            break
          case Floor.Third:
            void this._playRide(Elev1_3_Ride)
            break
        }
        break
      case Floor.Second:
        switch (floor) {
          case Floor.First:
            void this._playRide(Elev2_1_Ride)
            break
          case Floor.Second:
            void this.showFloor2()
            break
          case Floor.Third:
            void this._playRide(Elev2_3_Ride)
            break
        }
        break
      case Floor.Third:
        switch (floor) {
          case Floor.First:
            void this._playRide(Elev3_1_Ride)
            break
          case Floor.Second:
            void this._playRide(Elev3_2_Ride)
            break
          case Floor.Third:
            this._exit()
            break
        }
        break
    }
    this._floor = floor
  }

  private rideTo(floor: Floor): void {
    const from = this._floor
    this._floor = floor
    if (from === floor) {
      this._exit()
      return
    }
    this._busy = true
    if (floor !== Floor.Second) {
      preloadWorld(floor === Floor.First ? { ending: null } : 'observe')
    }
    const height = this.camera.position.y
    this._ride = { from: height, to: FLOOR_HEIGHTS[floor], elapsed: 0, duration: RIDE_BASE_SECONDS + Math.abs(FLOOR_HEIGHTS[floor] - height) * RIDE_SECONDS_PER_UNIT }
  }

  private updateRide(delta: number): void {
    const ride = this._ride
    if (ride == null) {
      return
    }
    ride.elapsed += delta
    const t = Math.min(1, ride.elapsed / ride.duration)
    const eased = t * t * t * (t * (t * 6 - 15) + 10)
    const settle = t >= 1 ? 0 : Math.sin(t * Math.PI) ** 2 * Math.sin(ride.elapsed * 31) * 0.004
    this.camera.position.y = THREE.MathUtils.lerp(ride.from, ride.to, eased) + settle
    if (t >= 1) {
      this._ride = null
      this._busy = false
      this._exit()
    }
  }

  private async _playRide(ride: ParallelActionTuple<readonly [VideoAction, AnimationAction, ImageAction]>) {
    this._busy = true
    const visit = this._visit
    this._meterSprite.visible = false
    setImageSprite(this._meterSprite, ride.children[2])
    const meterMovieSprite = await MovieSprite.create(ride.children[0], -0.4)
    if (visit !== this._visit) {
      return
    }
    this._rideMovie = meterMovieSprite
    const meterMoviePromise = meterMovieSprite.play(this._building.scene).then(() => {
      meterMovieSprite.removeFromParent()
      if (visit === this._visit) {
        this._meterSprite.visible = true
      }
    })
    const animationPromise = this.playAnimation(ride.children[1])
    await Promise.all([meterMoviePromise, animationPromise])
    if (visit === this._visit) {
      this._busy = false
      this._exit()
    }
  }

  private stopFloor2 = (): void => {
    this._floor2Movie?.stop()
    this._floor2Movie?.removeFromParent()
    this._floor2Movie = null
    this._floor2Still?.removeFromParent()
    this._floor2Still = null
    this._floor2Timeout = null
  }

  private resetLanding = (): void => {
    this._landingView = 'idle'
    this._doorTarget = 0
    this._doorsOpen = 0
    this._turn = 0
    setCabinDoors(this._doors, 0)
    if (this._landing != null) {
      this._landing.visible = false
    }
  }

  private showLanding = async (): Promise<void> => {
    this.stopFloor2()
    const visit = this._visit
    this._busy = true
    this._landingView = 'loading'
    const movie = await MovieSprite.create(Floor2.children[1], -0.2, Floor2.children[2])
    if (visit !== this._visit || this._landingView !== 'loading') {
      return
    }
    this._floor2Movie = movie
    this._landingView = 'open'
    this._doorTarget = 1
    await movie.play(this._building.scene)
    if (visit === this._visit && this._floor2Movie === movie) {
      this._landingView = 'closing'
      this._doorTarget = 0
    }
  }

  private updateLanding(delta: number): void {
    if (this._landingView === 'idle' || this._landingView === 'loading') {
      return
    }
    this._doorsOpen = approach(this._doorsOpen, this._doorTarget, delta / DOOR_SECONDS)
    this._turn = approach(this._turn, this._doorTarget > 0 || this._doorsOpen > 0 ? 1 : 0, delta / TURN_SECONDS)
    setCabinDoors(this._doors, ease(this._doorsOpen))
    if (this._landing != null) {
      this._landing.visible = this._floor2Movie != null
    }
    this.camera.quaternion.copy(this._panelView).premultiply(this._turned.setFromAxisAngle(UP, Math.PI * ease(this._turn)))
    if (this._floor2Movie != null && this._doorTarget === 0 && this._doorsOpen === 0) {
      this.stopFloor2()
    }
    if (this._landingView === 'closing' && this._floor2Movie == null && this._turn === 0) {
      this._landingView = 'idle'
      this._busy = false
    }
  }

  private showFloor2 = async (): Promise<void> => {
    this.stopFloor2()
    const visit = this._visit
    const movie = await MovieSprite.create(Floor2.children[1], -0.2, Floor2.children[2])
    if (visit !== this._visit || this._busy) {
      return
    }
    this._floor2Still = createImageSprite(Floor2.children[0])
    this._floor2Still.position.z = -0.3
    this._building.scene.add(this._floor2Still)
    this._floor2Movie = movie
    movie.hideAfterFinish = true
    this._floor2Timeout = engine.createTimeout(13_100)
    void movie.play(this._building.scene)
  }

  private _exit(): void {
    switch (this._floor) {
      case Floor.First:
        if (this._building.hasInterior) {
          arriveThrough('elevator')
          this.showCabinView()
        }
        void switchWorld({ ending: null }, this._building.hasInterior ? { transition: 'seamless' } : {})
        break
      case Floor.Second:
        void (this._landing == null ? this.showFloor2() : this.showLanding())
        break
      case Floor.Third:
        if (this._building.hasInterior) {
          arriveOnDeck()
          cachedWorld('observe')?.continueView(this)
          void switchWorld('observe', { transition: 'seamless' })
        } else {
          void switchWorld('elevopen')
        }
        break
    }
  }

  public override async activate(composer: Composer, param?: ElevatorEntrance): Promise<void> {
    ++this._visit
    this._busy = false
    this._ride = null
    this.stopFloor2()
    this.resetLanding()
    await super.activate(composer)
    this.hideInfocenter()
    this._building.activate(composer)

    switch (param) {
      case ElevatorEntrance.Third:
        this.stand(Floor.Third)
        this._meterSprite.visible = true
        setImageSprite(this._meterSprite, Meter3_Bitmap)
        this._floor = Floor.Third
        break
      default:
        this.stand(Floor.First)
        this._meterSprite.visible = false
        this._floor = Floor.First
        break
    }
  }

  public override async pointerDown(event: NormalizedMouseEvent): Promise<void> {
    if (this._landingView !== 'idle') {
      this._floor2Movie?.stop()
      return
    }
    if (this._busy) {
      return
    }
    if (this._building.pointerDown(event)) {
      return
    }
    await super.pointerDown(event)
  }

  public override keyPressed(_key: string): void {}

  public override escape(): boolean {
    return !this._busy
  }

  public override update(delta: number): void {
    super.update(delta)
    this.updateRide(delta)
    this.updateLanding(delta)
    if (this._floor2Timeout?.isExpired) {
      this.stopFloor2()
    }
    this.syncCabin()
  }

  public override deactivate(): void {
    ++this._visit
    this._ride = null
    this.stopFloor2()
    this.resetLanding()
    this._rideMovie?.stop()
    this._rideMovie?.removeFromParent()
    this._rideMovie = null
    super.deactivate()
  }

  private syncCabin(): void {
    const model = this._building.interior.model
    if (model == null) {
      return
    }
    syncRideCabin(model, this.camera.position.y)
    this._meterSprite.visible = false
    if (this._rideMovie != null) {
      this._rideMovie.visible = false
    }
  }

  private hideInfocenter(): void {
    const infocenter = this.scene.getObjectByName('infocen')
    if (infocenter != null) {
      infocenter.visible = false
    }
  }

  public override pointerUp(_event: NormalizedMouseEvent): void {
    this._building.pointerUp()
  }
}
