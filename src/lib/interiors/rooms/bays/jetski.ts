import * as THREE from 'three'
import { group, mesh, place } from '../../kit/bricks.ts'
import { canvasTexture } from '../../kit/decals.ts'
import { box, cylinder, extrude, lathe, merge, polygon, roundedBox, smoothNormals, sphere, sweep, transform, tube } from '../../kit/geometry.ts'
import { paint, plastic, printed } from '../../kit/materials.ts'
import { spot } from '../../kit/room.ts'
import { inSteps } from '../../kit/steps.ts'
import { tagControl, tagImage } from '../../tags.ts'
import { alignBayFloor, BRICK_COLORS, baseplate, facingCamera, infoSign, tileTexture, tuneEnvironment, visibleWithControl, warningTriangle } from './common.ts'

const FLOOR = -2.31
const PLATE_TOP = -2.17
const WALL = 3.35
const SILL_FRONT = 2.57
const SILL_TOP = -2.045
const RUNWAY_LEFT = 3.45
const RUNWAY_RIGHT = -0.65
const PLATE_BACK = 2.2
const BACKDROP = 9.5
const COLOR_BOOK = 'jetski.65'
const STUD_ORIGIN = [0.042, 0.178] as const
const CAMERA = [1.3762, -0.1366, -9.33] as const
const DECAL_FRAME = 'jetski.94'
const PARTS_PORTHOLE = 0.95

const leftInner = (y: number): number => 4.02 + (y - 1.34) * 0.1526
const rightInner = (y: number): number => -1.34 - (y - 1.34) * 0.161

const waterTexture = (): THREE.Texture =>
  canvasTexture(1024, 768, (context, width, height) => {
    const gradient = context.createLinearGradient(0, 0, 0, height)
    gradient.addColorStop(0, '#2fbf94')
    gradient.addColorStop(0.35, '#149e84')
    gradient.addColorStop(0.7, '#0d6f66')
    gradient.addColorStop(1, '#0a4648')
    context.fillStyle = gradient
    context.fillRect(0, 0, width, height)
    const glow = context.createRadialGradient(width * 0.5, -height * 0.05, 0, width * 0.5, -height * 0.05, height * 0.75)
    glow.addColorStop(0, 'rgba(120,240,180,0.25)')
    glow.addColorStop(1, 'rgba(160,255,200,0)')
    context.fillStyle = glow
    context.fillRect(0, 0, width, height)
    context.globalCompositeOperation = 'lighter'
    for (let n = 0; n < 9; ++n) {
      const x = width * (0.18 + n * 0.08)
      const ray = context.createLinearGradient(x, 0, x + width * 0.08, height * 0.7)
      ray.addColorStop(0, 'rgba(120,255,200,0.035)')
      ray.addColorStop(1, 'rgba(120,255,200,0)')
      context.fillStyle = ray
      context.beginPath()
      context.moveTo(x, 0)
      context.lineTo(x + width * 0.035, 0)
      context.lineTo(x + width * 0.12, height * 0.75)
      context.lineTo(x + width * 0.06, height * 0.75)
      context.closePath()
      context.fill()
    }
    context.globalCompositeOperation = 'source-over'
    let seed = 11
    const random = (): number => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    const kelp = (baseX: number, spread: number, count: number): void => {
      for (let n = 0; n < count; ++n) {
        const x = baseX + (random() - 0.5) * spread
        const top = height * (0.6 + random() * 0.22)
        context.strokeStyle = `rgba(4,${40 + Math.floor(random() * 25)},38,0.6)`
        context.lineWidth = 2 + random() * 3
        context.beginPath()
        context.moveTo(x, height)
        const sway = (random() - 0.5) * 60
        context.bezierCurveTo(x + sway, height * 0.9, x - sway, top + 60, x + sway * 0.5, top)
        context.stroke()
        for (let m = 0; m < 6; ++m) {
          const t = random()
          const y = top + (height - top) * t
          context.beginPath()
          context.ellipse(x + sway * (1 - t) * 0.5 + (random() - 0.5) * 20, y, 10 + random() * 10, 4, random() * Math.PI, 0, Math.PI * 2)
          context.fill()
        }
      }
    }
    context.fillStyle = 'rgba(5,48,40,0.55)'
    kelp(width * 0.36, width * 0.12, 22)
    kelp(width * 0.66, width * 0.12, 18)
    context.fillStyle = 'rgba(200,255,240,0.3)'
    for (let n = 0; n < 40; ++n) {
      const x = width * (0.25 + random() * 0.5)
      const y = height * random() * 0.8
      context.beginPath()
      context.arc(x, y, 1 + random() * 3, 0, Math.PI * 2)
      context.fill()
    }
  })

