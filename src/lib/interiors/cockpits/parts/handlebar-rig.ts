import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { type Color, plastic } from '../../kit/materials.ts'
import { inParts } from '../../kit/steps.ts'
import { mirrored, tubeGeometry } from './handlebar.ts'
import { minifigArm } from './minifig-arm.ts'
import { screenPoint } from './screen-space.ts'

export interface HandlebarRigOptions {
  centerY: number
  endY: number
  bendX?: number
  color: Color
  roughness?: number
  radius?: number
  centerDepth?: number
  endDepth?: number
}

export interface HandlebarRig {
  bar: THREE.Mesh
  arms: THREE.Group[]
  center: THREE.Vector3
  bend: THREE.Vector3
  axis: THREE.Vector3
  radius: number
  depth: number
}

const HAND_LENGTH = 0.08
const HAND_RADIUS = 0.053

type RigLayout = { radius: number; depth: number; bend: THREE.Vector3; center: THREE.Vector3; axis: THREE.Vector3; grip: THREE.Vector3; end: THREE.Vector3 }

const rigLayout = (options: HandlebarRigOptions): RigLayout => {
  const radius = options.radius ?? 0.04
  const depth = options.centerDepth ?? 0.98
  const bend = screenPoint(options.bendX ?? 400, options.centerY, depth)
  const center = bend.clone().setX(0)
  const handStart = screenPoint(570, options.endY, options.endDepth ?? 0.84)
  const axis = handStart.clone().sub(bend).normalize()
  const grip = handStart.clone().addScaledVector(axis, HAND_LENGTH / 2)
  const end = grip.clone().addScaledVector(axis, 0.015)
  return { radius, depth, bend, center, axis, grip, end }
}

const rigBar = (options: HandlebarRigOptions, layout: RigLayout): THREE.Mesh => mesh(tubeGeometry(mirrored([layout.bend, layout.end]), layout.radius, 0.035), plastic(options.color, { roughness: options.roughness ?? 0.28, clearcoat: 0.5 }), {}, 'handlebar')

const rigArm = (options: HandlebarRigOptions, layout: RigLayout, side: number): THREE.Group => {
  const mirror = (point: THREE.Vector3): THREE.Vector3 => point.clone().setX(point.x * side)
  const armEnd = screenPoint(652, options.endY + 53, 0.74)
  return minifigArm({
    grip: mirror(layout.grip),
    axis: mirror(layout.axis),
    radius: HAND_RADIUS,
    innerRadius: layout.radius * 1.02,
    length: HAND_LENGTH,
    opening: new THREE.Vector3(0, 0.5, -0.87),
    armEnd: mirror(armEnd),
    armRadius: 0.058,
    shoulder: [mirror(armEnd.clone().add(new THREE.Vector3(0.01, -0.1, 0.08))), mirror(new THREE.Vector3(0.4, armEnd.y - 0.23, -0.4)), mirror(new THREE.Vector3(0.28, armEnd.y - 0.29, -0.12))],
  })
}

export const handlebarRigInParts = async (options: HandlebarRigOptions): Promise<HandlebarRig> => {
  const layout = rigLayout(options)
  const [bar] = await inParts([() => rigBar(options, layout)])
  const arms = await inParts([() => rigArm(options, layout, 1), () => rigArm(options, layout, -1)])
  return { bar, arms, center: layout.center, bend: layout.bend, axis: layout.axis, radius: layout.radius, depth: layout.depth }
}

export const steeringGroup = (pivot: THREE.Vector3, angle: number, parts: THREE.Object3D[], axis?: THREE.Vector3): THREE.Group => {
  const steering = group('steering', { x: pivot.x, y: pivot.y, z: pivot.z })
  for (const part of parts) {
    part.position.sub(pivot)
    steering.add(part)
  }
  steering.userData.steer = angle
  if (axis != null) {
    steering.userData.steerAxis = axis.toArray()
  }
  return steering
}
