import * as THREE from 'three'
import { engine, type NormalizedMouseEvent } from '../engine'
import { DECK_ELEVATOR } from '../interiors/rooms/deck/housing.ts'
import { ARRIVAL_Z, DECK_EYE, DECK_ORIGIN, DOORSTEP_Z, ELEVATOR_AXIS_Z, isWalkable } from '../interiors/rooms/deck/layout.ts'
import { CABIN_CENTER, CABIN_FOV, cabinDoors, setCabinDoors } from '../interiors/rooms/elevator/cabin.ts'

export interface DeckHost {
  readonly camera: THREE.PerspectiveCamera
  readonly referenceFov: number | null
  setReferenceFov(verticalFovAt4by3: number): void
}

interface Stance {
  x: number
  z: number
  yaw: number
  pitch: number
  fov: number
}

interface Move {
  from: Stance
  to: Stance
  elapsed: number
  duration: number
  progress: (t: number) => void
  done: () => void
}

const WALK_FOV = 66
const WALK_SPEED = 3.4
const TURN_SPEED = 1.9
const LOOK_SPEED = 2.2
const MAX_PITCH = 0.75
const MOUSE_LOOK = 0.002
const MOUSE_PITCH = (Math.PI * 4) / 9
const REST_PITCH = -0.06
const DRAG_THRESHOLD = 0.012
const RIDE_Z = ELEVATOR_AXIS_Z - CABIN_CENTER
const ARRIVAL: Stance = { x: 0, z: ARRIVAL_Z, yaw: 0, pitch: REST_PITCH, fov: WALK_FOV }

const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

const nearestAngle = (angle: number, reference: number): number => reference + Math.atan2(Math.sin(angle - reference), Math.cos(angle - reference))

export class DeckWalker {
  private readonly _raycaster = new THREE.Raycaster()
  private readonly _euler = new THREE.Euler(0, 0, 0, 'YXZ')
  private _model: THREE.Object3D | null = null
  private _elevator: THREE.Object3D | null = null
  private _doors: THREE.Object3D[] = []
  private _stance: Stance = { ...ARRIVAL }
  private _moves: Move[] = []
  private _drag: { x: number; y: number; moved: boolean } | null = null
  private _leaving = false
  private _speed = 0
  private _stride = 0

  public onEnterElevator: () => void = () => {}

  public constructor(private readonly _host: DeckHost) {}

  public get enabled(): boolean {
    return this._model != null
  }

  public get busy(): boolean {
    return this._leaving || this._moves.length > 0
  }

  public enable(model: THREE.Object3D | null): void {
    this._model = model
    this._elevator = model?.getObjectByName(DECK_ELEVATOR) ?? null
    this._doors = this._elevator == null ? [] : cabinDoors(this._elevator)
  }

  public activate(fromElevator: boolean): void {
    if (this._model == null) {
      return
    }
    this._leaving = false
    this._moves = []
    this._drag = null
    this._speed = 0
    setCabinDoors(this._doors, 0)
    if (fromElevator) {
      this._stance = { x: 0, z: RIDE_Z, yaw: Math.PI, pitch: 0, fov: CABIN_FOV }
      void this.stepOut()
    } else {
      this._stance = { ...ARRIVAL }
    }
    this.apply()
  }

  public deactivate(): void {
    for (const move of this._moves) {
      move.done()
    }
    this._moves = []
    this._drag = null
  }

  private async stepOut(): Promise<void> {
    await this.move({ ...this._stance, yaw: 0 }, 1, t => setCabinDoors(this._doors, ease(THREE.MathUtils.clamp((t - 0.3) / 0.7, 0, 1))))
    await this.move(ARRIVAL, 1.9, t => setCabinDoors(this._doors, 1 - ease(THREE.MathUtils.clamp((t - 0.7) / 0.3, 0, 1))))
  }

  private async stepIn(): Promise<void> {
    this._leaving = true
    engine.holdInput()
    const doorstep: Stance = { x: 0, z: DOORSTEP_Z, yaw: Math.PI, pitch: 0, fov: WALK_FOV }
    const distance = Math.hypot(this._stance.x - doorstep.x, this._stance.z - doorstep.z)
    await this.move(doorstep, THREE.MathUtils.clamp(distance / WALK_SPEED, 0.7, 2.4), t => setCabinDoors(this._doors, ease(THREE.MathUtils.clamp((t - 0.4) / 0.6, 0, 1))))
    await this.move({ x: 0, z: RIDE_Z, yaw: Math.PI, pitch: 0, fov: CABIN_FOV }, 1.5)
    this.onEnterElevator()
  }

  private move(to: Stance, duration: number, progress: (t: number) => void = () => {}): Promise<void> {
    return new Promise(done => {
      this._moves.push({ from: { ...this._stance }, to: { ...to, yaw: nearestAngle(to.yaw, this._stance.yaw) }, elapsed: 0, duration, progress, done })
    })
  }

