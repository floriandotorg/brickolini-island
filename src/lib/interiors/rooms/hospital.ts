import * as THREE from 'three'
import { group, mesh, roundBrickGeometry } from '../kit/bricks.ts'
import { canvasTexture, circle, drawInfoGlyph, starOfLife } from '../kit/decals.ts'
import { box, cylinder, extrude, merge, polygon, roundedBox, sphere, transform } from '../kit/geometry.ts'
import { ISLAND_MAP_ASPECT, islandMap } from '../kit/island-map.ts'
import { decal, emissive, glass, paint, plastic, printed, translucent } from '../kit/materials.ts'
import { coneLamp, spot } from '../kit/room.ts'
import { inSteps } from '../kit/steps.ts'
import { tagControl, tagImage, tagNoShadow } from '../tags.ts'

const FLOOR = -1.49
const CEILING = 1.46
const MAP_WALL = 0
const LEFT_WALL = 0.5
const WALL_CORNER = -0.95
const NICHE_LEFT = WALL_CORNER - 0.02
const PLINTH_DEPTH = 0.34
const BASEBOARD_DEPTH = 0.08
const DESK_RIGHT = -1.6
const INFO_X = -0.54
const RIGHT = -5.45
const WALL = '#ead6a6'
const BLUE = '#0b2f86'
const RED = '#b5141b'
const DOOR_FRONT = -0.98
const DOOR_BACK = -2.6
const DOOR_TOP = 1.03

const slab = (shape: THREE.Shape, bottom: number, height: number, bevel: number): THREE.BufferGeometry => {
  const geometry = extrude(shape, height, bevel, 32)
  geometry.rotateX(Math.PI / 2)
  geometry.translate(0, bottom + height, 0)
  return geometry
}

