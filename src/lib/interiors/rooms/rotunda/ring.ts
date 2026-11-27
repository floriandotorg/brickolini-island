import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { canvasTexture, circle, drawInfoGlyph, roundedRectPath } from '../../kit/decals.ts'
import { cylinder, lathe, merge, ring, roundedBox, transform } from '../../kit/geometry.ts'
import { decal, glass, paint, plastic, printed } from '../../kit/materials.ts'
import { point, spot, windowGobo } from '../../kit/room.ts'
import { BLUE, floorEmblem, RED, railing, shadeLamp, signPost, smoothPath } from './parts.ts'

export type RingView = 'infodoor' | 'elevbott'

const FLOOR = -1.1
const HEIGHT = 2.28
const RADIUS = 4.15
const SECTOR_ANGLE = { elevator: Math.PI / 2, door: Math.PI } as const

const VIEWS: Record<RingView, { x: number; z: number; angle: number }> = {
  elevbott: { x: 0.08, z: -13.37, angle: SECTOR_ANGLE.elevator },
  infodoor: { x: 0.07, z: -14.16, angle: SECTOR_ANGLE.door },
}

const WALL_COLOR = '#8fc3f2'

const DOME = 0.24

const ceilingHeight = (radius: number): number => HEIGHT + DOME * Math.max(0, RADIUS - radius)

const WALL_GAPS: [number, number][] = [
  [SECTOR_ANGLE.elevator - 0.27, SECTOR_ANGLE.elevator + 0.27],
  [SECTOR_ANGLE.door - 0.36, SECTOR_ANGLE.door + 0.36],
]

const shell = (room: THREE.Group): void => {
  room.add(mesh(transform(new THREE.CircleGeometry(RADIUS + 0.4, 96), { rx: -Math.PI / 2 }), paint('#262729', 0.45), {}, 'floor'))
  const wallMaterial = paint(WALL_COLOR, 0.8)
  wallMaterial.side = THREE.BackSide
  for (let n = 0; n < WALL_GAPS.length; ++n) {
    const start = WALL_GAPS[n][1]
    const end = WALL_GAPS[(n + 1) % WALL_GAPS.length][0] + (n + 1 === WALL_GAPS.length ? Math.PI * 2 : 0)
    const wall = mesh(new THREE.CylinderGeometry(RADIUS, RADIUS, HEIGHT, 96, 1, true, start, end - start), wallMaterial, { y: HEIGHT / 2 }, 'wall')
    wall.castShadow = false
    room.add(wall)
  }
  const ceiling = mesh(
    lathe(
      [
        [0, ceilingHeight(0)],
        [RADIUS, HEIGHT],
        [RADIUS + 1.8, HEIGHT],
      ],
      96,
    ),
    new THREE.MeshStandardMaterial({ color: '#6f8fc4', roughness: 0.85, side: THREE.DoubleSide }),
    {},
    'ceiling',
  )
  ceiling.castShadow = false
  room.add(ceiling)
  room.add(mesh(ring(RADIUS + 0.01, RADIUS - 0.08, 0.14, 0, Math.PI * 2, 128), plastic(BLUE, { roughness: 0.35 }), {}, 'skirting'))
}

const sectorFrame = (name: string, angle: number): THREE.Group => group(name, { ry: angle })

const windowPanel = (fromDegrees: number, toDegrees: number, bottom: number, top: number): THREE.Group => {
  const from = THREE.MathUtils.degToRad(fromDegrees)
  const to = THREE.MathUtils.degToRad(toDegrees)
  const middle = (from + to) / 2
  const width = 2 * (RADIUS - 0.05) * Math.sin(Math.abs(to - from) / 2)
  const height = top - bottom
  const distance = (RADIUS - 0.05) * Math.cos(Math.abs(to - from) / 2)
  const result = group('window', { x: Math.sin(middle) * distance, y: (top + bottom) / 2, z: Math.cos(middle) * distance, ry: middle + Math.PI })
  const frame = plastic('#0f2f9a', { roughness: 0.4 })
  const bar = 0.09
  result.add(
    mesh(
      merge([
        transform(roundedBox(width, bar, 0.1, 0.02), { y: height / 2 - bar / 2 }),
        transform(roundedBox(width, bar, 0.1, 0.02), { y: -height / 2 + bar / 2 }),
        transform(roundedBox(width, bar * 0.8, 0.08, 0.02), { y: 0.02 }),
        transform(roundedBox(bar, height, 0.1, 0.02), { x: width / 2 - bar / 2 }),
        transform(roundedBox(bar, height, 0.1, 0.02), { x: -width / 2 + bar / 2 }),
      ]),
      frame,
    ),
  )
  result.add(mesh(new THREE.PlaneGeometry(width - bar, height - bar), new THREE.MeshBasicMaterial({ color: '#39a3d9', toneMapped: false }), { z: 0.03 }))
  return result
}

