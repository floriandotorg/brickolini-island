import * as THREE from 'three'
import { group, mesh } from '../kit/bricks.ts'
import { roundedBox, transform } from '../kit/geometry.ts'
import { plastic } from '../kit/materials.ts'
import { inParts } from '../kit/steps.ts'
import { knobs } from './parts/cab-bricks.ts'
import { arrowPixels, barPixels, GREEN_FACE, iconTile, infoButton, meterTrack, RED_FACE, speaker } from './parts/cab-dash.ts'
import { driverWheel } from './parts/cab-driver.ts'
import { fuelFace, hornFace, speedFace } from './parts/cab-icons.ts'
import { cabView } from './parts/cab-view.ts'
import { frontWheels } from './parts/front-wheels.ts'

const view = cabView(0.613)

const TOP = -0.37
const FACE = 2.08
const HALF = 0.64
const DOOR_TOP = -0.355
const DOOR_THICKNESS = 0.05
const BOTTOM = -1.2
const BACK = FACE + 0.64

const white = () => plastic('#f4f5f3', { roughness: 0.3, clearcoat: 0.35 })

const dashboard = (): THREE.Group => {
  const block = mesh(transform(roundedBox(HALF * 2, TOP - BOTTOM, BACK - FACE, 0.025, 4), { y: (TOP + BOTTOM) / 2, z: -(FACE + BACK) / 2 }), white(), {}, 'dashboard block')
  const dashKnobs = mesh(knobs(4, 2, TOP, { offsetZ: -(FACE + 0.32) }), white(), {}, 'dashboard studs')
  const doors: THREE.Object3D[] = []
  for (const side of [-1, 1]) {
    const length = FACE - 0.2
    doors.push(mesh(transform(roundedBox(DOOR_THICKNESS, DOOR_TOP - BOTTOM, length, DOOR_THICKNESS * 0.48, 5), { x: side * (HALF + DOOR_THICKNESS / 2 - 0.004), y: (DOOR_TOP + BOTTOM) / 2, z: -(FACE + 0.02 - length / 2) }), white(), {}, 'door'))
  }
  return group('dashboard', {}, [block, dashKnobs, ...doors, ...frontWheels({ track: 1.64, height: -0.515, depth: FACE + 0.76, radius: 0.235, width: 0.25, rollingRadius: 0.36 })])
}

const controls = (): THREE.Group => {
  const facePoint = (x: number, y: number): THREE.Vector3 => view.at(x, y, FACE)
  const fuel = iconTile({ radius: view.size(27, FACE), face: fuelFace() })
  fuel.position.copy(facePoint(103, 430))
  const speed = iconTile({ radius: view.size(25, FACE), face: speedFace() })
  speed.position.copy(facePoint(173, 428))
  const info = infoButton({ radius: view.size(25, FACE), rest: RED_FACE, pressed: GREEN_FACE })
  info.position.copy(facePoint(465, 429))
  const radio = speaker(view.size(50, FACE), view.size(56, FACE))
  radio.position.copy(facePoint(535, 430))
  const tileFace = FACE - view.size(27, FACE) * 0.28 - 0.002
  const speedMeter = meterTrack(view, 'speed', arrowPixels(151, 433, 43, 10), tileFace)
  const fuelMeter = meterTrack(view, 'fuel', barPixels(116, 415, 5, 28), tileFace)
  return group('controls', {}, [fuel, speed, info, radio, speedMeter, fuelMeter])
}

const driver = (): THREE.Group =>
  driverWheel(view, {
    center: [320, 437],
    depth: 1.78,
    radius: 95,
    rim: 10,
    hub: 28,
    tilt: THREE.MathUtils.degToRad(35),
    face: hornFace('#c8141c'),
    faceColor: '#c0121a',
    pressedFace: hornFace('#00a800', false),
    pressedColor: '#00a000',
    grips: [-Math.PI / 2 - 0.3, Math.PI / 2 + 0.3],
    hand: { inner: 0.032, outer: 0.074, length: 0.1 },
    arms: [
      [
        [222, 494, 1.55],
        [214, 620, 1.2],
        [205, 880, 0.8],
      ],
      [
        [418, 494, 1.55],
        [426, 620, 1.2],
        [435, 880, 0.8],
      ],
    ],
    arm: 0.06,
  })

export const buildAmbulance = async (): Promise<THREE.Group> => {
  const root = new THREE.Group()
  root.add(view.space('ambulance cab', await inParts<THREE.Object3D>([dashboard, controls, driver])))
  return root
}