const shell = (room: THREE.Group): void => {
  const height = CEILING - FLOOR
  const wall = paint(WALL, 0.55)
  room.add(mesh(box(24, 0.2, 24), paint('#7c7a73', 0.8), { x: -1, y: FLOOR - 0.1, z: -6 }, 'floor'))
  room.add(mesh(box(16.6, 0.2, 24), paint('#bdbab4', 0.9), { x: SIDE + 0.3 - 8.3, y: CEILING + 0.1, z: -6 }, 'ceiling'))
  room.add(mesh(box(4.4, height, 0.3), wall, { x: WALL_CORNER + 2.2, y: FLOOR + height / 2, z: LEFT_WALL + 0.15 }, 'left wall'))
  room.add(sideWall())
  const nicheLeft = NICHE_LEFT
  const nicheRight = -4.1
  const nicheTop = 1.0
  const nicheBottom = -0.75
  room.add(mesh(box(nicheLeft - nicheRight, CEILING - nicheTop, 0.6), wall, { x: (nicheLeft + nicheRight) / 2, y: (CEILING + nicheTop) / 2, z: MAP_WALL + 0.3 }, 'map wall'))
  room.add(mesh(box(nicheLeft - nicheRight, nicheBottom - FLOOR, 0.6), wall, { x: (nicheLeft + nicheRight) / 2, y: (nicheBottom + FLOOR) / 2, z: MAP_WALL + 0.3 }))
  room.add(mesh(box(nicheRight - RIGHT, height, 0.6), wall, { x: (nicheRight + RIGHT) / 2, y: FLOOR + height / 2, z: MAP_WALL + 0.3 }))
  room.add(mesh(box(0.02, height, 0.6), wall, { x: nicheLeft + 0.01, y: FLOOR + height / 2, z: MAP_WALL + 0.3 }))
  room.add(mesh(box(0.3, height, 1.3), wall, { x: RIGHT - 0.15, y: FLOOR + height / 2, z: DOOR_FRONT + 0.65 }))
  room.add(mesh(box(0.3, CEILING - DOOR_TOP, DOOR_FRONT - DOOR_BACK), wall, { x: RIGHT - 0.15, y: (CEILING + DOOR_TOP) / 2, z: (DOOR_FRONT + DOOR_BACK) / 2 }))
  room.add(mesh(box(0.3, height, 9), wall, { x: RIGHT - 0.15, y: FLOOR + height / 2, z: DOOR_BACK - 4.5 }))
  room.add(mesh(roundedBox(0.42, height, 0.5, 0.04), wall, { x: RIGHT - 0.09, y: FLOOR + height / 2, z: DOOR_BACK - 0.32 }, 'pillar'))
  room.add(mesh(roundedBox(0.42, height, 0.5, 0.04), wall, { x: RIGHT - 0.09, y: FLOOR + height / 2, z: DOOR_BACK - 3.4 }, 'pillar'))

  const blue = plastic(BLUE)
  const red = plastic(RED)
  const trims = group('trims')
  trims.add(mesh(roundedBox(8, 0.12, 0.08, 0.02), blue, { x: 3.05, y: 1.34, z: LEFT_WALL - 0.04 }))
  trims.add(mesh(roundedBox(8, 0.11, 0.07, 0.02), red, { x: 3.05, y: 1.12, z: LEFT_WALL - 0.035 }))
  trims.add(mesh(roundedBox(4.6, 0.12, 0.08, 0.02), blue, { x: -3.15, y: 1.34, z: MAP_WALL - 0.04 }))
  trims.add(mesh(roundedBox(0.08, 0.12, 9.6, 0.02), blue, { x: RIGHT + 0.04, y: 1.34, z: -4.6 }))
  trims.add(mesh(roundedBox(0.08, 0.12, 0.5, 0.02), blue, { x: WALL_CORNER, y: 1.34, z: (LEFT_WALL + MAP_WALL) / 2 }))
  trims.add(mesh(roundedBox(8, 0.16, BASEBOARD_DEPTH, 0.02), blue, { x: WALL_CORNER + 4, y: FLOOR + 0.08, z: LEFT_WALL - BASEBOARD_DEPTH / 2 }))
  trims.add(mesh(roundedBox(0.1, 0.16, 9.6, 0.02), blue, { x: RIGHT + 0.05, y: FLOOR + 0.08, z: -4.6 }))
  room.add(trims)
  room.add(door())
}

const SIDE = 3.3
const WINDOW_FRONT = -3.6
const WINDOW_BACK = -0.7
const WINDOW_BOTTOM = -0.55
const WINDOW_TOP = 1.25

