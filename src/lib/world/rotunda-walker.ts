import * as THREE from 'three'
import { engine, type NormalizedMouseEvent } from '../engine'
import { hallPose, hallToView, viewToHall } from '../interiors/rooms/rotunda/layout.ts'
import { railingPaths } from '../interiors/rooms/rotunda/railings.ts'
import { type RotundaView, viewCamera } from '../interiors/rooms/rotunda/view-camera.ts'
import { cachedWorld, preloadWorld, switchWorld } from '../switch-world'
import type { WorldSpawn } from './world'

export interface RotundaHost {
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly referenceFov: number | null
  readonly isRunningCameraAnimation: boolean
  setReferenceFov(verticalFovAt4by3: number): void
}

export interface RotundaControlTag {
  view: RotundaView
  name: string
  state: number
}

export const isRotundaControlTag = (value: unknown): value is RotundaControlTag => value != null && typeof value === 'object' && 'view' in value && typeof value.view === 'string' && 'name' in value && typeof value.name === 'string' && 'state' in value && typeof value.state === 'number'

interface Pose {
  position: THREE.Vector3
  quaternion: THREE.Quaternion
  fov: number
}

interface Tween {
  from: Pose
  to: Pose
  elapsed: number
  duration: number
  done: () => void
}

const WALK_SPEED = 6
const TURN_SPEED = 1.7
const LOOK_SPEED = 2.4
const TURN_DURATION = 0.8
const GLIDE_DURATION = 0.55
const MARGIN = 0.8
const WALK_FOV = viewCamera('infomain').fov
const PRESS_HOLD = 0.18
const MAX_PITCH = 0.9
const DRAG_THRESHOLD = 0.01

let pendingPress: RotundaControlTag | null = null

const spawnOf = (view: RotundaView): WorldSpawn => (view === 'infomain' ? { ending: null } : { world: view })

let walkArea: THREE.Vector2[] | null = null

const area = (): THREE.Vector2[] => {
  walkArea ??= railingPaths().flat()
  return walkArea
}

const inside = (x: number, z: number): boolean => {
  const polygon = area()
  let result = false
  for (let n = 0, m = polygon.length - 1; n < polygon.length; m = n++) {
    const a = polygon[n]
    const b = polygon[m]
    if (a.y > z !== b.y > z && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x) {
      result = !result
    }
  }
  if (!result) {
    return false
  }
  for (let n = 0; n < polygon.length; ++n) {
    const a = polygon[n]
    const b = polygon[(n + 1) % polygon.length]
    const abx = b.x - a.x
    const abz = b.y - a.y
    const t = THREE.MathUtils.clamp(((x - a.x) * abx + (z - a.y) * abz) / (abx * abx + abz * abz || 1), 0, 1)
    if (Math.hypot(x - (a.x + abx * t), z - (a.y + abz * t)) < MARGIN) {
      return false
    }
  }
  return true
}

const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

const clonePose = (pose: Pose): Pose => ({ position: pose.position.clone(), quaternion: pose.quaternion.clone(), fov: pose.fov })

const homePose = (view: RotundaView): Pose => {
  const pose = hallPose(view)
  return { ...pose, fov: viewCamera(view).fov }
}

const PROXY_SOURCES = /(_world|^plants|^infoman)$/

const snapshot = (source: THREE.Object3D): THREE.Object3D | null => {
  if (source instanceof THREE.Light || source instanceof THREE.Camera || source instanceof THREE.BatchedMesh || source instanceof THREE.Sprite || !source.visible) {
    return null
  }
  const copy = source instanceof THREE.Mesh ? new THREE.Mesh(source.geometry, source.material) : new THREE.Group()
  copy.name = source.name
  copy.position.copy(source.position)
  copy.quaternion.copy(source.quaternion)
  copy.scale.copy(source.scale)
  copy.castShadow = source.castShadow
  copy.receiveShadow = source.receiveShadow
  for (const child of source.children) {
    const childCopy = snapshot(child)
    if (childCopy != null) {
      copy.add(childCopy)
    }
  }
  return copy
}

const NEIGHBORS: Record<RotundaView, RotundaView[]> = {
  infomain: ['infoscor', 'elevbott', 'infodoor'],
  infoscor: ['infodoor', 'infomain', 'elevbott'],
  infodoor: ['elevbott', 'infoscor', 'infomain'],
  elevbott: ['infomain', 'infodoor', 'infoscor'],
}