const ceilingLamp = (angleDegrees: number, distance: number, size: { top: number; bottom: number; height: number; topY: number }): THREE.Group => {
  const angle = THREE.MathUtils.degToRad(angleDegrees)
  const lamp = shadeLamp('#4f78d8', size.top, size.bottom, size.height)
  lamp.position.set(Math.sin(angle) * distance, size.topY - size.height, Math.cos(angle) * distance)
  const stem = ceilingHeight(distance) - size.topY + 0.05
  lamp.add(mesh(cylinder(0.03, stem, 0.005, 12), plastic('#d7dde6', { roughness: 0.3 }), { y: size.height - 0.02 }))
  lamp.add(point('#e6f0ff', 0.9, { x: 0, y: size.height * 0.5, z: 0 }, { distance: 4 }))
  return lamp
}

const ELEVATOR_LAMP = { top: 0.45, bottom: 0.24, height: 0.36, topY: 2.27 }
const DOOR_LAMP = { top: 0.54, bottom: 0.28, height: 0.44, topY: 2.55 }

const elevatorDisplay = (): THREE.Texture =>
  canvasTexture(256, 512, (context, width, height) => {
    context.fillStyle = '#a9c8ea'
    context.fillRect(0, 0, width, height)
    context.fillStyle = '#1b3fae'
    roundedRectPath(context, width * 0.1, height * 0.03, width * 0.8, height * 0.4, width * 0.3)
    context.fill()
    context.fillStyle = '#d9cf3c'
    context.beginPath()
    context.arc(width / 2, height * 0.12, width * 0.32, Math.PI, 0)
    context.fill()
    context.fillStyle = '#3aa63a'
    context.beginPath()
    context.moveTo(width / 2, height * 0.12)
    context.arc(width / 2, height * 0.12, width * 0.32, Math.PI, Math.PI * 1.25)
    context.fill()
    context.strokeStyle = '#7a1010'
    context.lineWidth = width * 0.03
    context.beginPath()
    context.moveTo(width / 2, height * 0.12)
    context.lineTo(width * 0.38, height * 0.07)
    context.stroke()
    context.fillStyle = '#5aa8de'
    context.fillRect(width * 0.16, height * 0.16, width * 0.68, height * 0.24)
    for (let n = 0; n < 3; ++n) {
      const x = width * (0.14 + n * 0.25)
      context.fillStyle = '#6a1018'
      context.fillRect(x, height * 0.44, width * 0.22, height * 0.07)
      circle(context, x + width * 0.11, height * 0.475, width * 0.07, '#c9ccd2')
      context.fillStyle = '#3a1010'
      context.font = `bold ${width * 0.09}px sans-serif`
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillText(n === 0 ? 'i' : String(n + 1), x + width * 0.11, height * 0.478)
    }
  })

const upBadge = (): THREE.Texture =>
  canvasTexture(256, 256, (context, size) => {
    circle(context, size / 2, size / 2, size * 0.48, '#dfe6ee')
    context.fillStyle = '#3cb23a'
    context.beginPath()
    context.moveTo(size / 2, size * 0.2)
    context.lineTo(size * 0.8, size * 0.72)
    context.lineTo(size * 0.2, size * 0.72)
    context.closePath()
    context.fill()
  })

const studColumn = (height: number, pitch: number, radius: number): THREE.BufferGeometry => {
  const parts: THREE.BufferGeometry[] = []
  for (let y = pitch / 2; y < height; y += pitch) {
    parts.push(transform(cylinder(radius, radius * 0.8, radius * 0.15, 16), { y, rz: Math.PI / 2 }))
  }
  return merge(parts)
}

