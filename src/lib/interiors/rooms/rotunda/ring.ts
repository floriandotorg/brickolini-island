import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { canvasTexture, circle, drawInfoGlyph, roundedRectPath } from '../../kit/decals.ts'
import { cylinder, lathe, merge, ring, roundedBox, transform } from '../../kit/geometry.ts'
import { decal, glass, plastic, printed } from '../../kit/materials.ts'
import { point } from '../../kit/room.ts'
import { BLUE, shadeLamp } from './parts.ts'

export type RingView = 'infodoor' | 'elevbott'

const FLOOR = -1.1
const HEIGHT = 2.28
const RADIUS = 4.15
const SECTOR_ANGLE = { elevator: Math.PI / 2, door: Math.PI } as const

const VIEWS: Record<RingView, { x: number; z: number; angle: number }> = {
  elevbott: { x: 0.08, z: -13.37, angle: SECTOR_ANGLE.elevator },
  infodoor: { x: 0.07, z: -14.16, angle: SECTOR_ANGLE.door },
}

export type CeilingAt = (x: number, z: number) => number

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

const ceilingLamp = (sectorAngle: number, angleDegrees: number, distance: number, size: { top: number; bottom: number; height: number; topY: number }, ceiling: CeilingAt): THREE.Group => {
  const angle = THREE.MathUtils.degToRad(angleDegrees)
  const lamp = shadeLamp('#4f78d8', size.top, size.bottom, size.height)
  lamp.position.set(Math.sin(angle) * distance, size.topY - size.height, Math.cos(angle) * distance)
  const world = lamp.position.clone().applyAxisAngle(UP, sectorAngle)
  const stem = ceiling(world.x, world.z) - size.topY + 0.05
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

export const elevatorSector = (controls: Map<string, THREE.Object3D>, ceiling: CeilingAt): THREE.Group => {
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
  sector.add(ceilingLamp(SECTOR_ANGLE.elevator, 33, 3.75, ELEVATOR_LAMP, ceiling), ceilingLamp(SECTOR_ANGLE.elevator, -33, 3.75, ELEVATOR_LAMP, ceiling))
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

export const doorSector = (controls: Map<string, THREE.Object3D>, ceiling: CeilingAt): THREE.Group => {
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
  sector.add(ceilingLamp(SECTOR_ANGLE.door, 33, 3.2, DOOR_LAMP, ceiling), ceilingLamp(SECTOR_ANGLE.door, -33, 3.2, DOOR_LAMP, ceiling))
  return sector
}

export const SHARED_SIGN = new THREE.Vector3(2.038, 0, -1.898)
export const ELEVATOR_SIGN = new THREE.Vector3(1.977, 0, 1.868)
export const DOOR_SIGN = new THREE.Vector3(-2.124, 0, -2.147)
export const RING_RADIUS = RADIUS

const UP = new THREE.Vector3(0, 1, 0)

export const ringToView = (view: RingView): THREE.Matrix4 => new THREE.Matrix4().makeTranslation(VIEWS[view].x, FLOOR, VIEWS[view].z).multiply(new THREE.Matrix4().makeRotationY(-VIEWS[view].angle))
