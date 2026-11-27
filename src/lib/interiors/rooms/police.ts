import * as THREE from 'three'
import { brickGeometry, group, mesh } from '../kit/bricks.ts'
import { canvasTexture } from '../kit/decals.ts'
import { box, cone, cylinder, extrude, lathe, merge, polygon, roundedBox, sphere, transform } from '../kit/geometry.ts'
import { chrome, decal, emissive, glass, paint, plastic, printed, rubber, translucent } from '../kit/materials.ts'
import { point, spot } from '../kit/room.ts'
import { tagControl, tagPressed } from '../tags.ts'
import { arrowPost, BLUE, corkboard, downlight, floorBadge, RED, redPlate, trashBin, YELLOW } from './police/props.ts'
import { helicopterSignTexture, infoSignTexture, policeLetteringTexture, radioDialTexture, radioGrilleTexture, sprinkleTexture, wallShieldTexture } from './police/textures.ts'

const FLOOR = -1.44
const CEILING = 2.06
const LEFT_WALL = 3.15
const BACK_WALL = 0.5
const BOOTH_FRONT = 0.2
const BOOTH_LEFT = 0.4
const BOOTH_RIGHT = -2.0
const SIDE_END = 1.25
const FAR_WALL = -0.4
const ROOM_END = 7
const ROOM_RIGHT = -10
const ROOM_FRONT = -13
const STRIPE = 0.66
const SOFFIT = 1.55
const DOOR_LEFT = 0.21
const DOOR_RIGHT = -0.87
const DOOR_TOP = 1.17
const COUNTER_TOP = -0.59
const WALL = '#9fb2e8'
const CAMERA_RIGHT = Math.atan2(-0.59, -0.8)

const wall = (): THREE.MeshStandardMaterial => paint(WALL, 0.62)

const slab = (width: number, height: number, depth: number, material: THREE.Material, x: number, y: number, z: number, name = ''): THREE.Mesh => mesh(box(width, height, depth), material, { x, y, z }, name)

const shell = (room: THREE.Group): void => {
  const height = CEILING - FLOOR
  room.add(slab(LEFT_WALL - ROOM_RIGHT + 2, 0.2, ROOM_END - ROOM_FRONT, paint('#5c6069', 0.72), (LEFT_WALL + ROOM_RIGHT) / 2, FLOOR - 0.1, (ROOM_END + ROOM_FRONT) / 2, 'floor'))
  room.add(slab(LEFT_WALL - ROOM_RIGHT + 2, 0.2, ROOM_END - ROOM_FRONT, paint('#d4d6e2', 0.85), (LEFT_WALL + ROOM_RIGHT) / 2, CEILING + 0.1, (ROOM_END + ROOM_FRONT) / 2, 'ceiling'))
  room.add(slab(0.3, height, BACK_WALL - ROOM_FRONT, wall(), LEFT_WALL + 0.15, FLOOR + height / 2, (BACK_WALL + ROOM_FRONT) / 2, 'left wall'))
  room.add(slab(LEFT_WALL - BOOTH_LEFT + 0.3, height, 0.3, wall(), (LEFT_WALL + BOOTH_LEFT) / 2, FLOOR + height / 2, BACK_WALL + 0.15, 'back wall'))
  room.add(slab(0.3, height, ROOM_END - SIDE_END, paint('#56628c', 0.65), FAR_WALL - 0.15, FLOOR + height / 2, (ROOM_END + SIDE_END) / 2, 'far wall'))
  room.add(slab(FAR_WALL - ROOM_RIGHT, height, 0.3, wall(), (FAR_WALL + ROOM_RIGHT) / 2, FLOOR + height / 2, ROOM_END + 0.15, 'end wall'))
  room.add(slab(0.3, height, ROOM_END - ROOM_FRONT, wall(), ROOM_RIGHT - 0.15, FLOOR + height / 2, (ROOM_END + ROOM_FRONT) / 2, 'right wall'))
  room.add(slab(LEFT_WALL - ROOM_RIGHT, height, 0.3, wall(), (LEFT_WALL + ROOM_RIGHT) / 2, FLOOR + height / 2, ROOM_FRONT - 0.15, 'front wall'))

  const soffit = wall()
  room.add(mesh(roundedBox(0.22, CEILING - SOFFIT, BACK_WALL - ROOM_FRONT, 0.03), soffit, { x: LEFT_WALL - 0.11, y: (CEILING + SOFFIT) / 2, z: (BACK_WALL + ROOM_FRONT) / 2 }, 'left soffit'))
  room.add(mesh(roundedBox(LEFT_WALL - BOOTH_LEFT, CEILING - SOFFIT + 0.04, 0.22, 0.03), soffit, { x: (LEFT_WALL + BOOTH_LEFT) / 2, y: (CEILING + SOFFIT - 0.04) / 2, z: BACK_WALL - 0.11 }, 'back soffit'))
  room.add(mesh(roundedBox(0.36, height, 0.36, 0.03), wall(), { x: LEFT_WALL - 0.18, y: FLOOR + height / 2, z: BACK_WALL - 0.18 }, 'corner pillar'))

  const yellow = plastic(YELLOW, { roughness: 0.35 })
  const stripes: THREE.BufferGeometry[] = [
    transform(box(0.02, 0.05, BACK_WALL - ROOM_FRONT), { x: LEFT_WALL - 0.01, y: STRIPE, z: (BACK_WALL + ROOM_FRONT) / 2 }),
    transform(box(LEFT_WALL - BOOTH_LEFT, 0.05, 0.02), { x: (LEFT_WALL + BOOTH_LEFT) / 2, y: STRIPE, z: BACK_WALL - 0.01 }),
    transform(box(0.02, 0.05, ROOM_END - SIDE_END), { x: FAR_WALL - 0.01, y: STRIPE, z: (ROOM_END + SIDE_END) / 2 }),
    transform(box(FAR_WALL - ROOM_RIGHT, 0.05, 0.02), { x: (FAR_WALL + ROOM_RIGHT) / 2, y: STRIPE, z: ROOM_END - 0.01 }),
    transform(box(0.02, 0.05, ROOM_END - ROOM_FRONT), { x: ROOM_RIGHT + 0.01, y: STRIPE, z: (ROOM_END + ROOM_FRONT) / 2 }),
  ]
  room.add(mesh(merge(stripes), yellow, {}, 'stripes'))

  const ribs: THREE.BufferGeometry[] = [transform(roundedBox(0.16, CEILING - 1.33, ROOM_END - SIDE_END, 0.03), { x: FAR_WALL - 0.08, y: (CEILING + 1.33) / 2, z: (ROOM_END + SIDE_END) / 2 })]
  for (let z = SIDE_END + 1.6; z < ROOM_END; z += 1.6) {
    ribs.push(transform(roundedBox(0.24, CEILING - 1.33, 0.1, 0.02), { x: FAR_WALL - 0.12, y: (CEILING + 1.33) / 2, z }))
  }
  room.add(mesh(merge(ribs), paint('#8697c8', 0.6), {}, 'far soffit'))
}

