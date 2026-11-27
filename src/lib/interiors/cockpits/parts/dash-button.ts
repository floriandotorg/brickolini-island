import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { cylinderProfile, lathe, planarUv, type Transform } from '../../kit/geometry.ts'
import { type Color, plastic, printed } from '../../kit/materials.ts'

export interface DashButtonOptions {
  radius: number
  height: number
  texture: THREE.Texture
  body: Color
  bevel?: number
  dome?: number
  name?: string
}

export const domeGeometry = (radius: number, rise: number): THREE.BufferGeometry => {
  const sphereRadius = (radius * radius + rise * rise) / (2 * rise)
  const theta = Math.asin(Math.min(1, radius / sphereRadius))
  const geometry = new THREE.SphereGeometry(sphereRadius, 64, 12, 0, Math.PI * 2, 0, theta)
  geometry.translate(0, rise - sphereRadius, 0)
  return planarUv(geometry, 'x', 'z', 1 / (2 * radius), -1 / (2 * radius), 0.5, 0.5)
}

export const flatFaceGeometry = (radius: number): THREE.BufferGeometry => new THREE.CircleGeometry(radius, 64).rotateX(-Math.PI / 2)

export const dashButton = (options: DashButtonOptions, t: Transform = {}): THREE.Group => {
  const bevel = options.bevel ?? options.radius * 0.12
  const body = mesh(lathe(cylinderProfile(options.radius, options.height, bevel, 4), 64), plastic(options.body, { roughness: 0.3 }), {}, 'button body')
  const faceRadius = options.radius - bevel * 0.7
  const faceMaterial = printed(options.texture, { roughness: 0.25, clearcoat: 0.5 })
  const face = mesh(options.dome != null ? domeGeometry(faceRadius, options.dome) : flatFaceGeometry(faceRadius), faceMaterial, { y: options.height + 0.0003 }, 'button face')
  face.castShadow = false
  return group(options.name ?? 'button', t, [body, face])
}
