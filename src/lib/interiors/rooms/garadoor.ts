import * as THREE from 'three'
import { group, mesh } from '../kit/bricks.ts'
import { arrowSign, canvasTexture } from '../kit/decals.ts'
import { box, cylinder, lathe, merge, planarUv, roundedBox, transform } from '../kit/geometry.ts'
import { glass, paint, plastic, printed, rubber } from '../kit/materials.ts'
import { spot } from '../kit/room.ts'
import { tagControl, tagPressed } from '../tags.ts'
import { deskChair, knobbyTire, lyingTires, mug } from './garage/props.ts'
import { emblemTexture } from './garage/textures.ts'
import type { Rect } from './garage/wall.ts'

const FLOOR = 0.12
const LIFT = 0.45
const FIT_CAMERA = new THREE.Vector3(-31.6944, 1.25, -2.814)
const FIT_YAW = -2.87842
const FIT_PITCH = 0.02421
const FIT_ROLL = 0.02856
const FIT_FOV = 31.2
const SCALE = 0.7
const SITE_ORIGIN = new THREE.Vector3(-24.517, FLOOR, 14.251)
const WALL_ANGLE = 0.56333
const CEILING = 7.38
const CORNER = 10.1
const LEFT_END = -14
const BACK = 21
const FRAME_BLUE = '#123c9c'
const PLASTER = '#dccfb6'
const LEFT_WINDOW: Rect = { left: -13.2, right: -2.0, bottom: 1.16, top: 5.14 }
const DOOR: Rect = { left: 0, right: 2.7, bottom: 0, top: 4.35 }
const RIGHT_WINDOW: Rect = { left: 4.66, right: 6.9, bottom: 0.5, top: 4.98 }
const SITE_CAMERA = new THREE.Vector3(-10.6, 1.13, 15.18)

const viewDirection = (): THREE.Vector3 => new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(FIT_PITCH, FIT_YAW, 0, 'YXZ'))

const siteMatrix = (): THREE.Matrix4 => {
  const normal = new THREE.Vector3(Math.cos(WALL_ANGLE), 0, Math.sin(WALL_ANGLE))
  const tangent = new THREE.Vector3(-normal.z, 0, normal.x)
  return new THREE.Matrix4().makeBasis(tangent, new THREE.Vector3(0, 1, 0), normal.negate()).setPosition(SITE_ORIGIN)
}

const worldMatrix = (): THREE.Matrix4 => {
  const pivot = new THREE.Vector3(FIT_CAMERA.x, FLOOR, FIT_CAMERA.z)
  const unroll = new THREE.Matrix4()
    .makeTranslation(FIT_CAMERA.x, FIT_CAMERA.y, FIT_CAMERA.z)
    .multiply(new THREE.Matrix4().makeRotationAxis(viewDirection(), -FIT_ROLL))
    .multiply(new THREE.Matrix4().makeTranslation(-FIT_CAMERA.x, -FIT_CAMERA.y, -FIT_CAMERA.z))
  const scale = new THREE.Matrix4()
    .makeTranslation(pivot.x, pivot.y, pivot.z)
    .multiply(new THREE.Matrix4().makeScale(SCALE, SCALE, SCALE))
    .multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z))
  return new THREE.Matrix4().makeTranslation(0, LIFT, 0).multiply(scale).multiply(unroll).multiply(siteMatrix())
}

const roomCamera = (): { position: [number, number, number]; target: [number, number, number]; fov: number } => {
  const position = new THREE.Vector3(FIT_CAMERA.x, FLOOR + LIFT + (FIT_CAMERA.y - FLOOR) * SCALE, FIT_CAMERA.z)
  const target = position.clone().add(viewDirection().multiplyScalar(20))
  return { position: [position.x, position.y, position.z], target: [target.x, target.y, target.z], fov: FIT_FOV }
}

const footprint = (): [number, number][] => {
  const matrix = worldMatrix()
  return [
    [LEFT_END - 0.6, -0.8],
    [CORNER + 0.8, -0.8],
    [CORNER + 0.8, BACK + 6],
    [LEFT_END - 0.6, BACK + 6],
  ].map(([x, z]) => {
    const point = new THREE.Vector3(x, 0, z).applyMatrix4(matrix)
    return [point.x, point.z]
  })
}

const headingToCamera = (x: number, z: number): number => Math.atan2(SITE_CAMERA.x - x, SITE_CAMERA.z - z)