const booth = (room: THREE.Group): void => {
  const height = CEILING - FLOOR
  const face = wall()
  const width = BOOTH_LEFT - BOOTH_RIGHT
  const depth = 2.4
  const centerZ = BOOTH_FRONT + depth / 2
  room.add(slab(BOOTH_LEFT - DOOR_LEFT, height, 0.3, face, (BOOTH_LEFT + DOOR_LEFT) / 2, FLOOR + height / 2, BOOTH_FRONT + 0.15, 'booth left'))
  room.add(slab(DOOR_LEFT - DOOR_RIGHT, CEILING - DOOR_TOP, 0.3, face, (DOOR_LEFT + DOOR_RIGHT) / 2, (CEILING + DOOR_TOP) / 2, BOOTH_FRONT + 0.15, 'booth lintel'))
  room.add(slab(DOOR_RIGHT - BOOTH_RIGHT - 0.2, height, depth, face, (DOOR_RIGHT + BOOTH_RIGHT + 0.2) / 2, FLOOR + height / 2, centerZ, 'booth right'))
  room.add(mesh(roundedBox(0.4, height, depth, 0.16, 6), paint('#dfe5f8', 0.5), { x: BOOTH_RIGHT + 0.2, y: FLOOR + height / 2, z: centerZ }, 'booth corner'))

  const fascia = paint('#8fa4dc', 0.55)
  const fasciaHeight = CEILING - SOFFIT
  room.add(mesh(roundedBox(width + 0.1, fasciaHeight, 0.3, 0.12, 6), fascia, { x: (BOOTH_LEFT + BOOTH_RIGHT) / 2 - 0.05, y: SOFFIT + fasciaHeight / 2, z: BOOTH_FRONT - 0.03 }, 'fascia'))
  room.add(mesh(roundedBox(0.3, fasciaHeight, ROOM_END - BOOTH_FRONT, 0.12, 6), fascia, { x: BOOTH_RIGHT - 0.03, y: SOFFIT + fasciaHeight / 2, z: (ROOM_END + BOOTH_FRONT) / 2 }, 'beam'))

  room.add(mesh(box(DOOR_RIGHT - BOOTH_RIGHT - 0.1, 0.05, 0.02), plastic(YELLOW, { roughness: 0.35 }), { x: (DOOR_RIGHT + BOOTH_RIGHT) / 2 - 0.05, y: STRIPE, z: BOOTH_FRONT - 0.01 }))
  const cornerStripe = new THREE.Shape()
  cornerStripe.absarc(0, 0, 0.17, -Math.PI / 2, 0, false)
  cornerStripe.absarc(0, 0, 0.15, 0, -Math.PI / 2, true)
  const cornerGeometry = extrude(cornerStripe, 0.05, 0, 16)
  cornerGeometry.rotateX(Math.PI / 2)
  room.add(mesh(cornerGeometry, plastic(YELLOW, { roughness: 0.35 }), { x: BOOTH_RIGHT + 0.2, y: STRIPE + 0.025, z: BOOTH_FRONT + 0.16, ry: Math.PI / 2 }))
  room.add(mesh(box(0.02, 0.05, SIDE_END - BOOTH_FRONT - 0.16), plastic(YELLOW, { roughness: 0.35 }), { x: BOOTH_RIGHT - 0.01, y: STRIPE, z: (SIDE_END + BOOTH_FRONT + 0.16) / 2 }))

  room.add(door())
  room.add(infoWall())
  room.add(counter())
  room.add(sidePanel())
}