export class RotundaWalker {
  private readonly _toView: THREE.Matrix4
  private readonly _toViewRotation = new THREE.Quaternion()
  private readonly _toHallRotation = new THREE.Quaternion()
  private readonly _euler = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly _raycaster = new THREE.Raycaster()
  private _model: THREE.Object3D | null = null
  private _pose: Pose | null = null
  private _tween: Tween | null = null
  private _drag: { x: number; y: number; moved: boolean } | null = null
  private _release = 0
  private _leaving = false
  private _moved = false
  private readonly _proxies = new Map<RotundaView, THREE.Group>()
  private _proxyCheck = 0

  public onPress: (name: string, state: number) => boolean = () => false
  public onRelease: () => void = () => {}

  public constructor(
    private readonly _host: RotundaHost,
    public readonly view: RotundaView,
  ) {
    this._toView = hallToView(view)
    this._toView.decompose(new THREE.Vector3(), this._toViewRotation, new THREE.Vector3())
    viewToHall(view).decompose(new THREE.Vector3(), this._toHallRotation, new THREE.Vector3())
  }

  public get enabled(): boolean {
    return this._model != null
  }

  public get atHome(): boolean {
    return !this._moved && this._tween == null
  }

  public get busy(): boolean {
    return this._leaving || this._tween != null
  }

  public enable(model: THREE.Object3D | null): void {
    this._model = model
  }

  public activate(): void {
    if (this._model == null) {
      return
    }
    this._leaving = false
    this._tween = null
    this._drag = null
    this._moved = false
    this._pose = homePose(this.view)
    this.apply()
    const press = pendingPress
    pendingPress = null
    if (press != null && press.view === this.view && this.onPress(press.name, press.state)) {
      this._release = PRESS_HOLD
    }
    for (const view of NEIGHBORS[this.view]) {
      preloadWorld(spawnOf(view))
    }
    this.refreshProxies(true)
  }

  private refreshProxies(rebuild: boolean): void {
    for (const view of NEIGHBORS[this.view]) {
      if (!rebuild && this._proxies.has(view)) {
        continue
      }
      const source = cachedWorld(view)
      if (source == null) {
        continue
      }
      this._proxies.get(view)?.removeFromParent()
      const proxy = new THREE.Group()
      proxy.name = `proxy:${view}`
      hallToView(this.view).multiply(viewToHall(view)).decompose(proxy.position, proxy.quaternion, proxy.scale)
      for (const child of source.scene.children) {
        const copy = PROXY_SOURCES.test(child.name) ? snapshot(child) : null
        if (copy != null) {
          proxy.add(copy)
        }
      }
      this._host.scene.add(proxy)
      this._proxies.set(view, proxy)
    }
  }

  public deactivate(): void {
    this._tween?.done()
    this._tween = null
    this._drag = null
  }

  public turnTo(view: RotundaView, press: RotundaControlTag | null = null): boolean {
    if (this._model == null) {
      return false
    }
    if (this._leaving) {
      return true
    }
    this._leaving = true
    pendingPress = press
    engine.holdInput()
    void this.tweenTo(homePose(view), TURN_DURATION).then(() => switchWorld(spawnOf(view), { transition: 'seamless' }))
    return true
  }

  public glideHome(): Promise<void> {
    if (this._model == null || this.atHome) {
      return Promise.resolve()
    }
    return this.tweenTo(homePose(this.view), GLIDE_DURATION).then(() => {
      this._moved = false
    })
  }

  private tweenTo(to: Pose, duration: number): Promise<void> {
    this._tween?.done()
    const from = clonePose(this._pose ?? homePose(this.view))
    return new Promise(done => {
      this._tween = { from, to, elapsed: 0, duration, done }
    })
  }

  public update(delta: number): void {
    if (this._model == null || this._pose == null) {
      return
    }
    this._proxyCheck -= delta
    if (this._proxyCheck <= 0 && this._proxies.size < NEIGHBORS[this.view].length) {
      this._proxyCheck = 0.5
      this.refreshProxies(false)
    }
    if (this._release > 0) {
      this._release -= delta
      if (this._release <= 0) {
        this.onRelease()
      }
    }
    if (this._host.isRunningCameraAnimation) {
      return
    }
    const tween = this._tween
    if (tween != null) {
      tween.elapsed += delta
      const t = ease(Math.min(1, tween.elapsed / tween.duration))
      this._pose.position.lerpVectors(tween.from.position, tween.to.position, t)
      this._pose.quaternion.slerpQuaternions(tween.from.quaternion, tween.to.quaternion, t)
      this._pose.fov = THREE.MathUtils.lerp(tween.from.fov, tween.to.fov, t)
      if (tween.elapsed >= tween.duration) {
        this._tween = null
        tween.done()
      }
    } else if (!this._leaving) {
      this.walk(delta)
    }
    this.apply()
  }

