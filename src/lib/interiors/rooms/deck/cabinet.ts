import * as THREE from 'three'
import { group, mesh, studs } from '../../kit/bricks.ts'
import { cylinder, extrude, merge, planarUv, polygon, roundedBox, sphere, sweep, transform } from '../../kit/geometry.ts'
import { islandMap } from '../../kit/island-map.ts'
import { chrome, decal, plastic, printed, translucent } from '../../kit/materials.ts'
import { tagControl, tagImage, tagPressed } from '../../tags.ts'
import { SKY_SCREEN, skyScreenTexture } from './sky-screen.ts'
import { dialPrint, grillePrint, moonPrint, planePrint, sunPrint } from './textures.ts'
import { atDepth, type DeckView, onPlane } from './view.ts'

export const MONKEY_DOOR = 'monkey door'
export const MONKEY_DEN = 'monkey den'
export const MONKEY_SILL = 'monkey sill'
export const CABINET_FRONT = 2.085

const CARCASS = '#8e0c16'
const TOE = '#2a0508'
const LINING = '#2e0408'
const DOOR = '#7dbfe9'
const FIELD = '#9bd1f2'
const COUNTER = '#b4dcf4'
const HANDLE = '#1c50ad'
const CONSOLE = '#0d3cb4'
const SLOPE = '#dbe9f5'
const TRAY = '#d5e3ee'
const CABINET_BACK = 3.0
const TOE_HEIGHT = 0.05
const REVEAL = 0.012
const LEAF = 0.05
const COUNTER_THICKNESS = 0.06
const CONSOLE_FRONT = 2.17
const LID_FRONT = 2.33
const RADIO_FRONT = 2.49

type Material = THREE.Material

interface Face {
  point: THREE.Vector3
  along: THREE.Vector3
  outward: THREE.Vector3
}

const boxGeometry = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, radius = 0.012): THREE.BufferGeometry => transform(roundedBox(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), radius), { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 })

const boxBetween = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, material: Material, radius = 0.012, name = ''): THREE.Mesh => mesh(boxGeometry(x0, x1, y0, y1, z0, z1, radius), material, {}, name)

const sideProfile = (points: readonly (readonly [number, number])[], x0: number, x1: number, bevel: number): THREE.BufferGeometry => {
  const geometry = extrude(polygon(points), Math.abs(x1 - x0), bevel, 8)
  geometry.rotateY(-Math.PI / 2)
  geometry.translate(Math.max(x0, x1), 0, 0)
  return geometry
}

const barHandle = (length: number, vertical: boolean): THREE.BufferGeometry => {
  const bar = roundedBox(vertical ? 0.06 : length, vertical ? length : 0.06, 0.034, 0.016)
  const parts = [transform(bar, { z: -0.052 })]
  for (const side of [-1, 1]) {
    const offset = side * length * 0.3
    parts.push(transform(cylinder(0.015, 0.045, 0.003, 16), { rx: Math.PI / 2, x: vertical ? 0 : offset, y: vertical ? offset : 0, z: -0.045 }))
  }
  return merge(parts)
}

const leaf = (width: number, height: number, direction: 1 | -1, handle: number): THREE.Group => {
  const result = group('door leaf')
  result.add(mesh(transform(roundedBox(width, height, LEAF, 0.014), { x: (direction * width) / 2, y: height / 2, z: LEAF / 2 }), plastic(DOOR, { roughness: 0.4 }), {}, 'door slab'))
  result.add(mesh(transform(roundedBox(width - 0.17, height - 0.17, 0.02, 0.008), { x: (direction * width) / 2, y: height / 2, z: -0.002 }), plastic(FIELD, { roughness: 0.4 }), {}, 'door field'))
  result.add(mesh(transform(barHandle(0.25, true), { x: direction * handle, y: height / 2 }), plastic(HANDLE, { roughness: 0.3 }), {}, 'door handle'))
  const hinges = [0.1, height - 0.1].map(y => transform(cylinder(0.017, 0.09, 0.004, 16), { x: -direction * 0.004, y: y - 0.045, z: -0.004 }))
  result.add(mesh(merge(hinges), chrome('#c7d2de', 0.3), {}, 'door hinges'))
  return result
}

