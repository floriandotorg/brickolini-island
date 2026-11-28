import * as THREE from 'three'
import { group, mesh } from '../kit/bricks.ts'
import { cylinder, cylinderProfile, lathe, merge, roundedBox, transform } from '../kit/geometry.ts'
import { plastic, rubber } from '../kit/materials.ts'
import { inParts } from '../kit/steps.ts'
import { MAP_LID } from '../vehicle-interior.ts'
import { block, knob } from './parts/cab-bricks.ts'
import { GREEN_FACE, iconTile, infoButton, RED_FACE, speaker, tileMeter } from './parts/cab-dash.ts'
import { driverWheel } from './parts/cab-driver.ts'
import { FUEL_TRACK, fuelFace, hornFace, SPEED_TRACK, speedFace } from './parts/cab-icons.ts'
import { cabView } from './parts/cab-view.ts'

const view = cabView(0.613)

const FACE = 2.0
const TOP = -0.274
const PLATE_TOP = -0.226
const BOTTOM = -1.2
const FLOOR = -0.5
const FENDER_TOP = -0.42
const FENDER_BACK = 1.85

const paintable = <T extends THREE.Object3D>(object: T, key: string): T => {
  object.userData.paint = key
  return object
}

const yellow = () => plastic('#f7c800', { roughness: 0.28, clearcoat: 0.4 })
const gray = () => plastic('#b4b6b8', { roughness: 0.3, clearcoat: 0.4 })

const body = (): THREE.Group => {
  const red = mesh(block({ left: -0.36, right: 0.56, top: TOP, bottom: BOTTOM, front: FACE, back: FACE + 0.6 }, 0.025), plastic('#c8141c', { roughness: 0.3, clearcoat: 0.4 }), {}, 'dashboard')
  const left = view.at(173, 355, FACE)
  const plate = block({ left: left.x, right: 0.2, top: PLATE_TOP, bottom: TOP - 0.01, front: FACE + 0.01, back: FACE + 0.5 }, 0.015)
  const studRadius = view.size(30, FACE + 0.12)
  const studs = [270, 370].map(x => transform(knob(studRadius, 0.04), { x: view.at(x, 330, FACE + 0.13).x, y: PLATE_TOP, z: -(FACE + 0.13) }))
  const windshield = paintable(mesh(merge([plate, ...studs]), plastic('#16843c', { roughness: 0.3, clearcoat: 0.4 }), {}, 'windshield plate'), 'c_rcfrnty6')
  const floor = mesh(block({ left: -0.5, right: 0.5, top: FLOOR, bottom: BOTTOM, front: 0.6, back: FACE - 0.005 }, 0.02), plastic('#f4f5f3', { roughness: 0.32, clearcoat: 0.3 }), {}, 'floor')
  const fenderMaterial = plastic('#16843c', { roughness: 0.3, clearcoat: 0.4 })
  const fenders = [-1, 1].map(side => {
    const inner = side * (side < 0 ? 0.4737 : 0.4847)
    return paintable(mesh(block({ left: side < 0 ? -1.6 : inner, right: side < 0 ? inner : 1.6, top: FENDER_TOP, bottom: BOTTOM, front: 0.6, back: FENDER_BACK }, 0.03), fenderMaterial, {}, 'fender'), 'c_rcedgey0')
  })
  const blue = mesh(block({ left: -0.553, right: -0.352, top: -0.358, bottom: BOTTOM, front: 1.6, back: 1.845 }, 0.02), plastic('#0b4fb5', { roughness: 0.3, clearcoat: 0.4 }), {}, 'blue brick')
  const tires = [-1, 1].map(side => mesh(transform(lathe(cylinderProfile(0.2, 0.26, 0.05, 4), 64), { rz: Math.PI / 2, x: side * 0.62 + (side < 0 ? 0 : 0.26) }), rubber('#0c0c0d', 0.38), { y: -0.524, z: -2.0 }, 'tire'))
  return group('body', {}, [red, windshield, floor, ...fenders, blue, ...tires])
}