const door = (): THREE.Group => {
  const result = group('door')
  const frame = plastic('#1a1b1f', { roughness: 0.3 })
  const width = DOOR_LEFT - DOOR_RIGHT
  const height = DOOR_TOP - FLOOR
  const outer = new THREE.Shape()
  const chamfer = 0.16
  outer.moveTo(-width / 2, 0)
  outer.lineTo(width / 2, 0)
  outer.lineTo(width / 2, height - chamfer)
  outer.lineTo(width / 2 - chamfer, height)
  outer.lineTo(-width / 2 + chamfer, height)
  outer.lineTo(-width / 2, height - chamfer)
  outer.closePath()
  const inset = 0.09
  const sill = 0.16
  const inner = new THREE.Path()
  inner.moveTo(-width / 2 + inset, sill)
  inner.lineTo(-width / 2 + inset, height - chamfer - inset * 0.4)
  inner.lineTo(-width / 2 + chamfer + inset * 0.4, height - inset)
  inner.lineTo(width / 2 - chamfer - inset * 0.4, height - inset)
  inner.lineTo(width / 2 - inset, height - chamfer - inset * 0.4)
  inner.lineTo(width / 2 - inset, sill)
  inner.closePath()
  outer.holes.push(inner)
  const centerX = (DOOR_LEFT + DOOR_RIGHT) / 2
  result.add(mesh(extrude(outer, 0.08, 0.015), frame, { x: centerX, y: FLOOR, z: BOOTH_FRONT - 0.06 }, 'door frame'))
  const pane = new THREE.ShapeGeometry(
    polygon([
      [-width / 2 + inset, sill],
      [width / 2 - inset, sill],
      [width / 2 - inset, height - chamfer - inset * 0.4],
      [width / 2 - chamfer - inset * 0.4, height - inset],
      [-width / 2 + chamfer + inset * 0.4, height - inset],
      [-width / 2 + inset, height - chamfer - inset * 0.4],
    ]),
  )
  result.add(mesh(pane, glass('#5d6884', 0.3), { x: centerX, y: FLOOR, z: BOOTH_FRONT - 0.02 }, 'door glass'))
  result.add(mesh(new THREE.PlaneGeometry(width - 0.14, 0.2), printed(policeLetteringTexture(), { roughness: 0.4 }), { x: centerX + 0.01, y: -0.36, z: BOOTH_FRONT - 0.035, ry: Math.PI }, 'lettering'))

  const sign = group('helicopter sign', { x: -0.42, y: 1.36, z: BOOTH_FRONT - 0.05 })
  sign.add(mesh(roundedBox(0.66, 0.36, 0.14, 0.02), plastic('#cdd6e6', { roughness: 0.3 })))
  sign.add(mesh(new THREE.PlaneGeometry(0.6, 0.3), new THREE.MeshStandardMaterial({ map: helicopterSignTexture(), emissiveMap: helicopterSignTexture(), emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.1, roughness: 0.4 }), { z: -0.071, ry: Math.PI }))
  result.add(sign)

  result.add(workshop())
  tagControl(result, 'Door_Ctl', undefined, {})
  return result
}

