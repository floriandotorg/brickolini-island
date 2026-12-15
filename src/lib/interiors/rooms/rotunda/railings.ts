import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { plastic } from '../../kit/materials.ts'
import { HALL_FLOOR, STANDPOINT, viewScale, viewToHall } from './layout.ts'
import { type RailingOptions, RED, railing, type SignPostOptions, signPost, smoothPath } from './parts.ts'
import { DOOR_SIGN, ELEVATOR_SIGN, type RingView, ringToView, SHARED_SIGN } from './ring.ts'
import type { RotundaView } from './view-camera.ts'

const AXIS = 1.69
const RAIL_HEIGHT = 0.77
const RING_RAIL_HEIGHT = 0.57

const RAILING_LEFT: [number, number][] = [
  [4.16, -1.62],
  [5.08, -1.62],
  [6, -1.62],
  [6.5, -1.72],
  [6.96, -2.05],
  [7.14, -2.55],
  [7.2, -3.2],
  [7.26, -4.1],
  [7.45, -5],
]

type Polar = readonly [degrees: number, radius: number]

const RING_RAILS = {
  elevbottLeft: [
    [114, 2.69],
    [118, 2.7],
    [123, 2.72],
    [131, 2.8],
    [138, 2.83],
    [146, 2.88],
  ],
  infodoorRight: [
    [125, 2.88],
    [131, 2.9],
    [138, 2.95],
    [142, 2.98],
    [147, 2.98],
    [152, 2.95],
  ],
  infodoorLeft: [
    [207, 3.03],
    [216, 3.01],
    [222, 3.04],
    [230, 3.03],
    [250, 2.95],
  ],
  elevbottRight: [
    [385, 2.78],
    [400, 2.8],
    [406, 2.76],
    [412, 2.71],
    [420, 2.68],
    [426, 2.68],
  ],
} as const satisfies Record<string, readonly Polar[]>

const mirror = ([x, z]: readonly [number, number]): [number, number] => [AXIS * 2 - x, z]

const ringPoint = (view: RingView, local: THREE.Vector3): [number, number] => {
  const point = local.clone().applyMatrix4(viewToHall(view).multiply(ringToView(view)))
  return [point.x, point.z]
}

const ringRail = (view: RingView, points: readonly Polar[]): [number, number][] =>
  points.map(([degrees, radius]) => {
    const angle = THREE.MathUtils.degToRad(degrees)
    return ringPoint(view, new THREE.Vector3(Math.sin(angle) * radius, 0, Math.cos(angle) * radius))
  })

const scoreSign = (x: number, z: number): [number, number] => {
  const point = new THREE.Vector3(x, -2.75, z).applyMatrix4(viewToHall('infoscor'))
  return [point.x, point.z]
}

const mainStyle: RailingOptions = { height: RAIL_HEIGHT, spacing: 0.46, postEvery: 4, topWidth: 0.2 }

const ringStyle = (view: RingView): RailingOptions => {
  const scale = viewScale(view)
  return { height: RING_RAIL_HEIGHT * scale, spacing: 0.34 * scale, postEvery: 2, topWidth: 0.2 * scale }
}

interface Arc {
  points: [number, number][]
  from: RailingOptions
  to: RailingOptions
  blendFrom: number
  blendTo: number
  plateFrom: number
  plateTo: number
  centerFrom: [number, number]
  centerTo: [number, number]
}

const arcs = (): Arc[] => {
  const elevator = ringStyle('elevbott')
  const door = ringStyle('infodoor')
  const end = RAILING_LEFT[RAILING_LEFT.length - 1]
  const elevatorRight = ringRail('elevbott', RING_RAILS.elevbottRight)
  const elevatorLeft = ringRail('elevbott', RING_RAILS.elevbottLeft)
  const doorRight = ringRail('infodoor', RING_RAILS.infodoorRight)
  const doorLeft = ringRail('infodoor', RING_RAILS.infodoorLeft)
  const elevatorCenter = ringPoint('elevbott', new THREE.Vector3())
  const doorCenter = ringPoint('infodoor', new THREE.Vector3())
  return [
    { points: [end, ...elevatorRight], from: mainStyle, to: elevator, blendFrom: 0, blendTo: 1, plateFrom: 0, plateTo: 1, centerFrom: elevatorCenter, centerTo: elevatorCenter },
    { points: [...elevatorLeft, ...doorRight], from: elevator, to: door, blendFrom: elevatorLeft.length - 1, blendTo: elevatorLeft.length, plateFrom: 1, plateTo: 1, centerFrom: elevatorCenter, centerTo: doorCenter },
    { points: doorLeft, from: door, to: door, blendFrom: 0, blendTo: 1, plateFrom: 1, plateTo: 1, centerFrom: doorCenter, centerTo: doorCenter },
  ]
}

interface RailPath {
  path: THREE.Vector2[]
  arc: Arc
  blend: (fraction: number) => number
}

const fractionAt = (path: readonly THREE.Vector2[], [x, z]: readonly [number, number]): number => {
  const target = new THREE.Vector2(x, z)
  let travelled = 0
  let nearest = 0
  let nearestDistance = Number.POSITIVE_INFINITY
  for (let n = 0; n < path.length; ++n) {
    if (n > 0) {
      travelled += path[n].distanceTo(path[n - 1])
    }
    const distance = path[n].distanceTo(target)
    if (distance < nearestDistance) {
      nearestDistance = distance
      nearest = travelled
    }
  }
  return travelled > 0 ? nearest / travelled : 0
}