const windowWall = (room: THREE.Group): void => {
  const top = 7
  const bottom = SILL_TOP - 0.4
  const pieces = [
    polygon([
      [16, bottom],
      [16, top],
      [leftInner(top), top],
      [leftInner(bottom), bottom],
    ]),
    polygon([
      [rightInner(bottom), bottom],
      [rightInner(top), top],
      [-14, top],
      [-14, bottom],
    ]),
  ]
  const wallGeometry = extrude(pieces, 0.3, 0)
  const wallTexture = canvasTexture(1024, 512, (context, width, height) => {
    context.fillStyle = '#3e3f3e'
    context.fillRect(0, 0, width, height)
    for (const [x, y, r] of [
      [0.36, 0.52, 0.28],
      [0.7, 0.52, 0.28],
    ]) {
      const light = context.createRadialGradient(width * x, height * y, 0, width * x, height * y, width * r)
      light.addColorStop(0, 'rgba(150,150,150,0.5)')
      light.addColorStop(1, 'rgba(190,190,190,0)')
      context.fillStyle = light
      context.fillRect(0, 0, width, height)
    }
  })
  const uv = wallGeometry.getAttribute('uv')
  const position = wallGeometry.getAttribute('position')
  for (let n = 0; n < position.count; ++n) {
    uv.setXY(n, (16 - position.getX(n)) / 30, (position.getY(n) - bottom) / (top - bottom))
  }
  room.add(mesh(wallGeometry, new THREE.MeshStandardMaterial({ map: wallTexture, roughness: 0.8 }), { z: WALL }, 'window wall'))
  const blue = plastic('#0a35b8', { roughness: 0.3 })
  const beam = (bottom: [number, number], topPoint: [number, number]): THREE.Mesh => {
    const dx = topPoint[0] - bottom[0]
    const dy = topPoint[1] - bottom[1]
    const length = Math.hypot(dx, dy)
    const angle = Math.atan2(-dx, dy)
    const parts: THREE.BufferGeometry[] = [roundedBox(0.29, length, 0.36, 0.05)]
    for (let n = 0; n < Math.floor(length / 0.32); ++n) {
      parts.push(transform(cylinder(0.08, 0.06, 0.015, 20), { rx: -Math.PI / 2, y: -length / 2 + 0.16 + n * 0.32, z: -0.18 }))
    }
    return mesh(merge(parts), blue, { x: (bottom[0] + topPoint[0]) / 2, y: (bottom[1] + topPoint[1]) / 2, z: WALL + 0.12, rz: angle }, 'window beam')
  }
  room.add(beam([leftInner(SILL_TOP), SILL_TOP], [leftInner(top), top]))
  room.add(beam([rightInner(SILL_TOP), SILL_TOP], [rightInner(top), top]))
  room.add(mesh(box(leftInner(SILL_TOP) - rightInner(SILL_TOP) + 1.2, SILL_TOP - FLOOR, WALL + 0.6 - SILL_FRONT), plastic('#0a3fb0', { roughness: 0.35 }), { x: (leftInner(SILL_TOP) + rightInner(SILL_TOP)) / 2, y: (SILL_TOP + FLOOR) / 2, z: (SILL_FRONT + WALL + 0.6) / 2 }, 'sill'))
  room.add(mesh(roundedBox(leftInner(SILL_TOP) - rightInner(SILL_TOP) + 1.2, 0.06, WALL + 0.6 - SILL_FRONT, 0.02), plastic('#0b7a2c', { roughness: 0.3 }), { x: (leftInner(SILL_TOP) + rightInner(SILL_TOP)) / 2, y: SILL_TOP + 0.03, z: (SILL_FRONT + WALL + 0.6) / 2 }))
  room.add(mesh(new THREE.PlaneGeometry(14, 7.4), new THREE.MeshBasicMaterial({ map: waterTexture() }), { x: 1.4, y: 0.3, z: BACKDROP, ry: facingCamera }, 'underwater'))
  const surface = canvasTexture(16, 256, (context, width, height) => {
    const gradient = context.createLinearGradient(0, 0, 0, height)
    gradient.addColorStop(0, '#9af0c8')
    gradient.addColorStop(1, '#4ad49c')
    context.fillStyle = gradient
    context.fillRect(0, 0, width, height)
  })
  room.add(mesh(new THREE.PlaneGeometry(14, 8), new THREE.MeshBasicMaterial({ map: surface }), { x: 1.4, y: 7.99, z: BACKDROP, ry: facingCamera }, 'underwater top'))
  room.add(mesh(box(26, 0.4, BACKDROP - WALL), paint('#0a3a3a', 0.9), { x: 1.4, y: -4.6, z: (WALL + BACKDROP) / 2 }, 'sea floor'))
}

