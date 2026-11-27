import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { cylinder, roundedBox } from '../../kit/geometry.ts'
import { plastic } from '../../kit/materials.ts'
import { HALL_FLOOR, STANDPOINT, viewToHall } from './layout.ts'
import { RED, railing, type SignPostOptions, signPost, smoothPath } from './parts.ts'
import { DOOR_SIGN, ELEVATOR_SIGN, type RingView, ringToView, SHARED_SIGN } from './ring.ts'
import type { RotundaView } from './view-camera.ts'

const AXIS = 1.6
const RAIL_HEIGHT = 0.72

const RAILING_LEFT: [number, number][] = [
  [4.16, -1.53],
  [5.91, -1.55],
  [6.5, -1.6],
  [6.8, -1.75],
  [7.0, -2.0],
  [7.1, -2.4],
  [7.15, -2.85],
  [7.2, -3.6],
  [7.1, -4.6],
  [6.8, -5.6],
  [6.2, -6.6],
]

const mirror = ([x, z]: readonly [number, number]): [number, number] => [AXIS * 2 - x, z]

const ringSign = (view: RingView, local: THREE.Vector3): [number, number] => {
  const point = local.clone().applyMatrix4(viewToHall(view).multiply(ringToView(view)))
  return [point.x, point.z]
}

const scoreSign = (x: number, z: number): [number, number] => {
  const point = new THREE.Vector3(x, -2.75, z).applyMatrix4(viewToHall('infoscor'))
  return [point.x, point.z]
}

const SIGNS = {
  elevbottLeft: ringSign('elevbott', SHARED_SIGN),
  elevbottRight: ringSign('elevbott', ELEVATOR_SIGN),
  infodoorLeft: ringSign('infodoor', DOOR_SIGN),
  infodoorRight: ringSign('infodoor', SHARED_SIGN),
  infoscorLeft: scoreSign(4.73, -2.39),
  infoscorRight: scoreSign(-1.15, -2.2),
} as const

const between = (from: readonly [number, number], to: readonly [number, number], bulge: number): [number, number] => {
  const middleX = (from[0] + to[0]) / 2
  const middleZ = (from[1] + to[1]) / 2
  const outwardX = middleX - STANDPOINT.x
  const outwardZ = middleZ - STANDPOINT.z
  const length = Math.hypot(outwardX, outwardZ)
  return [middleX + (outwardX / length) * bulge, middleZ + (outwardZ / length) * bulge]
}

const arcs = (): [number, number][][] => [
  [...RAILING_LEFT, [7.6, -7.25], SIGNS.elevbottRight],
  [SIGNS.elevbottLeft, between(SIGNS.elevbottLeft, SIGNS.infodoorRight, 1.2), SIGNS.infodoorRight],
  [SIGNS.infodoorLeft, between(SIGNS.infodoorLeft, SIGNS.infoscorRight, 1.6), SIGNS.infoscorRight],
  [SIGNS.infoscorLeft, [-7.6, -7.25], ...[...RAILING_LEFT].reverse().map(mirror)],
]

export const railingPaths = (): THREE.Vector2[][] => arcs().map(points => smoothPath(points, points.length * 12))

const facing = (x: number, z: number): number => Math.atan2(-(STANDPOINT.x - x), -(STANDPOINT.z - z))

const SIGN_STYLE: Record<RotundaView, SignPostOptions & { onRail: boolean }> = {
  infomain: { radius: 0.19, pole: 0.55, onRail: true },
  infoscor: { radius: 0.3, pole: 0.72, stand: 1.0, onRail: false },
  infodoor: { radius: 0.42, pole: 1.05, onRail: true },
  elevbott: { radius: 0.42, pole: 1.05, onRail: true },
}

const PEDESTALS: readonly [x: number, z: number, height: number][] = [
  [-2.65, -21.79, 1.38],
  [6.0, -21.86, 1.38],
  [10.16, -14.76, 1.3],
  [10.1, -8.1, 1.29],
]

const pedestal = (x: number, z: number, height: number): THREE.Group => {
  const red = plastic(RED, { roughness: 0.3 })
  return group('plant pedestal', { x, y: HALL_FLOOR, z }, [mesh(roundedBox(0.62, 0.1, 0.62, 0.02), red, { y: 0.05 }), mesh(cylinder(0.2, height - 0.16, 0.02, 32), red, { y: 0.1 }), mesh(roundedBox(0.56, 0.08, 0.56, 0.02), red, { y: height - 0.06 })])
}

export interface RailingParts {
  root: THREE.Group
  arrows: Record<RotundaView, Map<string, THREE.Object3D>>
}

export const buildRailings = (): RailingParts => {
  const root = group('railings')
  for (const path of railingPaths()) {
    root.add(railing(path, HALL_FLOOR, { height: RAIL_HEIGHT, spacing: 0.3, postEvery: 4, topWidth: 0.14 }))
  }
  for (const [x, z, height] of PEDESTALS) {
    root.add(pedestal(x, z, height))
  }
  const arrows: Record<RotundaView, Map<string, THREE.Object3D>> = { infomain: new Map(), infoscor: new Map(), infodoor: new Map(), elevbott: new Map() }
  const place = (view: RotundaView, direction: 'left' | 'right', [x, z]: readonly [number, number], rotation?: number): void => {
    const style = SIGN_STYLE[view]
    const post = signPost(direction, style)
    post.root.position.set(x, HALL_FLOOR + (style.onRail ? RAIL_HEIGHT : 0), z)
    post.root.rotation.y = rotation ?? facing(x, z)
    root.add(post.root)
    arrows[view].set(direction === 'left' ? 'LeftArrow_Ctl' : 'RightArrow_Ctl', post.sign)
  }
  place('infomain', 'left', [7.03, -2.05], 0)
  place('infomain', 'right', [AXIS * 2 - 6.92, -1.85], 0)
  place('infoscor', 'left', SIGNS.infoscorLeft)
  place('infoscor', 'right', SIGNS.infoscorRight)
  place('infodoor', 'left', SIGNS.infodoorLeft)
  place('infodoor', 'right', SIGNS.infodoorRight)
  place('elevbott', 'left', SIGNS.elevbottLeft)
  place('elevbott', 'right', SIGNS.elevbottRight)
  return { root, arrows }
}
