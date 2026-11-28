import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { canvasTexture, circle, drawInfoGlyph } from '../../kit/decals.ts'
import { cylinder, merge, ring, roundedBox, transform } from '../../kit/geometry.ts'
import { decal, glass, plastic } from '../../kit/materials.ts'
import { compensateLightScale, point } from '../../kit/room.ts'
import { buildCabin, CABIN_CENTER, CABIN_DOOR_ANGLE, CABIN_DOOR_HEIGHT, CABIN_RADIUS, CABIN_SHELL } from '../elevator/cabin.ts'
import { BLUE, floorEmblem, shadeLamp } from './parts.ts'

export type RingView = 'infodoor' | 'elevbott'

const FLOOR = -1.1
const HEIGHT = 2.28
const RADIUS = 4.15
const SECTOR_ANGLE = { elevator: Math.PI / 2, door: Math.PI } as const
export const DOOR_REST = 0.45
const DOOR_SCALE = 0.92
const SHAFT_HEIGHT = 2.2
const DOME = 0.24
const CANOPY_INNER = 2
const CANOPY_SPAN = Math.PI / 3
const CANOPY_OVERLAP = THREE.MathUtils.degToRad(14)

const VIEWS: Record<RingView, { x: number; z: number; angle: number }> = {
  elevbott: { x: 0.08, z: -13.37, angle: SECTOR_ANGLE.elevator },
  infodoor: { x: 0.07, z: -14.16, angle: SECTOR_ANGLE.door },
}

export type CeilingAt = (x: number, z: number) => number

const sectorFrame = (name: string, angle: number): THREE.Group => group(name, { ry: angle })

const windowSky = (): THREE.Texture =>
  canvasTexture(256, 256, (context, width, height) => {
    const sky = context.createLinearGradient(0, 0, 0, height)
    sky.addColorStop(0, '#2f8fd6')
    sky.addColorStop(0.7, '#7cc8ee')
    sky.addColorStop(1, '#c9ecfb')
    context.fillStyle = sky
    context.fillRect(0, 0, width, height)
    context.fillStyle = 'rgba(255,255,255,0.75)'
    for (const [x, y, radius] of [
      [0.2, 0.3, 0.07],
      [0.3, 0.27, 0.09],
      [0.4, 0.31, 0.06],
      [0.68, 0.58, 0.06],
      [0.78, 0.55, 0.08],
    ]) {
      context.beginPath()
      context.ellipse(x * width, y * height, radius * width * 1.5, radius * height * 0.6, 0, 0, Math.PI * 2)
      context.fill()
    }
  })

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
  result.add(mesh(new THREE.PlaneGeometry(width - bar, height - bar), new THREE.MeshBasicMaterial({ map: windowSky(), toneMapped: false }), { z: 0.03 }))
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

const canopy = (sectorAngle: number, ceiling: CeilingAt, from: number, to: number): THREE.Mesh => {
  const positions: number[] = []
  const indices: number[] = []
  const steps = 24
  const outer = RADIUS + 0.1
  const soffit = (radius: number): number => HEIGHT + DOME * (RADIUS - radius)
  const top = (x: number, z: number): number => {
    const ring = new THREE.Vector3(x, 0, z).applyAxisAngle(UP, sectorAngle)
    return ceiling(ring.x, ring.z) + 0.1
  }
  for (let n = 0; n <= steps; ++n) {
    const angle = from + ((to - from) * n) / steps
    const sin = Math.sin(angle)
    const cos = Math.cos(angle)
    positions.push(sin * outer, soffit(outer), cos * outer, sin * CANOPY_INNER, soffit(CANOPY_INNER), cos * CANOPY_INNER, sin * CANOPY_INNER, top(sin * CANOPY_INNER, cos * CANOPY_INNER), cos * CANOPY_INNER)
    if (n > 0) {
      const a = (n - 1) * 3
      const b = n * 3
      indices.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2)
    }
  }
  for (const edge of [0, steps]) {
    const base = positions.length / 3
    const angle = from + ((to - from) * edge) / steps
    const sin = Math.sin(angle)
    const cos = Math.cos(angle)
    positions.push(sin * outer, soffit(outer), cos * outer, sin * CANOPY_INNER, soffit(CANOPY_INNER), cos * CANOPY_INNER, sin * CANOPY_INNER, top(sin * CANOPY_INNER, cos * CANOPY_INNER), cos * CANOPY_INNER, sin * outer, top(sin * outer, cos * outer), cos * outer)
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const result = mesh(geometry, new THREE.MeshStandardMaterial({ color: '#5b84d6', roughness: 0.9, side: THREE.DoubleSide }), {}, 'canopy')
  result.castShadow = false
  result.userData.pickThrough = true
  return result
}