const workshop = (): THREE.Group => {
  const result = group('workshop')
  const back = 2.7
  const left = 2.5
  const height = CEILING - FLOOR
  const inside = paint('#3a4459', 0.7)
  result.add(slab(left - DOOR_RIGHT, height, 0.1, inside, (left + DOOR_RIGHT) / 2, FLOOR + height / 2, back + 0.05, 'workshop back'))
  result.add(slab(0.1, height, back - BACK_WALL, inside, left + 0.05, FLOOR + height / 2, (back + BACK_WALL) / 2, 'workshop side'))
  result.add(mesh(brickGeometry(16, 14, 1, { scale: 0.5 }), plastic('#e2e4e8', { roughness: 0.4 }), { x: 0.8, y: FLOOR, z: 1.6 }, 'workshop floor'))
  const hull = extrude(
    polygon([
      [-0.46, 0.5],
      [0.46, 0.5],
      [0.22, 0.0],
      [-0.22, 0.0],
    ]),
    0.6,
    0.03,
  )
  result.add(mesh(hull, plastic('#5e2629', { roughness: 0.4 }), { x: 0.2, y: 0.06, z: 0.75, ry: 0.06 }, 'hull'))
  const cabin = group('cabin', { x: 0.16, y: 0.74, z: 1.05, rz: 0.3, rx: 0.12 })
  cabin.add(mesh(roundedBox(0.72, 0.22, 0.4, 0.05), plastic('#a7b2c6', { roughness: 0.35 })))
  for (const x of [-0.2, 0.02, 0.24]) {
    cabin.add(mesh(transform(cylinder(0.055, 0.05, 0.01, 20), { rx: Math.PI / 2 }), rubber('#1c1d21'), { x, y: -0.11, z: -0.22 }))
  }
  result.add(cabin)
  result.add(mesh(roundedBox(0.22, 0.2, 0.18, 0.02), plastic('#d9a618', { roughness: 0.4 }), { x: 0.25, y: FLOOR + 0.9, z: 0.9 }, 'tool box'))
  result.add(point('#c9d4f0', 1.5, { x: 0.3, y: 1.2, z: 1.6 }, { distance: 4 }))
  return result
}

const infoWall = (): THREE.Group => {
  const result = group('info wall')
  const white = paint('#f4f5f8', 0.45)
  const left = DOOR_RIGHT - 0.02
  const right = BOOTH_RIGHT + 0.36
  result.add(slab(left - right, DOOR_TOP - COUNTER_TOP, 0.04, white, (left + right) / 2, (DOOR_TOP + COUNTER_TOP) / 2, BOOTH_FRONT - 0.02, 'info panel'))
  result.add(mesh(roundedBox(left - right + 0.06, 0.06, 0.08, 0.015), paint('#8c9acb', 0.5), { x: (left + right) / 2, y: DOOR_TOP + 0.03, z: BOOTH_FRONT - 0.04 }))

  const lamp = group('wall lamp', { x: -1.33, y: 0.95, z: BOOTH_FRONT - 0.16 })
  lamp.add(mesh(transform(cylinder(0.1, 0.3, 0.02, 40), { rz: Math.PI / 2, x: 0.15 }), plastic('#1c1c20', { roughness: 0.3 })))
  lamp.add(mesh(transform(cylinder(0.11, 0.06, 0.02, 40), { rz: Math.PI / 2, x: 0.21 }), plastic('#7d0d10', { roughness: 0.25 })))
  lamp.add(mesh(transform(sphere(0.1, 32, 16), { sx: 0.35, x: 0.22 }), emissive('#ff3a2a', 2.2)))
  lamp.add(mesh(transform(cone(0.12, 0.085, 0.42, 0.01, 40), { rz: Math.PI / 2, x: 0 }), chrome('#c9ced6', 0.22)))
  lamp.add(mesh(transform(cylinder(0.075, 0.08, 0.01, 32), { rz: Math.PI / 2, x: -0.47 }), chrome('#b8bec8', 0.2)))
  lamp.add(mesh(roundedBox(0.08, 0.1, 0.16, 0.02), plastic('#1c1c20'), { x: -0.05, z: 0.1 }))
  result.add(lamp)

  const info = group('info sign', { x: -1.3, y: 0.31, z: BOOTH_FRONT - 0.03 })
  info.add(mesh(transform(cylinder(0.3, 0.03, 0.01, 64), { rx: Math.PI / 2, z: 0.015 }), plastic('#1d1d1f')))
  const face = (glyph: string, pressed: boolean): THREE.Mesh => tagPressed(mesh(new THREE.CircleGeometry(0.29, 64), decal(infoSignTexture(glyph), { roughness: 0.3 }), { z: -0.032, ry: Math.PI }), pressed)
  info.add(face('#a50f13', false))
  info.add(face('#24e01a', true))
  tagControl(info, 'Info_Ctl', undefined, { offset: [0, 0, 0.015] })
  result.add(info)
  return result
}

