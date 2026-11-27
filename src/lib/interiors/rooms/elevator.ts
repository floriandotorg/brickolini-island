import * as THREE from 'three'
import { group, mesh } from '../kit/bricks.ts'
import { canvasTexture, circle } from '../kit/decals.ts'
import { box, cylinder, extrude, merge, polygon, roundedBox, roundedRect, transform } from '../kit/geometry.ts'
import { decal, emissive, paint, plastic } from '../kit/materials.ts'
import { spot } from '../kit/room.ts'
import { tagControl } from '../tags.ts'
import { atDepth, type DeckView, placeView } from './deck/view.ts'
import { FLOOR_MARKER, NEEDLE_NAME, RIDE_BASE_HEIGHT } from './elevator-sync.ts'

const VIEW: DeckView = { position: [-93.3728, RIDE_BASE_HEIGHT, -10.3823], quaternion: [0, 1, 0, 0], zoom: 1, tilt: 0, eye: 1.5 }
const WALL = 1.6
const BLUE = '#1336c8'
const CABIN_SCALE = 0.3

const at = (px: number, py: number, depth = WALL): THREE.Vector3 => atDepth(VIEW, px, py, depth)

const glyphTexture = (glyph: string): THREE.Texture =>
  canvasTexture(256, 256, (context, size) => {
    const r = size / 2
    circle(context, r, r, r * 0.98, '#8c8f99')
    circle(context, r, r, r * 0.88, '#f4f4f6')
    context.fillStyle = '#b4141c'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    if (glyph === 'i') {
      circle(context, r, r * 0.55, r * 0.15, '#b4141c')
      context.fillRect(r - r * 0.32, r * 0.8, r * 0.48, r * 0.14)
      context.fillRect(r - r * 0.16, r * 0.8, r * 0.32, r * 0.75)
      context.fillRect(r - r * 0.36, r * 1.42, r * 0.72, r * 0.16)
      return
    }
    context.font = `900 ${size * 0.6}px Arial, Helvetica, sans-serif`
    context.lineWidth = size * 0.02
    context.strokeStyle = '#6a0a10'
    context.fillText(glyph, r, r * 1.06)
    context.strokeText(glyph, r, r * 1.06)
  })

const gaugeFace = (): THREE.Texture =>
  canvasTexture(1024, 512, (context, width, height) => {
    context.clearRect(0, 0, width, height)
    const cx = width / 2
    const cy = height
    const face = context.createRadialGradient(cx, cy, 0, cx, cy, width / 2)
    face.addColorStop(0, '#e9c21a')
    face.addColorStop(1, '#d2a812')
    context.fillStyle = face
    context.beginPath()
    context.ellipse(cx, cy, width / 2, height, 0, Math.PI, 0)
    context.fill()
    context.fillStyle = 'rgba(70,60,10,0.12)'
    for (let n = 0; n < 7; ++n) {
      const angle = Math.PI + ((n + 0.5) * Math.PI) / 7
      context.beginPath()
      context.moveTo(cx, cy)
      context.ellipse(cx, cy, width * 0.48, height * 0.95, 0, angle - 0.1, angle + 0.1)
      context.closePath()
      context.fill()
    }
    context.fillStyle = '#111114'
    context.beginPath()
    context.ellipse(cx, cy, width * 0.11, height * 0.2, 0, Math.PI, 0)
    context.fill()
  })

const archShape = (left: number, right: number, base: number, top: number): THREE.Shape => {
  const cx = (left + right) / 2
  const rx = (right - left) / 2
  const ry = top - base
  const shape = new THREE.Shape()
  shape.moveTo(right, base)
  shape.absellipse(cx, base, rx, ry, 0, Math.PI, false, 0)
  shape.lineTo(right, base)
  return shape
}