const faceFrame = (face: Face, center: THREE.Vector3, name: string): THREE.Group => {
  const result = group(name)
  result.position.copy(center)
  result.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), face.along, face.outward))
  return result
}

const facePatch = (view: DeckView, face: Face, rect: readonly [number, number, number, number]): { center: THREE.Vector3; width: number; height: number } => {
  const [left, top, right, bottom] = rect
  const inward = face.outward.clone().negate()
  const middle = (top + bottom) / 2
  const center = onPlane(view, (left + right) / 2, middle, face.point, inward)
  return {
    center,
    width: onPlane(view, left, middle, face.point, inward).distanceTo(onPlane(view, right, middle, face.point, inward)),
    height: onPlane(view, (left + right) / 2, top, face.point, inward).distanceTo(onPlane(view, (left + right) / 2, bottom, face.point, inward)),
  }
}

const keycap = (view: DeckView, face: Face, rect: readonly [number, number, number, number], texture: THREE.Texture, lit: THREE.Texture, control: string): THREE.Group => {
  const patch = facePatch(view, face, rect)
  const result = faceFrame(face, patch.center, control)
  result.add(mesh(transform(roundedBox(patch.width, patch.height, 0.036, 0.012), { z: 0.016 }), plastic('#f1f6fa', { roughness: 0.35 }), {}, 'keycap'))
  const print = new THREE.PlaneGeometry(patch.width * 0.9, patch.height * 0.9)
  result.add(tagPressed(mesh(print, decal(texture, { roughness: 0.35 }), { z: 0.0345 }), false))
  result.add(tagPressed(mesh(print, decal(lit, { roughness: 0.35, emissive: 0.7 }), { z: 0.0345 }), true))
  return tagControl(result, control, undefined, { offset: face.outward.clone().multiplyScalar(-0.014).toArray() })
}

const screen = (view: DeckView, face: Face, rect: readonly [number, number, number, number], control: string): THREE.Group => {
  const patch = facePatch(view, face, rect)
  const result = faceFrame(face, patch.center, control)
  result.add(mesh(transform(roundedBox(patch.width + 0.05, patch.height + 0.05, 0.03, 0.012), { z: 0.012 }), plastic('#0a2a80', { roughness: 0.3 }), {}, 'screen bezel'))
  const material = printed(skyScreenTexture(), { roughness: 0.18, clearcoat: 1, emissive: 0.75 })
  result.add(mesh(new THREE.PlaneGeometry(patch.width, patch.height), material, { z: 0.0275 }, SKY_SCREEN))
  return tagControl(result, control, undefined, { offset: face.outward.clone().multiplyScalar(-0.008).toArray() })
}

const console3d = (view: DeckView, leftPx: number, rightPx: number, counterTop: number, name: string): { group: THREE.Group; face: Face } => {
  const result = group(name)
  const baseTop = atDepth(view, 320, 330, 2.2).y
  const lidBottom = atDepth(view, 320, 275, 2.3).y
  const lidTop = atDepth(view, 320, 262, 2.3).y
  const x0 = atDepth(view, leftPx, 330, 2.2).x
  const x1 = atDepth(view, rightPx, 330, 2.2).x
  const back = CABINET_BACK - 0.05
  const profile: [number, number][] = [
    [CONSOLE_FRONT, baseTop - 0.01],
    [LID_FRONT, lidBottom + 0.01],
    [back, lidBottom + 0.01],
    [back, baseTop - 0.01],
  ]
  const blue = plastic(CONSOLE, { roughness: 0.32 })
  result.add(mesh(sideProfile(profile, x0 + 0.03, x1 - 0.03, 0.014), plastic(SLOPE, { roughness: 0.38 }), {}, 'slope body'))
  result.add(boxBetween(x0 + 0.055, x1 - 0.055, counterTop - 0.01, baseTop, CONSOLE_FRONT - 0.035, back + 0.02, blue, 0.016, 'console base'))
  const lid = [boxGeometry(x0 + 0.055, x1 - 0.055, lidBottom, lidTop, LID_FRONT - 0.05, back + 0.02, 0.02)]
  const pitch = 0.2
  const columns = Math.floor((Math.abs(x0 - x1) - 0.04) / pitch)
  const rows = Math.floor((back - LID_FRONT) / pitch)
  for (const stud of studs(columns, rows, lidTop - 0.004, { scale: pitch / 0.32 })) {
    lid.push(transform(stud, { x: (x0 + x1) / 2, z: (LID_FRONT - 0.05 + back + 0.02) / 2 }))
  }
  result.add(mesh(merge(lid), blue, {}, 'console lid'))
  const bottomEdge = new THREE.Vector3(0, baseTop, CONSOLE_FRONT)
  const along = new THREE.Vector3(0, lidBottom - baseTop, LID_FRONT - CONSOLE_FRONT).normalize()
  return { group: result, face: { point: bottomEdge, along, outward: new THREE.Vector3(0, along.z, -along.y) } }
}