const radio = (): THREE.Group => {
  const result = group('radio')
  const width = 0.84
  const height = 0.58
  const depth = 0.42
  const body = plastic('#202124', { roughness: 0.22, clearcoat: 0.6 })
  const shell = new THREE.Shape()
  shell.moveTo(-width / 2, 0)
  shell.lineTo(width / 2, 0)
  shell.lineTo(width / 2, height - 0.2)
  shell.quadraticCurveTo(width / 2, height, width / 2 - 0.2, height)
  shell.lineTo(-width / 2 + 0.2, height)
  shell.quadraticCurveTo(-width / 2, height, -width / 2, height - 0.2)
  shell.closePath()
  result.add(mesh(extrude(shell, depth, 0.03, 24), body, { z: -depth / 2 }, 'radio body'))
  const orange = plastic('#f3871c', { roughness: 0.3 })
  result.add(mesh(roundedBox(width + 0.02, 0.17, depth + 0.02, 0.05), orange, { y: 0.085 }, 'radio base'))
  result.add(mesh(roundedBox(width * 0.66, 0.3, 0.02, 0.01), printed(radioGrilleTexture(), { roughness: 0.4 }), { y: 0.36, z: depth / 2 + 0.005 }, 'grille'))
  const knob = (x: number): THREE.Mesh => mesh(transform(cylinder(0.05, 0.04, 0.01, 32), { rx: Math.PI / 2, z: depth / 2 + 0.04 }), plastic('#1c1d20'), { x, y: 0.085 })
  result.add(knob(-0.3))
  result.add(knob(0.3))
  const dial = (on: boolean): THREE.Mesh => {
    const texture = radioDialTexture(on)
    const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.3 })
    if (on) {
      material.emissiveMap = texture
      material.emissive.set('#ffffff')
      material.emissiveIntensity = 1.6
    }
    return tagPressed(mesh(new THREE.PlaneGeometry(0.3, 0.06), material, { y: 0.085, z: depth / 2 + 0.013 }, on ? 'dial on' : 'dial off'), on)
  }
  result.add(dial(false))
  result.add(dial(true))
  result.add(mesh(roundedBox(0.32, 0.075, 0.01, 0.01), plastic('#1c1d20'), { y: 0.085, z: depth / 2 + 0.008 }))
  tagControl(result, 'Radio_Ctl', undefined, {})
  return result
}

const counter = (): THREE.Group => {
  const result = group('counter')
  const left = -1.1
  const right = -2.48
  const front = -0.86
  const back = 0.42
  result.add(mesh(roundedBox(left - right, 0.07, back - front, 0.02), plastic('#1d1e22', { roughness: 0.35 }), { x: (left + right) / 2, y: COUNTER_TOP - 0.035, z: (front + back) / 2 }, 'counter top'))
  result.add(mesh(roundedBox(left - right - 0.04, 0.08, back - front - 0.04, 0.015), plastic(YELLOW, { roughness: 0.35 }), { x: (left + right) / 2, y: COUNTER_TOP - 0.11, z: (front + back) / 2 }, 'counter edge'))
  const lower = paint('#8fa4cc', 0.4)
  result.add(slab(DOOR_RIGHT - BOOTH_RIGHT - 0.1, COUNTER_TOP - 0.15 - FLOOR, 0.04, lower, (DOOR_RIGHT + BOOTH_RIGHT) / 2 - 0.05, (COUNTER_TOP - 0.15 + FLOOR) / 2, BOOTH_FRONT - 0.03, 'lower panel'))
  const radioGroup = radio()
  radioGroup.position.set(-1.95, COUNTER_TOP, -0.1)
  radioGroup.rotation.set(0, CAMERA_RIGHT, 0, 'YXZ')
  result.add(radioGroup)
  return result
}

const sidePanel = (): THREE.Group => {
  const result = group('side panel', { x: BOOTH_RIGHT - 0.005 })
  const frame = plastic('#1a1b1f', { roughness: 0.3 })
  const front = BOOTH_FRONT + 0.2
  const back = SIDE_END - 0.04
  const top = 1.1
  const bottom = COUNTER_TOP - 0.2
  result.add(mesh(box(0.02, top - bottom, back - front), paint('#ffffff', 0.4), { x: -0.01, y: (top + bottom) / 2, z: (front + back) / 2 }))
  const bar = 0.07
  result.add(
    mesh(merge([transform(roundedBox(0.06, bar, back - front, 0.01), { y: top }), transform(roundedBox(0.06, top - bottom, bar, 0.01), { y: (top + bottom) / 2, z: -(back - front) / 2 }), transform(roundedBox(0.06, top - bottom, bar, 0.01), { y: (top + bottom) / 2, z: (back - front) / 2 })]), frame, {
      x: -0.03,
      z: (front + back) / 2,
    }),
  )
  result.add(mesh(new THREE.PlaneGeometry(0.36, 0.54), decal(wallShieldTexture(), { roughness: 0.35, emissive: 0.25 }), { x: -0.03, y: 0.44, z: front + 0.17, ry: -Math.PI / 2 }, 'shield'))
  return result
}

const donutCounter = (room: THREE.Group): void => {
  const result = group('donut counter')
  const left = LEFT_WALL
  const right = 1.57
  const front = -1.8
  const back = -0.15
  const top = -0.63
  const blue = plastic(BLUE, { roughness: 0.3 })
  result.add(mesh(roundedBox(left - right, top - FLOOR - 0.1, back - front, 0.03), blue, { x: (left + right) / 2, y: (top + FLOOR + 0.1) / 2, z: (front + back) / 2 }, 'counter body'))
  result.add(mesh(roundedBox(left - right + 0.03, 0.12, back - front + 0.03, 0.02), plastic(YELLOW, { roughness: 0.32 }), { x: (left + right) / 2, y: top - 0.2, z: (front + back) / 2 }, 'counter stripe'))
  result.add(mesh(roundedBox(left - right + 0.04, 0.05, back - front + 0.04, 0.02), blue, { x: (left + right) / 2, y: top - 0.025, z: (front + back) / 2 }, 'counter top'))
  const base = redPlate(10, 11)
  base.position.set(2.36, FLOOR, -0.98)
  result.add(base)
  result.add(coffeeMachine())
  result.add(donutBox())
  room.add(result)
}