const elevatorSector = (controls: Map<string, THREE.Object3D>): THREE.Group => {
  const sector = sectorFrame('elevator sector', SECTOR_ANGLE.elevator)
  const center = 3.32
  const disk = group('elevator base', { z: center })
  disk.add(mesh(cylinder(0.98, 0.03, 0.01, 64), plastic('#151515'), {}))
  disk.add(mesh(cylinder(0.88, 0.035, 0.008, 64), plastic('#e2b81c', { roughness: 0.35 }), {}))
  sector.add(disk)
  const opening = THREE.MathUtils.degToRad(68)
  const shaftOuter = new THREE.CylinderGeometry(0.97, 0.97, HEIGHT, 64, 1, true, Math.PI + opening, Math.PI * 2 - opening * 2)
  sector.add(mesh(shaftOuter, plastic(BLUE, { roughness: 0.35, side: THREE.DoubleSide }), { y: HEIGHT / 2, z: center }, 'shaft'))
  const inner = new THREE.CylinderGeometry(0.91, 0.91, HEIGHT, 64, 1, true, Math.PI + opening, Math.PI * 2 - opening * 2)
  sector.add(mesh(inner, plastic('#7a0c14', { roughness: 0.45, side: THREE.BackSide }), { y: HEIGHT / 2, z: center }, 'shaft inside'))
  for (const sign of [1, -1]) {
    const angle = Math.PI + sign * opening
    const pilaster = group('pilaster', { x: Math.sin(angle) * 0.93, z: center + Math.cos(angle) * 0.93, ry: angle })
    pilaster.add(mesh(roundedBox(0.2, HEIGHT, 0.2, 0.03), plastic(BLUE, { roughness: 0.35 }), { y: HEIGHT / 2 }))
    pilaster.add(mesh(studColumn(HEIGHT, 0.2, 0.07), plastic(BLUE, { roughness: 0.35 }), { x: sign * -0.1 }))
    sector.add(pilaster)
  }
  const lintel = new THREE.CylinderGeometry(0.99, 0.99, HEIGHT - 1.77, 64, 1, true, Math.PI - opening, opening * 2)
  sector.add(mesh(lintel, plastic(BLUE, { roughness: 0.35, side: THREE.DoubleSide }), { y: (HEIGHT + 1.77) / 2, z: center }, 'lintel'))
  sector.add(mesh(new THREE.CircleGeometry(0.14, 40), decal(upBadge(), { roughness: 0.3 }), { y: 1.91, z: center - 1.0, ry: Math.PI }, 'up badge'))
  sector.add(mesh(new THREE.TorusGeometry(1.14, 0.05, 10, 96), plastic('#141414'), { y: HEIGHT - 0.06, z: center, rx: Math.PI / 2 }, 'shaft ring'))
  sector.add(mesh(ring(1.14, 0.95, 0.05, 0, Math.PI * 2, 96), plastic('#8a7420', { roughness: 0.5 }), { y: HEIGHT - 0.1, z: center }, 'shaft flange'))

  const car = group('ElevBott_Elevator_Ctl', { z: center })
  const carHeight = 1.77
  car.add(
    mesh(
      lathe(
        [
          [0, 0.035],
          [0.6, 0.035],
          [0.6, carHeight],
          [0, carHeight],
        ],
        64,
      ),
      new THREE.MeshStandardMaterial({ color: '#b4c4d6', metalness: 0.55, roughness: 0.28 }),
    ),
  )
  const panel = group('elevator door', { z: -0.6 })
  panel.add(mesh(roundedBox(0.5, carHeight - 0.04, 0.06, 0.02), plastic('#a9c8ea', { roughness: 0.25 }), { y: 0.04 + (carHeight - 0.04) / 2 }))
  panel.add(mesh(new THREE.PlaneGeometry(0.46, 0.92), printed(elevatorDisplay(), { roughness: 0.3, emissive: 0.15 }), { y: 1.3, z: -0.032, ry: Math.PI }))
  panel.add(mesh(transform(new THREE.CircleGeometry(0.26, 40, 0, Math.PI), {}), new THREE.MeshBasicMaterial({ color: '#050505' }), { y: 0.04, z: -0.035, ry: Math.PI }))
  car.add(panel)
  controls.set('ElevBott_Elevator_Ctl', car)
  sector.add(car)

  for (const [from, to] of [
    [18, 35],
    [-35, -18],
  ]) {
    sector.add(windowPanel(from, to, 0.48, 1.86))
  }
  sector.add(ceilingLamp(33, 3.75, ELEVATOR_LAMP), ceilingLamp(-33, 3.75, ELEVATOR_LAMP))
  return sector
}