const EMBLEM_RADIUS = 1.38

const sectorEmblem = (view: RingView, angle: number): THREE.Mesh => {
  const emblem = floorEmblem(EMBLEM_RADIUS, Math.PI - angle)
  emblem.userData.emblemView = view
  return emblem
}

export const ELEVATOR_PORTAL = 'elevator cabin'
export const DOOR_PORTAL = 'door portal'
export const DOOR_ROTOR = 'door rotor'
export const RING_EYE = 1.66

export const CABIN_SCALE = 0.62
const SHAFT = (CABIN_RADIUS + CABIN_SHELL) * CABIN_SCALE + 0.015

const openCylinder = (radius: number, height: number, from: number, to: number): THREE.CylinderGeometry => new THREE.CylinderGeometry(radius, radius, height, Math.max(12, Math.ceil(((to - from) / Math.PI) * 36)), 1, true, from, to - from)

export const elevatorSector = (controls: Map<string, THREE.Object3D>, ceiling: CeilingAt): THREE.Group => {
  const sector = sectorFrame('elevator sector', SECTOR_ANGLE.elevator)
  const center = 3.32
  const disk = group('elevator base', { z: center })
  disk.add(mesh(cylinder(SHAFT + 0.04, 0.03, 0.01, 64), plastic('#151515'), {}))
  disk.add(mesh(cylinder(SHAFT - 0.04, 0.035, 0.008, 64), plastic('#e2b81c', { roughness: 0.35 }), {}))
  sector.add(disk)
  const opening = THREE.MathUtils.degToRad(68)
  const blue = plastic(BLUE, { roughness: 0.35, side: THREE.DoubleSide })
  sector.add(mesh(openCylinder(SHAFT, SHAFT_HEIGHT, Math.PI + opening, Math.PI * 3 - opening), blue, { y: SHAFT_HEIGHT / 2, z: center }, 'shaft'))
  const doorTop = CABIN_DOOR_HEIGHT * CABIN_SCALE + 0.05
  const jamb = CABIN_DOOR_ANGLE + 0.03
  const lining = plastic('#7a0c14', { roughness: 0.45, side: THREE.DoubleSide })
  for (const sign of [1, -1]) {
    const angle = Math.PI + sign * opening
    const pilaster = group('pilaster', { x: Math.sin(angle) * (SHAFT - 0.04), z: center + Math.cos(angle) * (SHAFT - 0.04), ry: angle })
    pilaster.add(mesh(roundedBox(0.2, SHAFT_HEIGHT, 0.2, 0.03), plastic(BLUE, { roughness: 0.35 }), { y: SHAFT_HEIGHT / 2 }))
    pilaster.add(mesh(studColumn(SHAFT_HEIGHT, 0.2, 0.07), plastic(BLUE, { roughness: 0.35 }), { x: sign * -0.1 }))
    sector.add(pilaster)
    const from = Math.PI + (sign > 0 ? jamb : -opening)
    sector.add(mesh(openCylinder(SHAFT + 0.012, doorTop, from, from + opening - jamb), lining, { y: doorTop / 2, z: center }, 'shaft lining'))
  }
  sector.add(mesh(openCylinder(SHAFT + 0.02, SHAFT_HEIGHT - doorTop, Math.PI - opening, Math.PI + opening), blue, { y: (SHAFT_HEIGHT + doorTop) / 2, z: center }, 'lintel'))
  sector.add(mesh(new THREE.CircleGeometry(0.14, 40), decal(upBadge(), { roughness: 0.3 }), { y: 1.91, z: center - SHAFT - 0.035, ry: Math.PI }, 'up badge'))
  sector.add(mesh(new THREE.TorusGeometry(SHAFT + 0.17, 0.05, 10, 96), plastic('#141414'), { y: SHAFT_HEIGHT - 0.06, z: center, rx: Math.PI / 2 }, 'shaft ring'))
  sector.add(mesh(ring(SHAFT + 0.17, SHAFT - 0.02, 0.05, 0, Math.PI * 2, 96), plastic('#8a7420', { roughness: 0.5 }), { y: SHAFT_HEIGHT - 0.1, z: center }, 'shaft flange'))

  const car = group('ElevBott_Elevator_Ctl')
  const cabin = buildCabin({ window: true })
  cabin.position.set(0, 0.05, center - CABIN_CENTER * CABIN_SCALE)
  cabin.scale.setScalar(CABIN_SCALE)
  compensateLightScale(cabin, CABIN_SCALE)
  car.add(cabin)
  controls.set('ElevBott_Elevator_Ctl', car)
  sector.add(car)

  for (const [from, to] of [
    [18, 35],
    [-35, -18],
  ]) {
    sector.add(windowPanel(from, to, 0.48, 1.86))
  }
  sector.add(ceilingLamp(SECTOR_ANGLE.elevator, 33, 3.75, ELEVATOR_LAMP, ceiling), ceilingLamp(SECTOR_ANGLE.elevator, -33, 3.75, ELEVATOR_LAMP, ceiling))
  sector.add(sectorEmblem('elevbott', SECTOR_ANGLE.elevator), canopy(SECTOR_ANGLE.elevator, ceiling, -CANOPY_SPAN, CANOPY_SPAN + CANOPY_OVERLAP))
  return sector
}

