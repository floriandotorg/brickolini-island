import * as THREE from 'three'
import { engine, type NormalizedMouseEvent, RESOLUTION_RATIO } from '../engine'
import { type RotundaPortal, takeRotundaArrival } from '../interiors/arrivals.ts'
import { CABIN_EYE, CABIN_FOV, cabinDoors, setCabinDoors } from '../interiors/rooms/elevator/cabin.ts'
import { hallPose, hallToView, viewToHall } from '../interiors/rooms/rotunda/layout.ts'
import { CABIN_SCALE, DOOR_PORTAL, DOOR_REST, DOOR_ROTOR, ELEVATOR_PORTAL, RING_EYE } from '../interiors/rooms/rotunda/ring.ts'
import { isRotundaView, type RotundaView, viewCamera } from '../interiors/rooms/rotunda/view-camera.ts'
import { cachedWorld, preloadWorld, prepareDestination, switchWorld } from '../switch-world'
import { advanceDoorExit, DOOR_END, DoorView, islandBlend } from './door-view.ts'
import { snapshotObject } from './object-snapshot.ts'
import { Plants } from './plants'
import { ElevatorEntrance, type World, type WorldSpawn } from './world'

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

interface Key {
  position: THREE.Vector3
  target: THREE.Vector3
  fov: number
}

interface Tween {
  elapsed: number
  duration: number
  sample: (t: number, pose: Pose) => void
  done: () => void
}

type Triple = readonly [number, number, number]

const TURN_DURATION = 0.8
const PRESS_HOLD = 0.18
const LOOK_AHEAD = 8
const DOOR_SWEEP = 1.25
const DOOR_REACH = 2.3
const UP = new THREE.Vector3(0, 1, 0)

const DOOR_EYE = 1.28

const DOOR_EXIT: readonly (readonly [Triple, Triple])[] = [
  [
    [-0.3, 1.5, -2.6],
    [-0.62, 1.15, 0.2],
  ],
  [
    [-0.62, DOOR_EYE, -1.0],
    [-0.45, 1.1, 1.4],
  ],
  [
    [-0.64, DOOR_EYE, 0],
    [-0.1, 1.15, 3],
  ],
  [
    [-0.45, DOOR_EYE, 1.1],
    [0, 1.3, 5],
  ],
  [DOOR_END, [0, DOOR_END[1], 9]],
]

const DOOR_ENTRY: readonly (readonly [Triple, Triple])[] = [
  [
    [0.55, DOOR_EYE, 1.0],
    [0.5, 1.15, -1.6],
  ],
  [
    [0.64, DOOR_EYE, 0],
    [0.2, 1.2, -3.4],
  ],
  [
    [0.45, DOOR_EYE + 0.05, -1.2],
    [0, 1.4, -6],
  ],
  [
    [0.15, 1.55, -2.8],
    [0, RING_EYE - 0.1, -9],
  ],
]

const CABIN_APPROACH = RING_EYE / CABIN_SCALE
const CABIN_RUN_UP = -2.9 / CABIN_SCALE

const ELEVATOR_ENTRY: readonly (readonly [Triple, Triple])[] = [
  [
    [0, CABIN_APPROACH, CABIN_RUN_UP],
    [0, CABIN_EYE + 0.15, 1.6],
  ],
  [
    [0, CABIN_EYE + 0.22, -1.5],
    [0, CABIN_EYE, 1.6],
  ],
  [
    [0, CABIN_EYE, 0],
    [0, CABIN_EYE, 1.6],
  ],
]

const ELEVATOR_EXIT: readonly (readonly [Triple, Triple])[] = [
  [
    [0, CABIN_EYE + 0.22, -1.5],
    [0, CABIN_APPROACH - 0.1, -6],
  ],
  [
    [0, CABIN_APPROACH, CABIN_RUN_UP],
    [0, CABIN_APPROACH - 0.15, CABIN_RUN_UP * 2],
  ],
]

let pendingPress: RotundaControlTag | null = null
const spawnOf = (view: RotundaView): WorldSpawn => (view === 'infomain' ? { ending: null } : { world: view })

const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

const easeOut = (t: number): number => 1 - (1 - t) ** 3

const easeIn = (t: number): number => t * t * (2 - t)