const gauge = (): THREE.Group => {
  const result = group('gauge')
  const blue = plastic(BLUE, { roughness: 0.3 })
  const front = WALL - 0.12
  const outerLeft = at(452, 0, front).x
  const outerRight = at(190, 0, front).x
  const base = at(320, 128, front).y
  const top = at(320, 30, front).y
  const housing = extrude(archShape(outerLeft, outerRight, base, top), 0.12, 0.03, 48)
  housing.translate(0, 0, -0.12)
  result.add(mesh(housing, blue, { z: WALL }, 'gauge housing'))
  const baseBottom = at(320, 142, front).y
  result.add(mesh(roundedBox(outerRight - outerLeft + 0.02, base - baseBottom, 0.16, 0.02), blue, { y: (base + baseBottom) / 2, z: WALL - 0.08 }, 'gauge base'))
  const faceLeft = at(425, 0, front).x
  const faceRight = at(215, 0, front).x
  const faceTop = at(320, 52, front).y
  const face = new THREE.PlaneGeometry(faceRight - faceLeft, faceTop - base)
  result.add(mesh(face, decal(gaugeFace(), { roughness: 0.4 }), { y: (faceTop + base) / 2, z: WALL - 0.125, ry: Math.PI }, 'gauge face'))
  const hub = at(322, 116)
  const markers: [number, number, number][] = [
    [248, 90, -0.95],
    [320, 62, 0],
    [393, 90, 0.95],
  ]
  for (const [n, [px, py, tilt]] of markers.entries()) {
    const position = at(px, py, WALL - 0.13)
    const marker = group(`${FLOOR_MARKER} ${n + 1}`, { x: position.x, y: position.y, z: position.z, rz: tilt })
    marker.add(mesh(roundedBox(0.035, 0.08, 0.03, 0.008), plastic('#1f7a2a', { roughness: 0.35 })))
    const lit = mesh(roundedBox(0.04, 0.085, 0.032, 0.008), emissive('#56ff4a', 2.2), {}, 'lit')
    lit.visible = n === 0
    marker.add(lit)
    result.add(marker)
  }
  const needle = group(NEEDLE_NAME, { x: hub.x, y: hub.y, z: WALL - 0.14, rz: -1.17 })
  const arrow = polygon([
    [-0.018, 0],
    [0.018, 0],
    [0.018, 0.13],
    [0.045, 0.13],
    [0, 0.2],
    [-0.045, 0.13],
    [-0.018, 0.13],
  ])
  needle.add(mesh(extrude(arrow, 0.02, 0.004), plastic('#c2141a', { roughness: 0.3 }), { z: -0.02 }))
  result.add(needle)
  return result
}

const screen = (): THREE.Group => {
  const result = group('screen')
  const blue = plastic(BLUE, { roughness: 0.3 })
  const front = WALL - 0.1
  const outer = { left: at(445, 0, front).x, right: at(197, 0, front).x, top: at(320, 150, front).y, bottom: at(320, 365, front).y }
  const inner = { left: at(428, 0).x, right: at(213, 0).x, top: at(320, 165).y, bottom: at(320, 349).y }
  const shape = roundedRect(outer.right - outer.left, outer.top - outer.bottom, 0.04, (outer.left + outer.right) / 2, (outer.top + outer.bottom) / 2)
  shape.holes.push(roundedRect(inner.right - inner.left, inner.top - inner.bottom, 0.015, (inner.left + inner.right) / 2, (inner.top + inner.bottom) / 2))
  const frame = extrude(shape, 0.1, 0.025, 24)
  frame.translate(0, 0, -0.1)
  result.add(mesh(frame, blue, { z: WALL }, 'screen frame'))
  return result
}