const BRICK_TILE = { width: 2.56, height: 0.768 }

const brickLines = (): THREE.Texture =>
  canvasTexture(
    1024,
    308,
    (context, width, height) => {
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, width, height)
      let state = 41
      for (let n = 0; n < 16000; ++n) {
        state = (state * 16807) % 2147483647
        const x = state % width
        state = (state * 16807) % 2147483647
        const y = state % height
        context.fillStyle = n % 2 === 0 ? 'rgba(120,100,70,0.07)' : 'rgba(255,255,255,0.12)'
        context.fillRect(x, y, 2, 2)
      }
      const row = height / 2
      const line = (x0: number, y0: number, x1: number, y1: number): void => {
        context.strokeStyle = 'rgba(110,92,64,0.32)'
        context.lineWidth = 3
        context.beginPath()
        context.moveTo(x0, y0)
        context.lineTo(x1, y1)
        context.stroke()
        context.strokeStyle = 'rgba(255,255,255,0.35)'
        context.lineWidth = 2
        context.beginPath()
        context.moveTo(x0 + 2, y0 + 3)
        context.lineTo(x1 + 2, y1 + 3)
        context.stroke()
      }
      line(0, 1, width, 1)
      line(0, row, width, row)
      for (const x of [1, width / 2]) {
        line(x, 0, x, row)
      }
      for (const x of [width / 4, (width * 3) / 4]) {
        line(x, row, x, height)
      }
    },
    { repeat: true },
  )

const plasterWall = (left: number, right: number, holes: Rect[]): THREE.Group => {
  const outline = new THREE.Shape()
  outline.moveTo(left, 0)
  outline.lineTo(right, 0)
  outline.lineTo(right, CEILING)
  outline.lineTo(left, CEILING)
  outline.closePath()
  for (const hole of holes) {
    const path = new THREE.Path()
    path.moveTo(hole.left, hole.bottom)
    path.lineTo(hole.left, hole.top)
    path.lineTo(hole.right, hole.top)
    path.lineTo(hole.right, hole.bottom)
    path.closePath()
    outline.holes.push(path)
  }
  const geometry = planarUv(new THREE.ExtrudeGeometry(outline, { depth: 0.42, bevelEnabled: false }), 'x', 'y', 1 / BRICK_TILE.width, 1 / BRICK_TILE.height, 0.12, 0)
  const material = new THREE.MeshStandardMaterial({ color: PLASTER, map: brickLines(), roughness: 0.85 })
  return group('plaster wall', {}, [mesh(geometry, material, { z: -0.42 }, 'wall body')])
}

const windowFrame = (rect: Rect, mullionsY: number[], mullionsX: number[], depth = 0.2, t = 0.18): THREE.Group => {
  const result = group('window frame')
  const blue = plastic(FRAME_BLUE, { roughness: 0.35 })
  const width = rect.right - rect.left
  const height = rect.top - rect.bottom
  const cx = (rect.left + rect.right) / 2
  const cy = (rect.top + rect.bottom) / 2
  const z = -0.06
  const parts: THREE.BufferGeometry[] = [
    transform(roundedBox(width + t, t, depth, 0.02), { x: cx, y: rect.top, z }),
    transform(roundedBox(width + t, t, depth, 0.02), { x: cx, y: rect.bottom, z }),
    transform(roundedBox(t, height + t, depth, 0.02), { x: rect.left, y: cy, z }),
    transform(roundedBox(t, height + t, depth, 0.02), { x: rect.right, y: cy, z }),
  ]
  for (const y of mullionsY) {
    parts.push(transform(roundedBox(width, 0.13, depth * 0.8, 0.015), { x: cx, y, z }))
  }
  for (const x of mullionsX) {
    parts.push(transform(roundedBox(0.13, height, depth * 0.8, 0.015), { x, y: cy, z }))
  }
  result.add(mesh(merge(parts), blue))
  for (const reveal of [rect.left, rect.right]) {
    result.add(mesh(box(0.02, height, 0.42), paint('#c4b89f', 0.8), { x: reveal + (reveal === rect.left ? -0.07 : 0.07), y: cy, z: -0.21 }))
  }
  result.add(mesh(box(width, 0.02, 0.42), paint('#c4b89f', 0.8), { x: cx, y: rect.top + 0.07, z: -0.21 }))
  const pane = mesh(new THREE.PlaneGeometry(width, height), glass('#e4f0f6', 0.08, 0.02), { x: cx, y: cy, z: -0.08 }, 'glass')
  pane.castShadow = false
  pane.userData.pickThrough = true
  result.add(pane)
  return result
}

