import * as THREE from 'three'
import { group, mesh } from '../kit/bricks.ts'
import { box, cylinder, merge, roundedBox, sphere, transform } from '../kit/geometry.ts'
import { decal, glass, paint, plastic, rubber } from '../kit/materials.ts'
import { spot, windowGobo } from '../kit/room.ts'
import { tagControl } from '../tags.ts'
import { arrowPost, corkboard, downlight, floorBadge, trashBin, YELLOW } from './police/props.ts'
import { frostedStripesTexture } from './police/textures.ts'

const CAMERA_POSITION: [number, number, number] = [-73.7014, 2.25, -88.9132]
const CAMERA_YAW = THREE.MathUtils.degToRad(16)
const CAMERA_PITCH = THREE.MathUtils.degToRad(-0.31)
const CAMERA_ROLL = THREE.MathUtils.degToRad(-2.565)
const CAMERA_FOV = 38.25
const CORNER = { x: -62.9, y: 1.19, z: -86.59 }
const CEILING = 4.4
const FLOOR_RAISE = 0.08
const STRIPE = 1.97
const DOOR_WALL_END = 14
const WINDOW_WALL_END = 9
const OPENING_NEAR = 1.45
const OPENING_FAR = 3.17
const OPENING_TOP = 3.5
const VESTIBULE = -1.59
const VESTIBULE_TOP = 3.91
const WALL = '#a9b8ee'

const wallMaterial = (): THREE.MeshStandardMaterial => paint(WALL, 0.6)

const block = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, material: THREE.Material, name = ''): THREE.Mesh => mesh(box(x1 - x0, y1 - y0, z1 - z0), material, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 }, name)

const quad = (from: [number, number], to: [number, number], bottom: number, top: number, material: THREE.Material, name: string): THREE.Mesh => {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([from[0], bottom, from[1], to[0], bottom, to[1], to[0], top, to[1], from[0], bottom, from[1], to[0], top, to[1], from[0], top, from[1]], 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2))
  geometry.computeVertexNormals()
  return mesh(geometry, material, {}, name)
}

const doubleSided = (color: string): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness: 0.55, side: THREE.DoubleSide })

const shell = (room: THREE.Group): void => {
  room.add(block(-3, WINDOW_WALL_END + 1, -0.2, FLOOR_RAISE, -3, DOOR_WALL_END + 1, paint('#4d4438', 0.8), 'floor'))
  room.add(block(-3, WINDOW_WALL_END + 1, CEILING, CEILING + 0.2, -3, DOOR_WALL_END + 1, paint('#8e909a', 0.85), 'ceiling'))
  room.add(block(WINDOW_WALL_END, WINDOW_WALL_END + 0.3, 0, CEILING, -0.3, DOOR_WALL_END, wallMaterial(), 'right wall'))
  room.add(block(0, WINDOW_WALL_END, 0, CEILING, DOOR_WALL_END, DOOR_WALL_END + 0.3, wallMaterial(), 'front wall'))
}

const windowWall = (room: THREE.Group): void => {
  const material = wallMaterial()
  const left = 1.33
  const right = 4.94
  const sill = 0.09
  const head = 3.19
  room.add(block(-0.3, left, 0, CEILING, -0.3, 0, material, 'window wall'))
  room.add(block(right, WINDOW_WALL_END, 0, CEILING, -0.3, 0, material, 'window wall'))
  room.add(block(left, right, head, CEILING, -0.3, 0, material, 'window head'))
  room.add(block(left, right, 0, sill, -0.3, 0, material, 'window sill'))
  const bars: [number, number, number, number][] = [
    [left, 1.53, sill, head],
    [4.82, right, sill, head],
    [2.97, 3.33, sill, head],
    [left, right, sill, 0.23],
    [left, right, 1.04, 1.22],
    [left, right, 2.01, 2.17],
    [left, right, 2.96, head],
  ]
  room.add(mesh(merge(bars.map(([x0, x1, y0, y1]) => transform(roundedBox(x1 - x0, y1 - y0, 0.16, 0.015), { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }))), plastic('#121316', { roughness: 0.35 }), { z: -0.08 }, 'window frame'))
  room.add(mesh(new THREE.PlaneGeometry(right - left, head - sill), glass('#e4eefc', 0.1), { x: (left + right) / 2, y: (head + sill) / 2, z: -0.1 }, 'window glass'))
  for (const [x0, x1, emblem] of [
    [1.53, 2.97, true],
    [3.33, 4.82, false],
  ] as const) {
    const frosted = mesh(new THREE.PlaneGeometry(x1 - x0, 0.81), decal(frostedStripesTexture(emblem), { roughness: 0.4 }), { x: (x0 + x1) / 2, y: 0.635, z: -0.09 }, 'frosted')
    frosted.castShadow = false
    room.add(frosted)
  }
  const yellow = plastic(YELLOW, { roughness: 0.35 })
  room.add(block(0.15, left, STRIPE - 0.03, STRIPE + 0.03, 0, 0.02, yellow, 'stripe'))
  room.add(block(right, WINDOW_WALL_END, STRIPE - 0.03, STRIPE + 0.03, 0, 0.02, yellow, 'stripe'))
  room.add(mesh(roundedBox(WINDOW_WALL_END, CEILING - 3.65, 0.5, 0.04), material, { x: WINDOW_WALL_END / 2, y: (CEILING + 3.65) / 2, z: 0.25 }, 'window soffit'))
}

