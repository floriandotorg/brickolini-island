import * as THREE from 'three'
import { brickGeometry, group, mesh } from '../../kit/bricks.ts'
import { canvasTexture } from '../../kit/decals.ts'
import { box, cylinder, extrude, lathe, merge, roundedBox, roundedRect, sweep, transform } from '../../kit/geometry.ts'
import { plastic, printed, rubber } from '../../kit/materials.ts'
import { spot } from '../../kit/room.ts'
import { inSteps } from '../../kit/steps.ts'
import { tagControl, tagImage } from '../../tags.ts'
import { alignBayFloor, BRICK_COLORS, baseplate, brickWallTexture, decalTiles, facingCamera, infoSign, type PixelArea, pixelCanvas, type ReferenceView, screenMappedPlane, tileTexture, tuneEnvironment, visibleWithControl, wallMaterial, warningTriangle } from './common.ts'

const FLOOR = -2.5
const PLATFORM = -2.56
const WALL = 5.6
const CHART = 9.3
const LEFT_PILLAR = [3.9, 4.69] as const
const RIGHT_PILLAR = [-2.02, -1.63] as const
const PILLAR_PITCH = 0.19
const VIEW: ReferenceView = { position: [1.1054, 4.3264, -11.144], quaternion: [0.00357, 0.98317, 0.18163, -0.01934], horizontalFov: 41 }
const CHART_AREA: PixelArea = [150, -80, 540, 262]
const PLATFORM_LEFT = 4.57
const PLATFORM_RIGHT = -1.75
const COLOR_BOOK = 'copter.65'
const PITCH = 0.375
const STUD_ORIGIN = [0.1745, -0.0328] as const

const wallPiece = (material: THREE.Material, x0: number, x1: number, y0: number, y1: number, z: number, depth = 0.3): THREE.Mesh => {
  const geometry = new THREE.BoxGeometry(x1 - x0, y1 - y0, depth)
  const uv = geometry.getAttribute('uv')
  const position = geometry.getAttribute('position')
  for (let n = 0; n < position.count; ++n) {
    uv.setXY(n, -(position.getX(n) + (x0 + x1) / 2) / 2.6, (position.getY(n) + (y0 + y1) / 2) / 2.6)
  }
  return mesh(geometry, material, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: z + depth / 2 }, 'wall')
}

const chartLines = [10, 24, 38, 52, 65, 79, 92, 105, 118, 131, 143.5, 156, 168.5, 180.5, 192.5]

