import * as THREE from 'three'
import { group, mesh } from '../kit/bricks.ts'
import { cylinder, extrude, polygon, roundedBox, sphere, transform } from '../kit/geometry.ts'
import { glass, plastic, printed } from '../kit/materials.ts'
import { inParts } from '../kit/steps.ts'
import { block } from './parts/cab-bricks.ts'
import { flipper, GREEN_FACE, infoButton, RED_FACE } from './parts/cab-dash.ts'
import { grip, limb, minifigHand, sleeveArm, wrist } from './parts/cab-hands.ts'
import { pizzaFace } from './parts/cab-icons.ts'
import { cabView, lay } from './parts/cab-view.ts'

const view = cabView(0.613)

const CONSOLE = 2.3
const LEFT_OUTER = -0.578
const LEFT_INNER = -0.285
const RIGHT_INNER = 0.271
const RIGHT_OUTER = 0.537
const PANEL_TOP = -0.215
const LEFT_DESK = -0.4875
const RIGHT_DESK = -0.364
const LIP_TOP = -0.3205
const DESK_SLOPE = THREE.MathUtils.degToRad(40)
const DESK_THICKNESS = 0.06
const DESK_LENGTH = 0.9
const STICK_DEPTH = 1.9
const FLOOR = -1.2
const SIDE_REACH = 3

const white = () => plastic('#f4f5f3', { roughness: 0.3, clearcoat: 0.35 })
const red = () => plastic('#d4141c', { roughness: 0.28, clearcoat: 0.5 })
const green = () => plastic('#12a02c', { roughness: 0.28, clearcoat: 0.5 })

const deskNormal = new THREE.Vector3(0, Math.cos(DESK_SLOPE), Math.sin(DESK_SLOPE))

const deskPlane = (farY: number): THREE.Plane => new THREE.Plane().setFromNormalAndCoplanarPoint(deskNormal, new THREE.Vector3(0, farY, -CONSOLE))

const desk = (left: number, right: number, farY: number, name: string): THREE.Mesh => {
  const slab = mesh(roundedBox(right - left, DESK_THICKNESS, DESK_LENGTH, 0.02, 4), white(), { rx: DESK_SLOPE }, name)
  const corner = new THREE.Vector3(0, DESK_THICKNESS / 2, -DESK_LENGTH / 2).applyEuler(slab.rotation)
  slab.position.set((left + right) / 2, farY, -CONSOLE).sub(corner)
  return slab
}

const consoles = (): THREE.Group => {
  const panel = mesh(block({ left: LEFT_OUTER, right: LEFT_INNER, top: PANEL_TOP, bottom: LEFT_DESK - 0.2, front: CONSOLE, back: CONSOLE + 0.3 }, 0.035), white(), {}, 'arrow panel')
  const leftDesk = desk(LEFT_OUTER, LEFT_INNER, LEFT_DESK, 'left desk')
  const rightDesk = desk(RIGHT_INNER, RIGHT_OUTER, RIGHT_DESK, 'right desk')
  const leftBody = mesh(block({ left: LEFT_OUTER - SIDE_REACH, right: LEFT_OUTER + 0.02, top: -0.68, bottom: FLOOR, front: 0.5, back: CONSOLE + 0.3 }, 0.05), white(), {}, 'left side')
  const rightBody = mesh(block({ left: RIGHT_OUTER - 0.02, right: RIGHT_OUTER + SIDE_REACH, top: -0.68, bottom: FLOOR, front: 0.5, back: CONSOLE + 0.3 }, 0.05), white(), {}, 'right side')
  const lip = mesh(block({ left: RIGHT_INNER, right: RIGHT_OUTER - 0.02, top: LIP_TOP, bottom: RIGHT_DESK - 0.05, front: CONSOLE - 0.012, back: CONSOLE + 0.2 }, 0.012), white(), {}, 'dot strip')
  const dots = indicatorDots()
  const act3 = group('act 3 strip', {}, [lip, dots])
  act3.userData.variant = 'act3'
  const floorGlass = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.42, -0.4257, -2.5), new THREE.Vector3(0.42, -0.4257, -2.5), new THREE.Vector3(0.42, -1.05, -1.25), new THREE.Vector3(-0.42, -1.05, -1.25)]), glass('#1d56c8', 0.5, 0.08))
  floorGlass.geometry.setIndex([0, 2, 1, 0, 3, 2])
  floorGlass.geometry.computeVertexNormals()
  floorGlass.name = 'floor window'
  floorGlass.userData.noShadow = true
  return group('consoles', {}, [panel, leftDesk, rightDesk, leftBody, rightBody, act3, floorGlass])
}

