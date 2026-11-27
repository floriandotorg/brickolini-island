import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import type { Transform } from '../../kit/geometry.ts'
import { plastic } from '../../kit/materials.ts'
import type { InteriorMeter } from '../../vehicle-interior.ts'

export const SPEED_FILL = '#bd0000'
export const FUEL_FILL = '#ffce00'

export const arrowShape = (length: number, shaft: number, headLength: number, headWidth: number): THREE.Shape => {
  const shape = new THREE.Shape()
  shape.moveTo(0, -shaft / 2)
  shape.lineTo(length - headLength, -shaft / 2)
  shape.lineTo(length - headLength, -headWidth / 2)
  shape.lineTo(length, 0)
  shape.lineTo(length - headLength, headWidth / 2)
  shape.lineTo(length - headLength, shaft / 2)
  shape.lineTo(0, shaft / 2)
  shape.closePath()
  return shape
}

export const barShape = (width: number, height: number, radius = Math.min(width, height) * 0.2): THREE.Shape => {
  const shape = new THREE.Shape()
  shape.moveTo(radius, 0)
  shape.lineTo(width - radius, 0)
  shape.quadraticCurveTo(width, 0, width, radius)
  shape.lineTo(width, height - radius)
  shape.quadraticCurveTo(width, height, width - radius, height)
  shape.lineTo(radius, height)
  shape.quadraticCurveTo(0, height, 0, height - radius)
  shape.lineTo(0, radius)
  shape.quadraticCurveTo(0, 0, radius, 0)
  return shape
}

export const dashMeter = (shape: THREE.Shape, kind: InteriorMeter, axis: 'x' | 'y', t: Transform = {}): THREE.Group => {
  const slotMaterial = plastic('#0b0c0d', { roughness: 0.5, clearcoat: 0.6 })
  slotMaterial.polygonOffset = true
  slotMaterial.polygonOffsetFactor = -1
  slotMaterial.polygonOffsetUnits = -1
  const slot = mesh(new THREE.ShapeGeometry(shape, 12), slotMaterial, {}, `${kind} meter slot`)
  const fillMaterial = plastic(kind === 'speed' ? SPEED_FILL : FUEL_FILL, { roughness: 0.35, emissive: kind === 'speed' ? SPEED_FILL : FUEL_FILL, emissiveIntensity: 0.35 })
  fillMaterial.polygonOffset = true
  fillMaterial.polygonOffsetFactor = -2
  fillMaterial.polygonOffsetUnits = -2
  const fill = mesh(new THREE.ShapeGeometry(shape, 12), fillMaterial, {}, `${kind} meter`)
  fill.userData.meter = kind
  fill.userData.meterAxis = axis
  for (const part of [slot, fill]) {
    part.castShadow = false
    part.userData.noShadow = true
  }
  return group(`${kind} meter`, t, [slot, fill])
}