const entranceWall = (site: THREE.Group): void => {
  site.add(plasterWall(LEFT_END, CORNER + 0.5, [LEFT_WINDOW, DOOR, RIGHT_WINDOW]))
  site.add(windowFrame(LEFT_WINDOW, [3.54, 1.96], [-6.6, -8.9, -11.1]))
  site.add(windowFrame(RIGHT_WINDOW, [3.53, 1.98], [], 0.2, 0.16))
  const door = group('door')
  door.add(windowFrame(DOOR, [], [], 0.3, 0.22))
  const blue = plastic(FRAME_BLUE, { roughness: 0.35 })
  door.add(mesh(roundedBox(0.18, 0.5, 0.2, 0.04), blue, { x: DOOR.right - 0.35, y: 2.2, z: 0.02 }, 'handle'))
  const hit = new THREE.Mesh(new THREE.PlaneGeometry(DOOR.right - DOOR.left, DOOR.top - DOOR.bottom), new THREE.MeshBasicMaterial({ visible: false }))
  hit.position.set((DOOR.left + DOOR.right) / 2, (DOOR.top + DOOR.bottom) / 2, -0.05)
  door.add(hit)
  site.add(tagControl(door, 'GaraDoor_Door_Ctl', undefined, {}))
  const sign = group('wall emblem', { x: 1.62, y: 5.8, z: 0.05, ry: -0.45 })
  sign.add(mesh(transform(cylinder(0.9, 0.2, 0.04, 64), { rx: Math.PI / 2 }), plastic('#e6dccb', { roughness: 0.4 })))
  sign.add(mesh(new THREE.CircleGeometry(0.84, 64), printed(emblemTexture(), { roughness: 0.3 }), { z: 0.205 }))
  site.add(sign)
  site.add(mesh(roundedBox(CORNER - LEFT_END, 0.3, 0.3, 0.03), paint('#bfa682', 0.8), { x: (CORNER + LEFT_END) / 2, y: 0.08, z: 0.08 }, 'skirting'))
  site.add(desk())
}

const terminal = (): THREE.Group => {
  const result = group('terminal')
  result.add(mesh(roundedBox(0.62, 0.42, 0.42, 0.04), plastic('#e5dfcf', { roughness: 0.4 }), { y: 0.21 }))
  const screen = canvasTexture(256, 160, (context, width, height) => {
    context.fillStyle = '#2f8a3a'
    context.fillRect(0, 0, width, height)
    context.fillStyle = '#c9f2b8'
    for (let n = 0; n < 5; ++n) {
      context.fillRect(width * 0.1, height * (0.14 + n * 0.16), width * (0.5 + ((n * 37) % 30) / 100), height * 0.06)
    }
  })
  result.add(mesh(new THREE.PlaneGeometry(0.4, 0.27), printed(screen, { emissive: 0.6, roughness: 0.2 }), { x: -0.06, y: 0.22, z: 0.211 }))
  for (const [n, color] of ['#d01a1a', '#2050c8', '#151515'].entries()) {
    result.add(mesh(transform(cylinder(0.025, 0.02, 0.005, 16), { rx: Math.PI / 2 }), plastic(color), { x: 0.22, y: 0.32 - n * 0.08, z: 0.21 }))
  }
  return result
}

const desk = (): THREE.Group => {
  const result = group('desk')
  const top = 1.1
  const left = -6.6
  const right = -1.6
  const front = 2.5
  const back = 0.35
  const depth = front - back
  const gray = plastic('#cdbfa6', { roughness: 0.5 })
  result.add(mesh(roundedBox(right - left, 0.08, depth, 0.02), plastic('#ece8de', { roughness: 0.35 }), { x: (left + right) / 2, y: top - 0.04, z: (front + back) / 2 }))
  result.add(mesh(roundedBox(1.5, top - 0.08, depth - 0.3, 0.02), gray, { x: right - 1.05, y: (top - 0.08) / 2, z: (front + back) / 2 - 0.1 }))
  for (const x of [left + 0.1, right - 0.12]) {
    result.add(mesh(roundedBox(0.1, top - 0.08, 0.1, 0.01), gray, { x, y: (top - 0.08) / 2, z: front - 0.15 }))
  }
  const cup = mug()
  cup.position.set(-4.6, top, 1.9)
  cup.rotation.y = Math.PI * 0.75
  result.add(cup)
  const screen = terminal()
  screen.scale.setScalar(1.25)
  screen.position.set(-2.9, top, 1.6)
  screen.rotation.y = headingToCamera(-2.9, 1.6) * 0.4
  result.add(screen)
  const chair = deskChair()
  chair.scale.setScalar(1.3)
  chair.position.set(-6.3, 0, 3.4)
  chair.rotation.y = 0.4
  result.add(chair)
  return result
}