const indicatorDots = (): THREE.Group => {
  const result = group('indicator dots')
  const offMaterial = plastic('#2a0305', { roughness: 0.55, clearcoat: 0.2 })
  const onMaterial = plastic('#e8100c', { roughness: 0.25, clearcoat: 0.6, emissive: '#d00806', emissiveIntensity: 0.9 })
  const radius = view.size(4, CONSOLE)
  const socket = transform(cylinder(radius, 0.006, radius * 0.2, 24), { rx: Math.PI / 2 })
  const lamp = sphere(radius * 0.92, 20, 12)
  const centers: [number, number][] = []
  for (let n = 0; n < 7; ++n) {
    centers.push([435 + n * 11.2, 362])
  }
  for (let n = 0; n < 8; ++n) {
    centers.push([429 + n * 11.1, 370])
  }
  for (let n = 0; n < centers.length; ++n) {
    const at = view.at(centers[n][0], centers[n][1], CONSOLE - 0.014)
    result.add(mesh(socket, offMaterial, { x: at.x, y: at.y, z: at.z }, 'dot'))
    const on = mesh(lamp, onMaterial, { x: at.x, y: at.y, z: at.z + 0.004, sz: 0.5 }, 'dot on')
    on.userData.indicator = n
    on.userData.noShadow = true
    result.add(on)
  }
  return result
}

const arrowShape = (width: number, height: number, direction: 1 | -1): THREE.Shape => {
  const head = height * 0.5
  return polygon(
    [
      [-width / 2, 0],
      [0, head],
      [width / 2, 0],
      [width * 0.2, 0],
      [width * 0.2, -height / 2],
      [-width * 0.2, -height / 2],
      [-width * 0.2, 0],
    ].map(([x, y]): [number, number] => [x, y * direction]),
  )
}

const arrowButton = (center: readonly [number, number], direction: 1 | -1, action: 'takeoff' | 'land'): THREE.Group => {
  const width = view.size(62, CONSOLE)
  const height = view.size(28, CONSOLE)
  const depth = 0.03
  const half = (material: THREE.Material): THREE.Mesh => mesh(extrude(arrowShape(width, height, direction), depth / 2, depth * 0.22, 4), material, {}, `${action} arrow`)
  const button = flipper(action, action, depth, [half(red())], [half(green())], depth * 0.3)
  button.userData.variant = 'act1'
  const idle = group(`${action} idle`, { z: depth / 2 }, [half(plastic('#c9cbcd', { roughness: 0.3, clearcoat: 0.3 }))])
  idle.userData.variant = 'act3'
  const at = view.at(center[0], center[1], CONSOLE)
  return group(`${action} button`, { x: at.x, y: at.y, z: at.z }, [button, idle])
}

const pizza = (): THREE.Group => {
  const plane = deskPlane(LEFT_DESK)
  const at = view.onPlane(149, 450, plane)
  const radius = view.size(34, -at.z)
  const height = radius * 0.2
  const side = (rim: THREE.Material): THREE.Object3D[] => [
    mesh(transform(cylinder(radius, height * 0.25, radius * 0.03, 64), { rx: Math.PI / 2 }), rim, {}, 'pizza plate'),
    mesh(transform(cylinder(radius * 0.94, height * 0.5, radius * 0.06, 64), { rx: Math.PI / 2 }), plastic('#e8a22a', { roughness: 0.6, clearcoat: 0.1 }), {}, 'pizza crust'),
    mesh(new THREE.CircleGeometry(radius * 0.93, 64), printed(pizzaFace(), { roughness: 0.55, clearcoat: 0.15 }), { z: height * 0.5 + 0.0005 }, 'pizza top'),
  ]
  const button = flipper('pizza', 'pizza', height, side(plastic('#b9bcbf', { roughness: 0.25, clearcoat: 0.5 })), side(green()), height * 0.3, 'x')
  const result = lay(group('pizza button', {}, [button]), at, deskNormal)
  result.userData.variant = 'act3'
  return result
}

