import * as THREE from 'three'
import { group, mesh, studs } from '../kit/bricks.ts'
import { arrowSign, canvasTexture } from '../kit/decals.ts'
import { box, cylinder, extrude, merge, polygon, roundedBox, transform } from '../kit/geometry.ts'
import { islandMap } from '../kit/island-map.ts'
import { decal, emissive, glass, paint, plastic, printed } from '../kit/materials.ts'
import { spot } from '../kit/room.ts'
import { inSteps } from '../kit/steps.ts'
import { tagControl, tagImage, tagPressed } from '../tags.ts'
import { lightBeam } from './garage/beam.ts'
import { canShelf, crate, deskChair, dunebuggy, extinguisher, floorJack, knobbyTire, lyingTires, mug, radio, spotHousing, toolCabinet } from './garage/props.ts'
import { emblemTexture, floorTexture, infoSignTexture, mapBoardTexture } from './garage/textures.ts'
import { toolRack } from './garage/tools.ts'
import { brickWall, type Rect } from './garage/wall.ts'
import { frameToMainPoint, GAS_STATION_ROOM, WORKSHOP } from './pivot.ts'

const FLOOR = WORKSHOP.floor
const BACK = WORKSHOP.back
const ENTRANCE_CORNER = frameToMainPoint('garage', GAS_STATION_ROOM.corner, GAS_STATION_ROOM.ceiling, 0)
const FAR_CORNER = frameToMainPoint('garage', GAS_STATION_ROOM.left, 0, 0)
const ROOF = ENTRANCE_CORNER.y
const ROOM_LEFT = ENTRANCE_CORNER.x
const ROOM_RIGHT = FAR_CORNER.x
const ROOM_FRONT = FAR_CORNER.z
const FLOOR_TILE = 40 / 6
const RED = '#c20a0a'
const BLUE = '#0a3db4'
const YELLOW = '#e2a50c'
const WHITE = '#f4f2ec'
const WALL = '#e2c495'
const PLATFORM_FRONT = 0.12
const PLATFORM_TOP = -1.68
const SLOPE_END = 1.5
const BASE_TOP = -2.32
const LEFT_PLATFORM = { inner: 3.86, outer: 4.54 }
const RIGHT_PLATFORM = { inner: -1.08, outer: -1.78 }
const DESK_TOP = -1.75
const DESK_FRONT = 3.74
const GANTRY_FRONT = 5.8
const GANTRY_DEPTH = 0.6
const LEFT_COLUMN = { inner: 3.9, outer: 4.46 }
const RIGHT_COLUMN = { inner: -1.03, outer: -1.6 }
const BEAM_BOTTOM = 2.15
const BEAM_TOP = 2.68
const MAP_FRAME: Rect = { left: -0.84, right: 3.64, bottom: -1.06, top: 1.45 }
const DOOR_FRAME: Rect = { left: -4.88, right: -2.44, bottom: FLOOR, top: 1.05 }
const DOOR_OPENING: Rect = { left: -4.72, right: -2.66, bottom: -2.42, top: 0.83 }
const LAMPS = [2.89, 1.39, -0.24]

const facing = (t: { x?: number; y?: number; z?: number }): { x?: number; y?: number; z?: number; ry: number } => ({ ...t, ry: Math.PI })

const KEY_EDGE: [number, number][] = [
  [0, 0.452],
  [0.279, 0.48],
  [0.365, 0.49],
  [0.484, 0.505],
  [0.566, 0.503],
  [0.628, 0.512],
  [0.684, 0.522],
  [1, 0.55],
]

const keyEdge = (u: number): number => {
  for (let n = 1; n < KEY_EDGE.length; ++n) {
    const [u1, v1] = KEY_EDGE[n]
    const [u0, v0] = KEY_EDGE[n - 1]
    if (u <= u1) {
      return v0 + ((v1 - v0) * (u - u0)) / (u1 - u0)
    }
  }
  return KEY_EDGE[KEY_EDGE.length - 1][1]
}

