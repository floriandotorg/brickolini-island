import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { cylinder, extrude, merge, sphere, sweep } from '../../kit/geometry.ts'
import { plastic } from '../../kit/materials.ts'
import { along, basis } from './screen-space.ts'

export const HAND_YELLOW = '#ffd000'
export const SLEEVE_DEFAULT = '#f3f2ec'

export interface MinifigArmOptions {
  grip: THREE.Vector3
  axis: THREE.Vector3
  radius: number
  innerRadius?: number
  length?: number
  opening?: THREE.Vector3
  openingAngle?: number
  armEnd: THREE.Vector3
  armRadius: number
  shoulder: readonly THREE.Vector3[]
}

const handClip = (outer: number, inner: number, length: number, openingAngle: number): THREE.BufferGeometry => {
  const half = openingAngle / 2
  const shape = new THREE.Shape()
  shape.absarc(0, 0, outer, half, Math.PI * 2 - half, false)
  shape.absarc(0, 0, inner, Math.PI * 2 - half, half, true)
  shape.closePath()
  return extrude(shape, length, (outer - inner) * 0.4, 48).translate(0, 0, -length / 2)
}

export const minifigHandGeometry = (options: Pick<MinifigArmOptions, 'grip' | 'axis' | 'radius' | 'innerRadius' | 'length' | 'opening' | 'openingAngle' | 'armEnd'>): THREE.BufferGeometry => {
  const axis = options.axis.clone().normalize()
  const opening = (options.opening ?? options.grip.clone().sub(options.armEnd)).clone()
  opening.addScaledVector(axis, -opening.dot(axis)).normalize()
  const clip = handClip(options.radius, options.innerRadius ?? options.radius * 0.7, options.length ?? options.radius * 1.4, options.openingAngle ?? 1.1)
  return clip.applyMatrix4(new THREE.Matrix4().makeBasis(opening, new THREE.Vector3().crossVectors(axis, opening), axis).setPosition(options.grip))
}

export const minifigArm = (options: MinifigArmOptions): THREE.Group => {
  const toArm = options.armEnd.clone().sub(options.grip)
  const wrist = toArm.clone().normalize()
  const hand = mesh(minifigHandGeometry(options), plastic(HAND_YELLOW, { roughness: 0.3, clearcoat: 0.4 }), {}, 'hand')
  const pegStart = options.grip.clone().addScaledVector(wrist, options.radius * 0.6)
  const peg = mesh(along(cylinder(options.radius * 0.45, Math.max(0.001, toArm.length() - options.radius * 0.6), options.radius * 0.06, 32), pegStart, wrist), plastic(HAND_YELLOW, { roughness: 0.3, clearcoat: 0.4 }), {}, 'wrist')
  const path = [options.armEnd, ...options.shoulder]
  const sleeveMaterial = plastic(SLEEVE_DEFAULT, { roughness: 0.38, clearcoat: 0.3 })
  const start = path[1].clone().sub(path[0]).normalize()
  const cap = basis(sphere(options.armRadius, 48, 24).scale(0.85, 1, 1), start, Math.abs(start.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0), options.armEnd)
  const sleeve = mesh(merge([sweep(path, options.armRadius, 96, 40), cap]), sleeveMaterial, {}, 'sleeve')
  sleeve.userData.paint = 'sleeve'
  const framed = group('hand frame', {}, [hand])
  framed.userData.frame = true
  const arm = group('arm', {}, [framed, peg, sleeve])
  arm.userData.action = 'exit'
  arm.userData.press = { offset: [0, 0, 0] }
  return arm
}