const donut = (): THREE.Group => {
  const plane = deskPlane(RIGHT_DESK)
  const at = view.onPlane(486, 449, plane)
  const radius = view.size(30, -at.z)
  const height = radius * 0.4
  const dough = plastic('#8a5418', { roughness: 0.45, clearcoat: 0.5 })
  const side = (center: THREE.Material): THREE.Object3D[] => [
    mesh(transform(cylinder(radius, height * 0.12, radius * 0.03, 64), { rx: Math.PI / 2 }), plastic('#8d8f92', { roughness: 0.3, clearcoat: 0.4 }), {}, 'donut plate'),
    mesh(new THREE.TorusGeometry(radius * 0.66, radius * 0.3, 24, 64), dough, { z: height * 0.18, sz: 0.75 }, 'donut'),
    mesh(transform(cylinder(radius * 0.36, height * 0.3, radius * 0.04, 40), { rx: Math.PI / 2 }), center, {}, 'donut center'),
  ]
  const button = flipper('donut', 'donut', height, side(red()), side(green()), height * 0.2, 'x')
  const result = lay(group('donut button', {}, [button]), at, deskNormal)
  result.userData.variant = 'act3'
  return result
}

const info = (): THREE.Group => {
  const at = view.onPlane(474.5, 400, deskPlane(RIGHT_DESK))
  return lay(infoButton({ radius: view.size(27, -at.z), rest: RED_FACE, pressed: GREEN_FACE }), at, deskNormal)
}

interface StickOptions {
  ball: readonly [number, number]
  arm: readonly (readonly [number, number, number])[]
  knee: readonly (readonly [number, number, number])[]
}

const joystick = (options: StickOptions): THREE.Group => {
  const ball = view.at(options.ball[0], options.ball[1], STICK_DEPTH)
  const pivot = new THREE.Vector3(ball.x, -0.72, ball.z)
  const local = (point: THREE.Vector3): THREE.Vector3 => point.sub(pivot)
  const black = plastic('#0d0e10', { roughness: 0.12, clearcoat: 0.9 })
  const ballRadius = view.size(28, STICK_DEPTH)
  const handCenter = local(view.at(options.ball[0], options.ball[1] + 27, STICK_DEPTH))
  const knob = mesh(sphere(ballRadius, 48, 32), black, { y: ball.y - pivot.y }, 'stick ball')
  const shaft = mesh(cylinder(view.size(12, STICK_DEPTH), ball.y - pivot.y, 0.004, 32), plastic('#121315', { roughness: 0.3, clearcoat: 0.4 }), {}, 'stick shaft')
  const boot = mesh(cylinder(view.size(24, STICK_DEPTH), 0.05, 0.02, 32), plastic('#1a1b1e', { roughness: 0.6 }), { y: -0.03 }, 'stick boot')
  const hand = grip(minifigHand({ inner: 0.03, outer: view.size(32, STICK_DEPTH), length: 0.1, gap: 1.2 }), handCenter, new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1))
  const path = options.arm.map(point => local(view.at(...point)))
  const arms = group('arm', {}, [hand, wrist(handCenter.clone(), path[0], view.size(13, STICK_DEPTH)), sleeveArm(path, view.size(34, 1.8))])
  arms.userData.action = 'exit'
  arms.userData.frame = true
  arms.userData.press = { offset: [0, 0, 0] }
  const stick = group('joystick', { x: pivot.x, y: pivot.y, z: pivot.z }, [knob, shaft, boot, arms])
  stick.userData.steer = 0.16
  stick.userData.steerAxis = [0, 0, 1]
  const knee = limb(
    options.knee.map(point => view.at(...point)),
    view.size(19, 1.6),
    '#f3f2ec',
    'knee',
  )
  return group('stick', {}, [stick, knee])
}

const pilot = (): THREE.Group =>
  group('pilot', {}, [
    joystick({
      ball: [257, 375],
      arm: [
        [258, 446, 1.84],
        [196, 530, 1.5],
        [130, 720, 1.1],
      ],
      knee: [
        [296, 448, 1.6],
        [290, 640, 1.15],
      ],
    }),
    joystick({
      ball: [389, 375],
      arm: [
        [388, 446, 1.84],
        [450, 530, 1.5],
        [516, 720, 1.1],
      ],
      knee: [
        [350, 458, 1.6],
        [356, 650, 1.15],
      ],
    }),
  ])

export const buildHelicopter = async (): Promise<THREE.Group> => {
  const root = new THREE.Group()
  root.add(view.space('helicopter cockpit', await inParts<THREE.Object3D>([consoles, () => arrowButton([161, 356.5], 1, 'takeoff'), () => arrowButton([161, 392.5], -1, 'land'), info, pizza, donut, pilot])))
  return root
}
