import * as THREE from 'three'
import { group, mesh } from '../kit/bricks.ts'
import { merge, transform } from '../kit/geometry.ts'
import { plastic } from '../kit/materials.ts'
import { inParts } from '../kit/steps.ts'
import { block, knob, knobs, plan } from './parts/cab-bricks.ts'
import { arrowPixels, barPixels, GREEN_FACE, iconTile, infoButton, meterTrack, RED_FACE, speaker } from './parts/cab-dash.ts'
import { driverWheel } from './parts/cab-driver.ts'
import { fuelFace, hornFace, speedFace } from './parts/cab-icons.ts'
import { cabView } from './parts/cab-view.ts'
import { frontWheels } from './parts/front-wheels.ts'

const view = cabView(0.613)

const TOP = -0.349
const FACE = 2.176
const SIDE_FACE = 1.759
const HALF = 0.64
const BOTTOM = -1.2
const DOOR_THICKNESS = 0.05
const DOOR_TOPS = [-0.34, -0.375]

const white = () => plastic('#f4f5f3', { roughness: 0.3, clearcoat: 0.35 })

const dashboard = (): THREE.Group => {
  const center = block({ left: -HALF, right: HALF, top: TOP, bottom: BOTTOM, front: FACE, back: FACE + 0.64 })
  const sides = [-1, 1].map(side => {
    const inner = (depth: number): number => side * 0.335 * (depth / SIDE_FACE)
    return plan(
      [
        [side * HALF, SIDE_FACE],
        [inner(SIDE_FACE), SIDE_FACE],
        [inner(FACE + 0.1), FACE + 0.1],
        [side * HALF, FACE + 0.1],
      ],
      TOP,
      BOTTOM,
      0.04,
    )
  })
  const body = mesh(merge([center, ...sides]), white(), {}, 'dashboard blocks')
  const sideKnobs = [-1, 1].map(side => transform(knob(view.size(42, 1.919)), { x: side * 0.513, y: TOP, z: -1.919 }))
  const studs = mesh(merge([knobs(4, 2, TOP, { offsetZ: -(FACE + 0.32) }), ...sideKnobs]), white(), {}, 'dashboard studs')
  const doors = [-1, 1].map((side, index) => {
    const top = DOOR_TOPS[index]
    return mesh(block({ left: side < 0 ? -HALF - DOOR_THICKNESS : HALF - 0.004, right: side < 0 ? -HALF + 0.004 : HALF + DOOR_THICKNESS, top, bottom: BOTTOM, front: 0.2, back: FACE + 0.3 }, DOOR_THICKNESS * 0.48), white(), {}, 'door')
  })
  return group('dashboard', {}, [body, studs, ...doors, ...frontWheels({ track: 1.64, height: -0.515, depth: FACE + 0.76, radius: 0.235, width: 0.25, rollingRadius: 0.36 })])
}

const controls = (): THREE.Group => {
  const fuel = iconTile({ radius: view.size(28, SIDE_FACE), face: fuelFace() })
  fuel.position.copy(view.at(80, 447, SIDE_FACE))
  const speed = iconTile({ radius: view.size(28, FACE), face: speedFace() })
  speed.position.copy(view.at(196, 414, FACE))
  const info = infoButton({ radius: view.size(28, SIDE_FACE), rest: RED_FACE, pressed: GREEN_FACE })
  info.position.copy(view.at(559, 447, SIDE_FACE))
  const radio = speaker(view.size(50, FACE), view.size(58, FACE), {}, [[0.2, -0.36]])
  radio.position.copy(view.at(436, 414, FACE))
  const speedMeter = meterTrack(view, 'speed', arrowPixels(179, 414, 40, 9), FACE - view.size(28, FACE) * 0.28 - 0.002)
  const fuelMeter = meterTrack(view, 'fuel', barPixels(92, 432, 5, 29), SIDE_FACE - view.size(28, SIDE_FACE) * 0.28 - 0.002)
  return group('controls', {}, [fuel, speed, info, radio, speedMeter, fuelMeter])
}

const driver = (): THREE.Group =>
  driverWheel(view, {
    center: [320, 433],
    depth: 1.86,
    radius: 88,
    rim: 9,
    hub: 27,
    tilt: THREE.MathUtils.degToRad(36),
    face: hornFace('#c8141c'),
    faceColor: '#c0121a',
    pressedFace: hornFace('#00a800', false),
    pressedColor: '#00a000',
    grips: [-Math.PI / 2 - 0.3, Math.PI / 2 + 0.3],
    hand: { inner: 0.032, outer: 0.074, length: 0.1 },
    arms: [
      [
        [232, 494, 1.55],
        [222, 620, 1.2],
        [210, 880, 0.8],
      ],
      [
        [410, 494, 1.55],
        [420, 620, 1.2],
        [432, 880, 0.8],
      ],
    ],
    arm: 0.058,
  })

export const buildTowTruck = async (): Promise<THREE.Group> => {
  const root = new THREE.Group()
  root.add(view.space('tow truck cab', await inParts<THREE.Object3D>([dashboard, controls, driver])))
  return root
}