const keyGobo = (): THREE.Texture =>
  canvasTexture(1024, 1024, (context, size) => {
    context.fillStyle = '#000000'
    context.fillRect(0, 0, size, size)
    const strip = 2
    for (let x = 0; x < size; x += strip) {
      const t = x / size
      const edge = size * (keyEdge(t) + Math.sin(t * Math.PI * 22) * 0.0015)
      const softness = size * 0.006
      const gradient = context.createLinearGradient(0, edge - softness, 0, edge + softness)
      gradient.addColorStop(0, '#000000')
      gradient.addColorStop(1, '#ffffff')
      context.fillStyle = gradient
      context.fillRect(x, edge - softness, strip, size - edge + softness)
    }
  })

const floor = (room: THREE.Group): void => {
  const floorMap = floorTexture()
  const width = ROOM_LEFT - ROOM_RIGHT + 2
  const depth = BACK - ROOM_FRONT + 2
  floorMap.repeat.set(width / FLOOR_TILE, depth / FLOOR_TILE)
  room.add(mesh(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#77736f', map: floorMap, roughness: 0.82, metalness: 0 }), { x: (ROOM_LEFT + ROOM_RIGHT) / 2, y: FLOOR, z: (BACK + ROOM_FRONT) / 2 }, 'floor'))
}

const shell = (room: THREE.Group): void => {
  const steel = plastic('#6d747e', { roughness: 0.45, clearcoat: 0 })
  const girder = (length: number): THREE.BufferGeometry => merge([transform(box(0.36, 0.05, length), { y: 0.2 }), transform(box(0.05, 0.36, length), {}), transform(box(0.36, 0.05, length), { y: -0.2 })])
  room.add(mesh(transform(girder(ROOM_LEFT - ROOM_RIGHT), { ry: Math.PI / 2 }), steel, { x: (ROOM_LEFT + ROOM_RIGHT) / 2, y: ROOF - 0.3, z: BACK - 0.3 }, 'wall girder'))
  for (let x = -9; x < ROOM_LEFT; x += 6) {
    room.add(mesh(girder(BACK - ROOM_FRONT), steel, { x, y: ROOF - 0.3, z: (BACK + ROOM_FRONT) / 2 }, 'roof girder'))
  }
  room.add(
    brickWall({
      area: { left: ROOM_RIGHT - 0.3, right: ROOM_LEFT + 0.3, bottom: FLOOR, top: ROOF },
      plane: BACK,
      brickWidth: 1.28,
      brickHeight: 0.384,
      jointY: 1.063,
      jointX: 4.99,
      holes: [DOOR_FRAME],
      material: paint(WALL, 0.7),
      mortar: paint('#c9b089', 0.9),
    }),
  )
}

const curvedSlopeProfile = (): [number, number][] => {
  const points: [number, number][] = [
    [PLATFORM_FRONT, FLOOR],
    [BACK + 0.1, FLOOR],
    [BACK + 0.1, PLATFORM_TOP],
  ]
  const steps = 16
  for (let n = 0; n <= steps; ++n) {
    const t = n / steps
    const z = SLOPE_END - (SLOPE_END - PLATFORM_FRONT) * t
    const height = PLATFORM_TOP - (PLATFORM_TOP - BASE_TOP) * t ** 1.9
    points.push([z, height])
  }
  return points
}

const platform = (inner: number, outer: number, side: 1 | -1): THREE.Group => {
  const width = Math.abs(outer - inner)
  const center = (inner + outer) / 2
  const length = BACK + 0.1 - PLATFORM_FRONT
  const middle = (BACK + 0.1 + PLATFORM_FRONT) / 2
  const result = group('platform', { x: center })
  result.add(mesh(roundedBox(width, 0.06, length, 0.012), plastic('#141416', { roughness: 0.5 }), { y: FLOOR + 0.03, z: middle }))
  result.add(mesh(roundedBox(width, 0.068, length, 0.012), plastic(YELLOW, { roughness: 0.35 }), { y: FLOOR + 0.06 + 0.034, z: middle }))
  result.add(mesh(roundedBox(width, BASE_TOP - (FLOOR + 0.128), length, 0.02), plastic(BLUE), { y: (BASE_TOP + FLOOR + 0.128) / 2, z: middle }))
  const profile = curvedSlopeProfile().map(([z, y]): [number, number] => [z, Math.max(y, BASE_TOP)])
  const body = extrude(polygon(profile), width, 0.03, 2)
  body.rotateY(-Math.PI / 2)
  body.translate(width / 2, 0, 0)
  result.add(mesh(body, plastic(RED), {}, 'slope'))
  const topStuds: THREE.BufferGeometry[] = []
  const pitch = 0.32
  const columns = Math.max(1, Math.round(width / pitch))
  for (let z = SLOPE_END + 0.3; z < DESK_FRONT - 0.1; z += pitch) {
    topStuds.push(...studs(columns, 1, PLATFORM_TOP, { offsetZ: z }))
  }
  result.add(mesh(merge(topStuds), plastic(RED)))
  const panel = group('panel', { x: -side * (width / 2 + 0.012), y: -2.0, z: 2.95 })
  panel.add(mesh(roundedBox(0.02, 0.56, 0.86, 0.008), plastic('#f6f1df', { roughness: 0.4 })))
  panel.add(mesh(roundedBox(0.04, 0.16, 0.05, 0.012), plastic('#9aa3ad', { roughness: 0.35 }), { x: -side * 0.015, z: side * 0.36 }))
  result.add(panel)
  return result
}

const signPost = (name: string, direction: 'left' | 'right', at: THREE.Vector3Like): THREE.Group => {
  const result = group(name, { x: at.x, y: at.y, z: at.z })
  const blue = plastic('#4f7fae', { roughness: 0.35 })
  result.add(mesh(cylinder(0.2, 0.14, 0.02, 40), blue))
  result.add(mesh(cylinder(0.12, 0.12, 0.02, 32), blue, { y: 0.14 }))
  result.add(mesh(cylinder(0.055, 0.6, 0.01, 24), plastic(WHITE, { roughness: 0.3 }), { y: 0.2 }))
  const disc = group('disc', { y: 0.92 })
  disc.add(mesh(transform(cylinder(0.215, 0.05, 0.015, 48), { rx: Math.PI / 2 }), plastic(WHITE, { roughness: 0.3 }), { z: 0.025 }))
  const face = (arrow: string): THREE.Mesh => mesh(new THREE.CircleGeometry(0.205, 48), printed(arrowSign(direction, 512, { arrow, ring: '#e9e4dc', background: '#fbfaf6' }), { roughness: 0.3 }), { z: -0.027, ry: Math.PI })
  disc.add(tagPressed(face('#d4141b'), false))
  disc.add(tagPressed(face('#6fa21d'), true))
  result.add(disc)
  return tagControl(result, `${direction === 'left' ? 'Left' : 'Right'}Arrow_Ctl`, undefined, { offset: [0, -0.03, 0] })
}

const desk = (room: THREE.Group): void => {
  const width = LEFT_PLATFORM.inner - RIGHT_PLATFORM.inner
  const center = (LEFT_PLATFORM.inner + RIGHT_PLATFORM.inner) / 2
  const depth = BACK - DESK_FRONT
  const top = plastic('#f4e6c6', { roughness: 0.35 })
  room.add(mesh(roundedBox(width + 0.1, 0.11, depth, 0.03), top, { x: center, y: DESK_TOP - 0.055, z: DESK_FRONT + depth / 2 }, 'desk top'))
  const gray = plastic('#9ea3a8', { roughness: 0.35 })
  for (const x of [2.65, -0.25]) {
    room.add(mesh(cylinder(0.06, DESK_TOP - 0.11 - FLOOR, 0.01, 20), gray, { x, y: FLOOR, z: DESK_FRONT + 0.3 }))
  }
  room.add(mesh(roundedBox(0.5, 0.3, 0.5, 0.03), gray, { x: 0.25, y: DESK_TOP - 0.26, z: DESK_FRONT + 0.6 }))
}

const gantry = (room: THREE.Group): void => {
  const red = plastic('#9c0505', { roughness: 0.42, clearcoat: 0.08 })
  const white = plastic(WHITE, { roughness: 0.3 })
  const z = GANTRY_FRONT + GANTRY_DEPTH / 2
  for (const column of [LEFT_COLUMN, RIGHT_COLUMN]) {
    const width = Math.abs(column.outer - column.inner)
    room.add(mesh(roundedBox(width, BEAM_BOTTOM - PLATFORM_TOP, GANTRY_DEPTH, 0.03), red, { x: (column.inner + column.outer) / 2, y: (BEAM_BOTTOM + PLATFORM_TOP) / 2, z }, 'column'))
  }
  const beamLeft = LEFT_COLUMN.outer
  const beamRight = RIGHT_COLUMN.outer
  const cornerWidth = 0.82
  const span = beamLeft - beamRight - cornerWidth * 2
  room.add(mesh(roundedBox(span, BEAM_TOP - BEAM_BOTTOM, GANTRY_DEPTH, 0.03), red, { x: (beamLeft + beamRight) / 2, y: (BEAM_TOP + BEAM_BOTTOM) / 2, z }, 'beam'))
  const height = BEAM_TOP - BEAM_BOTTOM
  const chamfer = 0.36
  for (const side of [1, -1]) {
    const outer = side > 0 ? beamLeft : beamRight
    const shape = polygon([
      [0, 0],
      [-side * cornerWidth, 0],
      [-side * cornerWidth, height],
      [-side * chamfer, height],
      [0, height - chamfer],
    ])
    room.add(mesh(extrude(shape, GANTRY_DEPTH, 0.03, 1), white, { x: outer, y: BEAM_BOTTOM, z: GANTRY_FRONT }, 'corner'))
  }
  const beacon = group('beacon', { x: 1.36, y: 2.42, z: GANTRY_FRONT - 0.12 })
  const blue = plastic('#0b3cc4', { roughness: 0.35 })
  beacon.add(mesh(roundedBox(0.36, 0.4, 0.36, 0.04), blue))
  beacon.add(mesh(roundedBox(0.3, 0.14, 0.3, 0.03), plastic('#0b2a9a'), { y: -0.22 }))
  for (const side of [1, -1]) {
    beacon.add(mesh(transform(new THREE.CylinderGeometry(0.1, 0.16, 0.31, 32), { rz: (side * Math.PI) / 2 }), blue, { x: side * 0.3 }))
  }
  room.add(beacon)
  for (const x of LAMPS) {
    const housing = spotHousing()
    housing.scale.set(0.78, 1, 0.78)
    housing.position.set(x, BEAM_BOTTOM, GANTRY_FRONT + 0.15)
    room.add(housing)
  }
  const beamTargets: [number, number, number, string][] = [
    [3.1, -1.0, 6.6, '#ffccaf'],
    [1.4, DESK_TOP, 4.9, '#edffaf'],
    [-0.45, -1.0, 6.6, '#c4e7ff'],
  ]
  for (const [n, x] of LAMPS.entries()) {
    const [tx, ty, tz, color] = beamTargets[n]
    const from = new THREE.Vector3(x, BEAM_BOTTOM - 0.33, GANTRY_FRONT + 0.15)
    const to = new THREE.Vector3(tx, ty, tz)
    const direction = to.clone().sub(from)
    const length = direction.length() * 0.9
    const beam = lightBeam(0.14, 0.75, length, color, 0.055)
    beam.position.copy(from)
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), direction.normalize())
    room.add(beam)
    room.add(spot('#fff0cc', n === 1 ? 8 : 6, from, to, { angle: 26, penumbra: 0.7, shadow: n === 1, mapSize: 1024 }))
  }
}