const radio = (view: DeckView, bottom: number): THREE.Group => {
  const front = RADIO_FRONT
  const top = atDepth(view, 320, 266, front).y
  const left = atDepth(view, 268, 300, front).x
  const right = atDepth(view, 372, 300, front).x
  const width = left - right
  const height = top - bottom
  const depth = 0.42
  const result = group('radio', { x: (left + right) / 2, y: bottom, z: front + depth / 2 })
  const wood = plastic('#6a2d17', { roughness: 0.45, clearcoat: 0.4 })
  const shape = new THREE.Shape()
  const r = height * 0.5
  shape.moveTo(-width / 2 + 0.08, 0)
  shape.lineTo(width / 2 - r, 0)
  shape.absarc(width / 2 - r, r, r, -Math.PI / 2, Math.PI / 2, false)
  shape.lineTo(-width / 2 + 0.12, height)
  shape.quadraticCurveTo(-width / 2, height, -width / 2, height - 0.12)
  shape.lineTo(-width / 2, 0.08)
  shape.quadraticCurveTo(-width / 2, 0, -width / 2 + 0.08, 0)
  const body = extrude(shape, depth, 0.05, 32)
  body.translate(0, 0, -depth / 2)
  body.rotateY(Math.PI)
  result.add(mesh(body, wood, {}, 'radio body'))
  const grilleWidth = width * 0.55
  const grilleHeight = height * 0.62
  result.add(mesh(new THREE.PlaneGeometry(grilleWidth, grilleHeight).rotateY(Math.PI), decal(grillePrint(), { roughness: 0.6 }), { x: width * 0.16, y: height * 0.56, z: -depth / 2 - 0.002 }, 'grille'))
  const slats: THREE.BufferGeometry[] = []
  for (let n = 0; n < 6; ++n) {
    slats.push(transform(roundedBox(grilleWidth * 0.94, 0.022, 0.03, 0.01), { x: width * 0.16, y: height * 0.56 + (n - 2.5) * (grilleHeight / 6.4), z: -depth / 2 - 0.008 }))
  }
  result.add(mesh(merge(slats), plastic('#84401f', { roughness: 0.4, clearcoat: 0.4 }), {}, 'grille slats'))
  const yellow = plastic('#e8b512', { roughness: 0.3 })
  const dialX = -width / 2 + r
  result.add(mesh(transform(cylinder(r * 0.92, 0.06, 0.02, 48), { rx: -Math.PI / 2 }), yellow, { x: dialX, y: r, z: -depth / 2 + 0.02 }, 'dial ring'))
  result.add(tagPressed(mesh(new THREE.CircleGeometry(r * 0.66, 48).rotateY(Math.PI), decal(dialPrint(false), { roughness: 0.3 }), { x: dialX, y: r, z: -depth / 2 - 0.042 }), false))
  result.add(tagPressed(mesh(new THREE.CircleGeometry(r * 0.66, 48).rotateY(Math.PI), decal(dialPrint(true), { roughness: 0.3, emissive: 1.2 }), { x: dialX, y: r, z: -depth / 2 - 0.042 }), true))
  const triangle = (x: number): THREE.BufferGeometry => {
    const geometry = extrude(
      polygon([
        [-0.09, 0.07],
        [0.09, 0.07],
        [0, -0.05],
      ]),
      0.03,
      0.008,
    )
    return transform(geometry, { x, y: 0.12, z: -depth / 2 - 0.03 })
  }
  result.add(mesh(merge([triangle(width * 0.3), triangle(width * 0.1)]), yellow, {}, 'tuning keys'))
  result.add(mesh(roundedBox(0.22, 0.06, 0.1, 0.025), yellow, { x: width * 0.05, y: height + 0.02 }, 'handle'))
  return tagControl(result, 'Radio_Ctl', undefined, {})
}