const EMBLEM_FULL = THREE.MathUtils.degToRad(25)
const EMBLEM_GONE = THREE.MathUtils.degToRad(70)

const horizontalForward = (quaternion: THREE.Quaternion, target: THREE.Vector3): THREE.Vector3 => target.set(0, 0, -1).applyQuaternion(quaternion).setY(0).normalize()

const homePose = (view: RotundaView): Pose => {
  const pose = hallPose(view)
  return { ...pose, fov: viewCamera(view).fov }
}

const keyOf = (pose: Pose): Key => ({ position: pose.position.clone(), target: pose.position.clone().addScaledVector(new THREE.Vector3(0, 0, -1).applyQuaternion(pose.quaternion), LOOK_AHEAD), fov: pose.fov })

const PROXY_SOURCES = /(_world|^infoman)$/

const plantViews = new Map<Plants.World, RotundaView>([
  [Plants.World.IMAIN, 'infomain'],
  [Plants.World.IISLE, 'infodoor'],
  [Plants.World.IELEV, 'elevbott'],
])

const NEIGHBORS: Record<RotundaView, RotundaView[]> = {
  infomain: ['infoscor', 'elevbott', 'infodoor'],
  infoscor: ['infodoor', 'infomain', 'elevbott'],
  infodoor: ['elevbott', 'infoscor', 'infomain'],
  elevbott: ['infomain', 'infodoor', 'infoscor'],
}

export class RotundaWalker {
  private readonly _toView: THREE.Matrix4
  private readonly _toHall: THREE.Matrix4
  private readonly _toViewRotation = new THREE.Quaternion()
  private readonly _raycaster = new THREE.Raycaster()
  private readonly _matrix = new THREE.Matrix4()
  private readonly _local = new THREE.Vector3()
  private _model: THREE.Object3D | null = null
  private _doorView: DoorView | null = null
  private _exit: { island: World | null; progress: number; ready: boolean } | null = null
  private _doorPortal: THREE.Object3D | null = null
  private _doorRotor: THREE.Object3D | null = null
  private _cabin: THREE.Object3D | null = null
  private _cabinDoors: THREE.Object3D[] = []
  private _emblems: { mesh: THREE.Mesh; material: THREE.Material; forward: THREE.Vector3 }[] = []
  private readonly _forward = new THREE.Vector3()
  private _pose: Pose | null = null
  private _tween: Tween | null = null
  private _release = 0
  private _leaving = false
  private _revolving = false
  private _insideDoor = false
  private readonly _proxies = new Map<RotundaView, THREE.Group>()
  private _proxyCheck = 0

  public onPress: (name: string, state: number) => boolean = () => false
  public onRelease: () => void = () => {}

  public constructor(
    private readonly _host: World,
    public readonly view: RotundaView,
  ) {
    this._toView = hallToView(view)
    this._toHall = viewToHall(view)
    this._toView.decompose(new THREE.Vector3(), this._toViewRotation, new THREE.Vector3())
  }

  public get enabled(): boolean {
    return this._model != null
  }

  public get busy(): boolean {
    return this._leaving || this._tween != null
  }

  public async enable(model: THREE.Object3D | null): Promise<void> {
    let mask = 0
    for (const [flag, view] of plantViews) {
      if (model != null || view === this.view) {
        mask |= flag
      }
    }
    if (mask !== 0) {
      const plants = await Plants.place(this._host, mask)
      for (const [index, plant] of Plants.plants.entries()) {
        const view = plantViews.get(plant.worlds)
        if (view != null && view !== this.view) {
          Plants.getPlacement(this._host, index)?.group.applyMatrix4(hallToView(this.view).multiply(viewToHall(view)))
        }
      }
      this._host.scene.add(plants)
    }
    this._model = model
    this._doorPortal = model?.getObjectByName(DOOR_PORTAL) ?? null
    this._doorRotor = model?.getObjectByName(DOOR_ROTOR) ?? null
    if (this._doorPortal != null) {
      const view = new DoorView()
      view.attach(this._doorPortal, this._host.scene)
      this._doorView = view
      this._host.onDispose(() => view.dispose())
    }
    this._cabin = model?.getObjectByName(ELEVATOR_PORTAL) ?? null
    this._cabinDoors = this._cabin == null ? [] : cabinDoors(this._cabin)
    this._emblems = []
    model?.traverse(object => {
      const view: unknown = object.userData.emblemView
      if (object instanceof THREE.Mesh && isRotundaView(view) && object.material instanceof THREE.Material) {
        this._emblems.push({ mesh: object, material: object.material, forward: horizontalForward(homePose(view).quaternion, new THREE.Vector3()) })
      }
    })
  }