  private walk(delta: number): void {
    const pose = this._pose
    if (pose == null || engine.input.inputDisabled) {
      return
    }
    const keys = engine.input.keys
    const held = (...codes: string[]): number => Number(codes.some(code => keys.has(code)))
    const forward = held('ArrowUp', 'KeyW') - held('ArrowDown', 'KeyS')
    const turn = held('ArrowLeft', 'KeyA') - held('ArrowRight', 'KeyD')
    const strafe = held('KeyE') - held('KeyQ')
    if (forward === 0 && turn === 0 && strafe === 0) {
      return
    }
    this.startMoving()
    this._euler.setFromQuaternion(pose.quaternion, 'YXZ')
    this._euler.y += turn * TURN_SPEED * delta
    this._euler.x = THREE.MathUtils.damp(this._euler.x, -0.08, 2, delta)
    this._euler.z = 0
    pose.quaternion.setFromEuler(this._euler)
    const yaw = this._euler.y
    const step = WALK_SPEED * delta
    const dx = (-Math.sin(yaw) * forward - Math.cos(yaw) * strafe) * step
    const dz = (-Math.cos(yaw) * forward + Math.sin(yaw) * strafe) * step
    this.move(dx, dz)
  }

  private move(dx: number, dz: number): void {
    const position = this._pose?.position
    if (position == null) {
      return
    }
    if (inside(position.x + dx, position.z + dz)) {
      position.x += dx
      position.z += dz
    } else if (inside(position.x + dx, position.z)) {
      position.x += dx
    } else if (inside(position.x, position.z + dz)) {
      position.z += dz
    }
  }

  private startMoving(): void {
    if (this._pose == null) {
      return
    }
    this._moved = true
    this._pose.fov = THREE.MathUtils.lerp(this._pose.fov, WALK_FOV, 0.08)
  }

  private apply(): void {
    const pose = this._pose
    if (pose == null) {
      return
    }
    const camera = this._host.camera
    camera.position.copy(pose.position).applyMatrix4(this._toView)
    camera.quaternion.copy(this._toViewRotation).multiply(pose.quaternion)
    camera.updateMatrixWorld()
    if (Math.abs((this._host.referenceFov ?? 0) - pose.fov) > 1e-4) {
      this._host.setReferenceFov(pose.fov)
    }
  }

  private foreignControl(event: NormalizedMouseEvent): RotundaControlTag | null {
    if (this._model == null) {
      return null
    }
    this._raycaster.setFromCamera(new THREE.Vector2(event.ndcX, event.ndcY), this._host.camera)
    for (const hit of this._raycaster.intersectObject(this._model, true)) {
      if (hit.object.userData.pickThrough === true) {
        continue
      }
      for (let current: THREE.Object3D | null = hit.object; current != null; current = current.parent) {
        const tag: unknown = current.userData.rotundaControl
        if (isRotundaControlTag(tag)) {
          return tag.view === this.view ? null : tag
        }
      }
      return null
    }
    return null
  }

  public pointerDown(event: NormalizedMouseEvent): boolean {
    if (this._model == null) {
      return false
    }
    if (this.busy) {
      return true
    }
    const foreign = this.foreignControl(event)
    if (foreign != null) {
      return this.turnTo(foreign.view, foreign)
    }
    this._drag = { x: event.normalizedX, y: event.normalizedY, moved: false }
    return false
  }

  public pointerMove(event: NormalizedMouseEvent): void {
    const drag = this._drag
    const pose = this._pose
    if (drag == null || pose == null || this.busy) {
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
    this.startMoving()
    this._euler.setFromQuaternion(pose.quaternion, 'YXZ')
    this._euler.y += dx * LOOK_SPEED
    this._euler.x = THREE.MathUtils.clamp(this._euler.x - dy * LOOK_SPEED * 0.6, -MAX_PITCH, MAX_PITCH)
    this._euler.z = 0
    pose.quaternion.setFromEuler(this._euler)
  }

  public pointerUp(): void {
    this._drag = null
  }
}