const mapBoard = (room: THREE.Group): void => {
  const board = group('map board')
  const frameDepth = 0.2
  const frameWidth = 0.17
  const width = MAP_FRAME.right - MAP_FRAME.left
  const height = MAP_FRAME.top - MAP_FRAME.bottom
  const centerX = (MAP_FRAME.left + MAP_FRAME.right) / 2
  const centerY = (MAP_FRAME.top + MAP_FRAME.bottom) / 2
  const wood = plastic('#5e4a26', { roughness: 0.55, clearcoat: 0.1 })
  const z = BACK - frameDepth / 2
  board.add(mesh(roundedBox(width, frameWidth, frameDepth, 0.02), wood, { x: centerX, y: MAP_FRAME.top - frameWidth / 2, z }))
  board.add(mesh(roundedBox(width, frameWidth, frameDepth, 0.02), wood, { x: centerX, y: MAP_FRAME.bottom + frameWidth / 2, z }))
  board.add(mesh(roundedBox(frameWidth, height, frameDepth, 0.02), wood, { x: MAP_FRAME.left + frameWidth / 2, y: centerY, z }))
  board.add(mesh(roundedBox(frameWidth, height, frameDepth, 0.02), wood, { x: MAP_FRAME.right - frameWidth / 2, y: centerY, z }))
  const shadowFlag = new THREE.Mesh(new THREE.PlaneGeometry(MAP_FRAME.right - MAP_FRAME.left + 0.3, 0.75), new THREE.MeshStandardMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }))
  shadowFlag.position.set(centerX - 0.05, MAP_FRAME.top + 0.36, BACK - 0.32)
  shadowFlag.castShadow = true
  shadowFlag.userData.pickThrough = true
  board.add(shadowFlag)
  const surface = BACK - 0.06
  board.add(mesh(new THREE.PlaneGeometry(width - frameWidth * 2 + 0.02, height - frameWidth * 2 + 0.02), printed(mapBoardTexture(), { roughness: 0.55, clearcoat: 0, emissive: 0.12 }), { x: centerX, y: centerY, z: surface, ry: Math.PI }))
  board.add(mesh(new THREE.PlaneGeometry(2.98, 1.99), decal(islandMap(), { roughness: 0.55, clearcoat: 0, emissive: 0.12 }), { x: 1.438, y: 0.203, z: surface - 0.002, ry: Math.PI }, 'island map'))
  const led = group('track led', { x: 1.379, y: 0.523, z: surface - 0.01 })
  led.add(mesh(transform(cylinder(0.12, 0.02, 0.008, 32), { rx: -Math.PI / 2 }), emissive('#ff3a2a', 5)))
  led.add(mesh(transform(cylinder(0.04, 0.03, 0.008, 16), { rx: -Math.PI / 2 }), emissive('#ffe14a', 6), { z: -0.005 }))
  board.add(tagImage(led, 'garage.8'))
  room.add(board)
}

