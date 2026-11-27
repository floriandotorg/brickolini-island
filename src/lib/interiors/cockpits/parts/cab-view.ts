import * as THREE from 'three'
import { COCKPIT_FOV } from '../../vehicle-interior.ts'

const HALF_HEIGHT = Math.tan(THREE.MathUtils.degToRad(COCKPIT_FOV / 2))

export interface CabView {
  depthScale: number
  ray: (x: number, y: number) => THREE.Vector3
  at: (x: number, y: number, depth: number) => THREE.Vector3
  onHeight: (x: number, y: number, height: number) => THREE.Vector3
  onSide: (x: number, y: number, side: number) => THREE.Vector3
  onPlane: (x: number, y: number, plane: THREE.Plane) => THREE.Vector3
  size: (pixels: number, depth: number) => number
  space: (name: string, children?: THREE.Object3D[]) => THREE.Group
}

export const cabView = (depthScale: number): CabView => {
  const tanY = HALF_HEIGHT * depthScale
  const tanX = tanY * (4 / 3)
  const ray = (x: number, y: number): THREE.Vector3 => new THREE.Vector3(((x - 320) / 320) * tanX, ((240 - y) / 240) * tanY, -1)
  return {
    depthScale,
    ray,
    at: (x, y, depth) => ray(x, y).multiplyScalar(depth),
    onHeight: (x, y, height) => {
      const direction = ray(x, y)
      return direction.multiplyScalar(height / direction.y)
    },
    onSide: (x, y, side) => {
      const direction = ray(x, y)
      return direction.multiplyScalar(side / direction.x)
    },
    onPlane: (x, y, plane) => {
      const direction = ray(x, y)
      return direction.multiplyScalar(-plane.constant / plane.normal.dot(direction))
    },
    size: (pixels, depth) => ((pixels * 2 * tanX) / 640) * depth,
    space: (name, children = []) => {
      const result = new THREE.Group()
      result.name = name
      result.scale.z = depthScale
      for (const child of children) {
        result.add(child)
      }
      return result
    },
  }
}

const FORWARD = new THREE.Vector3(0, 0, 1)

export const lay = <T extends THREE.Object3D>(object: T, at: THREE.Vector3, normal: THREE.Vector3, spin = 0): T => {
  object.position.copy(at)
  object.quaternion.setFromUnitVectors(FORWARD, normal.clone().normalize())
  if (spin !== 0) {
    object.rotateZ(spin)
  }
  return object
}