const outsideTexture = (): THREE.Texture =>
  canvasTexture(512, 512, (context, width, height) => {
    const back = context.createLinearGradient(0, 0, 0, height)
    back.addColorStop(0, '#2a4f8e')
    back.addColorStop(0.5, '#6f9fd0')
    back.addColorStop(1, '#2b3d5e')
    context.fillStyle = back
    context.fillRect(0, 0, width, height)
    for (const [x, y, w, h, color] of [
      [0.05, 0.2, 0.2, 0.5, '#d9e8f4'],
      [0.32, 0.12, 0.12, 0.7, '#3f62a8'],
      [0.52, 0.3, 0.18, 0.36, '#c7d8e8'],
      [0.74, 0.18, 0.2, 0.55, '#2e8f5a'],
      [0.58, 0.66, 0.1, 0.1, '#c8282a'],
    ] as const) {
      context.globalAlpha = 0.75
      context.fillStyle = color
      context.fillRect(x * width, y * height, w * width, h * height)
    }
    context.globalAlpha = 1
    circle(context, width * 0.2, height * 0.62, width * 0.07, '#24324d')
  })

const doorWing = (length: number, height: number): THREE.Group => {
  const wing = group('wing')
  const frame = plastic('#5e0810', { roughness: 0.35 })
  const bar = 0.07
  wing.add(mesh(merge([transform(roundedBox(bar, height, bar, 0.015), { z: length - bar / 2, y: height / 2 }), transform(roundedBox(bar, bar, length, 0.015), { z: length / 2, y: height - bar / 2 }), transform(roundedBox(bar, bar * 1.4, length, 0.015), { z: length / 2, y: bar * 0.7 })]), frame))
  wing.add(mesh(transform(new THREE.PlaneGeometry(length - bar, height - bar * 2.4), { ry: Math.PI / 2 }), glass('#5f86a8', 0.22), { y: height / 2 + bar * 0.2, z: length / 2 }))
  return wing
}

const infoBadgeTexture = (): THREE.Texture =>
  canvasTexture(256, 256, (context, size) => {
    circle(context, size / 2, size / 2, size * 0.48, '#7dc0f0')
    drawInfoGlyph(context, size / 2, size / 2 + size * 0.02, size * 0.82, '#6a1010')
  })