const wallDecor = (room: THREE.Group, calendarPrint: THREE.Texture): void => {
  const calendar = group('calendar', facing({ x: 5.96, y: 2.24, z: BACK - 0.03 }))
  const paper = new THREE.PlaneGeometry(1.4, 1.64, 1, 24)
  const positions = paper.getAttribute('position')
  for (let n = 0; n < positions.count; ++n) {
    const y = Math.max(0, -positions.getY(n))
    positions.setZ(n, y * (0.08 + 0.07 * Math.sin(y * 8)))
  }
  paper.computeVertexNormals()
  calendar.add(mesh(paper, printed(calendarPrint, { roughness: 0.8, clearcoat: 0, emissive: 0.24 })))
  room.add(calendar)
  const tools = toolRack()
  tools.position.set(5.77, -0.18, BACK)
  tools.scale.setScalar(1.15)
  tools.rotation.y = Math.PI
  room.add(tools)
  for (const [n, x] of [6.75, 5.96, 5.17].entries()) {
    const tire = knobbyTire(0.52, 0.44)
    tire.position.set(x, FLOOR + 0.52, BACK - 0.3 - n * 0.06)
    tire.rotation.set(0, Math.PI + 0.12 * (n - 1), 0.1 * n)
    room.add(tire)
  }
}