  public update(delta: number): void {
    if (this._model == null) {
      return
    }
    const move = this._moves[0]
    if (move != null) {
      if (move.elapsed === 0) {
        move.from = { ...this._stance }
        move.to.yaw = nearestAngle(move.to.yaw, move.from.yaw)
      }
      move.elapsed += delta
      const t = Math.min(1, move.elapsed / move.duration)
      const eased = ease(t)
      this._stance = {
        x: THREE.MathUtils.lerp(move.from.x, move.to.x, eased),
        z: THREE.MathUtils.lerp(move.from.z, move.to.z, eased),
        yaw: THREE.MathUtils.lerp(move.from.yaw, move.to.yaw, eased),
        pitch: THREE.MathUtils.lerp(move.from.pitch, move.to.pitch, eased),
        fov: THREE.MathUtils.lerp(move.from.fov, move.to.fov, eased),
      }
      move.progress(t)
      if (t >= 1) {
        this._moves.shift()
        move.done()
      }
    } else if (!this._leaving) {
      this.walk(delta)
    }
    this.apply()
  }

  private walk(delta: number): void {
    const keys = engine.input.keys
    const held = (...codes: string[]): number => Number(!engine.input.inputDisabled && codes.some(code => keys.has(code)))
    const flags = engine.input.getNavigationFlags()
    const mouseLook = engine.input.mouseWasd
    const look = engine.input.consumeMouseLook()
    const analog = engine.input.analog
    const forward = THREE.MathUtils.clamp(Math.max(Number(flags.up), held('KeyW')) - Math.max(Number(flags.down), held('KeyS')) + (analog?.forward ?? 0), -1, 1)
    const turn = Number(flags.left) - Number(flags.right) + (mouseLook ? 0 : held('KeyA') - held('KeyD')) - (analog?.turn ?? 0)
    const strafe = mouseLook ? engine.input.strafe : held('KeyE') - held('KeyQ')
    const stance = this._stance
    stance.yaw += THREE.MathUtils.clamp(turn, -1, 1) * TURN_SPEED * delta
    if (mouseLook) {
      stance.yaw -= look.x * MOUSE_LOOK
      stance.pitch = THREE.MathUtils.clamp(stance.pitch - look.y * MOUSE_LOOK, -MOUSE_PITCH, MOUSE_PITCH)
    } else if (forward !== 0 || turn !== 0) {
      stance.pitch = THREE.MathUtils.damp(stance.pitch, REST_PITCH, 1.5, delta)
    }
    this._speed = THREE.MathUtils.damp(this._speed, forward * WALK_SPEED, forward === 0 ? 12 : 7, delta)
    const step = this._speed * delta
    const side = strafe * WALK_SPEED * 0.7 * delta
    const dx = -Math.sin(stance.yaw) * step + Math.cos(stance.yaw) * side
    const dz = -Math.cos(stance.yaw) * step - Math.sin(stance.yaw) * side
    if (dx === 0 && dz === 0) {
      return
    }
    if (isWalkable(stance.x + dx, stance.z + dz)) {
      stance.x += dx
      stance.z += dz
    } else if (isWalkable(stance.x + dx, stance.z)) {
      stance.x += dx
    } else if (isWalkable(stance.x, stance.z + dz)) {
      stance.z += dz
    } else {
      this._speed = 0
      return
    }
    this._stride += Math.hypot(dx, dz)
  }

  private apply(): void {
    const stance = this._stance
    const camera = this._host.camera
    const bob = Math.sin(this._stride * 3.6) * 0.022 * Math.min(1, Math.abs(this._speed) / WALK_SPEED)
    camera.position.set(DECK_ORIGIN.x + stance.x, DECK_ORIGIN.y + DECK_EYE + bob, DECK_ORIGIN.z + stance.z)
    camera.quaternion.setFromEuler(this._euler.set(stance.pitch, stance.yaw, 0, 'YXZ'))
    camera.updateMatrixWorld()
    if (Math.abs((this._host.referenceFov ?? 0) - stance.fov) > 1e-4) {
      this._host.setReferenceFov(stance.fov)
    }
  }

  public aimsAtElevator(event: NormalizedMouseEvent): boolean {
    if (this._model == null || this._elevator == null) {
      return false
    }
    this._raycaster.setFromCamera(new THREE.Vector2(event.ndcX, event.ndcY), this._host.camera)
    for (const hit of this._raycaster.intersectObject(this._model, true)) {
      if (hit.object.userData.pickThrough === true) {
        continue
      }
      for (let current: THREE.Object3D | null = hit.object; current != null; current = current.parent) {
        if (current === this._elevator) {
          return true
        }
      }
      return false
    }
    return false
  }

  public pointerDown(event: NormalizedMouseEvent): boolean {
    if (this._model == null) {
      return false
    }
    if (this.busy) {
      return true
    }
    if (this.aimsAtElevator(event)) {
      void this.stepIn()
      return true
    }
    this._drag = { x: event.normalizedX, y: event.normalizedY, moved: false }
    return true
  }

  public pointerMove(event: NormalizedMouseEvent): void {
    const drag = this._drag
    if (drag == null || this.busy) {
      return
    }
    const dx = event.normalizedX - drag.x
    const dy = event.normalizedY - drag.y
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) {
      return
    }
    drag.moved = true
    drag.x = event.normalizedX
    drag.y = event.normalizedY
    this._stance.yaw += dx * LOOK_SPEED
    this._stance.pitch = THREE.MathUtils.clamp(this._stance.pitch - dy * LOOK_SPEED * 0.6, -MAX_PITCH, MAX_PITCH)
  }

  public pointerUp(): void {
    this._drag = null
  }
}