const sideWall = (site: THREE.Group): void => {
  const wall = group('side wall', { x: CORNER, ry: -Math.PI / 2 })
  wall.add(plasterWall(-0.5, BACK, []))
  wall.add(mesh(roundedBox(BACK, 0.3, 0.3, 0.03), paint('#bfa682', 0.8), { x: BACK / 2, y: 0.08, z: 0.08 }, 'skirting'))
  const steel = plastic('#3a3c40', { roughness: 0.4 })
  for (const [x, y, radius] of [
    [2.6, 4.05, 0.55],
    [4.9, 3.15, 0.42],
    [6.2, 4.0, 0.5],
  ]) {
    const tire = knobbyTire(radius, radius * 0.7, { hub: false })
    tire.position.set(x, y, 0.4)
    tire.rotation.y = 0.35
    wall.add(tire)
    wall.add(mesh(transform(cylinder(0.04, 0.4, 0.005, 12), { rx: Math.PI / 2 }), steel, { x, y: y + radius * 0.45, z: 0 }))
  }
  site.add(wall)
  const left = group('left wall', { x: LEFT_END, z: BACK, ry: Math.PI / 2 })
  left.add(plasterWall(-0.5, BACK + 0.5, []))
  site.add(left)
  const back = group('back wall', { x: CORNER, z: BACK, ry: Math.PI })
  back.add(plasterWall(-0.5, CORNER - LEFT_END + 0.5, []))
  site.add(back)
}

const ceiling = (site: THREE.Group): void => {
  const width = CORNER - LEFT_END + 2
  site.add(mesh(new THREE.PlaneGeometry(width, BACK + 2).rotateX(Math.PI / 2), paint('#2a3150', 0.85), { x: (CORNER + LEFT_END) / 2, y: CEILING, z: BACK / 2 }, 'ceiling'))
  const fanHeight = 5.6
  const fan = group('ceiling fan', { x: 3.1, y: fanHeight, z: 2.91 })
  fan.add(mesh(cylinder(0.08, CEILING - fanHeight, 0.01, 16), plastic('#1840c8'), { y: 0.2 }))
  fan.add(
    mesh(
      lathe(
        [
          [0, 0.02],
          [0.34, 0.02],
          [0.36, 0.1],
          [0.2, 0.2],
          [0.2, 0.42],
          [0, 0.44],
        ],
        32,
      ),
      plastic('#ecebe6', { roughness: 0.35 }),
    ),
  )
  const black = plastic('#121214', { roughness: 0.45 })
  for (let n = 0; n < 2; ++n) {
    fan.add(mesh(roundedBox(4.3, 0.07, 0.42, 0.02), black, { ry: (n * Math.PI) / 2, y: -0.04 }))
  }
  site.add(fan)
}

const floor = (site: THREE.Group): void => {
  const width = CORNER - LEFT_END + 2
  site.add(mesh(new THREE.PlaneGeometry(width, BACK + 12).rotateX(-Math.PI / 2), paint('#66625e', 0.7), { x: (CORNER + LEFT_END) / 2, y: 0, z: (BACK + 10) / 2 }, 'floor'))
  site.add(mesh(new THREE.CircleGeometry(1.5, 96), printed(emblemTexture(), { roughness: 0.45, clearcoat: 0, transparent: true }), { x: -6.68, y: 0.006, z: 13.32, rx: -Math.PI / 2, rz: 2.68, sx: -1 }, 'emblem'))
}

const CREAM = '#e4dac6'
const SLATE = '#5b6e7f'