const doorSector = (controls: Map<string, THREE.Object3D>): THREE.Group => {
  const sector = sectorFrame('door sector', SECTOR_ANGLE.door)
  const center = 4.06
  const radius = 1.56
  const disk = group('door base', { z: center })
  disk.add(mesh(cylinder(1.6, 0.03, 0.01, 72), plastic('#111111'), {}))
  const halfDisk = (color: string, start: number): THREE.Mesh => mesh(transform(new THREE.CircleGeometry(1.45, 48, start, Math.PI), { rx: -Math.PI / 2 }), plastic(color, { roughness: 0.4 }), { y: 0.036 })
  disk.add(halfDisk('#e4b812', -Math.PI / 2), halfDisk('#7da82a', Math.PI / 2))
  sector.add(disk)
  const opening = Math.asin(1.1 / radius)
  const housing = new THREE.CylinderGeometry(radius, radius, HEIGHT, 72, 1, true, Math.PI + opening, Math.PI * 2 - opening * 2)
  sector.add(mesh(housing, plastic(BLUE, { roughness: 0.35, side: THREE.DoubleSide }), { y: HEIGHT / 2, z: center }, 'housing'))
  for (const sign of [1, -1]) {
    const angle = Math.PI + sign * opening
    const pilaster = group('pilaster', { x: Math.sin(angle) * radius, z: center + Math.cos(angle) * radius, ry: angle })
    pilaster.add(mesh(roundedBox(0.16, HEIGHT, 0.16, 0.03), plastic(BLUE, { roughness: 0.35 }), { y: HEIGHT / 2 }))
    pilaster.add(mesh(studColumn(HEIGHT - 0.4, 0.17, 0.065), plastic(BLUE, { roughness: 0.35 }), { x: sign * 0.12, z: 0.02 }))
    sector.add(pilaster)
    const outerStuds = group('studs', { x: Math.sin(Math.PI + sign * 1.45) * (radius + 0.02), z: center + Math.cos(Math.PI + sign * 1.45) * (radius + 0.02), ry: Math.PI + sign * 1.45 })
    outerStuds.add(mesh(studColumn(HEIGHT - 0.4, 0.17, 0.065), plastic(BLUE, { roughness: 0.35 })))
    sector.add(outerStuds)
  }
  const band = new THREE.CylinderGeometry(radius + 0.02, radius + 0.02, 0.48, 72, 1, true, Math.PI - opening, opening * 2)
  sector.add(mesh(band, plastic(BLUE, { roughness: 0.35, side: THREE.DoubleSide }), { y: HEIGHT - 0.24, z: center }, 'door band'))
  sector.add(mesh(new THREE.TorusGeometry(radius + 0.2, 0.05, 10, 96), plastic('#141414'), { y: HEIGHT - 0.06, z: center, rx: Math.PI / 2 }, 'housing ring'))
  sector.add(mesh(ring(radius + 0.2, radius - 0.02, 0.05, 0, Math.PI * 2, 96), plastic('#8a7420', { roughness: 0.5 }), { y: HEIGHT - 0.1, z: center }, 'housing flange'))
  const info = group('Info_Ctl', { y: HEIGHT - 0.26, z: center - radius - 0.04 })
  info.add(mesh(transform(cylinder(0.17, 0.04, 0.01, 40), { rx: Math.PI / 2, z: 0.02 }), plastic('#7dc0f0', { roughness: 0.3 })))
  info.add(mesh(new THREE.CircleGeometry(0.165, 40), decal(infoBadgeTexture(), { roughness: 0.3 }), { z: -0.021, ry: Math.PI }))
  controls.set('Info_Ctl', info)
  sector.add(info)

  const door = group('Door_Ctl', { z: center, ry: 0.45 })
  const wingHeight = HEIGHT - 0.55
  for (let n = 0; n < 4; ++n) {
    const wing = doorWing(1.12, wingHeight)
    wing.rotation.y = (n * Math.PI) / 2
    door.add(wing)
  }
  door.add(mesh(cylinder(0.06, wingHeight, 0.01, 16), plastic('#5e0810'), {}))
  controls.set('Door_Ctl', door)
  sector.add(door)
  const frame = plastic('#5e0810', { roughness: 0.35 })
  for (const sign of [1, -1]) {
    sector.add(mesh(roundedBox(0.09, wingHeight + 0.05, 0.09, 0.02), frame, { x: sign * 1.12, y: (wingHeight + 0.05) / 2, z: center - 0.42 }))
  }
  sector.add(mesh(roundedBox(2.3, 0.1, 0.1, 0.02), frame, { y: wingHeight + 0.05, z: center - 0.42 }))
  sector.add(mesh(new THREE.PlaneGeometry(2.6, 1.9), new THREE.MeshBasicMaterial({ map: outsideTexture(), color: '#b8c8d8' }), { y: 0.95, z: center + 1.15, ry: Math.PI }, 'outside'))
  for (const [from, to] of [
    [24, 38],
    [-38, -24],
  ]) {
    sector.add(windowPanel(from, to, 0.62, 1.82))
  }
  sector.add(ceilingLamp(33, 3.2, DOOR_LAMP), ceilingLamp(-33, 3.2, DOOR_LAMP))
  return sector
}

const RAILING_SEGMENTS: [number, number][][] = [
  [
    [114, 2.69],
    [118, 2.76],
    [125, 2.86],
    [131, 2.85],
    [138, 2.83],
    [146, 2.88],
    [152, 2.93],
  ],
  [
    [207, 3.03],
    [216, 3.05],
    [222, 3.08],
    [230, 3.03],
    [250, 2.95],
    [290, 2.82],
    [330, 2.74],
    [360, 2.72],
    [385, 2.78],
    [400, 2.8],
    [406, 2.76],
    [412, 2.71],
    [420, 2.68],
    [426, 2.68],
  ],
]

const SHARED_SIGN = new THREE.Vector3(2.038, 0, -1.898)
const ELEVATOR_SIGN = new THREE.Vector3(1.977, 0, 1.868)
const DOOR_SIGN = new THREE.Vector3(-2.124, 0, -2.147)
const CAMERAS: Record<RingView, THREE.Vector3> = { elevbott: new THREE.Vector3(-1.61, 0, -0.016), infodoor: new THREE.Vector3(0.016, 0, 1.91) }
const RAIL_HEIGHT = 0.57
const PLATE_HEIGHT = 0.07
const PLATE_OUTSET = 0.1
export const PLATE_NAME = 'railing base plate'
const PLATE_TARGETS: RingView[] = ['infodoor', 'elevbott']

