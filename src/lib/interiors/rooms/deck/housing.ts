import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { canvasTexture, circle } from '../../kit/decals.ts'
import { cylinder, merge, roundedBox, transform, wallArc } from '../../kit/geometry.ts'
import { decal, paint, plastic } from '../../kit/materials.ts'
import { buildCabin, CABIN_CENTER, CABIN_DOOR_HEIGHT, CABIN_RADIUS } from '../elevator/cabin.ts'
import { FLOOR_HEIGHTS, showCabinHeight } from '../elevator-sync.ts'
import { HOUSING_RADIUS } from './layout.ts'

export const DECK_ELEVATOR = 'deck elevator'
export const HOUSING_HEIGHT = 3.3

const OPENING = THREE.MathUtils.degToRad(40)
const BACK_OPENING = THREE.MathUtils.degToRad(46)

const ringTexture = (inner: number, outer: number): THREE.Texture =>
  canvasTexture(1024, 1024, (context, size) => {
    const r = size / 2
    const innerPx = (inner / outer) * r
    context.clearRect(0, 0, size, size)
    const segments = 12
    for (let n = 0; n < segments; ++n) {
      context.beginPath()
      context.arc(r, r, r * 0.96, (n * Math.PI * 2) / segments, ((n + 1) * Math.PI * 2) / segments)
      context.arc(r, r, innerPx, ((n + 1) * Math.PI * 2) / segments, (n * Math.PI * 2) / segments, true)
      context.closePath()
      const gradient = context.createRadialGradient(r, r, innerPx, r, r, r * 0.96)
      gradient.addColorStop(0, n % 2 === 0 ? '#c9b000' : '#6f9b12')
      gradient.addColorStop(1, n % 2 === 0 ? '#e8c80c' : '#9ab51a')
      context.fillStyle = gradient
      context.fill()
      context.strokeStyle = '#1a1a14'
      context.lineWidth = size * 0.004
      context.stroke()
    }
    context.strokeStyle = '#101014'
    context.lineWidth = size * 0.03
    context.beginPath()
    context.arc(r, r, r * 0.975, 0, Math.PI * 2)
    context.stroke()
  })

const buttonTexture = (): THREE.Texture =>
  canvasTexture(256, 256, (context, size) => {
    const r = size / 2
    circle(context, r, r, r * 0.98, '#5c7090')
    circle(context, r, r, r * 0.84, '#e4eef8')
    context.fillStyle = '#22b422'
    context.beginPath()
    context.moveTo(r - r * 0.55, r - r * 0.35)
    context.lineTo(r + r * 0.55, r - r * 0.35)
    context.lineTo(r, r + r * 0.55)
    context.closePath()
    context.fill()
  })

export const deckElevator = (axisZ: number): THREE.Group => {
  const result = group(DECK_ELEVATOR, { z: axisZ })
  const cabin = buildCabin()
  showCabinHeight(cabin, FLOOR_HEIGHTS[2])
  cabin.position.z = -CABIN_CENTER
  result.add(cabin)
  const red = paint('#7a0c12', 0.5)
  red.side = THREE.DoubleSide
  const blue = plastic('#1747d8', { roughness: 0.32 })
  for (const [from, to] of [
    [BACK_OPENING, Math.PI - OPENING],
    [Math.PI + OPENING, Math.PI * 2 - BACK_OPENING],
  ]) {
    result.add(mesh(wallArc(HOUSING_RADIUS, 0, HOUSING_HEIGHT, from, to), red, {}, 'housing'))
  }
  result.add(mesh(wallArc(HOUSING_RADIUS, 2.75, HOUSING_HEIGHT, -BACK_OPENING, BACK_OPENING), red, {}, 'housing back top'))
  result.add(mesh(wallArc(HOUSING_RADIUS, 0, 0.4, -BACK_OPENING, BACK_OPENING), red, {}, 'housing back sill'))
  for (const side of [1, -1]) {
    const angle = Math.PI + side * OPENING
    const column = group('housing edge', { x: Math.sin(angle) * HOUSING_RADIUS, z: Math.cos(angle) * HOUSING_RADIUS, ry: angle })
    column.add(mesh(roundedBox(0.3, HOUSING_HEIGHT, 0.26, 0.02), blue, { y: HOUSING_HEIGHT / 2 }))
    const teeth: THREE.BufferGeometry[] = []
    for (let y = 0.1; y < HOUSING_HEIGHT - 0.3; y += 0.42) {
      teeth.push(transform(roundedBox(0.26, 0.3, 0.16, 0.02), { z: 0.16, y: y + 0.15 }))
      teeth.push(transform(cylinder(0.07, 0.05, 0.01, 20), { z: 0.24, y: y + 0.15, rx: Math.PI / 2 }))
    }
    column.add(mesh(merge(teeth), blue))
    result.add(column)
  }
  const bandBottom = CABIN_DOOR_HEIGHT + 0.06
  const band = plastic('#1239c4', { roughness: 0.3, side: THREE.DoubleSide })
  result.add(mesh(wallArc(HOUSING_RADIUS + 0.03, bandBottom, HOUSING_HEIGHT, Math.PI - OPENING, Math.PI + OPENING), band, {}, 'door band'))
  const button = group('down button', { y: (bandBottom + HOUSING_HEIGHT) / 2, z: -HOUSING_RADIUS - 0.035 })
  button.add(mesh(transform(cylinder(0.3, 0.06, 0.02, 48), { rx: -Math.PI / 2 }), plastic('#5d7392', { roughness: 0.45 })))
  button.add(mesh(new THREE.CircleGeometry(0.27, 48).rotateY(Math.PI), decal(buttonTexture(), { roughness: 0.6, clearcoat: 0, emissive: 0.25 }), { z: -0.062 }))
  result.add(button)
  result.add(mesh(cylinder(HOUSING_RADIUS + 0.9, 0.22, 0.04, 96), paint('#5e0a10', 0.55), { y: HOUSING_HEIGHT }, 'canopy'))
  const floorRing = new THREE.RingGeometry(CABIN_RADIUS + 0.02, HOUSING_RADIUS + 0.75, 96, 1)
  floorRing.rotateX(-Math.PI / 2)
  result.add(mesh(floorRing, decal(ringTexture(CABIN_RADIUS + 0.02, HOUSING_RADIUS + 0.75), { roughness: 0.4 }), { y: 0.012 }, 'floor ring'))
  result.traverse(object => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = true
      object.receiveShadow = true
    }
  })
  return result
}