const sideWall = (): THREE.Group => {
  const result = group('side wall')
  const wall = paint(WALL, 0.55)
  const height = CEILING - FLOOR
  const depth = 9.5
  const front = LEFT_WALL - depth
  result.add(mesh(box(0.3, height, LEFT_WALL - WINDOW_BACK), wall, { x: SIDE + 0.15, y: FLOOR + height / 2, z: (LEFT_WALL + WINDOW_BACK) / 2 }))
  result.add(mesh(box(0.3, height, WINDOW_FRONT - front), wall, { x: SIDE + 0.15, y: FLOOR + height / 2, z: (WINDOW_FRONT + front) / 2 }))
  result.add(mesh(box(0.3, WINDOW_BOTTOM - FLOOR, WINDOW_BACK - WINDOW_FRONT), wall, { x: SIDE + 0.15, y: (WINDOW_BOTTOM + FLOOR) / 2, z: (WINDOW_BACK + WINDOW_FRONT) / 2 }))
  result.add(mesh(box(0.3, CEILING - WINDOW_TOP, WINDOW_BACK - WINDOW_FRONT), wall, { x: SIDE + 0.15, y: (CEILING + WINDOW_TOP) / 2, z: (WINDOW_BACK + WINDOW_FRONT) / 2 }))
  const frame = plastic(BLUE)
  const width = WINDOW_BACK - WINDOW_FRONT
  const tall = WINDOW_TOP - WINDOW_BOTTOM
  const centerZ = (WINDOW_BACK + WINDOW_FRONT) / 2
  const centerY = (WINDOW_TOP + WINDOW_BOTTOM) / 2
  result.add(
    mesh(
      merge([
        transform(roundedBox(0.36, 0.1, width + 0.1, 0.02), { y: WINDOW_TOP }),
        transform(roundedBox(0.36, 0.1, width + 0.1, 0.02), { y: WINDOW_BOTTOM }),
        transform(roundedBox(0.36, tall, 0.1, 0.02), { y: centerY, z: WINDOW_FRONT - centerZ }),
        transform(roundedBox(0.36, tall, 0.1, 0.02), { y: centerY, z: WINDOW_BACK - centerZ }),
        transform(roundedBox(0.12, tall, 0.13, 0.02), { y: centerY }),
        transform(roundedBox(0.12, 0.13, width, 0.02), { y: centerY }),
      ]),
      frame,
      { x: SIDE + 0.15, z: centerZ },
      'window frame',
    ),
  )
  result.add(mesh(new THREE.PlaneGeometry(width, tall), glass('#d9ecf2', 0.12), { x: SIDE + 0.15, y: centerY, z: centerZ, ry: Math.PI / 2 }))
  result.add(mesh(new THREE.PlaneGeometry(12, 7), new THREE.MeshBasicMaterial({ color: '#dfe9ee', toneMapped: false }), { x: SIDE + 4, y: centerY, z: centerZ, ry: -Math.PI / 2 }, 'daylight'))
  result.add(mesh(roundedBox(0.16, 0.16, depth, 0.02), plastic(BLUE), { x: SIDE - 0.08, y: FLOOR + 0.08, z: LEFT_WALL - depth / 2 }))
  result.add(mesh(roundedBox(0.08, 0.12, depth, 0.02), plastic(BLUE), { x: SIDE - 0.04, y: 1.34, z: LEFT_WALL - depth / 2 }))
  result.add(mesh(roundedBox(0.07, 0.11, depth, 0.02), plastic(RED), { x: SIDE - 0.035, y: 1.12, z: LEFT_WALL - depth / 2 }))
  return result
}

const outsideTexture = (): THREE.Texture =>
  canvasTexture(256, 512, (context, width, height) => {
    const gradient = context.createLinearGradient(0, 0, 0, height)
    gradient.addColorStop(0, '#76807a')
    gradient.addColorStop(0.3, '#557676')
    gradient.addColorStop(1, '#3f6066')
    context.fillStyle = gradient
    context.fillRect(0, 0, width, height)
    for (const [x, y, r] of [
      [0.2, 0.1, 0.05],
      [0.62, 0.14, 0.04],
      [0.86, 0.18, 0.06],
      [0.48, 0.34, 0.11],
      [0.14, 0.3, 0.03],
      [0.75, 0.42, 0.03],
    ]) {
      const glow = context.createRadialGradient(x * width, y * height, 0, x * width, y * height, r * height)
      glow.addColorStop(0, 'rgba(255,255,255,0.95)')
      glow.addColorStop(1, 'rgba(255,255,255,0)')
      context.fillStyle = glow
      context.fillRect(0, 0, width, height)
    }
  })