const interpolate = (points: readonly [number, number][], degrees: number): number => {
  if (degrees <= points[0][0]) {
    return points[0][1]
  }
  for (let n = 1; n < points.length; ++n) {
    if (degrees <= points[n][0]) {
      const t = (degrees - points[n - 1][0]) / (points[n][0] - points[n - 1][0])
      return points[n - 1][1] + (points[n][1] - points[n - 1][1]) * t
    }
  }
  return points[points.length - 1][1]
}

const INFODOOR_PLATE: [number, number][] = [
  [124, 2.46],
  [131, 2.52],
  [138, 2.5],
  [145, 2.43],
  [148, 2.38],
  [152, 2.45],
]

const ELEVBOTT_PLATE: [number, number][] = [
  [116, 2.14],
  [125, 2.19],
  [133, 2.22],
  [140, 2.19],
  [146, 2.12],
  [152, 2.07],
]

const plateInnerRadius = (view: RingView, segment: number, degrees: number): number => {
  if (segment === 0) {
    return interpolate(view === 'infodoor' ? INFODOOR_PLATE : ELEVBOTT_PLATE, degrees)
  }
  return interpolate(
    [
      [205, 2.78],
      [240, 2.78],
      [300, 2.5],
      [340, 2.22],
      [390, 2.18],
      [400, 2.1],
      [412, 2.15],
      [426, 2.15],
    ],
    degrees,
  )
}

const plateRing = (segment: readonly [number, number][], inner: (degrees: number) => number): number[] => {
  const positions: number[] = []
  const from = segment[0][0]
  const to = segment[segment.length - 1][0]
  const samples = Math.max(16, Math.round((to - from) / 1.5))
  for (let n = 0; n <= samples; ++n) {
    const degrees = from + ((to - from) * n) / samples
    const angle = THREE.MathUtils.degToRad(degrees)
    const outer = interpolate(segment, degrees) + PLATE_OUTSET
    const innerRadius = inner(degrees)
    for (const [radius, y] of [
      [innerRadius, 0.002],
      [innerRadius, PLATE_HEIGHT],
      [outer, PLATE_HEIGHT],
      [outer, 0.002],
    ]) {
      positions.push(Math.sin(angle) * radius, y, Math.cos(angle) * radius)
    }
  }
  return positions
}

const plateIndices = (rings: number): number[] => {
  const indices: number[] = []
  for (let n = 0; n < rings - 1; ++n) {
    const a = n * 4
    const b = a + 4
    for (const [p, q] of [
      [0, 1],
      [1, 2],
      [2, 3],
    ]) {
      indices.push(a + p, b + p, a + q, a + q, b + p, b + q)
    }
  }
  const last = (rings - 1) * 4
  indices.push(0, 1, 2, 0, 2, 3, last, last + 2, last + 1, last, last + 3, last + 2)
  return indices
}

const railingPlate = (): THREE.Mesh => {
  const base: number[] = []
  const targets: number[][] = PLATE_TARGETS.map(() => [])
  const indices: number[] = []
  for (const [index, segment] of RAILING_SEGMENTS.entries()) {
    const offset = base.length / 3
    const variants = PLATE_TARGETS.map(view => plateRing(segment, degrees => plateInnerRadius(view, index, degrees)))
    const neutral = variants[0].map((value, n) => (value + variants[1][n]) / 2)
    base.push(...neutral)
    for (const [n, variant] of variants.entries()) {
      targets[n].push(...variant)
    }
    indices.push(...plateIndices(neutral.length / 12).map(value => value + offset))
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(base, 3))
  geometry.setIndex(indices)
  geometry.morphAttributes.position = targets.map(target => new THREE.Float32BufferAttribute(target, 3))
  geometry.morphTargetsRelative = false
  geometry.computeVertexNormals()
  return mesh(geometry, plastic(RED, { roughness: 0.35, side: THREE.DoubleSide }), {}, PLATE_NAME)
}

export const setPlateView = (root: THREE.Object3D, view: RingView): void => {
  const plate = root.getObjectByName(PLATE_NAME)
  if (plate instanceof THREE.Mesh && plate.morphTargetInfluences != null) {
    plate.morphTargetInfluences.fill(0)
    plate.morphTargetInfluences[PLATE_TARGETS.indexOf(view)] = 1
  }
}

