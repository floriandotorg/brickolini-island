import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { canvasTexture } from '../../kit/decals.ts'
import { merge, sphere, sweep, transform } from '../../kit/geometry.ts'
import { plastic } from '../../kit/materials.ts'
import { MONKEY_DEN, MONKEY_DOOR, MONKEY_SILL } from './cabinet.ts'
import { type MonkeyRoute, monkeyRoute } from './monkey-route.ts'

export const MONKEY = 'monkey'
export const DECK_STRUCTURE = 'deck structure'

const BODY = 'monkey body'
const HEAD = 'monkey head'
const TAIL = 'monkey tail'
const SHADOW = 'monkey shadow'
const SHADE = 0.5
const ARMS = ['monkey arm left', 'monkey arm right'] as const
const LEGS = ['monkey leg left', 'monkey leg right'] as const

const FUR = '#7b431f'
const SKIN = '#e3ad74'
const GRIP = '#f6cf17'
const BODY_HEIGHT = 0.27
const LIMB = 0.245
const MONKEY_SCALE = 0.88
const FOLDED_TAIL = 0.45

const shadePrint = (): THREE.Texture =>
  canvasTexture(128, 128, (context, size) => {
    const fade = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    fade.addColorStop(0, 'rgba(255, 255, 255, 1)')
    fade.addColorStop(0.55, 'rgba(255, 255, 255, 0.55)')
    fade.addColorStop(1, 'rgba(255, 255, 255, 0)')
    context.clearRect(0, 0, size, size)
    context.fillStyle = fade
    context.fillRect(0, 0, size, size)
  })

const ellipsoid = (radius: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry => transform(sphere(radius, 28, 18), { x, y, z, sx, sy, sz })

const grip = (): THREE.BufferGeometry => {
  const clip = new THREE.TorusGeometry(0.036, 0.018, 12, 24, 4.5)
  clip.rotateZ(-1.35)
  clip.rotateY(Math.PI / 2)
  return clip
}

const limb = (name: string, x: number, y: number, z: number): THREE.Group => {
  const fur = plastic(FUR, { roughness: 0.38 })
  const result = group(name, { x, y, z })
  const bone = new THREE.CapsuleGeometry(0.031, LIMB - 0.06, 6, 16)
  bone.translate(0, -LIMB / 2 + 0.01, 0)
  result.add(mesh(merge([bone, ellipsoid(0.042, 0, 0, 0)]), fur))
  result.add(mesh(transform(grip(), { y: -LIMB + 0.012, z: 0.022 }), plastic(GRIP, { roughness: 0.3 })))
  return result
}

const tail = (): THREE.Group => {
  const points: THREE.Vector3[] = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.07, -0.07), new THREE.Vector3(0, 0.19, -0.1)]
  for (let n = 0; n <= 14; ++n) {
    const angle = -0.5 + (n / 14) * 5.4
    const radius = 0.085 - n * 0.0035
    points.push(new THREE.Vector3(0, 0.31 + Math.sin(angle) * radius, -0.02 - Math.cos(angle) * radius))
  }
  const tip = points[points.length - 1]
  return group(TAIL, { y: 0.045, z: -0.17 }, [mesh(merge([sweep(points, 0.019, 72, 12), ellipsoid(0.019, tip.x, tip.y, tip.z)]), plastic(FUR, { roughness: 0.38 }))])
}

const head = (): THREE.Group => {
  const fur = plastic(FUR, { roughness: 0.38 })
  const skin = plastic(SKIN, { roughness: 0.42 })
  const dark = plastic('#1a120d', { roughness: 0.2, clearcoat: 1 })
  const result = group(HEAD, { y: 0.075, z: 0.16 })
  const ears = [-1, 1].map(side => ellipsoid(0.046, side * 0.1, 0.06, 0.03, 0.4, 1, 1))
  result.add(mesh(merge([ellipsoid(0.1, 0, 0.055, 0.045, 1, 0.96, 0.96), ...ears, ellipsoid(0.03, 0, 0.15, 0.03, 1, 0.7, 1.2)]), fur))
  const inner = [-1, 1].map(side => ellipsoid(0.03, side * 0.111, 0.06, 0.034, 0.3, 1, 1))
  result.add(mesh(merge([ellipsoid(0.082, 0, 0.06, 0.098, 0.98, 0.8, 0.5), ellipsoid(0.058, 0, 0.012, 0.118, 1.12, 0.8, 0.95), ...inner]), skin))
  const smile = new THREE.TorusGeometry(0.03, 0.0045, 8, 20, Math.PI * 0.7)
  smile.rotateZ(Math.PI * 1.15)
  const features = [transform(smile, { y: 0.018, z: 0.164, rx: -0.3 }), ellipsoid(0.0055, -0.012, 0.03, 0.172), ellipsoid(0.0055, 0.012, 0.03, 0.172)]
  for (const side of [-1, 1]) {
    features.push(ellipsoid(0.0175, side * 0.036, 0.078, 0.128))
  }
  result.add(mesh(merge(features), dark))
  result.add(mesh(merge([-1, 1].map(side => ellipsoid(0.005, side * 0.036 + 0.006, 0.085, 0.143))), plastic('#ffffff', { roughness: 0.2 })))
  return result
}