const doorWall = (room: THREE.Group): void => {
  const material = wallMaterial()
  room.add(block(-0.3, 0, 0, CEILING, -0.3, OPENING_NEAR, material, 'door wall'))
  room.add(block(-0.3, 0, 0, CEILING, OPENING_FAR, DOOR_WALL_END, material, 'door wall'))
  room.add(block(-0.3, 0, OPENING_TOP, CEILING, OPENING_NEAR, OPENING_FAR, material, 'lintel'))
  const yellow = plastic(YELLOW, { roughness: 0.35 })
  room.add(block(0, 0.02, STRIPE - 0.03, STRIPE + 0.03, 0.15, OPENING_NEAR, yellow, 'stripe'))
  room.add(block(0, 0.02, STRIPE - 0.03, STRIPE + 0.03, OPENING_FAR, DOOR_WALL_END, yellow, 'stripe'))
  room.add(mesh(roundedBox(0.5, CEILING - 3.75, DOOR_WALL_END, 0.04), material, { x: 0.25, y: (CEILING + 3.75) / 2, z: DOOR_WALL_END / 2 }, 'door soffit'))
  room.add(mesh(roundedBox(1.4, CEILING - 3.32, 1.0, 0.04), paint('#b4c3f0', 0.55), { x: 0.7, y: (CEILING + 3.32) / 2, z: 0.5 }, 'corner box'))
  room.add(mesh(roundedBox(0.3, CEILING, 0.3, 0.03), paint('#f2f5ff', 0.45), { x: 0.15, y: CEILING / 2, z: 0.15 }, 'pillar'))
  const board = corkboard({
    width: 2.0,
    height: 1.64,
    columns: 8,
    rows: 7,
    posters: [
      [11, 0.62, 0.1],
      [12, -0.25, 0.3],
    ],
  })
  board.position.set(0.02, 2.18, 5.15)
  board.rotation.y = Math.PI / 2
  room.add(board)
}

const vestibule = (room: THREE.Group): void => {
  const nearBack = -0.42
  const farBack = 1.52
  room.add(quad([0, OPENING_NEAR], [VESTIBULE, nearBack], 0, VESTIBULE_TOP, doubleSided('#f4f6ff'), 'vestibule side'))
  room.add(quad([VESTIBULE, farBack], [0, OPENING_FAR], 0, VESTIBULE_TOP, doubleSided('#8fa0d8'), 'vestibule side'))
  room.add(block(VESTIBULE - 0.3, 0, VESTIBULE_TOP, VESTIBULE_TOP + 0.2, nearBack - 0.3, OPENING_FAR + 0.3, paint('#a9b9ec', 0.6), 'vestibule ceiling'))
  room.add(block(VESTIBULE - 0.3, VESTIBULE, 0, VESTIBULE_TOP, nearBack - 0.6, nearBack, wallMaterial(), 'vestibule back'))
  room.add(block(VESTIBULE - 0.3, VESTIBULE, 0, VESTIBULE_TOP, farBack, OPENING_FAR + 0.3, wallMaterial(), 'vestibule back'))
  room.add(block(VESTIBULE - 0.3, VESTIBULE, 3.05, VESTIBULE_TOP, nearBack, farBack, paint('#46619f', 0.55), 'header'))

  const door = group('exit door', { x: VESTIBULE, ry: Math.PI / 2 })
  const black = plastic('#121316', { roughness: 0.35 })
  const top = 3.05
  const bar = 0.18
  const left = -farBack
  const right = -nearBack
  door.add(
    mesh(
      merge([
        transform(roundedBox(0.1, top, 0.12, 0.015), { x: left + 0.05, y: top / 2 }),
        transform(roundedBox(0.27, top, 0.12, 0.015), { x: right - 0.135, y: top / 2 }),
        transform(roundedBox(right - left, bar, 0.12, 0.015), { x: (left + right) / 2, y: top - bar / 2 }),
        transform(roundedBox(right - left, 0.06, 0.12, 0.015), { x: (left + right) / 2, y: 0.03 }),
      ]),
      black,
      { z: 0.06 },
      'door frame',
    ),
  )
  const glassLeft = left + 0.1
  const glassRight = right - 0.27
  door.add(mesh(new THREE.PlaneGeometry(glassRight - glassLeft, top - bar - 0.06), glass('#e4eefc', 0.1), { x: (glassLeft + glassRight) / 2, y: (top - bar + 0.06) / 2, z: 0.05 }, 'door glass'))
  const frosted = mesh(new THREE.PlaneGeometry(glassRight - glassLeft, 0.7), decal(frostedStripesTexture(true), { roughness: 0.4 }), { x: (glassLeft + glassRight) / 2, y: 1.32, z: 0.07 }, 'frosted')
  frosted.castShadow = false
  door.add(frosted)
  tagControl(door, 'PoliDoor_Door_Ctl', undefined, {})
  room.add(door)
}