const daylightTexture = (): THREE.Texture =>
  canvasTexture(2048, 512, (context, width, height) => {
    const horizon = height * 0.5
    const sky = context.createLinearGradient(0, 0, 0, horizon)
    sky.addColorStop(0, '#3f9be0')
    sky.addColorStop(0.75, '#a9dcf7')
    sky.addColorStop(1, '#eefaff')
    context.fillStyle = sky
    context.fillRect(0, 0, width, horizon)
    const ground = context.createLinearGradient(0, horizon, 0, height)
    ground.addColorStop(0, '#8fcf7a')
    ground.addColorStop(1, '#4f9a48')
    context.fillStyle = ground
    context.fillRect(0, horizon, width, height - horizon)
    context.fillStyle = '#6fb96a'
    for (let n = 0; n < 9; ++n) {
      const x = ((n * 0.123 + 0.04) % 1) * width
      context.beginPath()
      context.ellipse(x, horizon + height * 0.01, width * (0.05 + (n % 3) * 0.02), height * (0.035 + (n % 4) * 0.012), 0, Math.PI, 0)
      context.fill()
    }
    for (let n = 0; n < 14; ++n) {
      const x = ((n * 0.0719 + 0.02) % 1) * width
      const size = height * (0.035 + (n % 3) * 0.012)
      context.fillStyle = '#6b4024'
      context.fillRect(x - size * 0.12, horizon - size * 0.2, size * 0.24, size * 0.9)
      context.fillStyle = n % 2 === 0 ? '#1c7a3c' : '#2b8f46'
      context.beginPath()
      context.arc(x, horizon - size * 0.75, size * 0.62, 0, Math.PI * 2)
      context.fill()
    }
    for (const [x, color] of [
      [0.3, '#f3f2ec'],
      [0.52, '#f7c71a'],
      [0.71, '#c4171d'],
    ] as const) {
      context.fillStyle = color
      context.fillRect(x * width, horizon - height * 0.05, width * 0.018, height * 0.06)
      context.fillStyle = '#0b4fb5'
      context.fillRect(x * width - width * 0.002, horizon - height * 0.062, width * 0.022, height * 0.014)
    }
  })

const pavementTexture = (): THREE.Texture =>
  canvasTexture(256, 256, (context, size) => {
    context.fillStyle = '#b9bcc0'
    context.fillRect(0, 0, size, size)
    context.strokeStyle = 'rgba(70,74,80,0.55)'
    context.lineWidth = size * 0.012
    for (let n = 0; n <= 4; ++n) {
      context.beginPath()
      context.moveTo((n * size) / 4, 0)
      context.lineTo((n * size) / 4, size)
      context.moveTo(0, (n * size) / 4)
      context.lineTo(size, (n * size) / 4)
      context.stroke()
    }
  })