export const monkey = (): THREE.Group => {
  const fur = plastic(FUR, { roughness: 0.38 })
  const torso = new THREE.CapsuleGeometry(0.094, 0.19, 8, 24)
  torso.rotateX(Math.PI / 2)
  const body = group(BODY, { y: BODY_HEIGHT }, [mesh(torso, fur), mesh(ellipsoid(0.075, 0, -0.045, 0.01, 1, 0.75, 2), plastic(SKIN, { roughness: 0.42 })), head(), tail()])
  for (const [n, side] of [1, -1].entries()) {
    body.add(limb(ARMS[n], side * 0.088, 0.01, 0.125))
    body.add(limb(LEGS[n], side * 0.082, 0, -0.125))
  }
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadePrint(), color: '#000000', transparent: true, opacity: SHADE, depthWrite: false, toneMapped: false }))
  shade.name = SHADOW
  shade.renderOrder = 2
  const result = group(MONKEY, { s: MONKEY_SCALE }, [body, shade])
  result.visible = false
  result.traverse(object => {
    object.userData.pickThrough = true
  })
  return result
}

export interface MonkeyStage {
  deck: THREE.Object3D
  monkey: THREE.Object3D
  door: THREE.Object3D
  den: THREE.Vector3
  sill: THREE.Vector3
}

export const monkeyStage = (room: THREE.Object3D): MonkeyStage | null => {
  const deck = room.getObjectByName(DECK_STRUCTURE)
  const animal = room.getObjectByName(MONKEY)
  const door = room.getObjectByName(MONKEY_DOOR)
  const den = room.getObjectByName(MONKEY_DEN)
  const sill = room.getObjectByName(MONKEY_SILL)
  if (deck == null || animal == null || door == null || den == null || sill == null) {
    return null
  }
  room.updateMatrixWorld(true)
  return { deck, monkey: animal, door, den: deck.worldToLocal(den.getWorldPosition(new THREE.Vector3())), sill: deck.worldToLocal(sill.getWorldPosition(new THREE.Vector3())) }
}

const DOOR_OPEN = -1.85
const OPENING = 0.42
const PEEK = 0.75
const CLOSING = 0.38
const RUN_SPEED = 3.7
const STRIDE = 0.62
const PEEK_REACH = 0.26

const easeOutBack = (t: number): number => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2

const nearestAngle = (angle: number, reference: number): number => reference + Math.atan2(Math.sin(angle - reference), Math.cos(angle - reference))

export class MonkeyAct {
  private readonly _stage: MonkeyStage
  private readonly _body: THREE.Object3D | null
  private readonly _head: THREE.Object3D | null
  private readonly _tail: THREE.Object3D | null
  private readonly _shade: THREE.Object3D | null
  private readonly _arms: THREE.Object3D[]
  private readonly _legs: THREE.Object3D[]
  private readonly _point = new THREE.Vector3()
  private readonly _tangent = new THREE.Vector3()
  private readonly _visitor = new THREE.Vector3()
  private _route: MonkeyRoute | null = null
  private _time = 0
  private _travelled = 0
  private _speed = 0
  private _yaw = 0
  private _lean = 0
  private _glance = 0
  private _closing = 0

  public constructor(stage: MonkeyStage) {
    this._stage = stage
    const part = (name: string): THREE.Object3D | null => stage.monkey.getObjectByName(name) ?? null
    this._body = part(BODY)
    this._head = part(HEAD)
    this._tail = part(TAIL)
    this._shade = part(SHADOW)
    this._arms = ARMS.map(part).filter(object => object != null)
    this._legs = LEGS.map(part).filter(object => object != null)
    this.stop()
  }

  public get active(): boolean {
    return this._route != null
  }

  public start(visitor: THREE.Vector3): void {
    if (this.active) {
      return
    }
    const local = this._stage.deck.worldToLocal(this._visitor.copy(visitor))
    this._route = monkeyRoute(this._stage.den, this._stage.sill, local)
    this._time = 0
    this._travelled = 0
    this._speed = 0
    this._lean = 0
    this._glance = 0
    this._closing = 0
    this._yaw = -Math.PI / 2
    this._stage.monkey.visible = true
    this.pose(0, 0)
  }

  public stop(): void {
    this._route = null
    this._stage.monkey.visible = false
    this._stage.door.rotation.y = 0
  }