const balustrade = (points: THREE.Vector3[], height: number): THREE.Group => {
  const result = group('balustrade')
  const cream = plastic(CREAM, { roughness: 0.4 })
  const curve = new THREE.CatmullRomCurve3(points)
  const segments = Math.max(2, Math.round(curve.getLength() / 0.12))
  const boards: THREE.BufferGeometry[] = []
  for (let n = 0; n < segments; ++n) {
    const a = curve.getPointAt(n / segments)
    const b = curve.getPointAt((n + 1) / segments)
    const length = a.distanceTo(b) + 0.02
    const heading = Math.atan2(b.x - a.x, b.z - a.z)
    const middle = a.clone().add(b).multiplyScalar(0.5)
    boards.push(transform(box(0.26, 0.07, length), { x: middle.x, y: middle.y + height - 0.035, z: middle.z, ry: heading }))
    boards.push(transform(box(0.3, 0.06, length), { x: middle.x, y: middle.y + 0.03, z: middle.z, ry: heading }))
  }
  const count = Math.max(2, Math.round(curve.getLength() / 0.3))
  for (let n = 0; n <= count; ++n) {
    const p = curve.getPointAt(n / count)
    boards.push(transform(cylinder(0.045, height - 0.13, 0.008, 16), { x: p.x, y: p.y + 0.065, z: p.z }))
    boards.push(transform(roundedBox(0.12, 0.05, 0.12, 0.01), { x: p.x, y: p.y + 0.085, z: p.z }))
    boards.push(transform(roundedBox(0.12, 0.05, 0.12, 0.01), { x: p.x, y: p.y + height - 0.095, z: p.z }))
  }
  result.add(mesh(merge(boards), cream))
  return result
}

const signPost = (name: string, direction: 'left' | 'right', at: THREE.Vector3, heading: number, radius: number, height: number, column: number): THREE.Group => {
  const result = group(name, { x: at.x, y: at.y, z: at.z, ry: heading })
  const slate = plastic(SLATE, { roughness: 0.45 })
  const white = plastic('#efebe1', { roughness: 0.3 })
  if (column > 0) {
    result.add(mesh(cylinder(radius * 0.3, column, 0.01, 24), white, { y: -column }))
  }
  result.add(mesh(cylinder(radius * 0.78, radius * 0.95, 0.02, 32), slate))
  result.add(mesh(cylinder(radius * 0.62, radius * 0.25, 0.015, 32), slate, { y: radius * 0.95 }))
  result.add(mesh(cylinder(radius * 0.26, height, 0.01, 24), white, { y: radius * 1.1 }))
  const disc = group('disc', { y: radius * 1.1 + height + radius * 0.9 })
  disc.add(mesh(transform(cylinder(radius, 0.07, 0.02, 48), { rx: Math.PI / 2 }), plastic('#f4efe2', { roughness: 0.3 }), { z: -0.035 }))
  const face = (arrow: string): THREE.Mesh => mesh(new THREE.CircleGeometry(radius * 0.95, 48), printed(arrowSign(direction, 512, { arrow, ring: '#ebe3d3', background: '#faf6ec' }), { roughness: 0.3 }), { z: 0.037 })
  disc.add(tagPressed(face('#e0464a'), false))
  disc.add(tagPressed(face('#78a832'), true))
  result.add(disc)
  return tagControl(result, `GaraDoor_${direction === 'left' ? 'Left' : 'Right'}Arrow_Ctl`, undefined, { offset: [0, -0.02, 0] })
}

const RAIL_HEIGHT = 0.65

const foreground = (site: THREE.Group): void => {
  site.add(balustrade([new THREE.Vector3(-7.75, 0, 10.1), new THREE.Vector3(-8.1, 0, 10.34), new THREE.Vector3(-8.9, 0, 10.8), new THREE.Vector3(-9.8, 0, 11.2)], RAIL_HEIGHT))
  site.add(balustrade([new THREE.Vector3(-3.71, 0, 10.36), new THREE.Vector3(-1.0, 0, 12.0), new THREE.Vector3(2.0, 0, 13.85)], RAIL_HEIGHT))
  site.add(signPost('left arrow', 'left', new THREE.Vector3(-8.1, RAIL_HEIGHT, 10.34), headingToCamera(-8.1, 10.34), 0.155, 0.48, RAIL_HEIGHT))
  site.add(signPost('right arrow', 'right', new THREE.Vector3(-3.49, RAIL_HEIGHT, 10.5), headingToCamera(-3.49, 10.5), 0.166, 0.41, 0))
}