const floor = (room: THREE.Group): void => {
  room.add(mesh(box(RUNWAY_LEFT - RUNWAY_RIGHT + 0.4, 0.3, SILL_FRONT + 14), paint('#79797b', 0.72), { x: (RUNWAY_LEFT + RUNWAY_RIGHT) / 2, y: FLOOR - 0.15, z: SILL_FRONT - (SILL_FRONT + 14) / 2 }, 'runway'))
  const blue = plastic('#0c3cb0', { roughness: 0.35 })
  const pitch = 0.245
  for (const [x0, x1] of [
    [RUNWAY_LEFT, 16],
    [-14, RUNWAY_RIGHT],
  ]) {
    room.add(mesh(roundedBox(x1 - x0, 0.06, PLATE_BACK + 14, 0.02), blue, { x: (x0 + x1) / 2, y: FLOOR + 0.03, z: PLATE_BACK - (PLATE_BACK + 14) / 2 }))
    room.add(baseplate({ x0, x1, z0: -14, z1: PLATE_BACK }, PLATE_TOP, '#0b6a26', { pitch, thickness: 0.08, roughness: 0.4, origin: STUD_ORIGIN, studSize: 1.2, skip: (x, z) => x < RUNWAY_LEFT + 0.2 + Math.max(0, z + 3.5) * 0.14 && x > RUNWAY_RIGHT - 0.3 }))
  }
  for (const [x0, x1] of [
    [RUNWAY_LEFT, 16],
    [-14, RUNWAY_RIGHT],
  ]) {
    room.add(mesh(box(x1 - x0, 0.2, WALL - PLATE_BACK + 0.3), plastic('#0b6a26', { roughness: 0.5 }), { x: (x0 + x1) / 2, y: PLATE_TOP - 0.1, z: (PLATE_BACK + WALL + 0.3) / 2 }))
  }
}