const door = (): THREE.Group => {
  const result = group('door')
  const frame = plastic(BLUE)
  const depth = DOOR_FRONT - DOOR_BACK
  const height = DOOR_TOP - FLOOR
  const t = 0.12
  const overlap = 0.008
  result.add(
    mesh(
      merge([
        transform(roundedBox(0.2, t, depth + t * 2, 0.025), { y: DOOR_TOP + t / 2 - overlap }),
        transform(roundedBox(0.2, height + t, t, 0.025), { y: FLOOR + (height + t) / 2, z: DOOR_FRONT + t / 2 - overlap }),
        transform(roundedBox(0.2, height + t, t, 0.025), { y: FLOOR + (height + t) / 2, z: DOOR_BACK - t / 2 + overlap }),
      ]),
      frame,
      {
        x: RIGHT + 0.03,
      },
    ),
  )
  const leafWidth = depth - 0.02
  const leaf = group('door leaf', { x: RIGHT - 0.04, z: DOOR_BACK + 0.01 })
  const bar = 0.08
  leaf.add(
    mesh(
      merge([
        transform(roundedBox(0.07, bar, leafWidth, 0.02), { y: FLOOR + bar / 2 + 0.01, z: leafWidth / 2 }),
        transform(roundedBox(0.07, bar, leafWidth, 0.02), { y: DOOR_TOP - bar / 2 - 0.01, z: leafWidth / 2 }),
        transform(roundedBox(0.07, height - 0.02, bar, 0.02), { y: FLOOR + height / 2, z: bar / 2 }),
        transform(roundedBox(0.07, height - 0.02, bar, 0.02), { y: FLOOR + height / 2, z: leafWidth - bar / 2 }),
      ]),
      frame,
    ),
  )
  leaf.add(mesh(transform(new THREE.PlaneGeometry(leafWidth - bar * 2, height - bar * 2), { ry: Math.PI / 2 }), glass('#c6e6ea', 0.2), { y: FLOOR + height / 2, z: leafWidth / 2 }))
  leaf.add(mesh(new THREE.PlaneGeometry(0.46, 0.47), decal(starOfLife(512, '#12397a', '#d3b27a'), { roughness: 0.4 }), { x: 0.03, y: 0.45, z: 0.794, ry: Math.PI / 2 }))
  result.add(leaf)
  result.add(mesh(new THREE.PlaneGeometry(2.8, 3), new THREE.MeshBasicMaterial({ map: outsideTexture(), toneMapped: false, color: '#6f7a7a' }), { x: RIGHT - 1.6, y: -0.25, z: -0.8, ry: Math.PI / 2 }, 'outside'))
  tagControl(result, 'Door_Ctl', undefined, {})
  return result
}

