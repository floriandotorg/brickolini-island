import * as THREE from 'three'
import { type RotundaView, viewCamera } from './view-camera.ts'

export const HALL_FLOOR = -2.9
export const STANDPOINT = new THREE.Vector3(1.5946, 0.8307, -11.5418)
export const EYE_HEIGHT = STANDPOINT.y - HALL_FLOOR

interface Placement {
  floor: number
  yaw: number
}

const placements: Record<RotundaView, Placement> = {
  infomain: { floor: HALL_FLOOR, yaw: 0 },
  infoscor: { floor: -2.75, yaw: -Math.PI / 2 },
  infodoor: { floor: -1.1, yaw: Math.PI },
  elevbott: { floor: -1.1, yaw: Math.PI / 2 },
}

const UP = new THREE.Vector3(0, 1, 0)
const cache = new Map<RotundaView, THREE.Matrix4>()

export const viewScale = (view: RotundaView): number => EYE_HEIGHT / (viewCamera(view).position.y - placements[view].floor)

export const viewToHall = (view: RotundaView): THREE.Matrix4 => {
  const cached = cache.get(view)
  if (cached != null) {
    return cached.clone()
  }
  const camera = viewCamera(view).position
  const scale = viewScale(view)
  const matrix = new THREE.Matrix4()
    .makeTranslation(STANDPOINT.x, STANDPOINT.y, STANDPOINT.z)
    .multiply(new THREE.Matrix4().makeRotationAxis(UP, placements[view].yaw))
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale))
    .multiply(new THREE.Matrix4().makeTranslation(-camera.x, -camera.y, -camera.z))
  cache.set(view, matrix)
  return matrix.clone()
}

export const hallToView = (view: RotundaView): THREE.Matrix4 => viewToHall(view).invert()

export const hallPose = (view: RotundaView): { position: THREE.Vector3; quaternion: THREE.Quaternion } => {
  const camera = viewCamera(view)
  const position = camera.position.clone().applyMatrix4(viewToHall(view))
  const quaternion = new THREE.Quaternion().setFromAxisAngle(UP, placements[view].yaw).multiply(camera.quaternion)
  return { position, quaternion }
}

export const placeInHall = (object: THREE.Object3D, view: RotundaView, local: THREE.Matrix4 = new THREE.Matrix4()): THREE.Object3D => {
  object.matrixAutoUpdate = true
  viewToHall(view)
    .multiply(local)
    .multiply(object.matrix.compose(object.position, object.quaternion, object.scale))
    .decompose(object.position, object.quaternion, object.scale)
  return object
}

export const compensateLightScale = (root: THREE.Object3D, scale: number): void => {
  root.traverse(object => {
    if (object instanceof THREE.SpotLight || object instanceof THREE.PointLight) {
      object.intensity *= scale * scale
      object.distance *= scale
      object.shadow.camera.near *= scale
      object.shadow.camera.far *= scale
      object.shadow.normalBias *= scale
    }
  })
}

export const placeHallInView = (hall: THREE.Object3D, view: RotundaView): THREE.Group => {
  const placed = new THREE.Group()
  placed.name = `info center placed for ${view}`
  hallToView(view).decompose(placed.position, placed.quaternion, placed.scale)
  placed.add(hall)
  compensateLightScale(hall, placed.scale.x)
  return placed
}