const railing = (room: THREE.Group, x0: number, x1: number, curve: number): void => {
  const result = group('railing')
  const red = plastic('#b5121b', { roughness: 0.3 })
  const posts: THREE.BufferGeometry[] = []
  const height = 0.64
  const step = 0.32
  const count = Math.floor(Math.abs(x1 - x0) / step)
  const direction = Math.sign(x1 - x0)
  const railY = (x: number): number => PLATE_TOP + height + curve * Math.exp(-Math.abs(x - x0) * 0.8)
  for (let n = 0; n <= count; ++n) {
    const x = x0 + direction * n * step
    posts.push(transform(cylinder(0.045, railY(x) - PLATE_TOP, 0.01, 12), { x, y: PLATE_TOP, z: PLATE_BACK - 0.15 }))
  }
  result.add(mesh(merge(posts), red))
  const points: THREE.Vector3[] = []
  for (let n = 0; n <= 24; ++n) {
    const x = x0 + ((x1 - x0) * n) / 24
    points.push(new THREE.Vector3(x, railY(x) + 0.04, PLATE_BACK - 0.15))
  }
  result.add(mesh(sweep(points, 0.045, 96, 12), plastic('#d6d6da', { roughness: 0.25 })))
  const lower: THREE.Vector3[] = points.map(point => new THREE.Vector3(point.x, PLATE_TOP + 0.12, point.z))
  result.add(mesh(sweep(lower, 0.04, 48, 8), red))
  room.add(result)
}

const porthole = (center: [number, number], radius: number, glassMaterial: THREE.Material): THREE.Group => {
  const result = group('porthole', { x: center[0], y: center[1], z: WALL })
  const red = plastic('#b8141a', { roughness: 0.3 })
  result.add(mesh(transform(tube(radius, radius * 0.72, 0.16, 0.03, 64), { rx: -Math.PI / 2 }), red, { z: 0.0 }))
  const studs: THREE.BufferGeometry[] = []
  for (let n = 0; n < 18; ++n) {
    const angle = (n / 18) * Math.PI * 2
    studs.push(transform(cylinder(0.08, 0.06, 0.012, 20), { rx: -Math.PI / 2, x: Math.cos(angle) * radius * 0.86, y: Math.sin(angle) * radius * 0.86, z: -0.16 }))
  }
  result.add(mesh(merge(studs), red))
  result.add(mesh(new THREE.CircleGeometry(radius * 0.74, 64), glassMaterial, { z: -0.03, ry: facingCamera }))
  return result
}

const portholeTexture = (top: string, bottom: string): THREE.Texture =>
  canvasTexture(512, 512, (context, width, height) => {
    const gradient = context.createLinearGradient(0, 0, width, height)
    gradient.addColorStop(0, top)
    gradient.addColorStop(1, bottom)
    context.fillStyle = gradient
    context.fillRect(0, 0, width, height)
    const highlight = context.createRadialGradient(width * 0.35, height * 0.3, 0, width * 0.35, height * 0.3, width * 0.4)
    highlight.addColorStop(0, 'rgba(255,255,255,0.35)')
    highlight.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = highlight
    context.fillRect(0, 0, width, height)
  })

const paintPorthole = (room: THREE.Group): void => {
  const center: [number, number] = [-2.45, 0.72]
  const window = porthole(center, 0.9, printed(portholeTexture('#4cc4e0', '#1d8fb8'), { roughness: 0.1, clearcoat: 1, emissive: 0.25 }))
  room.add(window)
  const blobs: [string, number, number][] = [
    ['Yellow_Ctl', -2.77, 0.9],
    ['Red_Ctl', -1.96, 0.75],
    ['Blue_Ctl', -2.27, 0.28],
    ['Green_Ctl', -2.37, 1.12],
    ['Gray_Ctl', -2.75, 0.43],
    ['Black_Ctl', -2.39, 0.66],
  ]
  const blob = transform(sphere(1, 32, 16), { sx: 0.2, sy: 0.12, sz: 0.05 })
  const neutral = plastic('#7d8288', { roughness: 0.3 })
  for (const [control, x, y] of blobs) {
    const holder = group(`paint ${control}`, { x: x - center[0], y: y - center[1], z: -0.06 })
    holder.add(tagImage(mesh(blob, neutral), COLOR_BOOK, false))
    holder.add(tagImage(mesh(blob, plastic(BRICK_COLORS[control] ?? '#ffffff', { roughness: 0.15, clearcoat: 1 })), COLOR_BOOK))
    window.add(tagControl(holder, control, undefined, { offset: [0, 0, 0.03] }))
  }
}