const doorstep = (center: number, radius: number): THREE.Group => {
  const result = group('doorstep', { z: center })
  const backdrop = new THREE.CylinderGeometry(16, 16, 22, 48, 1, true, -Math.PI / 2, Math.PI)
  result.add(mesh(backdrop, new THREE.MeshBasicMaterial({ map: daylightTexture(), side: THREE.BackSide, toneMapped: false, fog: false }), { y: RING_EYE - 0.4 }, 'daylight'))
  const pavement = pavementTexture()
  pavement.wrapS = THREE.RepeatWrapping
  pavement.wrapT = THREE.RepeatWrapping
  pavement.repeat.set(6, 6)
  result.add(mesh(transform(new THREE.PlaneGeometry(34, 17), { rx: -Math.PI / 2 }), new THREE.MeshBasicMaterial({ map: pavement, color: '#f2f4f6', toneMapped: false }), { y: 0.02, z: radius * 0.72 + 8.5 }, 'pavement'))
  const glow = canvasTexture(128, 128, (context, size) => {
    const fade = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    fade.addColorStop(0, 'rgba(255,255,255,0.8)')
    fade.addColorStop(0.55, 'rgba(255,255,255,0.3)')
    fade.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = fade
    context.fillRect(0, 0, size, size)
  })
  const spill = new THREE.MeshBasicMaterial({ map: glow, transparent: true, depthWrite: false, toneMapped: false, color: '#fff3d6', opacity: 0.4 })
  result.add(mesh(transform(new THREE.PlaneGeometry(4.4, 5.6), { rx: -Math.PI / 2 }), spill, { y: 0.045, z: -radius * 0.55 }, 'daylight spill'))
  result.traverse(object => {
    object.castShadow = false
    object.receiveShadow = false
    object.userData.pickThrough = true
  })
  return result
}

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
  const body = group('door body', { z: center * (1 - DOOR_SCALE) })
  body.scale.setScalar(DOOR_SCALE)
  sector.add(body)
  const radius = 1.56
  const disk = group('door base', { z: center })
  disk.add(mesh(cylinder(1.6, 0.03, 0.01, 72), plastic('#111111'), {}))
  const halfDisk = (color: string, start: number): THREE.Mesh => mesh(transform(new THREE.CircleGeometry(1.45, 48, start, Math.PI), { rx: -Math.PI / 2 }), plastic(color, { roughness: 0.4 }), { y: 0.036 })
  disk.add(halfDisk('#e4b812', -Math.PI / 2), halfDisk('#7da82a', Math.PI / 2))
  body.add(disk)
  const opening = Math.asin(1.1 / radius)
  const housingMaterial = plastic(BLUE, { roughness: 0.35, side: THREE.DoubleSide })
  for (const from of [opening, Math.PI + opening]) {
    body.add(mesh(openCylinder(radius, HEIGHT, from, from + Math.PI - opening * 2), housingMaterial, { y: HEIGHT / 2, z: center }, 'housing'))
  }
  for (const sign of [1, -1]) {
    const angle = Math.PI + sign * opening
    const pilaster = group('pilaster', { x: Math.sin(angle) * radius, z: center + Math.cos(angle) * radius, ry: angle })
    pilaster.add(mesh(roundedBox(0.16, HEIGHT, 0.16, 0.03), plastic(BLUE, { roughness: 0.35 }), { y: HEIGHT / 2 }))
    pilaster.add(mesh(studColumn(HEIGHT - 0.4, 0.17, 0.065), plastic(BLUE, { roughness: 0.35 }), { x: sign * 0.12, z: 0.02 }))
    body.add(pilaster)
    const outerStuds = group('studs', { x: Math.sin(Math.PI + sign * 1.45) * (radius + 0.02), z: center + Math.cos(Math.PI + sign * 1.45) * (radius + 0.02), ry: Math.PI + sign * 1.45 })
    outerStuds.add(mesh(studColumn(HEIGHT - 0.4, 0.17, 0.065), plastic(BLUE, { roughness: 0.35 })))
    body.add(outerStuds)
  }
  for (const middle of [Math.PI, 0]) {
    body.add(mesh(openCylinder(radius + 0.02, 0.48, middle - opening, middle + opening), housingMaterial, { y: HEIGHT - 0.24, z: center }, 'door band'))
  }
  body.add(mesh(new THREE.TorusGeometry(radius + 0.2, 0.05, 10, 96), plastic('#141414'), { y: HEIGHT - 0.06, z: center, rx: Math.PI / 2 }, 'housing ring'))
  body.add(mesh(ring(radius + 0.2, radius - 0.02, 0.05, 0, Math.PI * 2, 96), plastic('#8a7420', { roughness: 0.5 }), { y: HEIGHT - 0.1, z: center }, 'housing flange'))
  const info = group('Info_Ctl', { y: HEIGHT - 0.26, z: center - radius - 0.04 })
  info.add(mesh(transform(cylinder(0.17, 0.04, 0.01, 40), { rx: Math.PI / 2, z: 0.02 }), plastic('#7dc0f0', { roughness: 0.3 })))
  info.add(mesh(new THREE.CircleGeometry(0.165, 40), decal(infoBadgeTexture(), { roughness: 0.3 }), { z: -0.021, ry: Math.PI }))
  controls.set('Info_Ctl', info)
  body.add(info)

  const door = group('Door_Ctl', { z: center })
  const rotor = group(DOOR_ROTOR, { ry: DOOR_REST })
  const wingHeight = HEIGHT - 0.55
  for (let n = 0; n < 4; ++n) {
    const wing = doorWing(1.12, wingHeight)
    wing.rotation.y = (n * Math.PI) / 2
    rotor.add(wing)
  }
  rotor.add(mesh(cylinder(0.06, wingHeight, 0.01, 16), plastic('#5e0810'), {}))
  door.add(rotor)
  controls.set('Door_Ctl', door)
  body.add(door)
  const frame = plastic('#5e0810', { roughness: 0.35 })
  for (const side of [-1, 1]) {
    for (const sign of [1, -1]) {
      body.add(mesh(roundedBox(0.09, wingHeight + 0.05, 0.09, 0.02), frame, { x: sign * 1.12, y: (wingHeight + 0.05) / 2, z: center + side * 1.14 }))
    }
    body.add(mesh(roundedBox(2.3, 0.1, 0.1, 0.02), frame, { y: wingHeight + 0.05, z: center + side * 1.14 }))
  }
  body.add(mesh(cylinder(radius + 0.02, 0.06, 0.01, 72), plastic('#0c2f9c', { roughness: 0.4 }), { y: wingHeight + 0.1, z: center }, 'housing ceiling'))
  body.add(doorstep(center, radius))
  body.add(group(DOOR_PORTAL, { z: center }))
  for (const [from, to] of [
    [24, 38],
    [-38, -24],
  ]) {
    sector.add(windowPanel(from, to, 0.62, 1.82))
  }
  sector.add(ceilingLamp(SECTOR_ANGLE.door, 33, 3.2, DOOR_LAMP, ceiling), ceilingLamp(SECTOR_ANGLE.door, -33, 3.2, DOOR_LAMP, ceiling))
  sector.add(sectorEmblem('infodoor', SECTOR_ANGLE.door), canopy(SECTOR_ANGLE.door, ceiling, -CANOPY_SPAN - CANOPY_OVERLAP, CANOPY_SPAN))
  return sector
}

export const SHARED_SIGN = new THREE.Vector3(2.038, 0, -1.898)
export const ELEVATOR_SIGN = new THREE.Vector3(1.977, 0, 1.868)
export const DOOR_SIGN = new THREE.Vector3(-2.124, 0, -2.147)
export const RING_RADIUS = RADIUS

const UP = new THREE.Vector3(0, 1, 0)

export const ringToView = (view: RingView): THREE.Matrix4 => new THREE.Matrix4().makeTranslation(VIEWS[view].x, FLOOR, VIEWS[view].z).multiply(new THREE.Matrix4().makeRotationY(-VIEWS[view].angle))
