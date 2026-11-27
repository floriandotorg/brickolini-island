import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { cylinder, merge, ring, sphere, sweep, transform } from '../../kit/geometry.ts'
import { plastic } from '../../kit/materials.ts'

export const HAND_YELLOW = '#f7c800'

const handMaterial = (): THREE.MeshPhysicalMaterial => plastic(HAND_YELLOW, { roughness: 0.3, clearcoat: 0.35 })

export interface HandOptions {
  inner: number
  outer: number
  length: number
  gap?: number
}

export const minifigHand = (options: HandOptions): THREE.Group => {
  const gap = options.gap ?? 1.4
  const clip = transform(ring(options.outer, options.inner, options.length, gap / 2, Math.PI * 2 - gap, 72), { y: -options.length / 2 })
  const hand = mesh(clip, handMaterial(), {}, 'hand')
  return group('minifig hand', {}, [hand])
}

const basis = new THREE.Matrix4()
const axisX = new THREE.Vector3()
const axisY = new THREE.Vector3()
const axisZ = new THREE.Vector3()

export const grip = (object: THREE.Object3D, at: THREE.Vector3, along: THREE.Vector3, opening: THREE.Vector3): THREE.Object3D => {
  axisY.copy(along).normalize()
  axisX.copy(opening).addScaledVector(axisY, -opening.dot(axisY)).normalize()
  axisZ.crossVectors(axisX, axisY)
  basis.makeBasis(axisX, axisY, axisZ)
  object.quaternion.setFromRotationMatrix(basis)
  object.position.copy(at)
  return object
}

export const wrist = (from: THREE.Vector3, to: THREE.Vector3, radius: number): THREE.Mesh => {
  const length = from.distanceTo(to)
  const geometry = cylinder(radius, length, radius * 0.1, 32)
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3().subVectors(to, from).normalize()))
  geometry.translate(from.x, from.y, from.z)
  return mesh(geometry, handMaterial(), {}, 'wrist')
}

export const limb = (points: readonly THREE.Vector3[], radius: number, color: string, name: string): THREE.Mesh => {
  const tube = sweep(points, radius, 48, 32)
  const start = points[0]
  const direction = new THREE.Vector3().subVectors(points[1], start).normalize()
  const cap = sphere(radius, 32, 16)
  cap.applyMatrix4(new THREE.Matrix4().makeScale(1, 1, 0.55))
  cap.lookAt(direction)
  cap.translate(start.x, start.y, start.z)
  return mesh(merge([tube, cap]), plastic(color, { roughness: 0.42, clearcoat: 0.15 }), {}, name)
}

export const sleeveArm = (points: readonly THREE.Vector3[], radius: number): THREE.Mesh => {
  const arm = limb(points, radius, '#f3f2ec', 'sleeve')
  arm.userData.paint = 'sleeve'
  return arm
}
