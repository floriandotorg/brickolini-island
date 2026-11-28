import * as THREE from 'three'
import { group, mesh } from '../kit/bricks.ts'
import { cylinder, merge, roundedBox } from '../kit/geometry.ts'
import { plastic } from '../kit/materials.ts'
import { inParts } from '../kit/steps.ts'
import { dashButton } from './parts/dash-button.ts'
import { fuelFaceTexture, infoFaceTexture, speedFaceTexture } from './parts/dash-icons.ts'
import { arrowShape, barShape, dashMeter } from './parts/dash-meter.ts'
import { handlebarRigInParts, steeringGroup } from './parts/handlebar-rig.ts'
import { slabOnPlane } from './parts/plane-slab.ts'
import { pixelSpan, placeOnPlane, screenPoint, slopePlane } from './parts/screen-space.ts'

const BLACK = '#0c0e13'
const WHITE = '#f2f2f0'
const CHANNEL = '#bcc5cc'
const GREY = '#8e9092'
const STEER_ANGLE = 0.2
const CREASE_DEPTH = 0.91
const DECK = slopePlane(320, 400, CREASE_DEPTH, THREE.MathUtils.degToRad(4))
const CONSOLE = slopePlane(320, 400, CREASE_DEPTH, THREE.MathUtils.degToRad(26))
const CHANNEL_DEPTH = 0.012
const RISER_DEPTH = 1.02
const BUTTON_HEIGHT = 0.016

const consoleBody = (): THREE.Group => {
  const white = plastic(WHITE, { roughness: 0.42, clearcoat: 0.2 })
  const blocks = merge([
    slabOnPlane(
      DECK,
      [
        [232, 367],
        [410, 367],
        [415, 401],
        [226, 401],
      ],
      0.2,
      0.006,
    ),
    slabOnPlane(
      CONSOLE,
      [
        [226, 400],
        [288, 400],
        [284, 520],
        [190, 520],
      ],
      0.2,
      0.006,
    ),
    slabOnPlane(
      CONSOLE,
      [
        [351, 400],
        [415, 400],
        [452, 520],
        [353, 520],
      ],
      0.2,
      0.006,
    ),
  ])
  const channel = slabOnPlane(
    CONSOLE,
    [
      [287, 399],
      [352, 399],
      [354, 520],
      [285, 520],
    ],
    0.2,
    0.004,
    -CHANNEL_DEPTH,
  )
  return group('console', {}, [mesh(blocks, white, {}, 'console blocks'), mesh(channel, plastic(CHANNEL, { roughness: 0.5, clearcoat: 0.1 }), {}, 'console channel')])
}

const consoleButton = (px: number, py: number, radiusPixels: number, face: THREE.Texture, body: string, name: string): THREE.Group => {
  const center = CONSOLE.hit(px, py)
  const radius = pixelSpan(radiusPixels, -center.z)
  const button = dashButton({ radius, height: BUTTON_HEIGHT, texture: face, body, bevel: radius * 0.16, name })
  return placeOnPlane(button, center, CONSOLE.normal)
}

const fuelButton = (): THREE.Group => {
  const button = consoleButton(241, 445, 31, fuelFaceTexture(0.4), GREY, 'fuel button')
  const radius = pixelSpan(31, -button.position.z)
  const width = radius * 0.22
  const height = radius * 0.86
  button.add(dashMeter(barShape(width, height, width * 0.15), 'fuel', 'y', { x: radius * 0.42, y: BUTTON_HEIGHT + 0.0006, z: height / 2, rx: -Math.PI / 2 }))
  return button
}

const speedButton = (): THREE.Group => {
  const button = consoleButton(398, 445, 32, speedFaceTexture(0.34), GREY, 'speed button')
  const radius = pixelSpan(32, -button.position.z)
  const length = radius * 1.6
  button.add(dashMeter(arrowShape(length, radius * 0.13, radius * 0.38, radius * 0.38), 'speed', 'x', { x: -length / 2 + radius * 0.05, y: BUTTON_HEIGHT + 0.0006, z: radius * 0.34, rx: -Math.PI / 2 }))
  return button
}

const infoButton = (): THREE.Group => {
  const center = CONSOLE.hit(319, 428, -CHANNEL_DEPTH)
  const radius = pixelSpan(32, -center.z)
  const button = placeOnPlane(dashButton({ radius, height: BUTTON_HEIGHT + 0.004, dome: radius * 0.22, texture: infoFaceTexture('red', '#3b3d40'), body: '#b9bcbf', bevel: radius * 0.1, name: 'info button' }), center, CONSOLE.normal)
  button.userData.action = 'info'
  const press = CONSOLE.normal.clone().multiplyScalar(-0.007)
  button.userData.press = { offset: [press.x, press.y, press.z] }
  return button
}

const riser = (): THREE.Group => {
  const top = screenPoint(320, 360, RISER_DEPTH)
  const radius = pixelSpan(40, RISER_DEPTH)
  const base = DECK.hit(320, 383)
  const height = top.y - base.y + 0.05
  const white = plastic(WHITE, { roughness: 0.32, clearcoat: 0.4 })
  const tower = mesh(cylinder(radius, height, 0.008, 72).translate(0, -height, 0).rotateX(0.2).translate(0, top.y, top.z), white, {}, 'riser')
  const clampDepth = 1.22
  const clampTop = screenPoint(320, 330, clampDepth).y
  const clampBottom = screenPoint(320, 372, clampDepth).y
  const clamp = mesh(roundedBox(pixelSpan(107, clampDepth), clampTop - clampBottom, 0.07, 0.008), plastic(GREY, { roughness: 0.45, clearcoat: 0.2 }), { y: (clampTop + clampBottom) / 2, z: -clampDepth }, 'clamp')
  return group('riser', {}, [tower, clamp])
}

export const buildMoto = async (): Promise<THREE.Group> => {
  const rig = await handlebarRigInParts({ centerY: 314, endY: 333, color: BLACK, roughness: 0.18 })
  const parts = await inParts<THREE.Object3D>([() => steeringGroup(rig.center.clone().setZ(-RISER_DEPTH), STEER_ANGLE, [rig.bar, riser(), ...rig.arms]), consoleBody, fuelButton, speedButton, infoButton])
  return group('moto cockpit', {}, parts)
}