const airPump = (): THREE.Group => {
  const result = group('air pump')
  const red = plastic('#c3121a', { roughness: 0.3 })
  const body = plastic('#d6cfbf', { roughness: 0.4 })
  result.add(mesh(roundedBox(0.62, 0.34, 0.56, 0.03), red, { y: 0.17, z: 0.04 }))
  result.add(mesh(roundedBox(0.48, 0.82, 0.42, 0.04), body, { y: 0.75 }))
  result.add(mesh(roundedBox(0.44, 0.04, 0.34, 0.015), plastic('#b5ad9e', { roughness: 0.4 }), { y: 0.46, z: 0.3 }))
  result.add(mesh(roundedBox(0.08, 0.1, 0.12, 0.015), plastic('#b5ad9e', { roughness: 0.4 }), { y: 0.41, z: 0.2 }))
  result.add(mesh(cylinder(0.26, 0.07, 0.015, 40), red, { y: 1.16 }))
  result.add(mesh(cylinder(0.23, 0.56, 0.01, 48), glass('#cfe0ff', 0.32, 0.04), { y: 1.22 }))
  result.add(mesh(cylinder(0.2, 0.5, 0.01, 40), new THREE.MeshPhysicalMaterial({ color: '#7c9ee6', roughness: 0.25, transparent: true, opacity: 0.4, depthWrite: false }), { y: 1.23 }))
  result.add(mesh(cylinder(0.27, 0.09, 0.02, 40), red, { y: 1.78 }))
  const tap = group('tap', { x: 0.2, y: 0.88, z: 0.22 })
  tap.add(mesh(new THREE.SphereGeometry(0.09, 20, 12), plastic('#ece6d8'), {}))
  tap.add(mesh(transform(cylinder(0.035, 0.18, 0.008, 16), { rz: -Math.PI / 2 }), red, { x: 0.02, z: 0.05 }))
  tap.add(mesh(new THREE.SphereGeometry(0.07, 16, 10), red, { x: 0.22, z: 0.05 }))
  tap.add(mesh(roundedBox(0.04, 0.2, 0.04, 0.01), red, { x: 0.1, y: -0.12, z: 0.08 }))
  result.add(tap)
  return result
}

const toolBoardTexture = (): THREE.Texture =>
  canvasTexture(320, 420, (context, width, height) => {
    context.fillStyle = '#f5f3ec'
    context.fillRect(0, 0, width, height)
    context.strokeStyle = '#1d6e2f'
    context.fillStyle = '#1d6e2f'
    context.lineCap = 'round'
    context.lineWidth = 20
    const wrench = (x: number, y: number, flip: number): void => {
      context.beginPath()
      context.moveTo(x, y + 40)
      context.lineTo(x + flip * 18, y + 150)
      context.stroke()
      context.beginPath()
      context.arc(x, y + 22, 30, Math.PI * 0.2, Math.PI * 0.8, true)
      context.stroke()
    }
    const driver = (x: number, y: number, flip: number): void => {
      context.beginPath()
      context.moveTo(x, y)
      context.lineTo(x + flip * 12, y + 90)
      context.stroke()
      context.lineWidth = 34
      context.beginPath()
      context.moveTo(x + flip * 14, y + 100)
      context.lineTo(x + flip * 20, y + 150)
      context.stroke()
      context.lineWidth = 20
    }
    wrench(width * 0.3, height * 0.06, 1)
    driver(width * 0.7, height * 0.08, -1)
    wrench(width * 0.3, height * 0.53, 1)
    driver(width * 0.7, height * 0.55, -1)
  })