const helm = (room: THREE.Group): void => {
  const stand = group('helm stand')
  const blue = plastic('#0d3fc4', { roughness: 0.3 })
  const yellow = plastic('#f2c200', { roughness: 0.3 })
  stand.add(mesh(roundedBox(2.4, 0.1, 2.6, 0.02), blue, { x: 3.66 + 1.2, y: PLATE_TOP + 0.05, z: -1.23 + 1.3 }))
  stand.add(mesh(roundedBox(0.52, 0.79, 0.45, 0.03), blue, { x: 3.91, y: -2.07 + 0.395, z: -1.05 + 0.225 }))
  stand.add(mesh(roundedBox(0.52, 0.04, 0.45, 0.012), yellow, { x: 3.91, y: -1.26, z: -0.825 }))
  stand.add(mesh(roundedBox(0.27, 0.41, 0.5, 0.03), blue, { x: 4.32, y: -2.07 + 0.205, z: -1.05 + 0.25 }))
  stand.add(mesh(roundedBox(0.27, 0.03, 0.5, 0.01), plastic('#e8ecf4', { roughness: 0.3 }), { x: 4.32, y: -1.655, z: -0.8 }))
  stand.add(mesh(roundedBox(0.5, 0.2, 0.6, 0.03), blue, { x: 4.7, y: -2.07 + 0.1, z: -1.05 + 0.3 }))
  stand.add(mesh(roundedBox(0.5, 0.04, 0.6, 0.012), yellow, { x: 4.7, y: -1.85, z: -0.75 }))
  stand.add(mesh(roundedBox(0.4, 0.05, 0.22, 0.015), yellow, { x: 4.08, y: -2.045, z: -1.15 }))
  room.add(stand)
  const wheel = group('helm', { x: 3.92, y: -1.26, z: -1.12, s: 0.8 })
  const wood = plastic('#7a3b1c', { roughness: 0.45, clearcoat: 0.3 })
  const parts: THREE.BufferGeometry[] = [transform(tube(0.5, 0.44, 0.07, 0.015, 64), { rx: -Math.PI / 2 }), transform(cylinder(0.1, 0.12, 0.03, 24), { rx: -Math.PI / 2, z: 0.02 })]
  for (let n = 0; n < 8; ++n) {
    const angle = (n / 8) * Math.PI * 2
    parts.push(transform(cylinder(0.02, 0.44, 0.005, 10), { rz: angle - Math.PI / 2, x: Math.cos(angle) * 0.07, y: Math.sin(angle) * 0.07, z: -0.04 }))
    parts.push(
      transform(
        lathe(
          [
            [0, 0],
            [0.022, 0],
            [0.026, 0.04],
            [0.02, 0.12],
            [0.026, 0.2],
            [0, 0.22],
          ],
          12,
        ),
        { rz: angle - Math.PI / 2, x: Math.cos(angle) * 0.5, y: Math.sin(angle) * 0.5, z: -0.04 },
      ),
    )
  }
  wheel.add(mesh(merge(parts), wood))
  wheel.add(mesh(transform(cylinder(0.05, 0.4, 0.01, 16), { rx: Math.PI / 2 }), plastic('#8a8c90'), { z: 0.05 }))
  room.add(tagControl(wheel, 'ShelfUp_Ctl', undefined, { rotation: [0, 0, 0.5] }))
}

const shellSurface = (profile: [number, number][]): THREE.BufferGeometry => {
  const geometry = lathe(profile, 128).rotateX(Math.PI / 2)
  const position = geometry.getAttribute('position')
  for (let n = 0; n < position.count; ++n) {
    const spread = (position.getY(n) + 1) / 2
    const x = position.getX(n) * (0.8 + 0.32 * spread)
    const y = spread * 1.1
    const flute = Math.cos(24 * Math.atan2(x, y + 0.2)) * spread
    const depth = position.getZ(n)
    position.setXYZ(n, x * (1 + 0.018 * flute), y * (1 + 0.016 * flute), depth - (0.005 + 0.13 * Math.abs(depth)) * flute)
  }
  return smoothNormals(geometry)
}

