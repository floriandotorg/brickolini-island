import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { cylinder, extrude, merge, planarUv, polygon, roundedBox, sphere, transform } from '../../kit/geometry.ts'
import { islandMap } from '../../kit/island-map.ts'
import { decal, plastic, printed, translucent } from '../../kit/materials.ts'
import { tagControl, tagImage, tagPressed, tagSurface } from '../../tags.ts'
import { dialPrint, grillePrint, moonPrint, planePrint, skyPrint, sunPrint } from './textures.ts'
import { atDepth, type DeckView, onPlane, pixelQuad } from './view.ts'

const CARCASS = '#7c0812'
const DOOR = '#a7d6f2'
const COUNTER = '#8fcbed'
const HANDLE = '#2457a8'
const CONSOLE = '#0d3cb4'
const SLOPE = '#94d0f1'

export const CABINET_FRONT = 2.085
const CABINET_BACK = 3.0

const boxBetween = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, material: THREE.Material, radius = 0.015, name = ''): THREE.Mesh => mesh(roundedBox(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), radius), material, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 }, name)

const sideProfile = (points: readonly (readonly [number, number])[], x0: number, x1: number, bevel: number): THREE.BufferGeometry => {
  const geometry = extrude(polygon(points), Math.abs(x1 - x0), bevel, 8)
  geometry.rotateY(-Math.PI / 2)
  geometry.translate(Math.max(x0, x1), 0, 0)
  return geometry
}

const tile = (view: DeckView, rect: readonly [number, number, number, number], face: { point: THREE.Vector3; normal: THREE.Vector3 }, texture: THREE.Texture, lit: THREE.Texture, control: string): THREE.Group => {
  const [left, top, right, bottom] = rect
  const lift = face.normal.clone().multiplyScalar(-0.012)
  const corners = [onPlane(view, left, top, face.point, face.normal), onPlane(view, right, top, face.point, face.normal), onPlane(view, right, bottom, face.point, face.normal), onPlane(view, left, bottom, face.point, face.normal)] as const
  const result = group(control)
  result.add(tagPressed(mesh(pixelQuad(corners).translate(lift.x, lift.y, lift.z), decal(texture, { roughness: 0.35 })), false))
  result.add(tagPressed(mesh(pixelQuad(corners).translate(lift.x, lift.y, lift.z), decal(lit, { roughness: 0.35, emissive: 0.6 })), true))
  return tagControl(result, control, undefined, { offset: [face.normal.x * 0.01, face.normal.y * 0.01, face.normal.z * 0.01] })
}

const console3d = (view: DeckView, leftPx: number, rightPx: number, name: string): { group: THREE.Group; face: { point: THREE.Vector3; normal: THREE.Vector3 } } => {
  const result = group(name)
  const counterTop = 0.833
  const base = 2.2
  const baseTop = atDepth(view, 320, 330, base).y
  const lidFront = 2.3
  const lidBottom = atDepth(view, 320, 275, lidFront).y
  const lidTop = atDepth(view, 320, 262, lidFront).y
  const x0 = atDepth(view, leftPx, 330, base).x
  const x1 = atDepth(view, rightPx, 330, base).x
  const profile: [number, number][] = [
    [base + 0.02, counterTop],
    [base + 0.02, baseTop],
    [lidFront, lidBottom],
    [CABINET_BACK - 0.05, lidBottom],
    [CABINET_BACK - 0.05, counterTop],
  ]
  const slope = plastic(SLOPE, { roughness: 0.4 })
  const blue = plastic(CONSOLE, { roughness: 0.35 })
  result.add(mesh(sideProfile(profile, x0 - 0.02, x1 + 0.02, 0.012), slope, {}, 'slope body'))
  result.add(boxBetween(x0, x1, counterTop, baseTop, base, CABINET_BACK - 0.03, blue, 0.012, 'console base'))
  const lx0 = atDepth(view, leftPx + 2, 275, lidFront).x
  const lx1 = atDepth(view, rightPx - 2, 275, lidFront).x
  result.add(boxBetween(lx0, lx1, lidBottom, lidTop, lidFront - 0.03, CABINET_BACK, blue, 0.02, 'console lid'))
  const bottomEdge = new THREE.Vector3(0, baseTop, base)
  const topEdge = new THREE.Vector3(0, lidBottom, lidFront)
  const along = topEdge.clone().sub(bottomEdge)
  const normal = new THREE.Vector3(0, -along.z, along.y).normalize()
  return { group: result, face: { point: bottomEdge.clone().addScaledVector(normal, -0.005), normal } }
}