const chair = (): THREE.Group => {
  const result = group('chair')
  const blue = plastic('#1a33b8', { roughness: 0.3 })
  result.add(mesh(roundedBox(0.5, 0.1, 0.5, 0.03), blue, { y: 0.5 }))
  result.add(mesh(roundedBox(0.5, 0.55, 0.1, 0.03), blue, { y: 0.8, z: -0.22, rx: -0.08 }))
  result.add(mesh(cylinder(0.04, 0.4, 0.01, 16), plastic('#1c1d20'), { y: 0.06 }))
  const wheels: THREE.BufferGeometry[] = []
  for (let n = 0; n < 4; ++n) {
    const angle = (n * Math.PI) / 2 + Math.PI / 4
    wheels.push(transform(roundedBox(0.04, 0.03, 0.26, 0.01), { y: 0.09, ry: angle, x: Math.sin(angle) * 0.12, z: Math.cos(angle) * 0.12 }))
    wheels.push(transform(sphere(0.05, 16, 10), { x: Math.sin(angle) * 0.24, y: 0.05, z: Math.cos(angle) * 0.24 }))
  }
  result.add(mesh(merge(wheels), rubber('#141416'), {}, 'base'))
  return result
}

const furniture = (room: THREE.Group): void => {
  const leftChair = chair()
  leftChair.position.set(2.01, 0, 0.35)
  leftChair.rotation.y = 0.35
  room.add(leftChair)
  const rightChair = chair()
  rightChair.position.set(4.07, 0, 0.35)
  rightChair.rotation.y = 0.2
  room.add(rightChair)
  const bench = group('bench', { x: 3.13, z: 0.35, s: 0.85 })
  const blue = plastic('#1a33b8', { roughness: 0.3 })
  bench.add(mesh(roundedBox(0.95, 0.12, 0.35, 0.02), blue, { y: 0.34 }))
  bench.add(mesh(roundedBox(0.2, 0.3, 0.32, 0.02), blue, { x: -0.36, y: 0.15 }))
  bench.add(mesh(roundedBox(0.2, 0.3, 0.32, 0.02), blue, { x: 0.36, y: 0.15 }))
  for (let n = 0; n < 6; ++n) {
    bench.add(mesh(cylinder(0.045, 0.04, 0.008, 20), blue, { x: -0.4 + n * 0.16, y: 0.4 }))
  }
  room.add(bench)

  const rack = group('coat rack', { x: 0.75, z: 0.55 })
  const wood = plastic('#9a4a22', { roughness: 0.45 })
  rack.add(mesh(roundedBox(0.5, 0.06, 0.5, 0.02), wood, { y: 0.03 }))
  rack.add(mesh(cylinder(0.035, 2.45, 0.008, 16), wood, { y: 0.06 }))
  for (let n = 0; n < 3; ++n) {
    rack.add(mesh(transform(cylinder(0.018, 0.45, 0.005, 12), { rz: 0.9 }), wood, { y: 2.05 - n * 0.35, ry: (n * Math.PI * 2) / 3 }))
  }
  const helmet = group('helmet', { x: -0.18, y: 1.55, z: 0.05, rx: -1.2 })
  helmet.add(mesh(transform(sphere(0.2, 32, 16), { sy: 0.85 }), plastic('#152c9e', { roughness: 0.2, clearcoat: 0.8 })))
  helmet.add(mesh(new THREE.CircleGeometry(0.16, 32), plastic('#c8d4e6', { roughness: 0.1 }), { z: 0.19, y: -0.02 }))
  rack.add(helmet)
  const cap = group('cap', { x: 0.42, y: 2.1, z: 0.0, rz: -0.5 })
  cap.add(mesh(cylinder(0.16, 0.14, 0.03, 32), plastic('#18191c')))
  cap.add(mesh(roundedBox(0.2, 0.02, 0.12, 0.008), plastic('#18191c'), { z: 0.16, y: 0.01 }))
  rack.add(cap)
  rack.add(mesh(new THREE.TorusGeometry(0.07, 0.012, 10, 24), plastic('#18191c'), { x: 0.3, y: 1.8, z: 0.05, rx: 0.5 }))
  rack.add(mesh(new THREE.TorusGeometry(0.07, 0.012, 10, 24), plastic('#18191c'), { x: 0.36, y: 1.7, z: 0.12, rx: 0.9 }))
  room.add(rack)

  const bin = trashBin(0.52, 0.48, 0.82)
  bin.position.set(0.5, 0, 4.85)
  bin.rotation.y = Math.PI / 4 - 0.3
  room.add(bin)
}

