import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { canvasTexture, circle } from '../../kit/decals.ts'
import { cylinder, lathe, merge, roundedBox, transform, tube } from '../../kit/geometry.ts'
import { basic, decal, paint, plastic } from '../../kit/materials.ts'
import { point } from '../../kit/room.ts'
import { tagControl, tagPressed } from '../../tags.ts'

export interface ShaftLayout {
  x: number
  z: number
  radius: number
  height: number
  band: number
  bandRadius: number
  ring: number
  canopy: number
  canopyRadius: number
  opening: number
  shaftRadius: number
  shaftOpening: readonly [number, number]
}

const ringTexture = (inner: number, outer: number): THREE.Texture =>
  canvasTexture(1024, 1024, (context, size) => {
    const r = size / 2
    const innerPx = (inner / outer) * r
    context.clearRect(0, 0, size, size)
    circle(context, r, r, r, '#101014')
    const segments = 12
    for (let n = 0; n < segments; ++n) {
      context.beginPath()
      context.arc(r, r, r * 0.9, (n * Math.PI * 2) / segments, ((n + 1) * Math.PI * 2) / segments)
      context.arc(r, r, innerPx, ((n + 1) * Math.PI * 2) / segments, (n * Math.PI * 2) / segments, true)
      context.closePath()
      const gradient = context.createRadialGradient(r, r, innerPx, r, r, r * 0.9)
      gradient.addColorStop(0, n % 2 === 0 ? '#c9b000' : '#6f9b12')
      gradient.addColorStop(1, n % 2 === 0 ? '#e8c80c' : '#9ab51a')
      context.fillStyle = gradient
      context.fill()
      context.strokeStyle = '#1a1a14'
      context.lineWidth = size * 0.004
      context.stroke()
    }
  })

const panelTexture = (): THREE.Texture =>
  canvasTexture(256, 512, (context, width, height) => {
    context.clearRect(0, 0, width, height)
    const gaugeBase = height * 0.22
    context.fillStyle = '#1438c8'
    context.beginPath()
    context.ellipse(width / 2, gaugeBase, width * 0.48, height * 0.22, 0, Math.PI, 0)
    context.fill()
    context.fillStyle = '#b4c21e'
    context.beginPath()
    context.ellipse(width / 2, gaugeBase - height * 0.01, width * 0.4, height * 0.17, 0, Math.PI, 0)
    context.fill()
    context.fillStyle = '#121418'
    context.beginPath()
    context.ellipse(width / 2, gaugeBase - height * 0.01, width * 0.1, height * 0.035, 0, Math.PI, 0)
    context.fill()
    for (const [x, y, angle] of [
      [0.27, 0.13, -0.9],
      [0.5, 0.085, 0],
      [0.73, 0.13, 0.9],
    ]) {
      context.save()
      context.translate(width * x, height * y)
      context.rotate(angle)
      context.fillStyle = '#1d6a22'
      context.fillRect(-width * 0.025, -height * 0.02, width * 0.05, height * 0.04)
      context.restore()
    }
    context.strokeStyle = '#a8141a'
    context.lineWidth = width * 0.035
    context.beginPath()
    context.moveTo(width / 2, gaugeBase - height * 0.02)
    context.lineTo(width * 0.66, height * 0.13)
    context.stroke()
    context.fillStyle = '#1438c8'
    context.fillRect(width * 0.02, height * 0.25, width * 0.96, height * 0.53)
    context.fillStyle = '#f4f6fa'
    context.fillRect(width * 0.1, height * 0.28, width * 0.8, height * 0.47)
    context.fillStyle = '#c9ccd4'
    context.fillRect(width * 0.1, height * 0.64, width * 0.8, height * 0.11)
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.font = `900 ${width * 0.16}px Arial, Helvetica, sans-serif`
    for (const [n, glyph] of ['i', '2', '3'].entries()) {
      const left = width * (0.02 + n * 0.33)
      context.fillStyle = '#b8141a'
      context.fillRect(left, height * 0.81, width * 0.3, height * 0.19)
      circle(context, left + width * 0.15, height * 0.905, width * 0.11, '#f2f2f2')
      context.fillStyle = '#b8141a'
      context.fillText(glyph, left + width * 0.15, height * 0.91)
    }
  })