const coffeeMachine = (): THREE.Group => {
  const result = group('coffee machine', { x: 1.98, y: -0.6, z: -0.4 })
  const gray = plastic('#aab4c8', { roughness: 0.3 })
  result.add(mesh(roundedBox(0.66, 0.08, 0.5, 0.03), gray, { y: 0.04 }, 'base'))
  result.add(mesh(roundedBox(0.2, 0.86, 0.42, 0.05), gray, { x: 0.22, y: 0.5 }, 'column'))
  const arm = new THREE.Shape()
  arm.moveTo(0.32, 0)
  arm.lineTo(0.32, 0.1)
  arm.quadraticCurveTo(0.32, 0.2, 0.2, 0.2)
  arm.lineTo(-0.3, 0.2)
  arm.quadraticCurveTo(-0.34, 0.2, -0.34, 0.15)
  arm.lineTo(-0.34, 0.03)
  arm.quadraticCurveTo(-0.34, 0, -0.3, 0)
  arm.closePath()
  result.add(mesh(extrude(arm, 0.42, 0.02), gray, { y: 0.82, z: -0.21 }, 'arm'))
  const red = plastic('#c4121b', { roughness: 0.25 })
  result.add(mesh(cylinder(0.11, 0.05, 0.01, 36), red, { x: -0.04, y: 1.02 }, 'button'))
  result.add(mesh(cylinder(0.07, 0.06, 0.01, 36), red, { x: -0.04, y: 1.06 }))
  const carafe = lathe(
    [
      [0, 0],
      [0.1, 0],
      [0.115, 0.03],
      [0.115, 0.2],
      [0.085, 0.36],
      [0.05, 0.46],
      [0.05, 0.52],
      [0, 0.52],
    ],
    40,
  )
  result.add(mesh(carafe, translucent('#c6d8ff', 0.6, 0.05), { x: -0.06, y: 0.3, z: 0 }, 'carafe'))
  const pot = lathe(
    [
      [0, 0],
      [0.12, 0],
      [0.13, 0.02],
      [0.13, 0.22],
      [0.14, 0.24],
      [0.125, 0.25],
      [0.115, 0.05],
      [0, 0.05],
    ],
    40,
  )
  result.add(mesh(pot, chrome('#9ea4ae', 0.3), { x: -0.06, y: 0.08 }, 'pot'))
  result.add(mesh(new THREE.TorusGeometry(0.065, 0.014, 12, 24, Math.PI), chrome('#9ea4ae', 0.3), { x: -0.19, y: 0.21, rz: -Math.PI / 2 }, 'handle'))
  return result
}

const donutBox = (): THREE.Group => {
  const result = group('donut box', { x: 1.98, y: -0.6, z: -1.36, ry: -Math.PI / 2 + 0.25 })
  result.add(mesh(roundedBox(0.5, 0.12, 0.4, 0.01), plastic('#5a2c28', { roughness: 0.6, clearcoat: 0 }), { y: 0.06 }, 'box'))
  const donut = new THREE.TorusGeometry(0.085, 0.05, 16, 32)
  donut.rotateX(Math.PI / 2)
  const icing = printed(sprinkleTexture(), { roughness: 0.55, clearcoat: 0.1 })
  for (const [x, z, tilt] of [
    [-0.14, -0.06, 0.3],
    [0.0, -0.02, 0.5],
    [0.14, -0.05, 0.35],
    [-0.07, 0.08, 0.2],
    [0.09, 0.09, 0.25],
  ]) {
    result.add(mesh(donut, icing, { x, y: 0.15, z, rx: -tilt }))
  }
  const flap = (color: string, pressed: boolean): THREE.Group => {
    const flaps = group(pressed ? 'flaps pressed' : 'flaps')
    const material = plastic(color, { roughness: 0.5, clearcoat: 0.05, emissive: color, emissiveIntensity: 0.12 })
    flaps.add(mesh(roundedBox(0.5, 0.012, 0.5, 0.004), material, { y: 0.32, z: -0.36, rx: 1.0 }))
    flaps.add(mesh(roundedBox(0.5, 0.012, 0.3, 0.004), material, { y: 0.1, z: 0.33, rx: 0.22 }))
    flaps.add(mesh(roundedBox(0.5, 0.012, 0.3, 0.004), material, { y: -0.04, z: 0.57, rx: 1.0 }))
    return tagPressed(flaps, pressed)
  }
  result.add(flap('#ea5f70', false))
  result.add(flap('#22e81a', true))
  tagControl(result, 'Donut_Ctl', undefined, { offset: [0, 0.02, 0] })
  return result
}