const doorBay = (room: THREE.Group, buggyPrint: THREE.Texture): THREE.Group => {
  const control = group('buggy door')
  const frame = plastic('#1446d0', { roughness: 0.3 })
  const depth = 0.22
  const z = BACK - 0.1
  const t = DOOR_OPENING.left - DOOR_FRAME.left
  control.add(mesh(roundedBox(DOOR_FRAME.right - DOOR_FRAME.left, DOOR_FRAME.top - DOOR_OPENING.top, depth, 0.025), frame, { x: (DOOR_FRAME.left + DOOR_FRAME.right) / 2, y: (DOOR_FRAME.top + DOOR_OPENING.top) / 2, z }))
  control.add(mesh(roundedBox(t, DOOR_OPENING.top - FLOOR, depth, 0.025), frame, { x: DOOR_FRAME.left + t / 2, y: (DOOR_OPENING.top + FLOOR) / 2, z }))
  control.add(mesh(roundedBox(DOOR_FRAME.right - DOOR_OPENING.right, DOOR_OPENING.top - FLOOR, depth, 0.025), frame, { x: (DOOR_FRAME.right + DOOR_OPENING.right) / 2, y: (DOOR_OPENING.top + FLOOR) / 2, z }))
  control.add(mesh(roundedBox(DOOR_OPENING.right - DOOR_OPENING.left, DOOR_OPENING.bottom - FLOOR, depth, 0.02), frame, { x: (DOOR_OPENING.left + DOOR_OPENING.right) / 2, y: (DOOR_OPENING.bottom + FLOOR) / 2, z }))
  const openingWidth = DOOR_OPENING.right - DOOR_OPENING.left
  const openingHeight = DOOR_OPENING.top - DOOR_OPENING.bottom
  control.add(mesh(new THREE.PlaneGeometry(openingWidth, openingHeight), glass('#9aa8c2', 0.3, 0.08), { x: (DOOR_OPENING.left + DOOR_OPENING.right) / 2, y: (DOOR_OPENING.top + DOOR_OPENING.bottom) / 2, z: BACK - 0.02 }, 'door glass'))
  control.add(mesh(roundedBox(0.26, 0.42, 0.12, 0.03), frame, { x: -4.55, y: -0.87, z: BACK - 0.1 }, 'handle'))
  const bay = group('bay')
  const bayWall = paint('#3c4250', 0.85)
  const bayFront = BACK + 0.1
  const bayBack = BACK + 4.2
  const bayLeft = -1.6
  const bayRight = -6.6
  const bayTop = 1.6
  bay.add(mesh(box(bayLeft - bayRight, 0.1, bayBack - bayFront), paint('#2a2d33', 0.8), { x: (bayLeft + bayRight) / 2, y: FLOOR - 0.05, z: (bayFront + bayBack) / 2 }))
  bay.add(mesh(box(bayLeft - bayRight, 0.1, bayBack - bayFront), bayWall, { x: (bayLeft + bayRight) / 2, y: bayTop + 0.05, z: (bayFront + bayBack) / 2 }))
  bay.add(mesh(box(bayLeft - bayRight, bayTop - FLOOR, 0.1), bayWall, { x: (bayLeft + bayRight) / 2, y: (bayTop + FLOOR) / 2, z: bayBack }))
  bay.add(mesh(box(0.1, bayTop - FLOOR, bayBack - bayFront), bayWall, { x: bayLeft, y: (bayTop + FLOOR) / 2, z: (bayFront + bayBack) / 2 }))
  bay.add(mesh(box(0.1, bayTop - FLOOR, bayBack - bayFront), bayWall, { x: bayRight, y: (bayTop + FLOOR) / 2, z: (bayFront + bayBack) / 2 }))
  const pipe = plastic('#8ea4c0', { roughness: 0.25, clearcoat: 0.8 })
  for (const y of [0.38, -0.2, -0.78]) {
    bay.add(mesh(transform(cylinder(y > 0 ? 0.035 : 0.07, bayLeft - bayRight, 0.01, 20), { rz: Math.PI / 2 }), pipe, { x: bayLeft, y, z: bayBack - 0.6 }))
  }
  bay.add(mesh(box(4.0, 0.06, 0.5), plastic('#6c7a8c', { roughness: 0.5 }), { x: -4.1, y: -0.86, z: bayBack - 0.6 }))
  const lift = group('lift', { x: -4.55, y: -2.015, z: BACK + 2.1 })
  const steel = plastic('#4b5462', { roughness: 0.5 })
  lift.add(mesh(box(2.2, 0.12, 2.6), steel))
  lift.add(mesh(cylinder(0.12, lift.position.y - FLOOR, 0.01, 16), steel, { rx: Math.PI }))
  const buggy = dunebuggy()
  buggy.position.y = 0.06
  buggy.scale.setScalar(0.82)
  buggy.rotation.y = Math.PI + 0.42
  lift.add(buggy)
  bay.add(lift)
  const lamp = group('bay lamp', { x: -5.64, y: 0.36, z: BACK + 3.4 })
  lamp.add(mesh(new THREE.SphereGeometry(0.1, 24, 12), emissive('#f4f8ff', 5)))
  const glowTexture = canvasTexture(256, 256, (context, size) => {
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(0.2, 'rgba(220,230,255,0.55)')
    gradient.addColorStop(1, 'rgba(160,180,255,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, size, size)
  })
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), new THREE.MeshBasicMaterial({ map: glowTexture, opacity: 0.58, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }))
  glow.rotation.y = Math.PI
  glow.position.z = -0.2
  lamp.add(glow)
  bay.add(lamp)
  bay.add(spot('#dfe8ff', 14, lamp.position, lift.position, { angle: 75, penumbra: 1, distance: 8 }))
  control.add(bay)
  const sign = group('buggy sign', facing({ x: -3.66, y: 1.91, z: BACK - 0.06 }))
  for (const pressed of [false, true]) {
    const dial = group('dial')
    dial.add(mesh(cylinder(0.58, 0.08, 0.02, 64), plastic(pressed ? '#b20a0f' : '#686966', { roughness: 0.35 }), { rx: Math.PI / 2 }))
    dial.add(mesh(cylinder(0.515, 0.1, 0.01, 64), plastic(pressed ? '#ff5555' : '#d5d6d3', { roughness: 0.35 }), { rx: Math.PI / 2 }))
    const face = printed(buggyPrint, { roughness: 0.46, clearcoat: 0.15, emissive: pressed ? 1.5 : 0.18 })
    if (pressed) {
      face.color.set('#ff2626')
      face.emissive.copy(face.color)
    }
    dial.add(mesh(new THREE.CircleGeometry(0.495, 64), face, { z: 0.105 }))
    sign.add(tagPressed(dial, pressed))
  }
  control.add(sign)
  const hit = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), new THREE.MeshBasicMaterial({ visible: false }))
  hit.position.set(-3.66, 1.6, BACK - 0.05)
  hit.rotation.y = Math.PI
  control.add(hit)
  room.add(control)
  return tagControl(control, 'Buggy_Ctl', undefined, {})
}