const chartTexture = (): THREE.Texture =>
  pixelCanvas(CHART_AREA, 5, context => {
    const background = context.createLinearGradient(0, -80, 0, 224)
    background.addColorStop(0, '#c4c4ec')
    background.addColorStop(1, '#aaa4d4')
    context.fillStyle = background
    context.fillRect(150, -80, 390, 304)
    const glow = context.createRadialGradient(343, 103, 112, 343, 103, 122)
    glow.addColorStop(0, 'rgba(255,255,255,1)')
    glow.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = glow
    context.fillRect(150, -80, 390, 304)
    context.fillStyle = '#ffffff'
    context.beginPath()
    context.arc(343, 103, 112, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = '#060608'
    context.fillRect(150, 224, 390, 40)
    for (const [n, y] of chartLines.entries()) {
      const t = n / (chartLines.length - 1)
      const start = 252 + t * 2
      const end = 449 - t * 9
      context.strokeStyle = '#141418'
      context.lineWidth = 1.6
      context.beginPath()
      context.moveTo(start, y + (start - 300) * 0.01)
      context.lineTo(end, y + (end - 300) * 0.01)
      context.stroke()
      const feet = 9 - Math.floor(n / 2)
      const inches = n % 2 === 0 ? '0' : '6'
      context.fillStyle = '#26262e'
      context.font = 'italic 7.5px Georgia, serif'
      context.textAlign = 'right'
      context.textBaseline = 'middle'
      context.fillText(`${feet}'${inches}''`, 249, y - 0.5)
    }
  })

const leaning = (name: string, y: number, z: number): THREE.Group => group(name, { y, z, rx: PITCH })

const shell = (room: THREE.Group, wall: THREE.Group): void => {
  const bricks = wallMaterial(brickWallTexture('#a9a9ab', '#929294', { columns: 3, rows: 10, variation: 0.03 }), 0.6)
  wall.add(wallPiece(bricks, LEFT_PILLAR[1], 18, -0.2, 16, 0))
  wall.add(wallPiece(bricks, -18, RIGHT_PILLAR[0], -0.2, 16, 0))
  wall.add(wallPiece(bricks, RIGHT_PILLAR[0], LEFT_PILLAR[1], 7.2, 16, 0))
  const red = plastic('#b5101c', { roughness: 0.34 })
  const darkRed = plastic('#8f0b14', { roughness: 0.4 })
  const pillars = group('pillars', { y: FLOOR, z: WALL, rx: PILLAR_PITCH })
  pillars.add(mesh(roundedBox(LEFT_PILLAR[1] - LEFT_PILLAR[0], 16.4, 1.4, 0.03), red, { x: (LEFT_PILLAR[0] + LEFT_PILLAR[1]) / 2, y: 8.0, z: 0.62 }, 'pillar'))
  const rightDepth = 3.0
  pillars.add(mesh(roundedBox(RIGHT_PILLAR[1] - RIGHT_PILLAR[0], 16.4, rightDepth, 0.03), red, { x: (RIGHT_PILLAR[0] + RIGHT_PILLAR[1]) / 2, y: 8.0, z: rightDepth / 2 - 0.08 }, 'pillar'))
  pillars.add(mesh(new THREE.PlaneGeometry(rightDepth - 0.06, 16.4), plastic('#3c060a', { roughness: 0.5 }), { x: RIGHT_PILLAR[1] + 0.002, y: 8.0, z: rightDepth / 2 - 0.08, ry: Math.PI / 2 }, 'pillar side'))
  room.add(pillars)
  wall.add(mesh(box(LEFT_PILLAR[0] - RIGHT_PILLAR[1] + 0.4, 0.3, 0.7), darkRed, { x: (LEFT_PILLAR[0] + RIGHT_PILLAR[1]) / 2, y: 7.3, z: 0.35 }))
  wall.add(mesh(roundedBox(18, 0.14, 0.12, 0.03), red, { x: 13.3, y: 0.07, z: -0.06 }, 'skirting'))
  wall.add(mesh(roundedBox(18, 0.14, 0.12, 0.03), red, { x: -11.1, y: 0.07, z: -0.06 }, 'skirting'))
  const chartPlacement = { x: 1.2, y: 1.6, z: CHART, ry: facingCamera }
  const chart = new THREE.Mesh(screenMappedPlane(9.6, 12, chartPlacement, VIEW, CHART_AREA), new THREE.MeshBasicMaterial({ map: chartTexture() }))
  chart.name = 'height chart'
  chart.position.set(chartPlacement.x, chartPlacement.y, chartPlacement.z)
  chart.rotation.set(0, chartPlacement.ry, 0, 'YXZ')
  room.add(chart)
  room.add(mesh(box(7.4, 0.2, CHART - 6.84 + 0.4), plastic('#050506', { roughness: 0.95 }), { x: 1.4, y: -3.2, z: (CHART + 6.84) / 2 }, 'shelf pit'))
  room.add(mesh(box(7.4, 0.6, 0.1), plastic('#050506', { roughness: 0.95 }), { x: 1.4, y: -2.9, z: 6.84 }))
}

const floor = (room: THREE.Group): void => {
  const white = plastic('#e4e4e8', { roughness: 0.5, clearcoat: 0.05 })
  const border = plastic('#38383b', { roughness: 0.5 })
  const width = PLATFORM_LEFT - PLATFORM_RIGHT
  const center = (PLATFORM_LEFT + PLATFORM_RIGHT) / 2
  const near = -14
  const far = 6.84
  const borderWidth = 0.31
  const backBorder = 1.24
  room.add(mesh(box(width - borderWidth * 2, 0.3, far - near - backBorder), white, { x: center, y: PLATFORM - 0.15, z: (far + near - backBorder) / 2 }, 'platform'))
  for (const x of [PLATFORM_LEFT - borderWidth / 2, PLATFORM_RIGHT + borderWidth / 2]) {
    room.add(mesh(roundedBox(borderWidth, 0.32, far - near, 0.04), border, { x, y: PLATFORM - 0.12, z: (far + near) / 2 }))
  }
  room.add(mesh(roundedBox(width, 0.3, backBorder, 0.03), border, { x: center, y: PLATFORM - 0.15, z: far - backBorder / 2 }))
  const pitch = 0.293
  const origin = STUD_ORIGIN
  room.add(baseplate({ x0: PLATFORM_LEFT, x1: 18, z0: -12, z1: WALL }, FLOOR, '#a9add6', { name: 'left baseplate', pitch, roughness: 0.35, origin, studColor: '#f4f5fb', studSize: 1.25 }))
  room.add(baseplate({ x0: -18, x1: PLATFORM_RIGHT, z0: -12, z1: WALL }, FLOOR, '#a9add6', { name: 'right baseplate', pitch, roughness: 0.35, origin, studColor: '#f4f5fb', studSize: 1.25 }))
}

const crane = (wall: THREE.Group): void => {
  const result = group('crane', { x: 6.75, y: 3.85, z: -0.6 })
  result.add(mesh(cylinder(0.03, 3, 0.005, 12), rubber('#141416'), { y: 1.25 }))
  const white = plastic('#f2f2f0', { roughness: 0.3 })
  const gray = plastic('#8d8f93', { roughness: 0.32 })
  result.add(mesh(roundedBox(0.46, 0.3, 0.36, 0.04), white, { y: 1.12 }))
  result.add(mesh(roundedBox(0.56, 0.36, 0.42, 0.04), gray, { y: 0.78 }))
  result.add(mesh(roundedBox(0.18, 0.2, 0.18, 0.03), rubber('#1a1a1c'), { y: 0.5 }))
  for (const x of [-0.18, 0.18]) {
    result.add(mesh(roundedBox(0.1, 0.26, 0.14, 0.03), rubber('#1a1a1c'), { x, y: 0.42, rz: x > 0 ? 0.3 : -0.3 }))
  }
  const tv = group('red box', { x: -0.09, y: -0.99, z: 0.0, ry: -0.08, rz: -0.03 })
  const red = plastic('#b70a10', { roughness: 0.3 })
  const frame = new THREE.Shape()
  frame.moveTo(-1.08, -0.72)
  frame.lineTo(1.08, -0.72)
  frame.lineTo(1.08, 0.72)
  frame.lineTo(-1.08, 0.72)
  frame.closePath()
  frame.holes.push(roundedRect(1.7, 1.0, 0.03, -0.05, -0.08))
  tv.add(mesh(extrude(frame, 0.62, 0.04), red, { z: 0.31, ry: facingCamera }))
  tv.add(group('vehicle preview', { x: 0.12, y: 0.015, z: -0.22, s: 0.8 }))
  tv.add(mesh(box(1.7, 1.0, 0.04), new THREE.MeshPhysicalMaterial({ color: '#59596a', roughness: 0.2, clearcoat: 1 }), { x: 0.05, y: -0.08, z: 0.2 }))
  tv.add(mesh(box(1.72, 0.2, 0.5), plastic('#1838b8'), { x: 0.05, y: -0.49, z: 0.0 }))
  tv.add(mesh(box(0.2, 1.0, 0.5), plastic('#1838b8'), { x: -0.75, y: -0.08, z: 0.0 }))
  const studTops: THREE.BufferGeometry[] = []
  for (let n = 0; n < 6; ++n) {
    for (const z of [-0.14, 0.14]) {
      studTops.push(transform(cylinder(0.1, 0.07, 0.015, 24), { x: -0.84 + n * 0.336, y: 0.72, z }))
    }
  }
  tv.add(mesh(merge(studTops), red))
  result.add(tv)
  wall.add(result)
}

const camera = (wall: THREE.Group): void => {
  const result = group('security camera', { x: 5.38, y: 4.17, z: -0.5, ry: -0.35, rz: -0.25 })
  result.add(mesh(cylinder(0.035, 2.4, 0.005, 12), plastic('#f4f4f2'), { x: 0.0, y: 0.1 }))
  const body = group('body', { y: 0, rz: 0.25 })
  body.add(mesh(roundedBox(0.9, 0.3, 0.32, 0.06), plastic('#1c1c1f', { roughness: 0.3 })))
  body.add(mesh(roundedBox(0.5, 0.32, 0.34, 0.06), plastic('#f2f2f0', { roughness: 0.3 }), { x: 0.24 }))
  for (const x of [0.14, 0.36]) {
    body.add(mesh(transform(cylinder(0.09, 0.06, 0.01, 24), { rx: -Math.PI / 2 }), plastic('#25252a'), { x, z: -0.17 }))
    body.add(mesh(transform(cylinder(0.05, 0.02, 0.005, 24), { rx: -Math.PI / 2 }), new THREE.MeshPhysicalMaterial({ color: '#7a8cff', roughness: 0.05, clearcoat: 1 }), { x, z: -0.22 }))
  }
  result.add(body)
  wall.add(result)
}

const desk = (room: THREE.Group): void => {
  const result = group('console', { x: 6.4, y: FLOOR, z: 4.54 })
  const black = plastic('#151517', { roughness: 0.4 })
  result.add(mesh(roundedBox(1.36, 0.9, 0.9, 0.03), black, { y: 0.45 + 0.35 }))
  result.add(mesh(roundedBox(1.36, 0.16, 0.92, 0.03), plastic('#f2f2f0'), { y: 1.31 }))
  result.add(mesh(roundedBox(1.3, 0.1, 0.86, 0.03), plastic('#d8d8d8'), { y: 0.42 }))
  const computer = group('computer', { x: 0.05, y: 1.39 })
  computer.add(mesh(roundedBox(0.66, 0.38, 0.42, 0.04), plastic('#f2f2f0', { roughness: 0.3 }), { y: 0.19 }))
  const screen = canvasTexture(256, 128, (context, width, height) => {
    context.fillStyle = '#eef6ee'
    context.fillRect(0, 0, width, height)
    context.fillStyle = '#1f9a3b'
    context.fillRect(width * 0.06, height * 0.12, width * 0.88, height * 0.76)
    context.fillStyle = '#d7f5d8'
    context.font = `bold ${height * 0.22}px sans-serif`
    context.fillText('ACCESS', width * 0.12, height * 0.42)
    context.fillText('OK', width * 0.12, height * 0.72)
  })
  computer.add(mesh(new THREE.PlaneGeometry(0.5, 0.25), printed(screen), { y: 0.2, z: -0.215, ry: facingCamera }))
  computer.add(mesh(roundedBox(0.66, 0.1, 0.44, 0.03), plastic('#c8141c'), { y: 0.4 }))
  computer.add(mesh(cylinder(0.04, 0.12, 0.01, 16), plastic('#e83030', { emissive: '#ff2020', emissiveIntensity: 0.6 }), { x: 0.36, y: 0.12, z: -0.1 }))
  computer.add(mesh(transform(cylinder(0.025, 0.9, 0.005, 10), { rz: 1.0 }), rubber('#141416'), { x: -0.18, y: 0.45 }))
  result.add(computer)
  const chair = group('chair', { x: 0.62, y: 0, z: -0.6, ry: 0.4 })
  const red = plastic('#c4101a', { roughness: 0.3 })
  chair.add(mesh(roundedBox(0.5, 0.1, 0.5, 0.03), red, { y: 0.52 }))
  chair.add(mesh(roundedBox(0.5, 0.56, 0.1, 0.03), red, { y: 0.84, z: 0.22 }))
  chair.add(mesh(cylinder(0.05, 0.5, 0.01, 12), plastic('#141416'), { y: 0.02 }))
  chair.add(mesh(roundedBox(0.4, 0.04, 0.4, 0.01), plastic('#141416'), { y: 0.02 }))
  result.add(chair)
  room.add(result)
}

const scales = (room: THREE.Group): void => {
  const result = group('scales', { x: 5.35, y: FLOOR, z: 0.3 })
  const black = plastic('#0f0f11', { roughness: 0.4 })
  const brown = plastic('#7a1d16', { roughness: 0.4 })
  const gold = plastic('#f2c200', { roughness: 0.22, clearcoat: 0.6 })
  const base = group('scale base')
  base.add(mesh(roundedBox(1.45, 0.12, 1.45, 0.03), black, { y: 0.06 }))
  base.add(mesh(roundedBox(0.66, 0.34, 0.62, 0.06), brown, { y: 0.29 }))
  base.add(mesh(roundedBox(0.5, 0.26, 0.48, 0.06), brown, { y: 0.58 }))
  base.add(mesh(cylinder(0.17, 0.22, 0.03, 32), brown, { y: 0.7 }))
  base.add(mesh(cylinder(0.12, 0.1, 0.02, 24), gold, { y: 0.92 }))
  base.add(mesh(cylinder(0.04, 0.5, 0.01, 16), gold, { y: 1.0 }))
  base.add(
    mesh(
      lathe(
        [
          [0, 0],
          [0.09, 0],
          [0.09, 0.04],
          [0.05, 0.12],
          [0, 0.14],
        ],
        20,
      ),
      gold,
      { y: 1.48 },
    ),
  )
  result.add(tagControl(base, 'ShelfUp_Ctl', undefined, {}))
  const beam = group('scale beam', { y: 1.54, rz: -0.24 })
  const arm = sweep([new THREE.Vector3(0.52, -0.06, 0), new THREE.Vector3(0.28, 0.05, 0), new THREE.Vector3(0, 0.0, 0), new THREE.Vector3(-0.28, 0.05, 0), new THREE.Vector3(-0.52, -0.06, 0)], 0.022, 48, 10)
  beam.add(mesh(arm, gold))
  beam.add(mesh(new THREE.SphereGeometry(0.05, 16, 12), gold))
  for (const side of [1, -1]) {
    const pan = group('pan', { x: side * 0.52, y: -0.06, rz: 0.24 })
    for (const angle of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
      pan.add(mesh(sweep([new THREE.Vector3(0, 0, 0), new THREE.Vector3(Math.cos(angle) * 0.27, -0.6, Math.sin(angle) * 0.27)], 0.007, 2, 6), gold))
    }
    pan.add(
      mesh(
        lathe(
          [
            [0, 0],
            [0.1, 0],
            [0.29, 0.09],
            [0.31, 0.12],
            [0.29, 0.11],
            [0.1, 0.02],
            [0, 0.03],
          ],
          40,
        ),
        gold,
        { y: -0.68 },
      ),
    )
    beam.add(tagControl(pan, 'ShelfUp_Ctl', undefined, { rotation: [0, 0, -0.44] }))
  }
  result.add(tagControl(beam, 'ShelfUp_Ctl', undefined, { rotation: [0, 0, 0.44] }))
  room.add(result)
}

const dispenser = (wall: THREE.Group): void => {
  const result = group('paint dispenser', { x: -3.42, y: 3.63, z: -0.42 })
  const white = plastic('#f0f0f0', { roughness: 0.3 })
  const blue = plastic('#1f3fd0', { roughness: 0.3 })
  result.add(mesh(roundedBox(1.56, 1.86, 0.8, 0.04), white, { y: -0.2 }))
  result.add(mesh(roundedBox(0.14, 1.9, 0.84, 0.04), blue, { x: 0.8, y: -0.2 }))
  const roof = new THREE.Shape()
  roof.moveTo(-0.76, 0)
  roof.lineTo(0.8, 0)
  roof.lineTo(0.8, 0.12)
  roof.quadraticCurveTo(0.6, 0.38, 0.3, 0.38)
  roof.lineTo(-0.76, 0.38)
  roof.closePath()
  const roofGeometry = extrude(roof, 0.9, 0.03)
  roofGeometry.translate(0, 0, -0.45)
  result.add(mesh(roofGeometry, white, { y: 0.74 }))
  result.add(mesh(box(1.7, 0.05, 0.9), blue, { y: 0.74 }))
  result.add(mesh(box(1.0, 1.16, 0.05), plastic('#9a9aa2', { roughness: 0.5 }), { x: 0.03, y: -0.34, z: -0.38 }))
  const pots: [string, number, number][] = [
    ['Blue_Ctl', 0.2, 0.02],
    ['Yellow_Ctl', -0.17, 0.02],
    ['Red_Ctl', 0.22, -0.34],
    ['Green_Ctl', -0.14, -0.34],
    ['Gray_Ctl', 0.25, -0.7],
    ['Black_Ctl', -0.13, -0.7],
  ]
  const potGeometry = transform(cylinder(0.17, 0.22, 0.03, 40), { rx: -Math.PI / 2 })
  const rim = transform(cylinder(0.19, 0.05, 0.015, 40), { rx: -Math.PI / 2 })
  const neutral = new THREE.MeshPhysicalMaterial({ color: '#4a4a55', roughness: 0.15, clearcoat: 1 })
  const rimMaterial = plastic('#d9dade', { roughness: 0.25 })
  for (const [control, x, y] of pots) {
    const pot = group(`pot ${control}`, { x, y, z: -0.4 })
    pot.add(mesh(rim, rimMaterial))
    pot.add(tagImage(mesh(potGeometry, neutral, { z: -0.02 }), COLOR_BOOK, false))
    pot.add(tagImage(mesh(potGeometry, plastic(BRICK_COLORS[control] ?? '#ffffff', { roughness: 0.18, clearcoat: 0.9 }), { z: -0.02 }), COLOR_BOOK))
    tagControl(pot, control, undefined, { offset: [0, 0, 0.06] })
    result.add(pot)
  }
  wall.add(result)
}

const radioShelf = (wall: THREE.Group): void => {
  const shelf = group('radio shelf', { x: -3.39, y: 1.38, z: -0.4 })
  shelf.add(mesh(roundedBox(2.7, 0.14, 0.8, 0.03), plastic('#4e4e52', { roughness: 0.4 })))
  shelf.add(mesh(roundedBox(0.12, 0.5, 0.7, 0.02), plastic('#3c3c40'), { x: 1.1, y: -0.3, z: 0.05 }))
  shelf.add(mesh(roundedBox(0.12, 0.5, 0.7, 0.02), plastic('#3c3c40'), { x: -1.1, y: -0.3, z: 0.05 }))
  const radio = group('radio', { x: -0.22, y: 0.07, z: -0.05, ry: 0.05 })
  radio.add(mesh(roundedBox(1.0, 0.5, 0.34, 0.05), plastic('#2846c8', { roughness: 0.3 }), { y: 0.25 }))
  const face = canvasTexture(256, 128, (context, width, height) => {
    context.fillStyle = '#d8dcf0'
    context.fillRect(0, 0, width, height)
    context.fillStyle = '#1b1f40'
    for (const x of [0.22, 0.78]) {
      context.beginPath()
      context.arc(width * x, height * 0.55, height * 0.3, 0, Math.PI * 2)
      context.fill()
    }
    context.fillStyle = '#6e7ab8'
    context.fillRect(width * 0.4, height * 0.25, width * 0.2, height * 0.5)
  })
  radio.add(mesh(new THREE.PlaneGeometry(0.9, 0.4), printed(face), { y: 0.25, z: -0.175, ry: facingCamera }))
  radio.add(mesh(transform(cylinder(0.02, 0.8, 0.005, 8), { rz: 0.7 }), rubber('#151517'), { x: -0.3, y: 0.5 }))
  radio.add(mesh(roundedBox(0.16, 0.2, 0.2, 0.03), plastic('#f2f2f0'), { x: -0.38, y: 0.6 }))
  shelf.add(radio)
  wall.add(shelf)
}

const phoneStand = (room: THREE.Group): THREE.Group => {
  const result = group('phone stand', { x: -2.98, y: FLOOR, z: 3.55 })
  const black = plastic('#121214', { roughness: 0.4 })
  const blue = plastic('#173bb8', { roughness: 0.3 })
  result.add(mesh(roundedBox(1.36, 0.14, 0.9, 0.03), black, { y: 0.07 }))
  result.add(mesh(roundedBox(1.3, 0.5, 0.86, 0.03), plastic('#4f89b0', { roughness: 0.35 }), { y: 0.42 }))
  result.add(mesh(roundedBox(1.36, 0.1, 0.9, 0.02), black, { y: 0.72 }))
  result.add(mesh(roundedBox(1.32, 0.62, 0.88, 0.03), blue, { y: 1.08 }))
  result.add(mesh(roundedBox(1.36, 0.1, 0.9, 0.02), black, { y: 1.43 }))
  result.add(mesh(brickGeometry(2, 2, 3, { scale: 1.08 }), plastic('#f0bf00', { roughness: 0.3 }), { x: -0.33, y: 1.48 }))
  const phone = group('phone', { x: 0.32, y: 1.48, z: -0.08 })
  phone.add(mesh(roundedBox(0.56, 0.36, 0.56, 0.05), plastic('#f2f2f0'), { y: 0.18 }))
  phone.add(mesh(roundedBox(0.18, 0.12, 0.5, 0.05), rubber('#1a1a1c'), { x: 0.14, y: 0.4 }))
  result.add(phone)
  room.add(result)
  return result
}

const decalCard = (stand: THREE.Group): void => {
  const card = group('decal card', { x: 0.08, y: 1.95, z: -0.55, rx: 0.12 })
  card.scale.setScalar(0.94)
  card.add(mesh(roundedBox(1.72, 0.98, 0.05, 0.03), plastic('#f0c000', { roughness: 0.35 }), { z: 0.03 }))
  card.add(mesh(roundedBox(1.62, 0.88, 0.03, 0.02), plastic('#5e6cc4', { roughness: 0.4 }), { z: 0.0 }))
  const add = (control: string, ids: number[]): void => {
    const textures = ids.map(id => tileTexture(`/org/copter/${id}.png`, { aspect: 2, flipY: true, pad: 0.04 }))
    const tiles = visibleWithControl(decalTiles({ control, states: [1, 2, 3, 4], textures, tileWidth: 0.74, tileHeight: 0.37, columns: 2, gap: 0.06 }), control)
    tiles.position.z = -0.03
    card.add(tiles)
  }
  add('Decals_Ctl', [97, 100, 103, 106])
  add('Decals_Ctl1', [112, 115, 118, 121])
  add('Decals_Ctl2', [127, 130, 133, 136])
  stand.add(visibleWithControl(card, 'Decals_Ctl|Decals_Ctl1|Decals_Ctl2'))
}

const noEntry = (room: THREE.Group): void => {
  const result = group('no entry sign', { x: -2.12, y: FLOOR, z: -0.38 })
  result.add(tagControl(mesh(roundedBox(0.46, 0.08, 0.46, 0.02), plastic('#3a3a3e'), { y: 0.04 }), 'Platform_Ctl', undefined, {}))
  const post = group('post', { y: 0.08, rz: -0.1 })
  post.add(mesh(cylinder(0.05, 1.05, 0.01, 16), plastic('#5c5f66', { roughness: 0.3 })))
  const disc = canvasTexture(512, 512, (context, width) => {
    context.fillStyle = '#d41018'
    context.beginPath()
    context.arc(width / 2, width / 2, width / 2, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = '#f4f4f2'
    context.fillRect(width * 0.14, width * 0.41, width * 0.72, width * 0.18)
  })
  post.add(mesh(transform(cylinder(0.36, 0.05, 0.015, 48), { rx: -Math.PI / 2 }), plastic('#c8c8cc'), { y: 1.32, z: 0.05 }))
  post.add(mesh(new THREE.CircleGeometry(0.345, 48), printed(disc, { roughness: 0.3 }), { y: 1.32, z: -0.002, ry: facingCamera }))
  result.add(tagControl(post, 'Platform_Ctl', undefined, { rotation: [0, 0, 0.38] }))
  room.add(result)
}

const wantedPoster = (): THREE.Texture =>
  canvasTexture(384, 512, (context, width, height) => {
    context.fillStyle = '#efe6c8'
    context.fillRect(0, 0, width, height)
    context.strokeStyle = '#6b4d2a'
    context.lineWidth = 10
    context.strokeRect(10, 10, width - 20, height - 20)
    context.fillStyle = '#2a1f14'
    context.font = `bold ${height * 0.11}px Georgia, serif`
    context.textAlign = 'center'
    context.fillText('WANTED', width / 2, height * 0.17)
    context.fillStyle = '#f2c200'
    context.beginPath()
    context.arc(width / 2, height * 0.46, width * 0.24, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = '#1c1c1c'
    context.fillRect(width * 0.34, height * 0.4, width * 0.32, height * 0.04)
    context.beginPath()
    context.arc(width / 2, height * 0.5, width * 0.08, 0.2, Math.PI - 0.2)
    context.lineWidth = 6
    context.stroke()
    context.fillStyle = '#2a1f14'
    context.font = `bold ${height * 0.07}px Georgia, serif`
    context.fillText('THE BRICKSTER', width / 2, height * 0.8)
    context.font = `${height * 0.05}px Georgia, serif`
    context.fillText('REWARD', width / 2, height * 0.9)
  })

const trafficCone = (): THREE.Group => {
  const cone = group('traffic cone')
  cone.add(mesh(roundedBox(0.5, 0.06, 0.5, 0.02), plastic('#1a1a1c'), { y: 0.03 }))
  cone.add(
    mesh(
      lathe(
        [
          [0, 0],
          [0.2, 0],
          [0.06, 0.62],
          [0, 0.62],
        ],
        32,
      ),
      plastic('#ef5a12', { roughness: 0.35 }),
      { y: 0.06 },
    ),
  )
  cone.add(
    mesh(
      lathe(
        [
          [0.15, 0],
          [0.11, 0.14],
          [0.105, 0.14],
          [0.145, 0],
        ],
        32,
      ),
      plastic('#f4f4f2'),
      { y: 0.26 },
    ),
  )
  return cone
}

const wideFill = (room: THREE.Group, wall: THREE.Group): void => {
  const poster = printed(wantedPoster(), { roughness: 0.55 })
  for (const x of [10.1, 11.2, -6.0]) {
    wall.add(mesh(new THREE.PlaneGeometry(0.85, 1.13), poster, { x, y: 3.6, z: -0.01, ry: facingCamera }, 'wanted poster'))
  }
  const lockers = group('lockers', { x: -7.6, y: 0, z: -0.42 })
  const blue = plastic('#1f3fd0', { roughness: 0.3 })
  const steel = plastic('#c8ccd2', { roughness: 0.35 })
  for (let n = 0; n < 3; ++n) {
    const x = (n - 1) * 0.66
    lockers.add(mesh(roundedBox(0.62, 2.6, 0.8, 0.03), blue, { x, y: 1.3 }))
    lockers.add(mesh(roundedBox(0.5, 0.05, 0.02, 0.01), steel, { x, y: 2.3, z: -0.41 }))
    lockers.add(mesh(roundedBox(0.5, 0.05, 0.02, 0.01), steel, { x, y: 2.15, z: -0.41 }))
    lockers.add(mesh(roundedBox(0.05, 0.22, 0.04, 0.01), steel, { x: x + 0.2, y: 1.4, z: -0.42 }))
  }
  wall.add(lockers)
  for (const [x, z] of [
    [9.3, 3.6],
    [10.1, 3.9],
    [-5.6, 3.8],
    [-6.3, 3.4],
  ]) {
    const cone = trafficCone()
    cone.position.set(x, FLOOR, z)
    room.add(cone)
  }
}

export const buildCopterBay = async (): Promise<THREE.Group> => {
  const room = group('helicopter bay')
  room.userData.hide = ['chptrbld_chflor']
  const wall = leaning('back wall', FLOOR, WALL)
  room.add(wall)
  await inSteps(room, [
    () => shell(room, wall),
    () => floor(room),
    () => crane(wall),
    () => camera(wall),
    () => desk(room),
    () => scales(room),
    () => dispenser(wall),
    () => radioShelf(wall),
    () => decalCard(phoneStand(room)),
    () => noEntry(room),
    () => wideFill(room, wall),
    () => {
      const info = infoSign(0.37, { ring: '#2d2d35' })
      info.position.set(5.38, 1.74, -0.06)
      wall.add(info)
      const exit = warningTriangle(
        0.95,
        (context, cx, cy, radius) => {
          const size = radius * 0.9
          context.save()
          context.translate(cx, cy + radius * 0.12)
          context.fillStyle = '#f4f4f2'
          context.beginPath()
          context.moveTo(-size * 0.8, -size * 0.55)
          context.lineTo(size * 0.8, -size * 0.55)
          context.lineTo(size * 0.7, size * 0.25)
          context.quadraticCurveTo(0, size * 0.95, -size * 0.7, size * 0.25)
          context.closePath()
          context.fill()
          context.fillStyle = '#f2c200'
          context.beginPath()
          for (let n = 0; n < 10; ++n) {
            const radius = n % 2 === 0 ? size * 0.42 : size * 0.18
            const angle = -Math.PI / 2 + (n * Math.PI) / 5
            context.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius + size * 0.02)
          }
          context.closePath()
          context.fill()
          context.restore()
        },
        { background: '#141416', border: '#d0141c' },
      )
      exit.position.set(8.05, 1.6, -0.05)
      wall.add(tagControl(exit, 'Exit_Ctl', undefined, { offset: [0, 0, 0.03] }))
    },
  ])

  room.add(new THREE.HemisphereLight('#eef0ff', '#9a9ab0', 0.45))
  room.add(spot('#fffaf0', 820, { x: 10, y: 10, z: -6 }, { x: 1.5, y: -2, z: 4 }, { angle: 50, penumbra: 0.9, shadow: true, mapSize: 2048, radius: 5 }))
  room.add(spot('#e6e8ff', 100, { x: -6, y: 8, z: -8 }, { x: 0, y: -2, z: 3 }, { angle: 45, penumbra: 1 }))
  room.add(spot('#ffffff', 25, { x: 1.0, y: 3.8, z: 1.5 }, { x: 0.95, y: 0.2, z: CHART }, { angle: 30, penumbra: 0.7 }))
  room.add(spot('#7f8cff', 90, { x: -8, y: 1.5, z: -4 }, { x: 2, y: -2.5, z: 2 }, { angle: 50, penumbra: 1 }))
  tuneEnvironment(room, 0.25)
  alignBayFloor(room, VIEW.position, PLATFORM, -2.896)
  return room
}