const posts = (room: THREE.Group): void => {
  const left = arrowPost({ direction: 'left', control: 'PoliDoor_LeftArrow_Ctl', railYaw: (-3 * Math.PI) / 4, railShift: 0.4, postHeight: 0.16 })
  left.position.set(2.45, 0, 6.05)
  left.rotation.y = Math.PI / 4
  room.add(left)
  const right = arrowPost({ direction: 'right', control: 'PoliDoor_RightArrow_Ctl', railShift: 0.38, postHeight: 0.16 })
  right.position.set(5.0, 0, 3.6)
  right.rotation.y = Math.PI / 4
  room.add(right)
}

const details = (room: THREE.Group): void => {
  const badge = floorBadge(3.13, 4.4)
  if (badge.material instanceof THREE.MeshPhysicalMaterial) {
    badge.material.clearcoat = 0
    badge.material.roughness = 0.9
    badge.material.envMapIntensity = 0.2
  }
  const holder = group('badge holder', { x: 6.23, y: 0.003, z: 6.83, ry: 0.328 })
  holder.add(badge)
  room.add(holder)
  for (const [x, z] of [
    [3.0, 3.0],
    [1.5, 6.5],
    [5.5, 6.0],
  ]) {
    room.add(downlight(x, CEILING - FLOOR_RAISE, z))
  }
}

const lights = (room: THREE.Group): void => {
  room.add(new THREE.HemisphereLight('#ece9e2', '#6d6a62', 0.45))
  room.add(spot('#fff1d6', 650, { x: 6.5, y: 3.0, z: -4.0 }, { x: 2.5, y: 0, z: 3.5 }, { angle: 24, penumbra: 0.2, shadow: true, map: windowGobo(2, 3, 0.1), mapSize: 2048 }))
  room.add(spot('#fff6ea', 30, { x: 3.0, y: 4.3, z: 3.0 }, { x: 1.0, y: 1.6, z: 1.5 }, { angle: 45, penumbra: 0.9, shadow: true }))
  room.add(spot('#f0f4ff', 25, { x: 1.5, y: 4.3, z: 6.5 }, { x: 0.3, y: 1.2, z: 4.5 }, { angle: 50, penumbra: 1 }))
  room.add(spot('#f0f4ff', 20, { x: 5.5, y: 4.3, z: 6.0 }, { x: 5.0, y: 0, z: 5.0 }, { angle: 55, penumbra: 1 }))
  room.add(spot('#eef2ff', 25, { x: 4.5, y: 0.6, z: 7.5 }, { x: 1.5, y: CEILING, z: 1.5 }, { angle: 50, penumbra: 1 }))
}

const SUNLESS_LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )', '#if 0')

const shieldFromSun = (root: THREE.Object3D): void => {
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) {
      return
    }
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material instanceof THREE.MeshStandardMaterial && material.userData.sunless !== true) {
        material.userData.sunless = true
        material.onBeforeCompile = shader => {
          shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', SUNLESS_LIGHTS)
        }
        material.customProgramCacheKey = () => 'sunless'
      }
    }
  })
}

export const buildPoliDoor = (): THREE.Group => {
  const root = group('polidoor')
  const room = group('polidoor room', { x: CORNER.x, y: CORNER.y, z: CORNER.z, ry: (-3 * Math.PI) / 4 })
  shell(room)
  windowWall(room)
  doorWall(room)
  vestibule(room)
  const standing = group('standing', { y: FLOOR_RAISE })
  furniture(standing)
  posts(standing)
  details(standing)
  room.add(standing)
  lights(room)
  root.add(room)
  shieldFromSun(room)
  const direction = new THREE.Vector3(Math.cos(CAMERA_YAW) * Math.cos(CAMERA_PITCH), Math.sin(CAMERA_PITCH), Math.sin(CAMERA_YAW) * Math.cos(CAMERA_PITCH))
  root.userData.camera = { position: CAMERA_POSITION, target: new THREE.Vector3(...CAMERA_POSITION).add(direction.multiplyScalar(10)).toArray(), fov: CAMERA_FOV, roll: CAMERA_ROLL }
  root.userData.island = true
  root.userData.isolateMaterials = true
  root.userData.hide = ['policsta', 'motobk']
  return root
}