const infoSign = (): THREE.Group => {
  const result = group('info sign', { x: 3.9, y: PLATFORM_TOP, z: 5.62 })
  const white = plastic('#f8f7f3', { roughness: 0.3 })
  result.add(mesh(roundedBox(0.84, 0.62, 0.4, 0.03), white, { y: 0.31 }))
  result.add(mesh(roundedBox(0.3, 0.12, 0.3, 0.02), white, { x: -0.24, y: 0.66 }))
  const face = (color: string): THREE.Mesh => mesh(new THREE.PlaneGeometry(0.6, 0.6), printed(infoSignTexture(color), { roughness: 0.3 }), { y: 0.31, z: -0.202, ry: Math.PI })
  result.add(tagPressed(face('#c8161d'), false))
  result.add(tagPressed(face('#1f8a2c'), true))
  return tagControl(result, 'Info_Ctl', undefined, { offset: [0, -0.02, 0] })
}

const radioBox = (): THREE.Group => {
  const parts = radio(1.86, 1.08, 0.62)
  parts.body.position.set(-0.13, DESK_TOP, 3.9)
  tagPressed(parts.ringOff, false)
  tagPressed(parts.ringOn, true)
  return tagControl(parts.body, 'Radio_Ctl', undefined, {})
}

const furniture = (room: THREE.Group): void => {
  const chair = deskChair()
  chair.position.set(2.79, FLOOR, 2.7)
  chair.rotation.y = -0.55
  chair.scale.setScalar(1.2)
  room.add(chair)
  const box = crate(1.25, 0.78, 0.8)
  box.position.set(1.61, FLOOR, 4.45)
  room.add(box)
  const jack = floorJack()
  jack.position.set(0.33, FLOOR, 4.4)
  jack.rotation.y = Math.atan2(-0.73, -0.7)
  room.add(jack)
  const cup = mug()
  cup.position.set(1.55, DESK_TOP, 4.1)
  room.add(cup)
}