const polarPath = (points: readonly [number, number][]): THREE.Vector2[] =>
  smoothPath(
    points.map(([degrees, radius]): [number, number] => {
      const angle = THREE.MathUtils.degToRad(degrees)
      return [Math.sin(angle) * radius, Math.cos(angle) * radius]
    }),
    Math.max(24, points.length * 14),
  )

const facing = (position: THREE.Vector3, towards: THREE.Vector3[]): number => {
  const direction = new THREE.Vector3()
  for (const target of towards) {
    direction.add(target.clone().sub(position).setY(0).normalize())
  }
  return Math.atan2(-direction.x, -direction.z)
}

const railings = (arrowView: RingView, controls: Map<string, Map<string, THREE.Object3D>>): THREE.Group => {
  const result = group('vestibule railing')
  for (const segment of RAILING_SEGMENTS) {
    result.add(railing(polarPath(segment), 0, { height: RAIL_HEIGHT, spacing: 0.34, postEvery: 2, topWidth: 0.2 }))
  }
  result.add(railingPlate())
  const place = (direction: 'left' | 'right', position: THREE.Vector3, viewers: RingView[]): THREE.Object3D => {
    const post = signPost(direction, { radius: 0.2, pole: 0.54 })
    post.root.position.set(position.x, RAIL_HEIGHT, position.z)
    post.root.rotation.y = facing(
      position,
      viewers.map(view => CAMERAS[view]),
    )
    result.add(post.root)
    return post.sign
  }
  const shared = place(arrowView === 'elevbott' ? 'left' : 'right', SHARED_SIGN, ['elevbott', 'infodoor'])
  const elevatorSign = place('right', ELEVATOR_SIGN, ['elevbott'])
  const doorSign = place('left', DOOR_SIGN, ['infodoor'])
  controls.set(
    'elevbott',
    new Map([
      ['LeftArrow_Ctl', shared],
      ['RightArrow_Ctl', elevatorSign],
    ]),
  )
  controls.set(
    'infodoor',
    new Map([
      ['LeftArrow_Ctl', doorSign],
      ['RightArrow_Ctl', shared],
    ]),
  )
  return result
}

const lights = (view: RingView): THREE.Group => {
  const result = group('ring lights')
  result.add(new THREE.HemisphereLight('#dbe9ff', '#3a3f4a', 0.6))
  const local = (angleDegrees: number, distance: number, y: number): THREE.Vector3 => {
    const angle = THREE.MathUtils.degToRad(angleDegrees) + VIEWS[view].angle
    return new THREE.Vector3(Math.sin(angle) * distance, y, Math.cos(angle) * distance)
  }
  for (const side of [1, -1]) {
    result.add(spot('#eaf2ff', 14, local(side * 37, 3.0, HEIGHT - 0.3), local(side * 30, 2.2, 0), { angle: 60, penumbra: 1, shadow: false }))
  }
  result.add(spot('#fff0cc', 900, local(-140, 6.2, 2.05), local(32, 2.6, 0.5), { angle: 20, penumbra: 0.3, shadow: true, map: windowGobo(2, 2, 0.12), mapSize: 2048 }))
  result.add(spot('#f4f8ff', 40, local(180, 2.5, HEIGHT - 0.2), local(0, 3.4, 0.6), { angle: 38, penumbra: 1, shadow: false }))
  return result
}

export const RING_FLOOR = FLOOR

export const ringViewPlacement = (view: RingView): { x: number; z: number; angle: number } => VIEWS[view]

export interface RingVestibule {
  vestibule: THREE.Group
  elevatorControls: Map<string, THREE.Object3D>
  doorControls: Map<string, THREE.Object3D>
}

export const buildRingVestibule = (arrowView: RingView): RingVestibule => {
  const vestibule = group('round vestibule')
  shell(vestibule)
  vestibule.add(floorEmblem(1.38, Math.PI))
  const elevatorControls = new Map<string, THREE.Object3D>()
  const doorControls = new Map<string, THREE.Object3D>()
  vestibule.add(elevatorSector(elevatorControls))
  vestibule.add(doorSector(doorControls))
  const arrows = new Map<string, Map<string, THREE.Object3D>>()
  vestibule.add(railings(arrowView, arrows))
  for (const [name, object] of arrows.get('elevbott') ?? []) {
    elevatorControls.set(name, object)
  }
  for (const [name, object] of arrows.get('infodoor') ?? []) {
    doorControls.set(name, object)
  }
  return { vestibule, elevatorControls, doorControls }
}

export const buildRingLights = (view: RingView): THREE.Group => lights(view)