const shellHalf = (): THREE.Group => {
  const outside = shellSurface([
    [0.87, 0.018],
    [0.9, -0.012],
    [0.94, -0.025],
    [0.98, -0.014],
    [1, 0.02],
    [0.98, 0.065],
    [0.9, 0.11],
    [0.72, 0.155],
    [0.48, 0.19],
    [0.25, 0.205],
    [0, 0.21],
  ])
  const inside = shellSurface([
    [0, 0.1],
    [0.3, 0.095],
    [0.56, 0.08],
    [0.74, 0.055],
    [0.87, 0.018],
  ])
  return group('shell half', {}, [mesh(outside, plastic('#0d7a2e', { roughness: 0.23, clearcoat: 0.9 })), mesh(inside, plastic('#f5f2e3', { roughness: 0.28, clearcoat: 0.65 }))])
}

const pod = (room: THREE.Group, half: THREE.Group): void => {
  const result = group('pod', { x: -1.25, y: PLATE_TOP, z: -0.08 })
  const yellow = plastic('#f2c200', { roughness: 0.3 })
  const blue = plastic('#0d3cb4', { roughness: 0.3 })
  result.add(mesh(roundedBox(1.0, 0.06, 1.6, 0.02), yellow, { y: 0.03, z: -0.01 }))
  const studTops: THREE.BufferGeometry[] = []
  for (let n = 0; n < 4; ++n) {
    for (let m = 0; m < 1; ++m) {
      studTops.push(transform(cylinder(0.07, 0.05, 0.012, 20), { x: -0.36 + n * 0.24, y: 0.06, z: -0.68 + m * 0.24 }))
    }
  }
  result.add(mesh(merge(studTops), yellow))
  result.add(mesh(roundedBox(0.94, 0.72, 1.0, 0.08), blue, { y: 0.06 + 0.36, z: 0 }))
  result.add(mesh(roundedBox(0.98, 0.08, 1.04, 0.03), yellow, { y: 0.57, z: 0 }))
  const closed = group('closed shell', { y: 0.91, z: 0.32, s: 0.6 })
  closed.add(place(half.clone(), { y: 0.045, rx: -Math.PI / 2, sz: 1.4 }), place(half.clone(), { y: -0.033, rx: Math.PI / 2, rz: Math.PI }))
  result.add(tagImage(closed, DECAL_FRAME, false))
  room.add(result)
}

const paddle = (room: THREE.Group): void => {
  const result = group('paddle', { x: -0.94, y: PLATE_TOP, z: -2.97 })
  result.add(tagControl(mesh(cylinder(0.11, 0.12, 0.02, 32), plastic('#f2c200', { roughness: 0.3 }), {}), 'Platform_Ctl', undefined, {}))
  const oar = group('oar', { y: 0.1, rz: -0.05 })
  const wood = plastic('#8a4a22', { roughness: 0.5 })
  oar.add(mesh(cylinder(0.03, 0.42, 0.01, 16), wood))
  const blade = lathe(
    [
      [0, 0],
      [0.035, 0],
      [0.08, 0.12],
      [0.1, 0.48],
      [0.08, 0.58],
      [0, 0.61],
    ],
    24,
  )
  oar.add(mesh(blade, wood, { y: 0.38, sz: 0.3 }))
  result.add(tagControl(oar, 'Platform_Ctl', undefined, { rotation: [0, 0, 0.4] }))
  room.add(result)
}

