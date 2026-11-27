import * as THREE from 'three'
import { COCKPIT_FOV } from '../../vehicle-interior.ts'

const HALF_HEIGHT = Math.tan(THREE.MathUtils.degToRad(COCKPIT_FOV / 2))

export const screenPoint = (px: number, py: number, depth: number): THREE.Vector3 => new THREE.Vector3(((px - 320) / 240) * HALF_HEIGHT * depth, ((240 - py) / 240) * HALF_HEIGHT * depth, -depth)

export const pixelSpan = (pixels: number, depth: number): number => (pixels / 240) * HALF_HEIGHT * depth

export const depthForSpan = (pixels: number, size: number): number => (size * 240) / (pixels * HALF_HEIGHT)

export const orient = (geometry: THREE.BufferGeometry, from: THREE.Vector3, to: THREE.Vector3): THREE.BufferGeometry => geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize()))

export const along = (geometry: THREE.BufferGeometry, start: THREE.Vector3, direction: THREE.Vector3): THREE.BufferGeometry => {
  orient(geometry, new THREE.Vector3(0, 1, 0), direction)
  return geometry.translate(start.x, start.y, start.z)
}

export const basis = (geometry: THREE.BufferGeometry, x: THREE.Vector3, y: THREE.Vector3, origin: THREE.Vector3): THREE.BufferGeometry => {
  const ex = x.clone().normalize()
  const ez = new THREE.Vector3().crossVectors(ex, y).normalize()
  const ey = new THREE.Vector3().crossVectors(ez, ex)
  return geometry.applyMatrix4(new THREE.Matrix4().makeBasis(ex, ey, ez).setPosition(origin))
}

export const screenRay = (px: number, py: number, plane: THREE.Plane): THREE.Vector3 => {
  const hit = new THREE.Ray(new THREE.Vector3(), screenPoint(px, py, 1).normalize()).intersectPlane(plane, new THREE.Vector3())
  if (hit == null) {
    throw new Error(`Screen pixel ${px},${py} does not hit the plane`)
  }
  return hit
}

export interface SlopePlane {
  plane: THREE.Plane
  normal: THREE.Vector3
  up: THREE.Vector3
  hit: (px: number, py: number, lift?: number) => THREE.Vector3
}

export const slopePlane = (px: number, py: number, depth: number, angle: number): SlopePlane => {
  const normal = new THREE.Vector3(0, Math.cos(angle), Math.sin(angle))
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, screenPoint(px, py, depth))
  const up = new THREE.Vector3(0, Math.sin(angle), -Math.cos(angle))
  return { plane, normal, up, hit: (x, y, lift = 0) => screenRay(x, y, plane).addScaledVector(normal, lift) }
}

export const placeOnPlane = <T extends THREE.Object3D>(object: T, point: THREE.Vector3, normal: THREE.Vector3, spin = 0): T => {
  const x = new THREE.Vector3(1, 0, 0)
  const y = normal.clone().normalize()
  x.addScaledVector(y, -x.dot(y)).normalize()
  const z = new THREE.Vector3().crossVectors(x, y)
  object.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spin))
  object.position.copy(point)
  return object
}