  private fadeEmblems(pose: Pose): void {
    horizontalForward(pose.quaternion, this._forward)
    for (const emblem of this._emblems) {
      const opacity = 1 - THREE.MathUtils.smoothstep(this._forward.angleTo(emblem.forward), EMBLEM_FULL, EMBLEM_GONE)
      emblem.material.opacity = opacity
      emblem.mesh.visible = opacity > 0.01
    }
  }

  public activate(): void {
    Plants.refresh(this._host)
    if (this._model == null) {
      return
    }
    this._leaving = false
    this._tween = null
    this._revolving = false
    this._insideDoor = false
    this._pose = homePose(this.view)
    if (this._doorRotor != null) {
      this._doorRotor.rotation.y = DOOR_REST
    }
    setCabinDoors(this._cabinDoors, 0)
    const arrival = takeRotundaArrival()
    if (arrival === 'door') {
      void this.arriveThroughDoor()
    } else if (arrival === 'elevator') {
      void this.arriveFromElevator()
    }
    this.apply()
    const press = pendingPress
    pendingPress = null
    if (press != null && press.view === this.view && this.onPress(press.name, press.state)) {
      this._release = PRESS_HOLD
    }
    for (const view of NEIGHBORS[this.view]) {
      preloadWorld(spawnOf(view), view === 'infoscor')
    }
    this.refreshProxies(true)
  }

  private refreshProxies(rebuild: boolean): void {
    for (const view of NEIGHBORS[this.view]) {
      if (!rebuild && this._proxies.has(view)) {
        continue
      }
      this._proxies.get(view)?.removeFromParent()
      this._proxies.delete(view)
      const source = cachedWorld(view)
      if (source == null) {
        continue
      }
      const proxy = new THREE.Group()
      proxy.name = `proxy:${view}`
      hallToView(this.view).multiply(viewToHall(view)).decompose(proxy.position, proxy.quaternion, proxy.scale)
      for (const child of source.scene.children) {
        const copy = PROXY_SOURCES.test(child.name) ? snapshotObject(child) : null
        if (copy != null) {
          proxy.add(copy)
        }
      }
      this._host.scene.add(proxy)
      this._proxies.set(view, proxy)
    }
  }

  public deactivate(): void {
    if (this._exit != null) {
      this._exit = null
      this._doorView?.reset()
    }
    this._tween?.done()
    this._tween = null
  }

  public turnTo(view: RotundaView, press: RotundaControlTag | null = null): boolean {
    if (this._model == null) {
      return false
    }
    if (this._leaving) {
      return true
    }
    this._leaving = true
    if (view === 'elevbott') {
      preloadWorld({ floor: ElevatorEntrance.First }, true)
    }
    this._proxyCheck = 0
    pendingPress = press
    engine.holdInput()
    void this.turnAndSwitch(view)
    return true
  }

  private async turnAndSwitch(view: RotundaView): Promise<void> {
    const destination = spawnOf(view)
    void prepareDestination(destination).catch(error => console.warn(`Preparing ${view} failed`, error))
    await this.rotateTo(homePose(view), TURN_DURATION)
    if (engine.currentWorld === this._host) {
      await switchWorld(destination, { transition: 'seamless' })
    }
  }

  public leaveThrough(portal: RotundaPortal): Promise<void> | null {
    const anchor = portal === 'door' ? this._doorPortal : this._cabin
    if (this._model == null || anchor == null) {
      return null
    }
    if (this._leaving) {
      return new Promise(() => {})
    }
    this._leaving = true
    engine.holdInput()
    if (portal === 'door') {
      return this.walkOutside(anchor)
    }
    const keys = this.keys(anchor, ELEVATOR_ENTRY, CABIN_FOV)
    keys[0].fov = this._pose?.fov ?? CABIN_FOV
    keys[1].fov = THREE.MathUtils.lerp(keys[0].fov, CABIN_FOV, 0.45)
    return this.travel(keys, 1.6, ease, t => setCabinDoors(this._cabinDoors, ease(Math.min(1, t / 0.4))))
  }