const decalShell = (room: THREE.Group): void => {
  const half = shellHalf()
  pod(room, half)
  const pull = 0.66
  const panel = group('decal panel', { x: CAMERA[0] * (1 - pull), y: CAMERA[1] * (1 - pull), z: CAMERA[2] * (1 - pull), s: pull })
  room.add(panel)
  const open = group('open shell', { x: -1.96, y: -1.06, z: 2.5 })
  open.add(place(half.clone(), { rz: -0.1, sx: 0.95 }), place(half, { rz: Math.PI - 0.1, sx: 1.04 }))
  open.add(mesh(cylinder(0.066, 0.38, 0.014, 32), plastic('#0d7a2e'), { x: -0.19, z: 0.02, rz: -Math.PI / 2 }, 'shell hinge'))
  panel.add(tagImage(open, DECAL_FRAME))
  const tiles: [string, number, number, number, number, number][] = [
    ['Decals_Ctl', 100, -1.86, -0.315, 0.7, 0.37],
    ['Decals_Ctl1', 106, -1.89, -0.715, 0.7, 0.37],
    ['Decals_Ctl2', 112, -2.02, -1.4, 0.88, 0.37],
    ['Decals_Ctl3', 118, -2.06, -1.78, 0.89, 0.32],
    ['Decals_Ctl4', 124, -1.86, -0.31, 0.49, 0.4],
    ['Decals_Ctl5', 130, -1.89, -0.73, 0.49, 0.39],
    ['Decals_Ctl6', 136, -2.02, -1.4, 0.58, 0.38],
    ['Decals_Ctl7', 142, -2.06, -1.8, 0.6, 0.38],
  ]
  for (const [control, id, x, y, width, height] of tiles) {
    const tile = group(`decal ${control}`, { x, y, z: 2.45 })
    tile.add(mesh(roundedBox(width, height, 0.04, 0.02), plastic('#f2f2ee', { roughness: 0.4 })))
    tile.add(mesh(new THREE.PlaneGeometry(width * 0.92, height * 0.86), printed(tileTexture(`/org/jetski/${id}.png`, { aspect: width / height, flipY: true, pad: 0.02 }), { roughness: 0.3 }), { z: -0.022, ry: facingCamera }))
    panel.add(visibleWithControl(tagControl(tile, control, undefined, { offset: [0, 0, 0.03] }), control))
  }
}

const lifebuoy = (): THREE.Group => {
  const result = group('lifebuoy')
  const segments = 8
  for (let n = 0; n < segments; ++n) {
    const arc = new THREE.TorusGeometry(0.42, 0.12, 16, 12, (Math.PI * 2) / segments)
    arc.rotateZ((n * Math.PI * 2) / segments)
    result.add(mesh(arc, plastic(n % 2 === 0 ? '#d0141c' : '#f4f4f2', { roughness: 0.35 })))
  }
  return result
}

const wideFill = (room: THREE.Group): void => {
  const sea = printed(portholeTexture('#16b48e', '#0a6f62'), { roughness: 0.1, clearcoat: 1, emissive: 0.2 })
  room.add(porthole([8.4, 0.5], 0.95, sea))
  room.add(porthole([-5.7, 0.6], 0.95, sea))
  for (const [x, y] of [
    [6.9, -0.65],
    [-4.3, -0.55],
  ]) {
    const buoy = lifebuoy()
    buoy.position.set(x, y, WALL - 0.14)
    room.add(buoy)
  }
  const wood = plastic('#8a4a22', { roughness: 0.55 })
  for (const [x, z, ry] of [
    [9.6, 2.75, 0.2],
    [-7.0, 2.75, -0.15],
  ]) {
    const crate = group('crate', { x, y: PLATE_TOP, z, ry })
    crate.add(mesh(roundedBox(0.9, 0.8, 0.8, 0.04), wood, { y: 0.4 }))
    for (const y of [0.15, 0.65]) {
      crate.add(mesh(roundedBox(0.94, 0.08, 0.84, 0.02), plastic('#6a3818', { roughness: 0.6 }), { y }))
    }
    room.add(crate)
  }
  const rope = plastic('#d8c08a', { roughness: 0.7 })
  for (let n = 0; n < 4; ++n) {
    room.add(mesh(new THREE.TorusGeometry(0.34 - n * 0.02, 0.05, 10, 40), rope, { x: 7.9, y: PLATE_TOP + 0.05 + n * 0.09, z: 2.6, rx: Math.PI / 2 }))
  }
  const anchor = group('anchor', { x: -8.3, y: 0.3, z: WALL - 0.08 })
  const iron = plastic('#3a3c40', { roughness: 0.4 })
  anchor.add(mesh(roundedBox(0.1, 1.2, 0.08, 0.03), iron))
  anchor.add(mesh(roundedBox(0.6, 0.1, 0.08, 0.03), iron, { y: 0.4 }))
  anchor.add(mesh(new THREE.TorusGeometry(0.12, 0.04, 10, 24), iron, { y: 0.72 }))
  anchor.add(mesh(new THREE.TorusGeometry(0.5, 0.06, 10, 32, Math.PI), iron, { y: -0.1, rz: Math.PI }))
  room.add(anchor)
}