const mapWall = (room: THREE.Group): void => {
  const left = NICHE_LEFT
  const right = -4.1
  const top = 1.0
  const bottom = -0.75
  const width = left - right
  const centerX = (left + right) / 2
  const depth = 0.18
  const niche = group('map niche')
  niche.add(mesh(box(width, top - bottom, 0.1), paint('#efeeea', 0.6), { x: centerX, y: (top + bottom) / 2, z: MAP_WALL + depth + 0.05 }))
  const frame = paint('#2c2824', 0.6)
  niche.add(mesh(box(0.05, top - bottom, depth), frame, { x: left - 0.025, y: (top + bottom) / 2, z: MAP_WALL + depth / 2 }))
  niche.add(mesh(box(0.05, top - bottom, depth), frame, { x: right + 0.025, y: (top + bottom) / 2, z: MAP_WALL + depth / 2 }))
  niche.add(mesh(box(width, 0.05, depth), frame, { x: centerX, y: top - 0.025, z: MAP_WALL + depth / 2 }))
  niche.add(mesh(new THREE.PlaneGeometry(2.2, 2.2 / ISLAND_MAP_ASPECT), printed(islandMap(), { roughness: 0.6, clearcoat: 0 }), { x: -2.6, y: 0.07, z: MAP_WALL + depth - 0.001, ry: Math.PI }, 'island map'))
  const led = (key: string, x: number, y: number, color: string): THREE.Mesh => tagImage(mesh(transform(cylinder(0.05, 0.04, 0.012, 24), { rx: -Math.PI / 2 }), emissive(color, 5), { x, y, z: MAP_WALL + depth - 0.002 }), key)
  niche.add(led('hospital.6', -2.36, -0.07, '#ffd23a'))
  niche.add(led('hospital.7', -3.28, -0.48, '#ff3b2a'))
  room.add(niche)

  room.add(mesh(roundedBox(width + 0.4, 0.13, 0.12, 0.025), plastic(RED), { x: centerX - 0.2, y: 1.12, z: MAP_WALL - 0.06 }, 'beam'))
  room.add(mesh(roundedBox(2.4, 0.11, 0.42, 0.03), plastic(RED), { x: -3.2, y: -0.75, z: MAP_WALL - 0.21 }, 'shelf'))
  room.add(mesh(roundedBox(2.36, 0.16, 0.36, 0.02), plastic('#850e13'), { x: -3.2, y: -0.88, z: MAP_WALL - 0.17 }))

  const blue = plastic(BLUE)
  const plinth = group('stepped plinth')
  plinth.add(mesh(roundedBox(DESK_RIGHT - RIGHT, 0.3, PLINTH_DEPTH, 0.025), blue, { x: (DESK_RIGHT + RIGHT) / 2, y: FLOOR + 0.15, z: MAP_WALL - PLINTH_DEPTH / 2 }))
  plinth.add(mesh(roundedBox(0.44, 0.15, 0.3, 0.025), blue, { x: -3.08, y: FLOOR + 0.37, z: MAP_WALL - 0.16 }))
  plinth.add(mesh(roundedBox(0.44, 0.15, 0.3, 0.025), blue, { x: -4.24, y: FLOOR + 0.37, z: MAP_WALL - 0.16 }))
  room.add(plinth)

  const lightBar = group('light bar', { x: -2.28, y: 1.27, z: MAP_WALL - 0.05 })
  for (const [n, color] of ['#ffd34a', '#ff5a4e', '#ff5a4e', '#ffd34a'].entries()) {
    const x = (n - 1.5) * 0.322
    const framed = color === '#ffd34a'
    lightBar.add(mesh(roundedBox(0.31, 0.3, 0.1, 0.02), plastic(framed ? '#cfab3d' : '#6b6a66', { roughness: 0.38 }), { x }))
    lightBar.add(mesh(transform(cylinder(0.115, 0.05, 0.02, 32), { rx: -Math.PI / 2 }), translucent(color, 0.95, 1.6), { x, z: -0.05 }))
  }
  room.add(lightBar)

  const siren = group('siren', { x: -2.12, y: 0.88, z: MAP_WALL - 0.28 })
  const gray = plastic('#9fa19f', { roughness: 0.35 })
  siren.add(mesh(roundedBox(0.12, 0.26, 0.12, 0.03), gray, { y: 0.16 }))
  siren.add(mesh(roundedBox(0.2, 0.13, 0.2, 0.03), gray))
  const horn = (side: number, color: string, length: number): THREE.Mesh => mesh(transform(new THREE.CylinderGeometry(0.13, 0.055, length, 40), { rz: (side * Math.PI) / 2 }), plastic(color, { roughness: 0.3 }), { x: side * (0.1 + length / 2) })
  siren.add(horn(1, '#f0e2c6', 0.52))
  siren.add(horn(-1, '#f0e2c6', 0.52))
  siren.add(mesh(transform(cylinder(0.13, 0.05, 0.01, 40), { rz: Math.PI / 2 }), translucent('#ff3d33', 0.92, 2.2), { x: -0.62 }))
  siren.add(mesh(transform(cylinder(0.13, 0.03, 0.01, 40), { rz: -Math.PI / 2 }), plastic(RED), { x: 0.62 }))
  room.add(siren)
}

const infoSignTexture = (): THREE.Texture =>
  canvasTexture(512, 512, (context, width) => {
    context.fillStyle = '#b4afa5'
    context.fillRect(0, 0, width, width)
    circle(context, width / 2, width / 2, width * 0.42, '#f8f6f0', '#2e1010', width * 0.04)
    drawInfoGlyph(context, width / 2, width / 2, width * 0.82, '#c01a1d')
  })

