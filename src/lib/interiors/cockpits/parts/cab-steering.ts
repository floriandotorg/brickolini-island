import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { cylinder, cylinderProfile, extrude, lathe, merge, roundedRect, transform } from '../../kit/geometry.ts'
import { type Color, plastic, printed } from '../../kit/materials.ts'
import type { InteriorAction } from '../../vehicle-interior.ts'
import { flipper } from './cab-dash.ts'

export interface SteeringWheelOptions {
  radius: number
  rim: number
  hub: number
  face: THREE.Texture
  faceColor: Color
  pressedFace?: THREE.Texture
  pressedColor?: Color
  spokes?: readonly number[]
  steer?: number
  action?: InteriorAction
}

export interface SteeringWheel {
  wheel: THREE.Group
  horn: THREE.Group
}

const torus = (radius: number, tube: number): THREE.BufferGeometry => new THREE.TorusGeometry(radius, tube, 28, 120)

const spokeGeometry = (from: number, to: number, width: number, thickness: number, angle: number): THREE.BufferGeometry => {
  const length = to - from
  const shape = roundedRect(length, width, Math.min(width, thickness) * 0.45, from + length / 2, 0)
  const geometry = extrude(shape, thickness, thickness * 0.3, 8)
  geometry.translate(0, 0, -thickness / 2)
  return transform(geometry, { rz: angle })
}

export const steeringWheel = (options: SteeringWheelOptions): SteeringWheel => {
  const black = plastic('#121316', { roughness: 0.22, clearcoat: 0.6 })
  const spokeBlack = plastic('#2a2c30', { roughness: 0.35, clearcoat: 0.3 })
  const rim = mesh(torus(options.radius, options.rim), black, {}, 'rim')
  const spokeAngles = options.spokes ?? [Math.PI * 0.5 + 0.95, Math.PI * 0.5 - 0.95, -Math.PI * 0.5]
  const spokes = mesh(merge(spokeAngles.map(angle => spokeGeometry(options.hub * 0.8, options.radius - options.rim * 0.4, options.rim * 2.4, options.rim * 0.9, angle))), spokeBlack, { z: -options.rim * 0.35 }, 'spokes')
  const housingDepth = options.rim * 2.2
  const housing = mesh(transform(lathe(cylinderProfile(options.hub * 1.32, housingDepth, options.hub * 0.18, 5), 64), { rx: Math.PI / 2, z: -housingDepth * 0.65 }), black, {}, 'hub housing')
  const column = mesh(transform(cylinder(options.hub * 0.55, options.radius * 1.4, options.hub * 0.05, 32), { rx: -Math.PI / 2, z: -housingDepth * 0.5 }), black, {}, 'column')
  const buttonDepth = options.rim * 1.1
  const side = (color: Color, texture: THREE.Texture): THREE.Object3D[] => {
    const half = mesh(transform(lathe(cylinderProfile(options.hub, buttonDepth / 2, options.hub * 0.12, 5), 64), { rx: Math.PI / 2 }), plastic(color, { roughness: 0.3, clearcoat: 0.5 }), {}, 'horn button')
    const face = mesh(new THREE.CircleGeometry(options.hub * 0.93, 64), printed(texture, { roughness: 0.28, clearcoat: 0.6 }), { z: buttonDepth / 2 + 0.0004 }, 'horn face')
    face.castShadow = false
    return [half, face]
  }
  const horn = options.pressedFace == null ? group('horn', { z: buttonDepth / 2 }, side(options.faceColor, options.face)) : flipper('horn', options.action ?? 'horn', buttonDepth, side(options.faceColor, options.face), side(options.pressedColor ?? options.faceColor, options.pressedFace), buttonDepth * 0.45)
  horn.position.z += housingDepth * 0.35 - buttonDepth * 0.5
  const wheel = group('steering wheel', {}, [rim, spokes, housing, column, horn])
  wheel.userData.steer = options.steer ?? 0.55
  wheel.userData.steerAxis = [0, 0, 1]
  return { wheel, horn }
}