export const buildJetskiBay = async (): Promise<THREE.Group> => {
  const room = group('jetski bay')
  room.userData.hide = ['jetbld_jsfloor']
  await inSteps(room, [
    () => windowWall(room),
    () => floor(room),
    () => railing(room, 4.05, 14, 0.2),
    () => railing(room, -0.82, -14, 0.2),
    () => {
      const partsPorthole = porthole([5.19, 0.5], PARTS_PORTHOLE, printed(portholeTexture('#16b48e', '#0a6f62'), { roughness: 0.1, clearcoat: 1, emissive: 0.2 }))
      partsPorthole.add(group('vehicle preview', { z: -0.58, s: 1.05 }))
      room.add(partsPorthole)
    },
    () => paintPorthole(room),
    () => helm(room),
    () => paddle(room),
    () => decalShell(room),
    () => wideFill(room),
    () => {
      const info = infoSign(0.37, { ring: '#3c3c40' })
      info.position.set(4.55, -0.85, WALL - 0.06)
      room.add(info)
      const exit = warningTriangle(
        0.78,
        (context, cx, cy, scale) => {
          const r = 0.14 * scale
          context.save()
          context.translate(cx, cy + r * 0.2)
          context.lineWidth = r * 0.55
          context.strokeStyle = '#f4f4f2'
          context.beginPath()
          context.arc(0, 0, r, 0, Math.PI * 2)
          context.stroke()
          context.strokeStyle = '#d0141c'
          context.setLineDash([r * 0.5, r * 1.07])
          context.beginPath()
          context.arc(0, 0, r, Math.PI / 4, Math.PI * 2 + Math.PI / 4)
          context.stroke()
          context.restore()
        },
        { background: '#1d3fae', border: '#d0141c' },
      )
      exit.position.set(-3.02, -1.06, WALL - 0.05)
      room.add(tagControl(exit, 'Exit_Ctl', undefined, { offset: [0, 0, 0.03] }))
    },
  ])

  room.add(new THREE.HemisphereLight('#d6f0ff', '#3a4640', 0.3))
  room.add(spot('#fff6e8', 520, { x: 8, y: 6, z: -6 }, { x: 1.5, y: -1.8, z: 1.5 }, { angle: 60, penumbra: 0.9, shadow: true, mapSize: 2048, radius: 5 }))
  room.add(spot('#e8f0ff', 90, { x: -6, y: 5, z: -7 }, { x: -1, y: -1.5, z: 3 }, { angle: 40, penumbra: 1 }))
  room.add(spot('#7dffd2', 60, { x: 1.4, y: 3, z: 8.5 }, { x: 1.4, y: -1, z: 3 }, { angle: 50, penumbra: 1 }))
  tuneEnvironment(room, 0.2)
  alignBayFloor(room, CAMERA, FLOOR, -2.63)
  return room
}