const corkboards = (room: THREE.Group): void => {
  const left = corkboard({
    width: 2.07,
    height: 1.72,
    columns: 9,
    rows: 7,
    posters: [
      [1, -0.18, 0.4],
      [2, 0.55, 0.4],
      [3, -0.5, -0.18],
      [4, 0.52, -0.22],
    ],
  })
  left.position.set(LEFT_WALL - 0.22, 0.5, -0.58)
  left.rotation.set(0, -Math.PI / 2, 0)
  room.add(left)
  const back = corkboard({
    width: 1.78,
    height: 1.48,
    columns: 8,
    rows: 6,
    posters: [
      [5, -0.45, -0.05],
      [6, 0.58, 0.28],
      [7, 0.18, -0.38],
    ],
  })
  back.position.set(1.5, 0.43, BACK_WALL - 0.22)
  back.rotation.set(0, Math.PI, 0)
  room.add(back)
}

const floorDetails = (room: THREE.Group): void => {
  const badge = floorBadge(1.56, 2.2)
  const holder = group('badge holder', { x: -1.45, y: FLOOR + 0.003, z: -2.4, ry: CAMERA_RIGHT })
  holder.add(badge)
  room.add(holder)
  const plates: [number, number, number, number, number][] = [
    [-1.6, -0.25, 2.81, 8, 3],
    [-1.05, 5.4, 0.15, 3, 6],
    [0.6, -0.05, 0.1, 4, 2],
  ]
  for (const [x, z, ry, columns, rows] of plates) {
    const plate = redPlate(columns, rows)
    plate.position.set(x, FLOOR, z)
    plate.rotation.y = ry
    room.add(plate)
  }
}

const posts = (room: THREE.Group): void => {
  const left = arrowPost({ direction: 'left', control: 'LeftArrow_Ctl' })
  left.position.set(-0.95, FLOOR, -4.35)
  left.rotation.set(0, CAMERA_RIGHT, 0, 'YXZ')
  room.add(left)
  const right = arrowPost({ direction: 'right', control: 'RightArrow_Ctl' })
  right.position.set(-3.75, FLOOR, -2.3)
  right.rotation.set(0, CAMERA_RIGHT, 0, 'YXZ')
  room.add(right)
}

const blindsGobo = (): THREE.Texture =>
  canvasTexture(512, 512, (context, width, height) => {
    context.fillStyle = '#000000'
    context.fillRect(0, 0, width, height)
    context.filter = 'blur(3px)'
    context.fillStyle = '#ffffff'
    const slats = 9
    for (let n = 0; n < slats; ++n) {
      context.fillRect(width * 0.12, height * (0.12 + (n * 0.76) / slats), width * 0.76, (height * 0.76) / slats - height * 0.035)
    }
  })

const lights = (room: THREE.Group): void => {
  room.add(new THREE.HemisphereLight('#d6deff', '#c4c8dc', 0.75))
  room.add(spot('#fff4e2', 60, { x: -1.3, y: 1.95, z: -2.9 }, { x: -1.4, y: FLOOR, z: -2.3 }, { angle: 42, penumbra: 0.7, shadow: true, mapSize: 2048 }))
  room.add(spot('#ffffff', 220, { x: 0.9, y: 0.2, z: -4.6 }, { x: 3.15, y: -0.4, z: -2.2 }, { angle: 30, penumbra: 0.75, shadow: true }))
  room.add(spot('#ffffff', 170, { x: 0.0, y: 0.5, z: -2.6 }, { x: 1.2, y: -0.4, z: 0.5 }, { angle: 30, penumbra: 0.8, shadow: true }))
  room.add(spot('#f4f6ff', 22, { x: 1.2, y: 1.95, z: -3.6 }, { x: 3.1, y: 0.4, z: -1.2 }, { angle: 38, penumbra: 0.9 }))
  room.add(spot('#e4eaff', 45, { x: -1.6, y: -0.6, z: -4.2 }, { x: -0.8, y: 1.8, z: BOOTH_FRONT }, { angle: 40, penumbra: 1 }))
  room.add(spot('#e4eaff', 35, { x: 0.2, y: -0.6, z: -5.0 }, { x: 2.6, y: CEILING, z: -1.4 }, { angle: 45, penumbra: 1 }))
  room.add(spot('#fff8ee', 220, { x: -9.4, y: 1.7, z: -5.5 }, { x: -2.7, y: FLOOR, z: -3.0 }, { angle: 18, penumbra: 0.2, shadow: true, map: blindsGobo(), mapSize: 2048 }))
  room.add(spot('#e8eeff', 22, { x: -1.6, y: 1.9, z: -2.0 }, { x: -1.3, y: 0.0, z: BOOTH_FRONT }, { angle: 40, penumbra: 0.9 }))
  room.add(spot('#fff1dc', 14, { x: -1.5, y: 1.9, z: -0.8 }, { x: -2.0, y: COUNTER_TOP, z: 0 }, { angle: 30, penumbra: 0.9 }))
  room.add(spot('#dfe6ff', 30, { x: -3.6, y: 1.9, z: 0.5 }, { x: -0.6, y: -0.6, z: 5.6 }, { angle: 40, penumbra: 0.9 }))
}