  private async walkOutside(anchor: THREE.Object3D): Promise<void> {
    this._revolving = true
    const keys = this.keys(anchor, DOOR_EXIT, this._pose?.fov ?? viewCamera(this.view).fov)
    this._exit = { island: null, progress: 0, ready: false }
    const exit = this._exit
    const walking = this.travel(keys, 2.6, easeIn)
    try {
      const island = await prepareDestination({ spawn: 'infocenterExited' })
      const aspect = Math.min(1, this._host.camera.aspect / RESOLUTION_RATIO)
      keys[keys.length - 1].fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(island.camera.fov / 2)) * aspect))
      exit.island = island
    } catch (error) {
      console.warn('Preparing the island view failed', error)
    }
    exit.ready = true
    await walking
  }

  private async arriveThroughDoor(): Promise<void> {
    const anchor = this._doorPortal
    if (anchor == null) {
      return
    }
    const home = homePose(this.view)
    const keys = this.keys(anchor, DOOR_ENTRY, home.fov)
    this._pose = this.poseOf(keys[0])
    this._revolving = true
    this._insideDoor = true
    this.revolve()
    await this.travel([...keys.slice(1), keyOf(home)], 2.6, easeOut)
    this._revolving = false
    this._pose = home
  }

  private async arriveFromElevator(): Promise<void> {
    const anchor = this._cabin
    if (anchor == null) {
      return
    }
    const home = homePose(this.view)
    const inside = this.keys(anchor, ELEVATOR_ENTRY, CABIN_FOV)[2]
    this._pose = this.poseOf(inside)
    const facingOut = this.poseOf({ position: inside.position, target: this.point(anchor, [0, CABIN_EYE, -4]), fov: CABIN_FOV })
    await this.rotateTo(facingOut, 0.9, t => setCabinDoors(this._cabinDoors, ease(THREE.MathUtils.clamp((t - 0.35) / 0.65, 0, 1))))
    const keys = this.keys(anchor, ELEVATOR_EXIT, home.fov)
    keys[0].fov = THREE.MathUtils.lerp(CABIN_FOV, home.fov, 0.5)
    await this.travel([...keys, keyOf(home)], 2.2, ease, t => setCabinDoors(this._cabinDoors, 1 - ease(THREE.MathUtils.clamp((t - 0.55) / 0.4, 0, 1))))
    this._pose = home
  }

  private point(anchor: THREE.Object3D, [x, y, z]: Triple): THREE.Vector3 {
    anchor.updateWorldMatrix(true, false)
    return new THREE.Vector3(x, y, z).applyMatrix4(anchor.matrixWorld).applyMatrix4(this._toHall)
  }

  private keys(anchor: THREE.Object3D, path: readonly (readonly [Triple, Triple])[], fov: number): Key[] {
    return path.map(([position, target]) => ({ position: this.point(anchor, position), target: this.point(anchor, target), fov }))
  }

  private poseOf(key: Key): Pose {
    return { position: key.position.clone(), quaternion: new THREE.Quaternion().setFromRotationMatrix(this._matrix.lookAt(key.position, key.target, UP)), fov: key.fov }
  }

  private rotateTo(to: Pose, duration: number, progress?: (t: number) => void): Promise<void> {
    const current = this._pose ?? homePose(this.view)
    const from = { position: current.position.clone(), quaternion: current.quaternion.clone(), fov: current.fov }
    return this.start(duration, (t, pose) => {
      const eased = ease(t)
      pose.position.lerpVectors(from.position, to.position, eased)
      pose.quaternion.slerpQuaternions(from.quaternion, to.quaternion, eased)
      pose.fov = THREE.MathUtils.lerp(from.fov, to.fov, eased)
      progress?.(t)
    })
  }

  private travel(keys: Key[], duration: number, easing: (t: number) => number, progress?: (t: number) => void): Promise<void> {
    const all = [keyOf(this._pose ?? homePose(this.view)), ...keys]
    const positions = new THREE.CatmullRomCurve3(
      all.map(key => key.position),
      false,
      'centripetal',
    )
    const targets = new THREE.CatmullRomCurve3(
      all.map(key => key.target),
      false,
      'centripetal',
    )
    const lengths = [0]
    for (let n = 1; n < all.length; ++n) {
      lengths.push(lengths[n - 1] + Math.max(0.05, all[n].position.distanceTo(all[n - 1].position)))
    }
    const total = lengths[lengths.length - 1]
    const key = { position: new THREE.Vector3(), target: new THREE.Vector3(), fov: 0 }
    return this.start(duration, (t, pose) => {
      const distance = easing(t) * total
      let segment = 0
      while (segment < all.length - 2 && lengths[segment + 1] < distance) {
        ++segment
      }
      const within = THREE.MathUtils.clamp((distance - lengths[segment]) / (lengths[segment + 1] - lengths[segment]), 0, 1)
      const u = (segment + within) / (all.length - 1)
      positions.getPoint(u, key.position)
      targets.getPoint(u, key.target)
      key.fov = THREE.MathUtils.lerp(all[segment].fov, all[segment + 1].fov, within)
      const sampled = this.poseOf(key)
      pose.position.copy(sampled.position)
      pose.quaternion.copy(sampled.quaternion)
      pose.fov = sampled.fov
      progress?.(t)
    })
  }

  private start(duration: number, sample: (t: number, pose: Pose) => void): Promise<void> {
    this._tween?.done()
    return new Promise(done => {
      this._tween = { elapsed: 0, duration, sample, done }
    })
  }

  private revolve(): void {
    const portal = this._doorPortal
    const rotor = this._doorRotor
    const pose = this._pose
    if (!this._revolving || portal == null || rotor == null || pose == null) {
      return
    }
    portal.updateWorldMatrix(true, false)
    portal.worldToLocal(this._local.copy(pose.position).applyMatrix4(this._toView))
    const radius = Math.hypot(this._local.x, this._local.z)
    const follow = (reference: number): number => {
      const aligned = Math.atan2(this._local.x, this._local.z) - Math.PI / 4
      return aligned + Math.ceil((reference - aligned) / (Math.PI / 2) - 1e-6) * (Math.PI / 2)
    }
    if (radius < DOOR_SWEEP) {
      rotor.rotation.y = follow(this._insideDoor ? rotor.rotation.y : DOOR_REST)
      this._insideDoor = true
    } else if (!this._insideDoor) {
      rotor.rotation.y = THREE.MathUtils.lerp(DOOR_REST, follow(DOOR_REST), THREE.MathUtils.smoothstep(DOOR_REACH - radius, 0, DOOR_REACH - DOOR_SWEEP))
    }
  }

  public update(delta: number): void {
    if (this._model == null || this._pose == null) {
      return
    }
    this._proxyCheck -= delta
    if (this._proxyCheck <= 0 && this._proxies.size < NEIGHBORS[this.view].length) {
      this._proxyCheck = this._leaving ? 0.05 : 0.5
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
      if (this._exit != null) {
        this._exit.progress = advanceDoorExit(this._exit.progress, delta / tween.duration, this._exit.ready)
        tween.elapsed = this._exit.progress * tween.duration
      } else {
        tween.elapsed += delta
      }
      tween.sample(Math.min(1, tween.elapsed / tween.duration), this._pose)
      this.revolve()
      if (tween.elapsed >= tween.duration) {
        this._tween = null
        tween.done()
      }
    }
    this.apply()
  }

  private apply(): void {
    const pose = this._pose
    if (pose == null) {
      return
    }
    this.fadeEmblems(pose)
    const camera = this._host.camera
    camera.position.copy(pose.position).applyMatrix4(this._toView)
    camera.quaternion.copy(this._toViewRotation).multiply(pose.quaternion)
    camera.updateMatrixWorld()
    if (Math.abs((this._host.referenceFov ?? 0) - pose.fov) > 1e-4) {
      this._host.setReferenceFov(pose.fov)
    }
    const portal = this._doorPortal
    const exit = this._exit
    if (portal != null && exit?.island != null) {
      const blend = islandBlend(exit.progress)
      if (blend > 0) {
        this._doorView?.render(engine.renderer, camera, portal, exit.island, engine.width, engine.height, blend)
      }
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
    return foreign != null && this.turnTo(foreign.view, foreign)
  }
}
