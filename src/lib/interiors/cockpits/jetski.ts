import * as THREE from 'three'
import { group, mesh } from '../kit/bricks.ts'
import { cylinder, merge, roundedBox } from '../kit/geometry.ts'
import { plastic } from '../kit/materials.ts'
import { inParts } from '../kit/steps.ts'
import { MAP_LID } from '../vehicle-interior.ts'
import { archTile } from './parts/arch-tile.ts'
import { dashButton } from './parts/dash-button.ts'
import { fuelFaceTexture, grilleArchTexture, infoFaceTexture, speedFaceTexture } from './parts/dash-icons.ts'
import { arrowShape, barShape, dashMeter } from './parts/dash-meter.ts'
import { type HandlebarRig, handlebarRigInParts, steeringGroup } from './parts/handlebar-rig.ts'
import { slabOnPlane } from './parts/plane-slab.ts'
import { basis, pixelSpan, placeOnPlane, screenPoint, slopePlane } from './parts/screen-space.ts'

const RED = '#c8090b'
const WINDSHIELD = '#16843c'
const FRONT = '#16843c'
const GREY = '#a7a9ab'
const STEER_ANGLE = 0.2
const BASE = slopePlane(320, 440, 0.95, 0)
const BASE_Y = BASE.hit(320, 440).y

const redPlastic = (): THREE.MeshPhysicalMaterial => plastic(RED, { roughness: 0.28, clearcoat: 0.5 })

const standingBox = (left: number, right: number, top: number, depth: number, thickness: number, bevel: number): THREE.BufferGeometry => {
  const topLeft = screenPoint(left, top, depth)
  const right3 = screenPoint(right, top, depth)
  const width = right3.x - topLeft.x
  const height = topLeft.y - BASE_Y
  return roundedBox(width, height, thickness, bevel).translate(topLeft.x + width / 2, BASE_Y + height / 2, -depth - thickness / 2)
}

const display = (rig: HandlebarRig): THREE.Group => {
  const start = rig.bend.clone().addScaledVector(rig.axis, 0.012)
  const length = 0.33
  const up = new THREE.Vector3(0, 1, 0)
  const back = mesh(basis(roundedBox(length, 0.07, 0.008, 0.003).translate(length / 2, 0.03, -rig.radius - 0.006), rig.axis, up, start), plastic('#a4a6a2', { roughness: 0.4, clearcoat: 0.2 }), {}, MAP_LID)
  const frame = mesh(basis(roundedBox(length, 0.036, 0.008, 0.003).translate(length / 2, -0.018, rig.radius + 0.004), rig.axis, up, start), plastic('#c9cbcc', { roughness: 0.3, clearcoat: 0.4 }), {}, 'display frame')
  const glass = mesh(basis(roundedBox(length - 0.012, 0.024, 0.004, 0.0015).translate(length / 2, -0.018, rig.radius + 0.008), rig.axis, up, start), plastic('#050608', { roughness: 0.08, clearcoat: 1 }), {}, 'display glass')
  return group('display', {}, [back, frame, glass])
}

const base = (): THREE.Group => {
  const front = mesh(
    slabOnPlane(
      BASE,
      [
        [138, 402],
        [502, 402],
        [600, 530],
        [40, 530],
      ],
      0.03,
      0.006,
    ),
    plastic(FRONT, { roughness: 0.3, clearcoat: 0.4 }),
    {},
    'base plate',
  )
  front.userData.paint = 'c_jsfrnty5'
  const windshield = mesh(merge([standingBox(217, 262, 334, 1.02, 0.1, 0.008), standingBox(380, 424, 334, 1.02, 0.1, 0.008)]), plastic(WINDSHIELD, { roughness: 0.3, clearcoat: 0.4 }), {}, 'windshield blocks')
  windshield.userData.paint = 'c_jswnshy5'
  const red = redPlastic()
  const deck = mesh(standingBox(196, 443, 431, 0.85, 0.12, 0.008), red, {}, 'deck plate')
  const brick = mesh(standingBox(260, 382, 372, 0.95, 0.1, 0.008), red, {}, 'center brick')
  const column = mesh(standingBox(297, 343, 346, 0.79, 0.08, 0.008), red, {}, 'center column')
  return group('base', {}, [front, windshield, deck, brick, column])
}