const lever = (view: DeckView, counterTop: number): THREE.Group => {
  const center = new THREE.Vector3(atDepth(view, 247, 332, RADIO_FRONT).x, counterTop - 0.015, RADIO_FRONT)
  const base = group('plane lever', { x: center.x, y: center.y, z: center.z })
  base.add(mesh(cylinder(0.15, 0.09, 0.02, 40), plastic('#a5d2ee', { roughness: 0.3 }), {}, 'lever base'))
  const arm = group('lever arm', { y: 0.09 })
  arm.add(mesh(new THREE.SphereGeometry(0.11, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), plastic('#2f6fc4', { roughness: 0.3 }), {}, 'lever dome'))
  const tip = atDepth(view, 247, 228, center.z).y - center.y - 0.09
  arm.add(mesh(cylinder(0.022, tip, 0.005, 16), chrome('#c9d2dc', 0.22), {}, 'lever stick'))
  arm.add(mesh(sphere(0.06, 24, 16), plastic('#c4141c', { roughness: 0.25 }), { y: tip }, 'lever knob'))
  base.add(tagControl(arm, 'Observe_Plane_Ctl', undefined, { rotation: [-0.9, 0, 0.25] }))
  return base
}

const globe = (center: THREE.Vector3, radius: number): THREE.Group => {
  const result = group('globe', { x: center.x, y: center.y, z: center.z })
  const map = printed(islandMap(), { roughness: 0.2, clearcoat: 1 })
  map.color.set('#8fd0ff')
  result.add(mesh(planarUv(sphere(radius, 64, 32), 'x', 'y', -0.5 / radius, 0.75 / radius, 0.5, 0.5), map, {}, 'globe map'))
  result.add(mesh(sphere(radius * 1.01, 64, 32), translucent('#3ab4f0', 0.28), {}, 'globe glass'))
  result.add(mesh(cylinder(radius * 0.45, 0.08, 0.02, 40), plastic('#1a2f6c'), { y: -radius - 0.06 }, 'globe stand'))
  for (let n = 0; n < 6; ++n) {
    const angle = -1.05 + (n * 2.1) / 5
    const glow = mesh(sphere(radius * 0.2, 24, 12), translucent('#ffe24a', 0.85, 2.5), { x: -Math.sin(angle) * radius * 0.92, y: radius * 0.05, z: -Math.cos(angle) * radius * 0.92, sz: 0.4 }, `sun ${n + 1}`)
    glow.lookAt(new THREE.Vector3(0, radius * 0.05, 0))
    result.add(tagImage(glow, `isle.${1130 + n}`))
  }
  return result
}

const banana = (): THREE.Mesh => {
  const points: THREE.Vector3[] = []
  for (let n = 0; n <= 8; ++n) {
    const angle = -0.75 + (n / 8) * 1.5
    points.push(new THREE.Vector3(Math.sin(angle) * 0.16, 0.035 + (1 - Math.cos(angle)) * 0.16, 0))
  }
  const peel = sweep(points, 0.03, 24, 10)
  const tips = [points[0], points[points.length - 1]].map(tip => transform(sphere(0.018, 12, 8), { x: tip.x, y: tip.y, z: tip.z }))
  const result = mesh(merge([peel, ...tips]), plastic('#f5d21f', { roughness: 0.4 }), {}, 'banana')
  result.userData.pickThrough = true
  return result
}