const locker = (z: number): THREE.Group => {
  const result = group('locker', { x: LEFT_WALL - 0.28, y: FLOOR, z })
  const blue = plastic(BLUE, { roughness: 0.3 })
  result.add(mesh(roundedBox(0.52, 1.9, 0.62, 0.03), blue, { y: 0.95 }))
  for (const y of [0.55, 1.05, 1.55]) {
    result.add(mesh(roundedBox(0.02, 0.05, 0.4, 0.01), plastic(YELLOW, { roughness: 0.3 }), { x: -0.27, y }))
  }
  result.add(mesh(roundedBox(0.04, 0.22, 0.05, 0.015), chrome('#c9ced6', 0.25), { x: -0.28, y: 1.05, z: 0.22 }))
  result.add(mesh(roundedBox(0.56, 0.06, 0.66, 0.02), plastic(RED, { roughness: 0.3 }), { y: 1.93 }))
  return result
}

const waitingArea = (room: THREE.Group): void => {
  for (const z of [-4.2, -4.78, -5.36]) {
    room.add(locker(z))
  }
  const board = corkboard({
    width: 1.7,
    height: 1.3,
    columns: 8,
    rows: 6,
    posters: [
      [21, -0.4, 0.1],
      [22, 0.35, -0.08],
    ],
  })
  board.position.set(-2.75, 0.5, ROOM_END - 0.02)
  board.rotation.y = Math.PI
  room.add(board)
  const bench = group('bench', { x: -2.75, y: FLOOR, z: ROOM_END - 0.32 })
  const blue = plastic(BLUE, { roughness: 0.3 })
  bench.add(mesh(roundedBox(1.6, 0.12, 0.5, 0.03), blue, { y: 0.46 }))
  bench.add(mesh(roundedBox(0.3, 0.4, 0.46, 0.03), blue, { x: -0.6, y: 0.2 }))
  bench.add(mesh(roundedBox(0.3, 0.4, 0.46, 0.03), blue, { x: 0.6, y: 0.2 }))
  bench.add(mesh(roundedBox(1.6, 0.5, 0.1, 0.03), blue, { y: 0.8, z: 0.22 }))
  room.add(bench)
  const plate = redPlate(4, 8)
  plate.position.set(-2.9, FLOOR, 4.6)
  plate.rotation.y = 0.3
  room.add(plate)
  room.add(waterCooler(-4.2, ROOM_END - 0.35))
  const sideBin = trashBin(0.42, 0.4, 0.66)
  sideBin.position.set(-1.75, FLOOR, ROOM_END - 0.3)
  room.add(sideBin)
}

const waterCooler = (x: number, z: number): THREE.Group => {
  const result = group('water cooler', { x, y: FLOOR, z })
  result.add(mesh(roundedBox(0.42, 1.0, 0.4, 0.04), plastic('#eef0f4', { roughness: 0.3 }), { y: 0.5 }))
  result.add(mesh(roundedBox(0.3, 0.16, 0.06, 0.02), plastic('#2a2c33'), { y: 0.72, z: -0.2 }))
  result.add(mesh(transform(cylinder(0.025, 0.06, 0.008, 16), { rx: Math.PI / 2 }), plastic('#1c5fd6'), { x: -0.06, y: 0.76, z: -0.24 }))
  result.add(mesh(transform(cylinder(0.025, 0.06, 0.008, 16), { rx: Math.PI / 2 }), plastic(RED), { x: 0.06, y: 0.76, z: -0.24 }))
  const bottle = lathe(
    [
      [0, 0],
      [0.06, 0],
      [0.06, 0.06],
      [0.17, 0.12],
      [0.17, 0.48],
      [0.14, 0.52],
      [0, 0.52],
    ],
    40,
  )
  result.add(mesh(bottle, translucent('#6fa8ff', 0.55, 0.08), { y: 1.0 }, 'bottle'))
  return result
}

export const buildPolice = (): THREE.Group => {
  const room = group('police')
  shell(room)
  booth(room)
  corkboards(room)
  donutCounter(room)
  const bin = trashBin()
  bin.position.set(1.0, FLOOR, -0.22)
  room.add(bin)
  floorDetails(room)
  posts(room)
  waitingArea(room)
  for (const [x, z] of [
    [-1.3, -2.9],
    [1.2, -3.6],
    [-3.5, 2.0],
    [-3.6, -4.8],
    [0.4, -6.0],
  ]) {
    room.add(downlight(x, CEILING, z))
  }
  lights(room)
  return room
}