const radio = (view: DeckView): THREE.Group => {
  const front = 2.49
  const bottom = 0.833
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
  result.add(mesh(new THREE.PlaneGeometry(width * 0.55, height * 0.62).rotateY(Math.PI), decal(grillePrint(), { roughness: 0.6 }), { x: width * 0.16, y: height * 0.56, z: -depth / 2 - 0.002 }, 'grille'))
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

const lever = (view: DeckView): THREE.Group => {
  const center = new THREE.Vector3(atDepth(view, 247, 332, 2.49).x, 0.833, 2.49)
  const base = group('plane lever', { x: center.x, y: center.y, z: center.z })
  base.add(mesh(cylinder(0.15, 0.09, 0.02, 40), plastic('#a5d2ee', { roughness: 0.3 }), {}, 'lever base'))
  const arm = group('lever arm', { y: 0.09 })
  arm.add(mesh(new THREE.SphereGeometry(0.11, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), plastic('#2f6fc4', { roughness: 0.3 }), {}, 'lever dome'))
  const tip = atDepth(view, 247, 228, center.z).y - center.y - 0.09
  arm.add(mesh(cylinder(0.022, tip, 0.005, 16), plastic('#121214', { roughness: 0.3 }), {}, 'lever stick'))
  arm.add(mesh(sphere(0.055, 24, 16), plastic('#121214', { roughness: 0.25 }), { y: tip }, 'lever knob'))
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

export const cabinet = (view: DeckView, interactive: boolean): THREE.Group => {
  const result = group('cabinet')
  const front = CABINET_FRONT
  const left = atDepth(view, 142, 440, front).x
  const right = atDepth(view, 498, 440, front).x
  const top = atDepth(view, 320, 351, front).y
  const red = plastic(CARCASS, { roughness: 0.4 })
  const door = plastic(DOOR, { roughness: 0.45 })
  const handle = plastic(HANDLE, { roughness: 0.3 })
  const px = (value: number): number => atDepth(view, value, 400, front).x
  const py = (value: number): number => atDepth(view, 320, value, front).y
  const frameDepth = 0.06
  const frame: THREE.BufferGeometry[] = [
    transform(roundedBox(left - right, py(426), frameDepth, 0.012), { x: (left + right) / 2, y: py(426) / 2, z: front + frameDepth / 2 }),
    transform(roundedBox(left - right, top - py(360), frameDepth, 0.012), { x: (left + right) / 2, y: (top + py(360)) / 2, z: front + frameDepth / 2 }),
  ]
  for (const [a, b] of [
    [142, 150],
    [252, 270],
    [372, 386],
    [488, 498],
  ]) {
    frame.push(transform(roundedBox(px(a) - px(b), top, frameDepth, 0.012), { x: (px(a) + px(b)) / 2, y: top / 2, z: front + frameDepth / 2 }))
  }
  result.add(mesh(merge(frame), red, {}, 'cabinet frame'))
  const hollowLeft = px(386)
  const hollowRight = px(488)
  result.add(boxBetween(left, hollowLeft + 0.02, 0, top, front + 0.05, CABINET_BACK, red, 0.01, 'cabinet body'))
  result.add(boxBetween(hollowRight, right, 0, top, front + 0.05, CABINET_BACK, red, 0.01, 'cabinet end'))
  const niche = plastic('#3a0509', { roughness: 0.7 })
  result.add(boxBetween(hollowLeft, hollowRight, 0, py(426), front + 0.05, CABINET_BACK, red, 0.01, 'niche floor'))
  result.add(boxBetween(hollowLeft, hollowRight, py(360), top, front + 0.05, CABINET_BACK, red, 0.01, 'niche roof'))
  result.add(boxBetween(hollowLeft, hollowRight, py(426), py(360), CABINET_BACK - 0.1, CABINET_BACK, niche, 0.005, 'niche back'))
  result.add(boxBetween(left + 0.02, right - 0.02, top, top + 0.06, front - 0.03, CABINET_BACK + 0.02, plastic(COUNTER, { roughness: 0.4 }), 0.015, 'counter'))

  const panel = (a: number, b: number, c: number, d: number): THREE.Mesh => boxBetween(px(a), px(b), py(d), py(c), front - 0.035, front + 0.01, door, 0.012)
  const leftDoor = group('left door')
  leftDoor.add(panel(151, 251, 361, 425))
  leftDoor.add(mesh(roundedBox(0.07, 0.25, 0.05, 0.03), handle, { x: px(237.5), y: py(397), z: front - 0.05 }))
  result.add(tagControl(leftDoor, 'Observe_LCab_Ctl', undefined, { offset: [0, 0, 0.025] }))
  const drawer = (a: number, b: number, handleRow: number, control: string): THREE.Group => {
    const result = group(control)
    result.add(panel(271, 371, a, b))
    result.add(mesh(roundedBox(0.25, 0.07, 0.05, 0.03), handle, { x: px(319), y: py(handleRow), z: front - 0.05 }))
    return tagControl(result, control, undefined, { offset: [0, 0, -0.08] })
  }
  result.add(drawer(361, 391, 381, 'Observe_Draw1_Ctl'))
  result.add(drawer(394, 425, 414, 'Observe_Draw2_Ctl'))
  const hinge = group('right door', { x: px(488), z: front - 0.035 })
  const width = px(386) - px(488)
  hinge.add(boxBetween(0, width, py(426), py(360), 0, 0.045, door, 0.012))
  hinge.add(mesh(roundedBox(0.07, 0.25, 0.05, 0.03), handle, { x: px(398.5) - px(488), y: py(397), z: -0.015 }))
  result.add(tagControl(hinge, 'Observe_RCab_Ctl', undefined, { rotation: [0, 1.9, 0] }))
  const globeCenter = new THREE.Vector3((hollowLeft + hollowRight) / 2, (py(426) + py(360)) / 2 + 0.02, front + 0.32)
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

  const plane = console3d(view, 145, 232, 'plane console')
  result.add(plane.group)
  const planeTile = tile(view, [160, 280, 214, 323], plane.face, planePrint('#8c0b0f'), planePrint('#22a52a'), 'Observe_Plane_Ctl')
  result.add(planeTile)
  result.add(lever(view))
  const sky = console3d(view, 375, 492, 'sky console')
  result.add(sky.group)
  result.add(tile(view, [381, 290, 409, 316], sky.face, sunPrint(false), sunPrint(true), 'Observe_Sun_Ctl'))
  result.add(tile(view, [412, 284, 464, 324], sky.face, skyPrint(), skyPrint(), 'Observe_SkyColor_Ctl'))
  result.add(tile(view, [465, 293, 490, 315], sky.face, moonPrint(false), moonPrint(true), 'Observe_Moon_Ctl'))
  result.add(radio(view))

  if (!interactive) {
    result.traverse(object => {
      if (object.userData.pressedVariant === true || object.userData.image != null) {
        object.visible = false
      }
      delete object.userData.control
      delete object.userData.image
      delete object.userData.pressedVariant
    })
    return result
  }
  const monkeyDepth = 1.74
  const monkey = pixelQuad([atDepth(view, 147, 357, monkeyDepth), atDepth(view, 312, 357, monkeyDepth), atDepth(view, 312, 480, monkeyDepth), atDepth(view, 147, 480, monkeyDepth)])
  const surface = tagSurface(new THREE.Mesh(monkey, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })), [147, 357, 312, 480])
  surface.name = 'monkey surface'
  surface.userData.pickThrough = true
  result.add(surface)
  return result
}
