import * as THREE from 'three'
import { group, mesh } from '../kit/bricks.ts'
import { cylinder, extrude, lathe, merge, polygon, roundedBox } from '../kit/geometry.ts'
import { plastic, rubber } from '../kit/materials.ts'
import { inParts } from '../kit/steps.ts'
import { archTile } from './parts/arch-tile.ts'
import { dashButton } from './parts/dash-button.ts'
import { fuelFaceTexture, grilleArchTexture, hornFaceTexture, infoArchTexture, speedFaceTexture } from './parts/dash-icons.ts'
import { arrowShape, barShape, dashMeter } from './parts/dash-meter.ts'
import { handlebarRigInParts, steeringGroup } from './parts/handlebar-rig.ts'
import { slabOnPlane } from './parts/plane-slab.ts'
import { pixelSpan, screenPoint, slopePlane } from './parts/screen-space.ts'

const RED = '#c8090b'
const WHITE = '#f2f2f0'
const GREY = '#9a9da0'
const FRONT = '#16843c'
const STEER_ANGLE = 0.2
const STEER_AXIS = new THREE.Vector3(0, 0.5, 0.866)
const HOOD = slopePlane(320, 378, 1.14, THREE.MathUtils.degToRad(74))
const LEDGE = slopePlane(320, 413, 1.1, 0)
const CONSOLE_DEPTH = 0.86

const screenBox = (left: number, top: number, right: number, bottom: number, depth: number, thickness: number, bevel: number): THREE.BufferGeometry => {
  const topLeft = screenPoint(left, top, depth)
  const bottomRight = screenPoint(right, bottom, depth)
  const width = bottomRight.x - topLeft.x
  const height = topLeft.y - bottomRight.y
  return roundedBox(width, height, thickness, bevel).translate(topLeft.x + width / 2, bottomRight.y + height / 2, -depth - thickness / 2)
}

const bracket = (): THREE.Mesh => {
  const depth = 1.0
  const outline = (
    [
      [262, 326],
      [378, 326],
      [378, 412],
      [342, 412],
      [342, 350],
      [298, 350],
      [298, 412],
      [262, 412],
    ] as const
  ).map(([px, py]) => {
    const point = screenPoint(px, py, depth)
    return [point.x, point.y] as const
  })
  const geometry = extrude(polygon(outline), 0.07, 0.01, 4).translate(0, 0, -depth - 0.07)
  return mesh(geometry, plastic(RED, { roughness: 0.28, clearcoat: 0.5 }), {}, 'steering bracket')
}

const hub = (): THREE.Group => {
  const block = mesh(screenBox(296, 347, 345, 411, 0.975, 0.07, 0.008), plastic(WHITE, { roughness: 0.32, clearcoat: 0.4 }), {}, 'steering hub')
  const center = screenPoint(320, 385, 0.975)
  const horn = dashButton({ radius: pixelSpan(21, 0.975), height: 0.009, texture: hornFaceTexture(), body: '#0f8f15', bevel: 0.004, dome: 0.003, name: 'horn button' }, { x: center.x, y: center.y, z: center.z, rx: Math.PI / 2 })
  horn.userData.action = 'horn'
  horn.userData.press = { offset: [0, 0, -0.006] }
  return group('hub', {}, [block, horn])
}

const body = (): THREE.Group => {
  const front = plastic(FRONT, { roughness: 0.18, clearcoat: 0.8 })
  const hood = mesh(
    slabOnPlane(
      HOOD,
      [
        [117, 345],
        [523, 345],
        [530, 407],
        [110, 407],
      ],
      0.02,
      0.004,
    ),
    front,
    {},
    'hood',
  )
  hood.userData.paint = 'c_dbfrfny4'
  const ledge = mesh(
    slabOnPlane(
      LEDGE,
      [
        [108, 406],
        [532, 406],
        [536, 421],
        [104, 421],
      ],
      0.03,
      0.005,
    ),
    front,
    {},
    'hood ledge',
  )
  ledge.userData.paint = 'c_dbfrfny4'
  const white = plastic(WHITE, { roughness: 0.32, clearcoat: 0.4 })
  const posts = mesh(merge([screenBox(218, 333, 260, 384, 1.05, 0.09, 0.008), screenBox(380, 333, 422, 384, 1.05, 0.09, 0.008)]), white, {}, 'hood posts')
  const postFeet = mesh(merge([screenBox(217, 383, 261, 397, 1.05, 0.092, 0.004), screenBox(379, 383, 423, 397, 1.05, 0.092, 0.004)]), front, {}, 'hood post feet')
  postFeet.userData.paint = 'c_dbfrfny4'
  return group('body', {}, [hood, ledge, posts, postFeet, spareTire()])
}

