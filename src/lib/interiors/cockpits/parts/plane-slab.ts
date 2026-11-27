import * as THREE from 'three'
import { extrude, polygon } from '../../kit/geometry.ts'
import type { SlopePlane } from './screen-space.ts'

export const planeCoordinates = (slope: SlopePlane, origin: THREE.Vector3, point: THREE.Vector3): [number, number] => {
  const offset = point.clone().sub(origin)
  return [offset.x, offset.dot(slope.up)]
}

export const slabOnPlane = (slope: SlopePlane, pixels: readonly (readonly [number, number])[], thickness: number, bevel: number, lift = 0): THREE.BufferGeometry => {
  const points = pixels.map(([px, py]) => slope.hit(px, py))
  const origin = points[0].clone()
  const shape = polygon(points.map(point => planeCoordinates(slope, origin, point)))
  const geometry = extrude(shape, thickness, bevel, 12).translate(0, 0, lift - thickness)
  return geometry.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), slope.up, slope.normal).setPosition(origin))
}