const widescreenProps = (room: THREE.Group): void => {
  const cabinet = toolCabinet()
  cabinet.position.set(9.0, FLOOR, BACK - 0.5)
  cabinet.rotation.y = 0.08
  room.add(cabinet)
  const stack = lyingTires(4, 0.5, 0.4)
  stack.position.set(11.4, FLOOR, BACK - 0.75)
  room.add(stack)
  const loose = knobbyTire(0.52, 0.44)
  loose.position.set(12.6, FLOOR + 0.52, BACK - 0.45)
  loose.rotation.set(0, Math.PI - 0.5, 0)
  room.add(loose)
  const badge = group('wall emblem', facing({ x: 10.6, y: 1.9, z: BACK - 0.04 }))
  badge.add(mesh(transform(cylinder(0.78, 0.06, 0.02, 64), { rx: Math.PI / 2 }), plastic('#e9e9e6', { roughness: 0.3 })))
  badge.add(mesh(new THREE.CircleGeometry(0.72, 64), printed(emblemTexture(), { roughness: 0.3 }), { z: 0.065 }))
  room.add(badge)
  const shelf = canShelf()
  shelf.position.set(-7.9, FLOOR, BACK - 0.45)
  room.add(shelf)
  const fire = extinguisher()
  fire.position.set(-5.75, FLOOR + 0.35, BACK - 0.22)
  fire.rotation.y = Math.PI
  room.add(fire)
  room.add(mesh(roundedBox(0.34, 0.08, 0.08, 0.02), plastic('#2a2b2e'), { x: -5.75, y: FLOOR + 1.0, z: BACK - 0.06 }))
  for (const [n, x] of [-10.4, -11.3].entries()) {
    const tire = knobbyTire(0.52, 0.44)
    tire.position.set(x, FLOOR + 0.52, BACK - 0.35 - n * 0.1)
    tire.rotation.set(0, Math.PI + 0.15 * n, 0)
    room.add(tire)
  }
}