const spareTire = (): THREE.Mesh => {
  const depth = 1.25
  const center = screenPoint(320, 455, depth)
  const outer = pixelSpan(275, depth)
  const inner = outer * 0.34
  const height = 0.13
  const corner = 0.035
  const profile: [number, number][] = [[inner + corner, 0]]
  const arc = (cx: number, cy: number, from: number, to: number): void => {
    for (let n = 0; n <= 6; ++n) {
      const angle = from + ((to - from) * n) / 6
      profile.push([cx + Math.cos(angle) * corner, cy + Math.sin(angle) * corner])
    }
  }
  arc(outer - corner, corner, -Math.PI / 2, 0)
  arc(outer - corner, height - corner, 0, Math.PI / 2)
  const grooves = 7
  for (let n = 1; n <= grooves; ++n) {
    const radius = outer - corner - ((outer - inner - corner * 2) * n) / (grooves + 1)
    profile.push([radius + 0.008, height], [radius + 0.004, height - 0.008], [radius - 0.004, height - 0.008], [radius - 0.008, height])
  }
  arc(inner + corner, height - corner, Math.PI / 2, Math.PI)
  arc(inner + corner, corner, Math.PI, Math.PI * 1.5)
  const tire = lathe(profile, 128)
  tire.translate(0, -height, 0)
  tire.rotateX(THREE.MathUtils.degToRad(6))
  tire.translate(center.x, center.y, center.z)
  return mesh(tire, rubber('#121214', 0.7), {}, 'spare tire')
}

const dashConsole = (): THREE.Group => {
  const white = plastic(WHITE, { roughness: 0.34, clearcoat: 0.35 })
  const center = mesh(screenBox(262, 411, 383, 520, CONSOLE_DEPTH, 0.022, 0.006), white, {}, 'console')
  const steps = mesh(merge([screenBox(196, 456, 268, 520, 0.84, 0.06, 0.008), screenBox(377, 456, 444, 520, 0.84, 0.06, 0.008)]), white, {}, 'console steps')
  return group('console', {}, [center, steps])
}

const discButton = (px: number, py: number, texture: THREE.Texture, name: string): THREE.Group => {
  const center = screenPoint(px, py, CONSOLE_DEPTH)
  return dashButton({ radius: pixelSpan(24.5, CONSOLE_DEPTH), height: 0.01, texture, body: GREY, name }, { x: center.x, y: center.y, z: center.z, rx: Math.PI / 2 })
}

const gauges = (): THREE.Group[] => {
  const radius = pixelSpan(24.5, CONSOLE_DEPTH)
  const fuel = discButton(288, 449, fuelFaceTexture(0.4, 1.05), 'fuel gauge')
  const fuelWidth = radius * 0.17
  const fuelHeight = radius * 1.05
  fuel.add(dashMeter(barShape(fuelWidth, fuelHeight, fuelWidth * 0.2), 'fuel', 'y', { x: radius * 0.5, y: 0.0106, z: fuelHeight / 2, rx: -Math.PI / 2 }))
  const speed = discButton(351, 449, speedFaceTexture(0.36, 1.15), 'speed gauge')
  const length = radius * 1.7
  speed.add(dashMeter(arrowShape(length, radius * 0.14, radius * 0.38, radius * 0.4), 'speed', 'x', { x: -length / 2 + radius * 0.04, y: 0.0106, z: radius * 0.4, rx: -Math.PI / 2 }))
  return [fuel, speed]
}

const tiles = (): THREE.Group[] => {
  const depth = 0.83
  const bottom = screenPoint(232, 456, depth)
  const infoWidth = pixelSpan(41, depth)
  const infoHeight = pixelSpan(56, depth)
  const info = archTile({ width: infoWidth, height: infoHeight, depth: 0.035, body: WHITE, face: infoArchTexture(infoHeight / infoWidth), name: 'info tile' }, { x: bottom.x, y: bottom.y, z: -depth })
  info.userData.action = 'info'
  info.userData.press = { offset: [0, 0, -0.006] }
  const grilleBottom = screenPoint(407, 461, depth)
  const grilleWidth = pixelSpan(47, depth)
  const grilleHeight = pixelSpan(61, depth)
  const grille = archTile({ width: grilleWidth, height: grilleHeight, depth: 0.04, body: GREY, face: grilleArchTexture(grilleHeight / grilleWidth), name: 'grille tile' }, { x: grilleBottom.x, y: grilleBottom.y, z: -depth })
  const wheelRadius = pixelSpan(6.5, depth)
  const wheels = mesh(
    merge(
      [-1, 1].map(side =>
        cylinder(wheelRadius, 0.008, 0.002, 24)
          .rotateX(Math.PI / 2)
          .translate(side * grilleWidth * 0.23, wheelRadius * 1.15, 0.008),
      ),
    ),
    plastic('#e7a812', { roughness: 0.3, clearcoat: 0.5 }),
    {},
    'grille wheels',
  )
  const hubs = mesh(
    merge(
      [-1, 1].map(side =>
        cylinder(wheelRadius * 0.45, 0.009, 0.001, 16)
          .rotateX(Math.PI / 2)
          .translate(side * grilleWidth * 0.23, wheelRadius * 1.15, 0.0085),
      ),
    ),
    plastic('#7a5a08', { roughness: 0.4 }),
    {},
    'grille hubs',
  )
  grille.add(wheels, hubs)
  return [info, grille]
}

export const buildDuneCar = async (): Promise<THREE.Group> => {
  const rig = await handlebarRigInParts({ centerY: 311, endY: 331, color: RED, centerDepth: 0.96, endDepth: 0.81 })
  const parts = await inParts<THREE.Object3D>([() => steeringGroup(screenPoint(320, 370, 1.0), STEER_ANGLE, [rig.bar, bracket(), hub(), ...rig.arms], STEER_AXIS), body, dashConsole, gauges, tiles])
  return group('dune car cockpit', {}, parts)
}