const buttons = (): THREE.Group => {
  const result = group('buttons')
  const red = plastic('#a50c14', { roughness: 0.32 })
  const specs: [string, string, number, number, number][] = [
    ['ElevRide_Info_Ctl', 'i', 197, 273, 230],
    ['ElevRide_Two_Ctl', '2', 285, 357, 321],
    ['ElevRide_Three_Ctl', '3', 369, 447, 411],
  ]
  const front = WALL - 0.18
  const top = at(320, 370, front).y
  const bottom = at(320, 455, front).y
  for (const [control, glyph, left, right, center] of specs) {
    const x0 = at(right, 0, front).x
    const x1 = at(left, 0, front).x
    const button = group(control, { x: (x0 + x1) / 2, y: (top + bottom) / 2, z: WALL - 0.09 })
    button.add(mesh(roundedBox(x1 - x0, top - bottom, 0.18, 0.03), red))
    const face = at(center, 428, front)
    button.add(mesh(transform(cylinder(0.135, 0.03, 0.01, 48), { rx: -Math.PI / 2 }), plastic('#9da1ab', { roughness: 0.3 }), { x: face.x - (x0 + x1) / 2, y: face.y - (top + bottom) / 2, z: -0.09 }))
    button.add(mesh(new THREE.CircleGeometry(0.128, 48).rotateY(Math.PI), decal(glyphTexture(glyph), { roughness: 0.35 }), { x: face.x - (x0 + x1) / 2, y: face.y - (top + bottom) / 2, z: -0.122 }))
    result.add(tagControl(button, control, undefined, { offset: [0, 0, 0.04] }))
  }
  return result
}

const wall = (): THREE.Group => {
  const result = group('cabin walls')
  const material = paint('#c4c5f2', 0.55)
  const inner = { left: at(428, 0).x, right: at(213, 0).x, top: at(320, 165).y, bottom: at(320, 349).y }
  const seamLeft = at(95, 0).x
  const seamRight = at(590, 0).x
  const shape = polygon([
    [seamRight, -3],
    [seamLeft, -3],
    [seamLeft, 6],
    [seamRight, 6],
  ])
  shape.holes.push(roundedRect(inner.right - inner.left, inner.top - inner.bottom, 0.015, (inner.left + inner.right) / 2, (inner.top + inner.bottom) / 2))
  const geometry = extrude(shape, 0.05, 0, 4)
  result.add(mesh(geometry, material, { z: WALL }, 'panel wall'))
  const sideWidth = 4
  const bend = 0.8
  for (const [seam, side] of [
    [seamLeft, 1],
    [seamRight, -1],
  ]) {
    result.add(mesh(box(sideWidth, 9, 0.05), material, { x: seam + side * Math.cos(bend) * (sideWidth / 2), y: 1.5, z: WALL + 0.025 - Math.sin(bend) * (sideWidth / 2), ry: side * bend }, 'side wall'))
  }
  const seams: THREE.BufferGeometry[] = []
  for (const px of [95, 590]) {
    seams.push(transform(roundedBox(0.03, 9, 0.02, 0.008), { x: at(px, 0).x, y: 1.5, z: WALL - 0.005 }))
  }
  result.add(mesh(merge(seams), paint('#9a9cc4', 0.6), {}, 'seams'))
  return result
}

export const buildElevRide = (): THREE.Group => {
  const root = group('elevride')
  root.userData.island = true
  const cabin = group('elevator cabin')
  cabin.add(wall())
  cabin.add(gauge())
  cabin.add(screen())
  cabin.add(buttons())
  cabin.add(new THREE.HemisphereLight('#f0eeff', '#4a4c80', 0.45))
  cabin.add(spot('#fff8ee', 0.75, { x: 1.1, y: 3.4, z: -0.4 }, { x: 0.1, y: 1.4, z: WALL }, { angle: 55, penumbra: 1, shadow: true, mapSize: 1024 }))
  cabin.add(spot('#e8eaff', 0.12, { x: -0.6, y: 1.2, z: -0.3 }, { x: 0, y: 1.0, z: WALL }, { angle: 55, penumbra: 1 }))
  placeView(cabin, VIEW)
  const camera = new THREE.Vector3(...VIEW.position)
  cabin.matrix.premultiply(
    new THREE.Matrix4()
      .makeTranslation(camera.x, camera.y, camera.z)
      .multiply(new THREE.Matrix4().makeScale(CABIN_SCALE, CABIN_SCALE, CABIN_SCALE))
      .multiply(new THREE.Matrix4().makeTranslation(-camera.x, -camera.y, -camera.z)),
  )
  root.add(cabin)
  return root
}