const emblem = (room: THREE.Group): void => {
  room.add(mesh(new THREE.CircleGeometry(1.9, 96), decal(emblemTexture(), { roughness: 0.45, clearcoat: 0.3 }), { x: 1.42, y: FLOOR + 0.004, z: -0.28, rx: -Math.PI / 2, ry: Math.PI }, 'emblem'))
}

export const workshop = (calendarPrint: THREE.Texture, buggyPrint: THREE.Texture): Promise<THREE.Group> =>
  inSteps(group('workshop'), [
    floor,
    shell,
    room => {
      room.add(platform(LEFT_PLATFORM.inner, LEFT_PLATFORM.outer, 1))
      room.add(platform(RIGHT_PLATFORM.inner, RIGHT_PLATFORM.outer, -1))
    },
    room => {
      room.add(signPost('left arrow', 'left', { x: 4.15, y: PLATFORM_TOP - 0.14, z: 1.45 }))
      room.add(signPost('right arrow', 'right', { x: -1.42, y: PLATFORM_TOP - 0.14, z: 1.8 }))
    },
    desk,
    gantry,
    mapBoard,
    room => wallDecor(room, calendarPrint),
    room => doorBay(room, buggyPrint),
    room => {
      room.add(infoSign())
      room.add(radioBox())
    },
    furniture,
    emblem,
    widescreenProps,
    room => {
      room.add(new THREE.HemisphereLight('#6a88cc', '#77706a', 0.9))
      room.add(spot('#ffe9c8', 240, { x: 8, y: 0.3, z: -4 }, { x: 0.8, y: 2.9, z: BACK }, { angle: 50, penumbra: 0.3, shadow: true, mapSize: 2048, radius: 5, map: keyGobo() }))
      room.add(spot('#f2ecdf', 115, { x: -5, y: 2.8, z: -3 }, { x: -3.5, y: -2.0, z: BACK }, { angle: 26, penumbra: 0.9 }))
      room.add(spot('#f4f0ea', 190, { x: 0.2, y: 7.5, z: -6 }, { x: -1.2, y: FLOOR, z: -0.5 }, { angle: 65, penumbra: 1 }))
      room.add(spot('#fff0d8', 160, { x: 14, y: 2.5, z: -5 }, { x: 11, y: -1.6, z: BACK }, { angle: 26, penumbra: 1 }))
      room.add(spot('#f2ecdf', 150, { x: -11, y: 2.5, z: -5 }, { x: -9, y: -1.6, z: BACK }, { angle: 26, penumbra: 1 }))
      room.add(spot('#fff4e2', 45, { x: 1.4, y: 4.2, z: 0.5 }, { x: 1.4, y: DESK_TOP, z: 4.9 }, { angle: 34, penumbra: 0.9 }))
      room.add(spot('#a5c1f0', 190, { x: 1.5, y: 1.5, z: -9 }, { x: 1.5, y: 4.2, z: BACK }, { angle: 45, penumbra: 1 }))
    },
  ])