const mirror = (): THREE.Group => {
  const depth = 2.05
  const center = view.at(433, 341, depth)
  const width = view.size(160, depth)
  const height = view.size(43, depth)
  const beam = mesh(roundedBox(width, height, height * 0.9, height * 0.45, 6), yellow(), {}, 'mirror arm')
  const frame = mesh(roundedBox(view.size(144, depth), view.size(26, depth), 0.02, 0.004, 2), plastic('#c9cbcd', { roughness: 0.2 }), { y: -view.size(4, depth), z: height * 0.45 }, 'mirror frame')
  const glassPane = mesh(roundedBox(view.size(136, depth), view.size(19, depth), 0.02, 0.003, 2), plastic('#050506', { roughness: 0.05, clearcoat: 1 }), { y: -view.size(4, depth), z: height * 0.45 + 0.004 }, 'mirror glass')
  const cap = mesh(roundedBox(view.size(144, depth), view.size(16, depth), height * 0.5, 0.008, 3), gray(), { y: height * 0.6, z: -height * 0.1 }, MAP_LID)
  return group('mirror', { x: center.x, y: center.y, z: center.z }, [beam, frame, glassPane, cap])
}

const infoPost = (): THREE.Group => {
  const depth = 2.0
  const radius = view.size(27.5, depth)
  const capRadius = view.size(36, depth)
  const base = view.at(542, 418, 1.86)
  const top = view.at(549, 318, depth)
  const post = mesh(cylinder(radius, top.y - base.y, 0.006, 48), yellow(), { x: view.at(542.5, 380, depth).x, y: base.y, z: -depth }, 'info post')
  const capTop = view.at(549, 343, depth)
  const cap = mesh(cylinder(capRadius, top.y - capTop.y, 0.012, 48), yellow(), { x: top.x, y: capTop.y, z: -depth }, 'post cap')
  const foot = mesh(lathe(cylinderProfile(view.size(47.5, 1.86), view.size(62, 1.86), view.size(26, 1.86), 8), 64), yellow(), { x: base.x, y: view.at(542, 490, 1.86).y, z: -1.86 }, 'post base')
  const infoAt = view.at(544, 376, depth - radius)
  const badge = infoButton({ radius: view.size(17.5, depth - radius), rest: RED_FACE, pressed: GREEN_FACE })
  badge.position.copy(infoAt)
  return group('info post', {}, [post, cap, foot, badge])
}

const instruments = (): THREE.Group => {
  const speedDepth = 1.9
  const speedTile = { radius: view.size(45, speedDepth), height: view.size(14, speedDepth) }
  const speed = iconTile({ ...speedTile, face: speedFace(true) }, { ry: 0.3, rx: -0.05 })
  speed.add(tileMeter('speed', speedTile, SPEED_TRACK))
  speed.position.copy(view.at(204, 396, speedDepth))
  const fuelDepth = 2.0
  const fuelAt = view.at(104, 344, fuelDepth)
  const fuelTile = { radius: view.size(36, fuelDepth), height: view.size(10, fuelDepth) }
  const fuel = iconTile({ ...fuelTile, face: fuelFace(true) }, { rx: -0.45, ry: 0.5, rz: -0.25 })
  fuel.add(tileMeter('fuel', fuelTile, FUEL_TRACK))
  fuel.position.copy(fuelAt)
  const standTop = fuelAt.y - 0.03
  const standBottom = -0.358
  const stand = mesh(merge([transform(cylinder(view.size(46, fuelDepth), 0.035, 0.01, 48), { y: standTop - 0.1 }), transform(cylinder(view.size(38, fuelDepth), standTop - standBottom, 0.01, 48), { y: standBottom })]), gray(), { x: view.at(104, 380, fuelDepth).x, z: -fuelDepth + 0.05 }, 'fuel stand')
  const radio = speaker(view.size(64, 1.95), view.size(70, 1.95))
  radio.position.copy(view.at(451, 418, 1.95))
  return group('instruments', {}, [speed, fuel, stand, radio])
}

const driver = (): THREE.Group =>
  driverWheel(view, {
    center: [320, 440],
    depth: 1.8,
    radius: 88,
    rim: 10,
    hub: 27,
    tilt: THREE.MathUtils.degToRad(34),
    face: hornFace('#c8141c'),
    faceColor: '#c0121a',
    pressedFace: hornFace('#00a800', false),
    pressedColor: '#00a000',
    grips: [-Math.PI / 2 - 0.3, Math.PI / 2 + 0.3],
    hand: { inner: 0.032, outer: 0.074, length: 0.1 },
    arms: [
      [
        [232, 500, 1.55],
        [200, 620, 1.2],
        [170, 880, 0.8],
      ],
      [
        [410, 500, 1.55],
        [442, 620, 1.2],
        [472, 880, 0.8],
      ],
    ],
    arm: 0.058,
  })

export const buildRaceCar = async (): Promise<THREE.Group> => {
  const root = new THREE.Group()
  root.add(view.space('race car cockpit', await inParts<THREE.Object3D>([body, mirror, infoPost, instruments, driver])))
  return root
}