export const cabinet = (view: DeckView): THREE.Group => {
  const result = group('cabinet')
  const front = CABINET_FRONT
  const px = (value: number): number => atDepth(view, value, 400, front).x
  const py = (value: number): number => atDepth(view, 320, value, front).y
  const left = px(142)
  const right = px(498)
  const top = py(351)
  const sill = py(426)
  const lintel = py(360)
  const counterTop = top + COUNTER_THICKNESS
  const red = plastic(CARCASS, { roughness: 0.42 })
  const handle = plastic(HANDLE, { roughness: 0.3 })

  const carcass = [boxGeometry(left, right, TOE_HEIGHT, sill, front, CABINET_BACK), boxGeometry(left, right, lintel, top, front, CABINET_BACK), boxGeometry(left, right, TOE_HEIGHT, top, CABINET_BACK - 0.04, CABINET_BACK)]
  for (const [a, b] of [
    [142, 150],
    [252, 270],
    [372, 386],
    [488, 498],
  ]) {
    carcass.push(boxGeometry(px(a), px(b), TOE_HEIGHT, top, front, CABINET_BACK))
  }
  result.add(mesh(merge(carcass), red, {}, 'cabinet carcass'))
  const lining: THREE.BufferGeometry[] = []
  for (const [a, b] of [
    [150, 252],
    [386, 488],
  ]) {
    const skin = 0.008
    lining.push(
      boxGeometry(px(a), px(b), sill, sill + skin, front + 0.03, CABINET_BACK - 0.04, 0.002),
      boxGeometry(px(a), px(b), lintel - skin, lintel, front + 0.03, CABINET_BACK - 0.04, 0.002),
      boxGeometry(px(a), px(b), sill, lintel, CABINET_BACK - 0.04 - skin, CABINET_BACK - 0.04, 0.002),
      boxGeometry(px(a), px(a) - skin, sill, lintel, front + 0.03, CABINET_BACK - 0.04, 0.002),
      boxGeometry(px(b), px(b) + skin, sill, lintel, front + 0.03, CABINET_BACK - 0.04, 0.002),
    )
  }
  result.add(mesh(merge(lining), plastic(LINING, { roughness: 0.75, clearcoat: 0 }), {}, 'cabinet lining'))
  result.add(boxBetween(left - 0.04, right + 0.04, 0, TOE_HEIGHT + 0.02, front + 0.07, CABINET_BACK - 0.03, plastic(TOE, { roughness: 0.6 }), 0.006, 'toe kick'))
  result.add(boxBetween(left + 0.025, right - 0.025, top, counterTop, front - 0.045, CABINET_BACK + 0.02, plastic(COUNTER, { roughness: 0.36 }), 0.024, 'counter'))

  const doorHeight = py(361) - py(425)
  const leftWidth = px(151) - px(251)
  const monkeyDoor = group(MONKEY_DOOR, { x: px(151), y: py(425), z: front - REVEAL }, [leaf(leftWidth, doorHeight, -1, px(151) - px(237.5))])
  result.add(tagControl(group('Observe_LCab_Ctl', {}, [monkeyDoor]), 'Observe_LCab_Ctl', undefined, {}))
  const denCenter = (px(150) + px(252)) / 2
  result.add(group(MONKEY_DEN, { x: denCenter, y: sill, z: (front + CABINET_BACK) / 2 + 0.02 }))
  result.add(group(MONKEY_SILL, { x: denCenter, y: sill, z: front }))
  const fruit = banana()
  fruit.position.set(px(168), sill, CABINET_BACK - 0.2)
  fruit.rotation.set(0, 0.5, 0.25)
  result.add(fruit)

  const drawer = (rowTop: number, rowBottom: number, control: string): THREE.Group => {
    const drawerLeft = px(271)
    const drawerRight = px(371)
    const bottom = py(rowBottom)
    const height = py(rowTop) - bottom
    const tray = [
      boxGeometry(drawerLeft - 0.02, drawerRight + 0.02, bottom + 0.02, bottom + 0.04, front + LEAF - REVEAL, front + 0.66, 0.004),
      boxGeometry(drawerLeft - 0.02, drawerLeft - 0.04, bottom + 0.02, bottom + height - 0.04, front + LEAF - REVEAL, front + 0.66, 0.004),
      boxGeometry(drawerRight + 0.02, drawerRight + 0.04, bottom + 0.02, bottom + height - 0.04, front + LEAF - REVEAL, front + 0.66, 0.004),
      boxGeometry(drawerLeft - 0.02, drawerRight + 0.02, bottom + 0.02, bottom + height - 0.04, front + 0.64, front + 0.66, 0.004),
    ]
    const result = group(control)
    result.add(mesh(merge(tray), plastic(TRAY, { roughness: 0.5 }), {}, 'drawer tray'))
    result.add(boxBetween(drawerLeft, drawerRight, bottom, bottom + height, front - REVEAL, front - REVEAL + LEAF, plastic(DOOR, { roughness: 0.4 }), 0.014, 'drawer front'))
    result.add(boxBetween(drawerLeft - 0.09, drawerRight + 0.09, bottom + 0.07, bottom + height - 0.07, front - REVEAL - 0.008, front, plastic(FIELD, { roughness: 0.4 }), 0.006, 'drawer field'))
    result.add(mesh(transform(barHandle(0.25, false), { x: px(319), y: bottom + height / 2, z: front - REVEAL }), handle, {}, 'drawer handle'))
    return tagControl(result, control, undefined, { offset: [0, 0, -0.24] })
  }
  result.add(drawer(361, 391, 'Observe_Draw1_Ctl'))
  result.add(drawer(394, 425, 'Observe_Draw2_Ctl'))

  const rightWidth = px(387) - px(487)
  const globeDoor = group('right door', { x: px(487), y: py(425), z: front - REVEAL }, [leaf(rightWidth, doorHeight, 1, px(398.5) - px(487))])
  result.add(tagControl(globeDoor, 'Observe_RCab_Ctl', undefined, { rotation: [0, 1.9, 0] }))
  const hollowLeft = px(386)
  const hollowRight = px(488)
  const globeCenter = new THREE.Vector3((hollowLeft + hollowRight) / 2, (sill + lintel) / 2 + 0.02, front + 0.34)
  result.add(globe(globeCenter, 0.26))
  const arrow = (control: string, x: number, direction: number): THREE.Mesh => {
    const shape = polygon([
      [0, 0.12],
      [0, -0.12],
      [direction * 0.09, 0],
    ])
    return tagControl(mesh(extrude(shape, 0.03, 0.006).translate(0, 0, -0.015), plastic('#d7c21b', { roughness: 0.3, emissive: '#3a3000' }), { x, y: globeCenter.y, z: front + 0.12 }, control), control, undefined, { offset: [0, 0, 0.01] })
  }
  result.add(arrow('Observe_GlobeLArrow_Ctl', hollowLeft - 0.07, 1))
  result.add(arrow('Observe_GlobeRArrow_Ctl', hollowRight + 0.07, -1))

  const plane = console3d(view, 145, 232, counterTop, 'plane console')
  result.add(plane.group)
  result.add(keycap(view, plane.face, [160, 280, 214, 323], planePrint('#8c0b0f'), planePrint('#22a52a'), 'Observe_Plane_Ctl'))
  result.add(lever(view, counterTop))
  const sky = console3d(view, 375, 492, counterTop, 'sky console')
  result.add(sky.group)
  result.add(keycap(view, sky.face, [382, 291, 408, 316], sunPrint(false), sunPrint(true), 'Observe_Sun_Ctl'))
  result.add(screen(view, sky.face, [414, 285, 462, 323], 'Observe_SkyColor_Ctl'))
  result.add(keycap(view, sky.face, [467, 292, 490, 315], moonPrint(false), moonPrint(true), 'Observe_Moon_Ctl'))
  result.add(radio(view, counterTop - 0.015))
  return result
}