const desk = (room: THREE.Group): void => {
  const result = group('desk')
  const top = -0.205
  const baseHeight = 0.16
  const counterHeight = 0.12
  const base = polygon([
    [0, -1.6],
    [DESK_RIGHT, -1.6],
    [DESK_RIGHT, MAP_WALL],
    [WALL_CORNER, MAP_WALL],
    [WALL_CORNER, LEFT_WALL - BASEBOARD_DEPTH],
    [0, LEFT_WALL - BASEBOARD_DEPTH],
  ])
  result.add(mesh(slab(base, FLOOR, baseHeight, 0.018), plastic(BLUE), {}, 'desk base'))

  const outline = new THREE.Shape()
  outline.moveTo(0, LEFT_WALL)
  outline.lineTo(0, -0.55)
  outline.lineTo(-0.2, -0.55)
  outline.lineTo(-0.2, -0.94)
  outline.absarc(-0.52, -0.94, 0.32, 0, -Math.PI / 2, true)
  outline.lineTo(-0.52, -1.44)
  outline.lineTo(-0.76, -1.44)
  outline.absarc(-0.76, -0.94, 0.5, -Math.PI / 2, -Math.PI, true)
  outline.lineTo(-1.26, -0.88)
  outline.lineTo(DESK_RIGHT, -0.88)
  outline.lineTo(DESK_RIGHT, MAP_WALL)
  outline.lineTo(WALL_CORNER, MAP_WALL)
  outline.lineTo(WALL_CORNER, LEFT_WALL)
  outline.closePath()

  const bodyBottom = FLOOR + baseHeight
  const counterBottom = top - counterHeight
  result.add(mesh(slab(outline, bodyBottom, counterBottom - bodyBottom, 0.012), paint('#e2cb9c', 0.5), {}, 'desk body'))
  result.add(mesh(slab(outline, counterBottom, counterHeight, 0.018), plastic(RED), {}, 'counter'))

  const sign = group('info sign', { x: INFO_X, y: top, z: 0.2, ry: -0.12 })
  const body = extrude(
    polygon([
      [0.19, 0],
      [-0.19, 0],
      [-0.19, 0.06],
      [0.12, 0.42],
      [0.19, 0.42],
    ]),
    0.46,
    0.02,
  )
  body.rotateY(-Math.PI / 2)
  body.translate(0.23, 0, 0)
  sign.add(mesh(body, plastic('#aaa59c', { roughness: 0.45 })))
  sign.add(mesh(roundedBox(0.48, 0.07, 0.1, 0.02), plastic(RED), { y: 0.45, z: 0.15 }))
  sign.add(mesh(new THREE.PlaneGeometry(0.36, 0.36), printed(infoSignTexture()), { y: 0.24, z: -0.04, rx: 3.852, rz: Math.PI }))
  tagControl(sign, 'Info_Ctl', undefined, { offset: [0, -0.03, 0] })
  result.add(sign)
  room.add(result)
}

const roundColumn = (x: number, z: number, radius: number, top: number): THREE.Group => {
  const result = group('column', { x, z })
  const scale = (radius * 2) / (2 * 0.32)
  const plates = 3
  const brickHeight = plates * 0.128 * scale
  const stack: THREE.BufferGeometry[] = []
  for (let y = FLOOR + 0.3; y < top - 0.01; y += brickHeight) {
    const geometry = roundBrickGeometry(2, plates, { studs: false, scale })
    const remaining = top - y
    if (remaining < brickHeight) {
      geometry.scale(1, remaining / brickHeight, 1)
    }
    stack.push(transform(geometry, { y }))
  }
  result.add(mesh(merge(stack), paint('#e9d2a0', 0.45)))
  result.add(mesh(cylinder(radius + 0.06, 0.3, 0.03, 64), plastic(BLUE), { y: FLOOR }))
  return result
}