const buttonTexture = (lit: boolean): THREE.Texture =>
  canvasTexture(256, 256, (context, size) => {
    const r = size / 2
    circle(context, r, r, r * 0.98, lit ? '#d8f0ff' : '#5c7090')
    circle(context, r, r, r * 0.84, lit ? '#f4fbff' : '#8296b4')
    context.fillStyle = lit ? '#3cff3c' : '#22b422'
    context.beginPath()
    context.moveTo(r - r * 0.55, r - r * 0.35)
    context.lineTo(r + r * 0.55, r - r * 0.35)
    context.lineTo(r, r + r * 0.55)
    context.closePath()
    context.fill()
  })

export const elevatorShaft = (layout: ShaftLayout, control: string): THREE.Group => {
  const result = group('elevator', { x: layout.x, z: layout.z })
  const opening = layout.opening
  const start = Math.PI + opening / 2
  const sweepAngle = Math.PI * 2 - opening
  const white = plastic('#d6d9e0', { roughness: 0.55, clearcoat: 0.1, side: THREE.DoubleSide })
  result.add(
    mesh(
      lathe(
        [
          [layout.radius, 0],
          [layout.radius, layout.height + layout.band],
        ],
        96,
        start,
        sweepAngle,
      ),
      white,
      {},
      'cabin wall',
    ),
  )
  result.add(
    mesh(
      lathe(
        [
          [layout.radius - 0.06, 0],
          [layout.radius - 0.06, layout.height + layout.band],
        ],
        96,
        start,
        sweepAngle,
      ),
      white,
      {},
      'cabin inner wall',
    ),
  )
  const jamb = plastic('#5b6f8c', { roughness: 0.35 })
  for (const side of [-1, 1]) {
    const angle = Math.PI + (side * opening) / 2
    result.add(mesh(roundedBox(0.1, layout.height, 0.14, 0.02), jamb, { x: Math.sin(angle) * layout.radius, y: layout.height / 2, z: Math.cos(angle) * layout.radius, ry: angle }, 'door jamb'))
  }
  result.add(mesh(cylinder(layout.radius, 0.04, 0.01, 96), basic('#060608'), {}, 'cabin floor'))
  result.add(mesh(cylinder(layout.radius, 0.05, 0.01, 96), basic('#060608'), { y: layout.height + layout.band - 0.05 }, 'cabin ceiling'))
  result.add(mesh(tube(layout.bandRadius, layout.radius + 0.005, layout.band, 0.03, 96), plastic('#1239c4', { roughness: 0.3 }), { y: layout.height }, 'top band'))
  result.add(mesh(cylinder(layout.bandRadius, 0.06, 0.02, 96), plastic('#0c2a96', { roughness: 0.4 }), { y: layout.height + layout.band }, 'band cap'))
  const lintel = new THREE.RingGeometry(layout.radius - 0.07, layout.radius + 0.01, 48, 1, Math.PI / 2 - opening / 2, opening)
  lintel.rotateX(Math.PI / 2)
  result.add(mesh(lintel, plastic('#0c2a96', { roughness: 0.4, side: THREE.DoubleSide }), { y: layout.height }, 'lintel'))
  const lintelFace = lathe(
    [
      [layout.radius - 0.065, layout.height],
      [layout.radius - 0.065, layout.height + layout.band],
    ],
    48,
    Math.PI - opening / 2,
    opening,
  )
  result.add(mesh(lintelFace, plastic('#1239c4', { roughness: 0.3, side: THREE.DoubleSide }), {}, 'lintel face'))

  result.add(mesh(new THREE.PlaneGeometry(0.96, 1.79), decal(panelTexture(), { roughness: 0.55, clearcoat: 0.05 }), { x: 0.18, y: 2.11, z: Math.sqrt((layout.radius - 0.06) ** 2 - 0.68 ** 2) - 0.01, ry: Math.PI }, 'ride panel'))

  const button = group('down button', { y: layout.height + layout.band * 0.52, z: -layout.bandRadius - 0.01 })
  button.add(mesh(transform(cylinder(layout.band * 0.4, 0.06, 0.02, 48), { rx: -Math.PI / 2 }), plastic('#5d7392', { roughness: 0.45 })))
  button.add(tagPressed(mesh(new THREE.CircleGeometry(layout.band * 0.36, 48).rotateY(Math.PI), decal(buttonTexture(false), { roughness: 0.8, clearcoat: 0 }), { z: -0.062 }), false))
  button.add(tagPressed(mesh(new THREE.CircleGeometry(layout.band * 0.36, 48).rotateY(Math.PI), decal(buttonTexture(true), { emissive: 1.4, roughness: 0.8, clearcoat: 0 }), { z: -0.062 }), true))
  const buttonAngle = 0.35
  const pivot = group('button pivot', { ry: buttonAngle })
  pivot.add(button)
  result.add(pivot)

  const red = paint('#7a0c12', 0.5)
  const blue = plastic('#1747d8', { roughness: 0.32 })
  const [leftEdge, rightEdge] = layout.shaftOpening
  const shaftStart = Math.PI + rightEdge
  const shaftLength = Math.PI * 2 - rightEdge - leftEdge
  result.add(
    mesh(
      lathe(
        [
          [layout.shaftRadius, 0],
          [layout.shaftRadius, layout.canopy],
        ],
        96,
        shaftStart,
        shaftLength,
      ),
      paint('#7a0c12', 0.5),
      {},
      'shaft',
    ),
  )
  result.add(
    mesh(
      lathe(
        [
          [layout.shaftRadius + 0.2, layout.canopy],
          [layout.shaftRadius + 0.2, 0],
        ],
        96,
        shaftStart,
        shaftLength,
      ),
      red,
      {},
      'shaft outside',
    ),
  )
  for (const [angle, side] of [
    [Math.PI - leftEdge, 1],
    [Math.PI + rightEdge, -1],
  ]) {
    const column = group('shaft edge', { x: Math.sin(angle) * (layout.shaftRadius + 0.1), z: Math.cos(angle) * (layout.shaftRadius + 0.1) })
    column.add(mesh(roundedBox(0.18, layout.canopy, 0.3, 0.02), blue, { y: layout.canopy / 2 }))
    const teeth: THREE.BufferGeometry[] = []
    for (let y = 0.1; y < layout.canopy - 0.2; y += 0.42) {
      teeth.push(transform(roundedBox(0.16, 0.3, 0.26, 0.02), { x: side * 0.16, y: y + 0.15 }))
      teeth.push(transform(cylinder(0.07, 0.05, 0.01, 20), { x: side * 0.25, y: y + 0.15, rz: (-side * Math.PI) / 2 }))
    }
    column.add(mesh(merge(teeth), blue))
    result.add(column)
  }
  const ceilingRing = new THREE.RingGeometry(layout.bandRadius, layout.shaftRadius + 0.2, 128, 1)
  ceilingRing.rotateX(Math.PI / 2)
  result.add(mesh(ceilingRing, decal(ringTexture(layout.bandRadius, layout.shaftRadius + 0.2), { roughness: 0.5 }), { y: layout.canopy - 0.01 }, 'ceiling ring'))
  result.add(mesh(cylinder(layout.canopyRadius, 0.25, 0.04, 128), paint('#5e0a10', 0.55), { y: layout.canopy }, 'canopy'))
  const ring = new THREE.RingGeometry(layout.radius * 0.98, layout.ring, 128, 1)
  ring.rotateX(-Math.PI / 2)
  result.add(mesh(ring, decal(ringTexture(layout.radius, layout.ring), { roughness: 0.4 }), { y: 0.012 }, 'floor ring'))
  result.add(point('#fff2c8', 1.2, { x: 0.3, y: layout.height * 0.7, z: 0.2 }, { distance: 6, shadow: false }))
  return tagControl(result, control, undefined, {})
}