const toolCart = (): THREE.Group => {
  const result = group('tool cart')
  const white = plastic('#f1efe8', { roughness: 0.35 })
  result.add(mesh(roundedBox(0.82, 0.3, 0.6, 0.04), white, { y: 0.4 }))
  result.add(mesh(roundedBox(0.88, 0.06, 0.66, 0.02), white, { y: 0.57 }))
  result.add(mesh(transform(cylinder(0.03, 0.62, 0.006, 12), { rz: Math.PI / 2 }), white, { x: 0.31, y: 0.32, z: 0.36 }))
  for (const [x, z] of [
    [-0.3, -0.22],
    [0.3, -0.22],
    [-0.3, 0.22],
    [0.3, 0.22],
  ]) {
    result.add(mesh(transform(cylinder(0.11, 0.08, 0.01, 20), { rz: Math.PI / 2, x: -0.04 }), rubber('#151517'), { x, y: 0.11, z }))
    result.add(mesh(roundedBox(0.06, 0.18, 0.06, 0.01), white, { x, y: 0.23, z }))
  }
  const sign = group('board', { y: 0.6, z: -0.26, rx: -0.42 })
  sign.add(mesh(roundedBox(0.7, 0.92, 0.06, 0.02), white, { y: 0.46 }))
  sign.add(mesh(new THREE.PlaneGeometry(0.62, 0.84), printed(toolBoardTexture(), { roughness: 0.4 }), { y: 0.46, z: 0.032 }))
  result.add(sign)
  return result
}

const tireDisplay = (): THREE.Group => {
  const result = group('tire display')
  const big = knobbyTire(1.22, 0.75, { hub: false })
  big.position.set(6.9, 1.22, 5.45)
  big.rotation.y = headingToCamera(6.9, 5.45) + Math.PI + 0.75
  result.add(big)
  const stack = lyingTires(2, 0.5, 0.38)
  stack.position.set(0.3, 0, 7.3)
  result.add(stack)
  return result
}

const props = (site: THREE.Group): void => {
  const pump = airPump()
  pump.scale.set(1.6, 1.4, 1.6)
  pump.position.set(3.55, 0, 0.95)
  pump.rotation.y = headingToCamera(3.9, 0.95) + 0.25
  site.add(pump)
  const cart = toolCart()
  cart.scale.setScalar(1.65)
  cart.position.set(8.4, 0, 0.9)
  cart.rotation.y = headingToCamera(8.4, 0.9) - 0.35
  site.add(cart)
  site.add(tireDisplay())
}

const INDOOR_LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace('#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )', '#if 0').replace('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )', '#if 0').replace('irradiance += getLightProbeIrradiance( lightProbe, geometryNormal );', '')

const shieldFromOutdoorLight = (room: THREE.Group): void => {
  const shielded = new Set<THREE.Material>()
  room.traverse(object => {
    if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial) || shielded.has(object.material)) {
      return
    }
    const material = object.material
    shielded.add(material)
    const outdoor = (object.name === 'floor' ? 0.75 : 0.55).toFixed(2)
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <lights_fragment_begin>', INDOOR_LIGHTS)
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\niblIrradiance = vec3(luminance(iblIrradiance)) * vec3(1.02, 0.98, 0.92) * ${outdoor};\nradiance = vec3(luminance(radiance)) * vec3(1.0, 0.94, 0.84) * ${outdoor} * 0.4;`)
    }
    material.customProgramCacheKey = () => `indoor${outdoor}`
  })
  room.userData.isolateMaterials = true
}

export const buildGaraDoor = (): THREE.Group => {
  const room = group('garadoor')
  const site = group('site')
  floor(site)
  entranceWall(site)
  sideWall(site)
  ceiling(site)
  foreground(site)
  props(site)
  site.add(new THREE.HemisphereLight('#f4ecdf', '#8d7f6a', 0.4))
  site.add(spot('#fff3e0', 2.6, { x: 11.2, y: 7, z: -20 }, { x: -6.7, y: 0, z: 12 }, { angle: 22, penumbra: 0.25, decay: 0, shadow: true, mapSize: 2048, radius: 2, far: 60 }))
  site.add(spot('#fff0dc', 28, { x: CORNER - 5, y: 5.0, z: 4.5 }, { x: CORNER, y: 5.4, z: 3.2 }, { angle: 40, penumbra: 1 }))
  site.add(spot('#fff0dc', 50, { x: 1.2, y: 4.4, z: 4.2 }, { x: 0.6, y: 6.6, z: 0 }, { angle: 36, penumbra: 1 }))
  site.add(spot('#fff8ec', 30, { x: -9, y: 6.5, z: 19 }, { x: 0, y: 1.5, z: 3 }, { angle: 45, penumbra: 1 }))
  site.applyMatrix4(worldMatrix())
  room.add(site)
  shieldFromOutdoorLight(room)
  room.userData.island = true
  room.userData.hide = ['gas']
  room.userData.footprint = footprint()
  room.userData.camera = roomCamera()
  return room
}