const railPaths = (): RailPath[] =>
  arcs().map(arc => {
    const path = smoothPath(arc.points, arc.points.length * 12)
    const from = fractionAt(path, arc.points[arc.blendFrom])
    const to = fractionAt(path, arc.points[arc.blendTo])
    return { path, arc, blend: fraction => THREE.MathUtils.smoothstep(fraction, from, to) }
  })

const SIGNS = {
  elevbottLeft: ringPoint('elevbott', SHARED_SIGN),
  elevbottRight: ringPoint('elevbott', ELEVATOR_SIGN),
  infodoorLeft: ringPoint('infodoor', DOOR_SIGN),
  infodoorRight: ringPoint('infodoor', SHARED_SIGN),
  infoscorLeft: scoreSign(4.73, -2.39),
  infoscorRight: scoreSign(-1.15, -2.2),
} as const

const facing = (x: number, z: number): number => Math.atan2(-(STANDPOINT.x - x), -(STANDPOINT.z - z))

const PLATE = { inset: 0.36, outset: 0.1, height: 0.07 }

const plate = ({ path, arc, blend }: RailPath): THREE.Mesh => {
  const positions: number[] = []
  const indices: number[] = []
  const from = arc.from.height ?? RAIL_HEIGHT
  const to = arc.to.height ?? RAIL_HEIGHT
  for (let n = 0; n < path.length; ++n) {
    const weight = blend(n / (path.length - 1))
    const normal = new THREE.Vector2(...arc.centerFrom)
      .lerp(new THREE.Vector2(...arc.centerTo), weight)
      .sub(path[n])
      .normalize()
    const scale = (THREE.MathUtils.lerp(from, to, weight) / RING_RAIL_HEIGHT) * THREE.MathUtils.lerp(arc.plateFrom, arc.plateTo, weight)
    const inner = path[n].clone().addScaledVector(normal, PLATE.inset * scale)
    const outer = path[n].clone().addScaledVector(normal, -PLATE.outset * scale)
    const top = HALL_FLOOR + PLATE.height * scale
    positions.push(inner.x, HALL_FLOOR, inner.y, inner.x, top, inner.y, outer.x, top, outer.y, outer.x, HALL_FLOOR, outer.y)
    if (n > 0) {
      const a = (n - 1) * 4
      const b = n * 4
      for (let side = 0; side < 3; ++side) {
        indices.push(a + side, b + side, a + side + 1, a + side + 1, b + side, b + side + 1)
      }
    }
  }
  const last = (path.length - 1) * 4
  indices.push(0, 1, 2, 0, 2, 3, last, last + 2, last + 1, last, last + 3, last + 2)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return mesh(geometry, plastic(RED, { roughness: 0.35, side: THREE.DoubleSide }), {}, 'railing plate')
}

interface SignStyle extends SignPostOptions {
  view: RotundaView
  direction: 'left' | 'right'
  position: readonly [number, number]
  base: number
  scale?: number
  rotation?: number
}

const ringSign = (view: RingView, direction: 'left' | 'right', position: readonly [number, number]): SignStyle => ({ view, direction, position, radius: 0.2, pole: 0.54, poleRadius: 0.075, base: RING_RAIL_HEIGHT * viewScale(view), scale: viewScale(view) })

const signs = (): SignStyle[] => [
  { view: 'infomain', direction: 'left', position: RAILING_LEFT[4], radius: 0.19, pole: 0.48, base: RAIL_HEIGHT, rotation: 0 },
  { view: 'infomain', direction: 'right', position: mirror(RAILING_LEFT[4]), radius: 0.19, pole: 0.48, base: RAIL_HEIGHT, rotation: 0 },
  { view: 'infoscor', direction: 'left', position: SIGNS.infoscorLeft, radius: 0.3, pole: 0.72, stand: 1.2, base: 0 },
  { view: 'infoscor', direction: 'right', position: SIGNS.infoscorRight, radius: 0.3, pole: 0.72, stand: 1.34, base: 0 },
  ringSign('infodoor', 'left', SIGNS.infodoorLeft),
  ringSign('infodoor', 'right', SIGNS.infodoorRight),
  ringSign('elevbott', 'left', SIGNS.elevbottLeft),
  ringSign('elevbott', 'right', SIGNS.elevbottRight),
]

export interface RailingParts {
  root: THREE.Group
  arrows: Record<RotundaView, Map<string, THREE.Object3D>>
}

export const buildRailings = (): RailingParts => {
  const root = group('railings')
  for (const points of [RAILING_LEFT, RAILING_LEFT.map(mirror)]) {
    const fence = railing(smoothPath(points), HALL_FLOOR, mainStyle)
    fence.name = 'main railing'
    root.add(fence)
  }
  for (const rail of railPaths()) {
    root.add(railing(rail.path, HALL_FLOOR, rail.arc.from, rail.arc.to, rail.blend))
    if (rail.arc.plateFrom > 0 || rail.arc.plateTo > 0) {
      root.add(plate(rail))
    }
  }
  const arrows: Record<RotundaView, Map<string, THREE.Object3D>> = { infomain: new Map(), infoscor: new Map(), infodoor: new Map(), elevbott: new Map() }
  for (const style of signs()) {
    const [x, z] = style.position
    const post = signPost(style.direction, style)
    post.root.position.set(x, HALL_FLOOR + style.base, z)
    post.root.rotation.y = style.rotation ?? facing(x, z)
    post.root.scale.setScalar(style.scale ?? 1)
    root.add(post.root)
    arrows[style.view].set(style.direction === 'left' ? 'LeftArrow_Ctl' : 'RightArrow_Ctl', post.sign)
  }
  return { root, arrows }
}
