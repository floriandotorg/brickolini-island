import * as THREE from 'three'
import { engine } from '../engine'
import { keepIndoors } from '../interiors/kit/indoor.ts'
import { frameToWorld, mainToFrame, type PivotMain, type PivotView, pivotDoor, pivotLayout, type TurnSide, transformPose, turnPose, turnSweep } from '../interiors/rooms/pivot.ts'
import { HALF_NAME } from '../interiors/rooms/pivot-room.ts'
import { cachedWorld, isWarmedUp, preloadWorld, switchWorld } from '../switch-world'
import { snapshotObject } from './object-snapshot.ts'
import type { World } from './world'

interface Turn {
  from: PivotView
  to: PivotView
  side: TurnSide
  elapsed: number
  handedOff: boolean
}

interface FillLight {
  light: THREE.HemisphereLight
  intensity: number
  half: PivotView
}

const HALF_TURN_DURATION = 1.15
const MAX_STEP = 0.05
const PRELOAD_DELAY_MS = 200
const HOLD_APPROACH = 0.3
const HOLD_RESUME = 4
const HOLD_LIMIT = 8
const HANDOFF = 0.5
const MIRROR_RETRY = 0.5
const MAX_REACH = 60

const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

const visited = new Set<PivotMain>()

let pending: { main: PivotMain; to: PivotView; side: TurnSide; elapsed: number } | null = null

export class ViewPivot {
  private _model: THREE.Object3D | null = null
  private _mirror: THREE.Group | null = null
  private _turn: Turn | null = null
  private _fill: FillLight[] = []
  private _deskShadows: THREE.LightShadow[] = []
  private _mirrorCheck = 0
  private _reach = 0
  private _preloading = false
  private _pace = 1
  private _held = 0

  public constructor(
    private readonly _host: World,
    private readonly _main: PivotMain,
    private readonly _role: PivotView,
  ) {}

  private get other(): PivotView {
    return this._role === 'main' ? 'door' : 'main'
  }

  private get otherWorld(): 'police' | 'garage' | 'polidoor' | 'garadoor' {
    return this._role === 'main' ? pivotDoor(this._main) : this._main
  }

  public get enabled(): boolean {
    return this._model != null
  }

  public get busy(): boolean {
    return this._turn != null
  }

  public enable(model: THREE.Object3D | null): void {
    if (model == null) {
      return
    }
    this._model = model
    const bounds = new THREE.Box3()
    const standpoint = transformPose(frameToWorld(pivotLayout(this._main), this._role), turnPose(pivotLayout(this._main), this._role)).position
    model.traverse(object => {
      if (object instanceof THREE.Mesh) {
        bounds.expandByObject(object)
      }
    })
    const sphere = bounds.getBoundingSphere(new THREE.Sphere())
    this._reach = Math.min(MAX_REACH, sphere.center.distanceTo(standpoint) + sphere.radius)
    for (const half of ['main', 'door'] as const) {
      model.getObjectByName(HALF_NAME[half])?.traverse(object => {
        if (object instanceof THREE.HemisphereLight) {
          this._fill.push({ light: object, intensity: object.intensity, half })
        }
        if (half === 'main' && object instanceof THREE.SpotLight && object.castShadow) {
          this._deskShadows.push(object.shadow)
        }
      })
    }
    if (this._role === 'door') {
      this._host.onPrecompile(() => {
        if (this._mirror == null) {
          this.refreshMirror()
        }
      })
    }
    this.apply()
  }

  private refreshMirror(): void {
    const model = this._model
    const source = cachedWorld(this._main)
    if (model == null || source == null || !visited.has(this._main)) {
      return
    }
    this._mirror?.removeFromParent()
    const mirror = new THREE.Group()
    mirror.name = 'mirror'
    for (const child of source.scene.children) {
      const copy = child.name.startsWith('room:') ? null : snapshotObject(child)
      if (copy != null) {
        mirror.add(copy)
      }
    }
    keepIndoors(mirror)
    frameToWorld(pivotLayout(this._main), 'door').multiply(mainToFrame(this._main)).decompose(mirror.position, mirror.quaternion, mirror.scale)
    this._host.scene.add(mirror)
    this._mirror = mirror
  }