const columns = (room: THREE.Group): void => {
  const left = roundColumn(0.9, 0.08, 0.44, 1.06)
  left.add(mesh(cylinder(0.47, 0.12, 0.02, 64), plastic(RED), { y: 1.06 }))
  left.add(mesh(cylinder(0.48, 0.17, 0.02, 64), plastic(BLUE), { y: 1.29 }))
  room.add(left)
  const far = roundColumn(2.0, 0.22, 0.44, 1.06)
  far.add(mesh(cylinder(0.47, 0.12, 0.02, 64), plastic(RED), { y: 1.06 }))
  far.add(mesh(cylinder(0.48, 0.17, 0.02, 64), plastic(BLUE), { y: 1.29 }))
  room.add(far)
  room.add(roundColumn(-4.62, -0.42, 0.37, 1.18))
  room.add(mesh(new THREE.PlaneGeometry(0.44, 0.47), printed(starOfLife(512, '#2a5cb8', '#a8c6e8')), { x: INFO_X, y: 0.81, z: LEFT_WALL - 0.005, ry: Math.PI }, 'poster'))
}

export const buildHospital = async (): Promise<THREE.Group> => {
  const room = group('hospital')
  await inSteps(room, [shell, mapWall, desk, columns])

  const lampLeft = coneLamp(BLUE, { top: 0.1, bottom: 0.19, height: 0.5, glow: 4 })
  lampLeft.position.set(0.64, CEILING - 0.5, -3.0)
  const lampRight = coneLamp(BLUE, { top: 0.1, bottom: 0.19, height: 0.5, glow: 4 })
  lampRight.position.set(-3.21, CEILING - 0.5, -2.9)
  room.add(lampLeft, lampRight)
  for (const lamp of [lampLeft, lampRight]) {
    lamp.add(tagNoShadow(mesh(sphere(0.12, 32, 16), emissive('#fff8ec', 5), { y: 0.04, sy: 0.45 }, 'bulb')))
  }
  for (const lamp of [lampLeft, lampRight]) {
    room.add(spot('#fff3df', 1.25, { x: lamp.position.x, y: CEILING - 0.3, z: lamp.position.z }, { x: lamp.position.x, y: CEILING, z: lamp.position.z + 0.01 }, { angle: 85, penumbra: 1, decay: 1.2 }))
  }

  room.add(spot('#f1eee8', 1.4, { x: -1.2, y: -0.2, z: -4.2 }, { x: -1.2, y: CEILING, z: -3.8 }, { angle: 80, penumbra: 1, decay: 1.2 }))
  room.add(new THREE.HemisphereLight('#e4efff', '#b6a897', 0.8))
  room.add(spot('#ffe6c2', 210, { x: 9.5, y: 2.2, z: -7.2 }, { x: 0.7, y: 0.0, z: 0.2 }, { angle: 15, penumbra: 0.3, shadow: true, mapSize: 2048, radius: 3, far: 25 }))
  room.add(spot('#fff1dd', 12, { x: 0.64, y: CEILING - 0.52, z: -3.0 }, { x: 0.0, y: FLOOR, z: -1.6 }, { angle: 60, penumbra: 1, shadow: true }))
  room.add(spot('#fff1dd', 12, { x: -3.21, y: CEILING - 0.52, z: -2.9 }, { x: -4.2, y: FLOOR, z: -1.2 }, { angle: 60, penumbra: 1, shadow: true }))
  room.add(spot('#f8f3ea', 46, { x: 1.4, y: 1.3, z: -7.8 }, { x: -2.6, y: -0.6, z: 0 }, { angle: 45, penumbra: 1, shadow: true, mapSize: 2048 }))
  room.add(spot('#f2ede4', 30, { x: 1.0, y: 1.4, z: -8.8 }, { x: -3.4, y: FLOOR, z: -5.6 }, { angle: 55, penumbra: 1 }))
  return room
}