const pedestal = (side: number, face: THREE.Texture, name: string): THREE.Group => {
  const red = redPlastic()
  const plateCenter = screenPoint(320 + side * 168, 425, 0.9)
  const plateRadius = pixelSpan(57, 0.9)
  const plateTop = plateCenter.y
  const plate = mesh(cylinder(plateRadius, plateTop - BASE_Y, 0.006, 64).translate(plateCenter.x, BASE_Y, plateCenter.z), red, {}, `${name} plate`)
  const discCenter = screenPoint(320 + side * 168, 379, 0.86)
  const stemRadius = pixelSpan(27, 0.88)
  const stem = mesh(cylinder(stemRadius, discCenter.y - plateTop - 0.02, 0.004, 48).translate(discCenter.x - side * 0.006, plateTop, discCenter.z - 0.035), red, {}, `${name} stem`)
  const discRadius = pixelSpan(38, 0.86)
  const disc = dashButton({ radius: discRadius, height: 0.008, texture: face, body: '#e8e9ea', bevel: discRadius * 0.05, name })
  placeOnPlane(disc, discCenter, new THREE.Vector3(side * 0.28, 0.5, 0.82).normalize(), -side * 0.32)
  return group(`${name} pedestal`, {}, [plate, stem, disc])
}

const gauges = (): THREE.Group[] => {
  const fuel = pedestal(-1, fuelFaceTexture(0.42, 0.8), 'fuel gauge')
  const fuelDisc = fuel.children[2]
  const radius = pixelSpan(38, 0.86)
  const fuelWidth = radius * 0.2
  const fuelHeight = radius * 0.95
  fuelDisc.add(dashMeter(barShape(fuelWidth, fuelHeight, fuelWidth * 0.2), 'fuel', 'y', { x: radius * 0.42, y: 0.0086, z: fuelHeight / 2, rx: -Math.PI / 2 }))
  const speed = pedestal(1, speedFaceTexture(0.36, 0.95), 'speed gauge')
  const speedDisc = speed.children[2]
  const length = radius * 1.6
  speedDisc.add(dashMeter(arrowShape(length, radius * 0.15, radius * 0.38, radius * 0.42), 'speed', 'x', { x: -length / 2, y: 0.0086, z: radius * 0.38, rx: -Math.PI / 2 }))
  return [fuel, speed]
}

const controls = (): THREE.Group[] => {
  const infoCenter = screenPoint(320, 395, 0.775)
  const info = dashButton({ radius: pixelSpan(25.5, 0.775), height: 0.008, dome: 0.006, texture: infoFaceTexture('red', '#8a8d90'), body: '#d6d8da', name: 'info button' }, { x: infoCenter.x, y: infoCenter.y, z: infoCenter.z - 0.008, rx: Math.PI / 2 })
  info.userData.action = 'info'
  info.userData.press = { offset: [0, 0, -0.006] }
  const depth = 0.78
  const bottom = screenPoint(321, 474, depth)
  const width = pixelSpan(46, depth)
  const height = pixelSpan(54, depth)
  const grille = archTile({ width, height, depth: 0.02, body: GREY, face: grilleArchTexture(height / width), name: 'grille tile' }, { x: bottom.x, y: bottom.y, z: -depth + 0.012 })
  const wheelRadius = pixelSpan(6.5, depth)
  grille.add(
    mesh(
      merge(
        [-1, 1].map(side =>
          cylinder(wheelRadius, 0.006, 0.0015, 24)
            .rotateX(Math.PI / 2)
            .translate(side * width * 0.22, wheelRadius * 1.2, 0.006),
        ),
      ),
      plastic('#e7a812', { roughness: 0.3, clearcoat: 0.5 }),
      {},
      'grille wheels',
    ),
    mesh(
      merge(
        [-1, 1].map(side =>
          cylinder(wheelRadius * 0.45, 0.007, 0.001, 16)
            .rotateX(Math.PI / 2)
            .translate(side * width * 0.22, wheelRadius * 1.2, 0.0065),
        ),
      ),
      plastic('#7a5a08', { roughness: 0.4 }),
      {},
      'grille hubs',
    ),
  )
  return [info, grille]
}

export const buildJetski = async (): Promise<THREE.Group> => {
  const rig = await handlebarRigInParts({ centerY: 309, endY: 332, color: RED, endDepth: 0.83 })
  const parts = await inParts<THREE.Object3D>([() => steeringGroup(rig.center, STEER_ANGLE, [rig.bar, display(rig), ...rig.arms]), base, gauges, controls])
  return group('jetski cockpit', {}, parts)
}