  public update(delta: number, visitor: THREE.Vector3): void {
    const route = this._route
    if (route == null) {
      return
    }
    this._time += delta
    const local = this._stage.deck.worldToLocal(this._visitor.copy(visitor))
    if (this._closing > 0) {
      this._closing += delta
      const closed = Math.min(1, this._closing / CLOSING)
      this._stage.door.rotation.y = DOOR_OPEN * (1 - closed * closed) + Math.sin(closed * Math.PI) * 0.06 * closed
      this.pose(delta, 0)
      this.look(local, delta, 0)
      if (closed >= 1) {
        this.stop()
      }
      return
    }
    this._stage.door.rotation.y = DOOR_OPEN * easeOutBack(Math.min(1, this._time / OPENING))
    const peeking = THREE.MathUtils.smoothstep(this._time, OPENING * 0.5, OPENING + PEEK * 0.45)
    const running = this._time > OPENING + PEEK
    const remaining = route.length - this._travelled
    const target = running ? RUN_SPEED * THREE.MathUtils.clamp(remaining / 0.7 + 0.12, 0.12, 1) : 0
    this._speed = THREE.MathUtils.damp(this._speed, target, running ? 9 : 20, delta)
    this._travelled = running ? Math.min(route.length, this._travelled + this._speed * delta) : peeking * PEEK_REACH
    this.pose(delta, running ? 0 : peeking)
    this.look(local, delta, running ? 0.45 : peeking)
    if (running && remaining < 0.02) {
      this._closing = 1e-6
    }
  }

  private pose(delta: number, peeking: number): void {
    const route = this._route
    if (route == null) {
      return
    }
    const along = THREE.MathUtils.clamp(this._travelled / route.length, 0, 1)
    route.curve.getPointAt(along, this._point)
    route.curve.getTangentAt(along, this._tangent)
    const animal = this._stage.monkey
    const previous = this._yaw
    this._yaw = nearestAngle(Math.atan2(this._tangent.x, this._tangent.z), previous)
    const turning = delta > 0 ? (this._yaw - previous) / delta : 0
    this._lean = THREE.MathUtils.damp(this._lean, THREE.MathUtils.clamp(-turning * 0.07, -0.4, 0.4), 8, delta)
    const gait = Math.min(1, this._speed / 1.4)
    const cycle = (this._travelled / STRIDE) * Math.PI * 2
    const height = route.heightAt(this._travelled)
    const indoors = THREE.MathUtils.smoothstep(this._point.x, this._stage.sill.x - 0.55, this._stage.sill.x - 0.1)
    const airborne = height > 0.001 ? 1 - indoors : 0
    animal.position.set(this._point.x, height + gait * (1 - indoors) * Math.max(0, Math.sin(cycle + 0.5)) * 0.045, this._point.z)
    animal.rotation.set(0, this._yaw, this._lean, 'YXZ')
    if (this._body != null) {
      this._body.position.y = BODY_HEIGHT - 0.05 * Math.max(indoors, 1 - gait) * (1 - peeking * 0.4)
      this._body.rotation.x = gait * (Math.sin(cycle + 1.3) * 0.2 * (1 - indoors) - airborne * 0.12) + (1 - gait) * peeking * 0.1
    }
    this._tail?.scale.setScalar(THREE.MathUtils.lerp(1, FOLDED_TAIL, indoors))
    if (this._shade instanceof THREE.Mesh && this._shade.material instanceof THREE.MeshBasicMaterial) {
      const ground = this._point.x > this._stage.sill.x ? this._stage.den.y : 0
      const lift = Math.max(0, animal.position.y - ground)
      this._shade.position.y = (ground + 0.014 - animal.position.y) / MONKEY_SCALE
      this._shade.rotation.z = -this._lean
      this._shade.material.opacity = SHADE / (1 + lift * 5)
    }
    const idle = (1 - gait) * 0.55
    for (const [n, arm] of this._arms.entries()) {
      arm.rotation.x = gait * (-0.15 + Math.sin(cycle + n * 0.35) * 0.85) - idle * (0.2 + peeking * 0.5)
      arm.rotation.z = (n === 0 ? 1 : -1) * 0.12
    }
    for (const [n, leg] of this._legs.entries()) {
      leg.rotation.x = gait * (0.15 + Math.sin(cycle + 2.5 + n * 0.35) * 0.85) + idle
      leg.rotation.z = (n === 0 ? 1 : -1) * 0.1
    }
    if (this._tail != null) {
      this._tail.rotation.x = gait * (0.25 + Math.sin(cycle + 2.2) * 0.22) - (1 - gait) * 0.15
      this._tail.rotation.z = Math.sin(this._time * 7) * 0.12 * (1 - gait) - this._lean * 0.8
    }
  }

  private look(visitor: THREE.Vector3, delta: number, weight: number): void {
    if (this._head == null) {
      return
    }
    const animal = this._stage.monkey
    const bearing = Math.atan2(visitor.x - animal.position.x, visitor.z - animal.position.z)
    const aside = nearestAngle(bearing, this._yaw) - this._yaw
    this._glance = THREE.MathUtils.damp(this._glance, THREE.MathUtils.clamp(aside, -1.25, 1.25) * weight, 7, delta)
    const distance = Math.hypot(visitor.x - animal.position.x, visitor.z - animal.position.z)
    const up = -Math.atan2(visitor.y - animal.position.y - BODY_HEIGHT, Math.max(distance, 0.5)) * 0.7 * weight
    this._head.rotation.set(THREE.MathUtils.clamp(up, -0.8, 0.2) - (this._body?.rotation.x ?? 0) * 0.8, this._glance, Math.sin(this._time * 5) * 0.08 * weight, 'YXZ')
  }
}
