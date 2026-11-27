import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { extrude, planarUv, type Transform } from '../../kit/geometry.ts'
import { type Color, plastic, printed } from '../../kit/materials.ts'

export const archShape = (width: number, height: number): THREE.Shape => {
  const radius = width / 2
  const shape = new THREE.Shape()
  shape.moveTo(-radius, 0)
  shape.lineTo(radius, 0)
  shape.lineTo(radius, height - radius)
  shape.absarc(0, height - radius, radius, 0, Math.PI, false)
  shape.lineTo(-radius, 0)
  return shape
}

export const archTile = (options: { width: number; height: number; depth: number; body: Color; face: THREE.Texture; name: string }, t: Transform = {}): THREE.Group => {
  const bevel = Math.min(options.depth * 0.3, options.width * 0.06)
  const body = mesh(extrude(archShape(options.width, options.height), options.depth, bevel, 48).translate(0, 0, -options.depth), plastic(options.body, { roughness: 0.3, clearcoat: 0.4 }), {}, `${options.name} body`)
  const inset = bevel * 0.9
  const faceGeometry = new THREE.ShapeGeometry(archShape(options.width - inset * 2, options.height - inset * 2), 48).translate(0, inset, 0.0004)
  planarUv(faceGeometry, 'x', 'y', 1 / options.width, 1 / options.height, 0.5, 0)
  const face = mesh(faceGeometry, printed(options.face, { roughness: 0.28, clearcoat: 0.4 }), {}, `${options.name} face`)
  face.castShadow = false
  return group(options.name, t, [body, face])
}