  public activate(): void {
    if (!this.enabled) {
      pending = null
      return
    }
    this._turn = null
    const handoff = pending
    pending = null
    if (handoff != null && handoff.main === this._main && handoff.to === this._role) {
      this._turn = { from: this.other, to: this._role, side: handoff.side, elapsed: handoff.elapsed, handedOff: true }
      this._host.motionBlurAlways = true
    }
    if (this._role === 'door') {
      this.refreshMirror()
      this._host.scene.userData.indoorReach = this._reach
    } else {
      visited.add(this._main)
      this._host.scene.userData.dayPhase = cachedWorld(this.otherWorld)?.scene.userData.dayPhase
    }
    this._preloading = false
    void this._host.wait(PRELOAD_DELAY_MS).then(active => {
      if (active) {
        this.preloadOther()
      }
    })
    this.apply()
  }

  private preloadOther(): void {
    if (!this._preloading && !isWarmedUp(this.otherWorld)) {
      this._preloading = true
      preloadWorld(this.otherWorld)
    }
  }

  public deactivate(): void {
    this._turn = null
    this._host.motionBlurAlways = false
  }

  public turn(side: TurnSide): boolean {
    if (!this.enabled) {
      return false
    }
    if (this.busy) {
      return true
    }
    this.preloadOther()
    this._pace = 1
    this._held = 0
    engine.holdInput()
    this._host.motionBlurAlways = true
    this._turn = { from: this._role, to: this.other, side, elapsed: 0, handedOff: false }
    return true
  }

  public update(delta: number): void {
    if (!this.enabled) {
      return
    }
    if (this._role === 'door' && this._mirror == null) {
      this._mirrorCheck -= delta
      if (this._mirrorCheck <= 0) {
        this._mirrorCheck = MIRROR_RETRY
        this.refreshMirror()
      }
    }
    const turn = this._turn
    if (turn != null) {
      this.advance(turn, Math.min(delta, MAX_STEP))
      this.apply()
    }
  }

  private duration(turn: Turn): number {
    return (HALF_TURN_DURATION * Math.abs(turnSweep(pivotLayout(this._main), turn.from, turn.to, turn.side))) / Math.PI
  }

  private progress(turn: Turn, elapsed = turn.elapsed): number {
    return ease(Math.min(1, elapsed / this.duration(turn)))
  }

  private advance(turn: Turn, delta: number): void {
    const leaving = turn.to !== this._role
    if (leaving && turn.handedOff) {
      return
    }
    const ready = !leaving || isWarmedUp(this.otherWorld) || this._held > HOLD_LIMIT
    const untilHandoff = this.duration(turn) * HANDOFF - turn.elapsed
    this._pace = ready ? Math.min(1, this._pace + delta * HOLD_RESUME) : Math.min(this._pace, THREE.MathUtils.clamp(untilHandoff / HOLD_APPROACH, 0, 1))
    this._held = ready ? this._held : this._held + delta
    const next = turn.elapsed + (ready ? delta * this._pace : Math.min(delta * this._pace, untilHandoff * 0.5))
    if (leaving && ready && this.progress(turn, next) >= HANDOFF) {
      turn.handedOff = true
      pending = { main: this._main, to: turn.to, side: turn.side, elapsed: next }
      void switchWorld(this.otherWorld, { transition: 'seamless' })
      return
    }
    turn.elapsed = next
    if (!leaving && turn.elapsed >= this.duration(turn)) {
      this._turn = null
      this._host.motionBlurAlways = false
      engine.input.enable()
    }
  }

  private balanceFill(facingMain: number): void {
    for (const { light, intensity, half } of this._fill) {
      light.intensity = intensity * (half === 'main' ? facingMain : 1 - facingMain)
    }
  }

  private apply(): void {
    const layout = pivotLayout(this._main)
    const turn = this._turn
    const progress = turn == null ? 0 : this.progress(turn)
    const pose = transformPose(frameToWorld(layout, this._role), turn == null ? turnPose(layout, this._role) : turnPose(layout, turn.from, turn.to, turn.side, progress))
    const camera = this._host.camera
    camera.position.copy(pose.position)
    camera.quaternion.copy(pose.quaternion)
    camera.updateMatrixWorld()
    if (Math.abs((this._host.referenceFov ?? 0) - pose.fov) > 1e-4) {
      this._host.setReferenceFov(pose.fov)
    }
    const facingMain = turn == null ? (this._role === 'main' ? 1 : 0) : turn.to === 'main' ? progress : 1 - progress
    this.balanceFill(THREE.MathUtils.smoothstep(facingMain, 0.3, 0.7))
    for (const shadow of this._deskShadows) {
      shadow.intensity = THREE.MathUtils.smoothstep(facingMain, 0.55, 0.95)
    }
  }
}
