import * as THREE from 'three'
import { group } from '../../kit/bricks.ts'
import { COVER_RIGHT, SPINE } from './book.ts'
import type { PixelFrame } from './frame.ts'

export const BOOK_FLIGHT = 'book flight'
const BOOK_BODY = 'book body'
const BOOK_LEAF = 'book leaf'
const LEAF_PIVOT_Z = 9
const CLOSED_SHIFT = (SPINE + COVER_RIGHT) / 2 - 320
const CLOSED_WIDTH = COVER_RIGHT - SPINE
const DESK_BOOK_WIDTH = 0.74
const TRAVEL_END = 0.62
const OPEN_START = 0.45
const ARC = 0.35

export interface BookFlight {
  frame: THREE.Object3D
  flight: THREE.Object3D
  body: THREE.Object3D
  leaf: THREE.Object3D
  lights: THREE.Object3D[]
}

export const assembleFlight = (frame: PixelFrame, parts: readonly THREE.Object3D[]): THREE.Group => {
  const flight = group(BOOK_FLIGHT)
  const body = group(BOOK_BODY)
  const pivotX = SPINE - 320
  const leaf = group(BOOK_LEAF, { x: pivotX, z: LEAF_PIVOT_Z })
  flight.add(body)
  body.add(leaf)
  frame.group.add(flight)
  for (const part of parts) {
    frame.group.add(part)
  }
  frame.group.updateMatrixWorld(true)
  const box = new THREE.Box3()
  const center = new THREE.Vector3()
  for (const part of parts) {
    box.setFromObject(part).getCenter(center)
    const local = frame.group.worldToLocal(center)
    if (local.x < pivotX - 1) {
      leaf.attach(part)
    } else {
      body.attach(part)
    }
  }
  return flight
}

export const findBookFlight = (root: THREE.Object3D | null | undefined): BookFlight | null => {
  const flight = root?.getObjectByName(BOOK_FLIGHT)
  const body = flight?.getObjectByName(BOOK_BODY)
  const leaf = flight?.getObjectByName(BOOK_LEAF)
  const frame = flight?.parent
  if (flight == null || body == null || leaf == null || frame == null) {
    return null
  }
  const lights: THREE.Object3D[] = []
  frame.traverse(object => {
    if (object instanceof THREE.Light) {
      object.userData.baseIntensity ??= object.intensity
      lights.push(object)
    }
  })
  return { frame, flight, body, leaf, lights }
}

const smooth = (t: number): number => {
  const clamped = THREE.MathUtils.clamp(t, 0, 1)
  return clamped * clamped * (3 - 2 * clamped)
}

const deskBasis = new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0))
const deskQuaternion = new THREE.Quaternion().setFromRotationMatrix(deskBasis)
const frameQuaternion = new THREE.Quaternion()
const frameScale = new THREE.Vector3()
const startPosition = new THREE.Vector3()
const startQuaternion = new THREE.Quaternion()
const identity = new THREE.Quaternion()
const origin = new THREE.Vector3()
const lift = new THREE.Vector3()
const deskBox = new THREE.Box3()

export const poseBookFlight = (book: BookFlight, desk: THREE.Object3D | null, t: number): void => {
  const travel = smooth(t / TRAVEL_END)
  const open = smooth((t - OPEN_START) / (1 - OPEN_START))
  book.leaf.rotation.y = Math.PI * (1 - open)
  book.body.position.x = -CLOSED_SHIFT * (1 - open)
  for (const light of book.lights) {
    if (light instanceof THREE.Light && typeof light.userData.baseIntensity === 'number') {
      light.intensity = light.userData.baseIntensity * open
      light.visible = open > 0.001
    }
  }
  book.frame.updateWorldMatrix(true, false)
  book.frame.matrixWorld.decompose(startPosition, frameQuaternion, frameScale)
  if (desk == null || travel >= 1) {
    book.flight.position.set(0, 0, 0)
    book.flight.quaternion.identity()
    book.flight.scale.setScalar(1)
    return
  }
  desk.updateWorldMatrix(true, true)
  deskBox.setFromObject(desk).getCenter(startPosition)
  book.frame.worldToLocal(startPosition)
  startQuaternion.copy(frameQuaternion).invert().multiply(deskQuaternion)
  const startScale = DESK_BOOK_WIDTH / (CLOSED_WIDTH * frameScale.x)
  lift.set(0, ARC / frameScale.x, 0)
  book.flight.position.lerpVectors(startPosition, origin, travel).addScaledVector(lift, Math.sin(Math.PI * travel))
  book.flight.quaternion.slerpQuaternions(startQuaternion, identity, travel)
  book.flight.scale.setScalar(THREE.MathUtils.lerp(startScale, 1, travel))
}
