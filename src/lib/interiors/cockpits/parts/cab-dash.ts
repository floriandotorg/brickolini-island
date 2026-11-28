import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { cylinder, cylinderProfile, extrude, lathe, merge, roundedRect, sphere, type Transform, transform } from '../../kit/geometry.ts'
import { type Color, plastic, printed } from '../../kit/materials.ts'
import type { InteriorAction, InteriorMeter } from '../../vehicle-interior.ts'
import type { CabView } from './cab-view.ts'

export const RED_FACE: FaceStyle = { glyph: '#d4141c', ring: '#1b1b1d' }
export const GREEN_FACE: FaceStyle = { glyph: '#1f8a2c', ring: '#1f8a2c' }

export const SPEED_FILL = '#bd0000'
export const FUEL_FILL = '#ffce00'

const faceForward = (geometry: THREE.BufferGeometry): THREE.BufferGeometry => transform(geometry, { rx: Math.PI / 2 })

export interface TileOptions {
  radius: number
  face: THREE.Texture
  body?: Color
  base?: Color
  height?: number
}

export const iconTile = (options: TileOptions, t: Transform = {}): THREE.Group => {
  const height = options.height ?? options.radius * 0.28
  const base = mesh(faceForward(lathe(cylinderProfile(options.radius * 1.12, height * 0.55, height * 0.12, 4), 72)), plastic(options.base ?? '#8e9092', { roughness: 0.4 }), {}, 'tile base')
  const body = mesh(faceForward(lathe(cylinderProfile(options.radius, height, options.radius * 0.1, 5), 72)), plastic(options.body ?? '#a2a4a6', { roughness: 0.32, clearcoat: 0.3 }), {}, 'tile')
  const face = mesh(new THREE.CircleGeometry(options.radius * 0.9, 72), printed(options.face, { roughness: 0.3, clearcoat: 0.45 }), { z: height + 0.0004 }, 'tile face')
  face.castShadow = false
  return group('icon tile', t, [base, body, face])
}

export const tileMeter = (kind: InteriorMeter, options: Pick<TileOptions, 'radius' | 'height'>, outline: readonly (readonly [number, number])[]): THREE.Mesh => {
  const height = options.height ?? options.radius * 0.28
  const span = options.radius * 1.8
  const shape = new THREE.Shape()
  for (let n = 0; n < outline.length; ++n) {
    const x = (outline[n][0] - 0.5) * span
    const y = (0.5 - outline[n][1]) * span
    if (n === 0) {
      shape.moveTo(x, y)
    } else {
      shape.lineTo(x, y)
    }
  }
  shape.closePath()
  const color = kind === 'speed' ? SPEED_FILL : FUEL_FILL
  const material = plastic(color, { roughness: 0.35, emissive: color, emissiveIntensity: 0.25 })
  material.polygonOffset = true
  material.polygonOffsetFactor = -2
  material.polygonOffsetUnits = -2
  const fill = mesh(new THREE.ShapeGeometry(shape), material, { z: height + 0.0008 }, `${kind} meter`)
  fill.castShadow = false
  fill.userData.noShadow = true
  fill.userData.meter = kind
  fill.userData.meterAxis = kind === 'speed' ? 'x' : 'y'
  return fill
}

export interface FaceStyle {
  glyph: Color
  ring: Color
}

export interface InfoOptions {
  radius: number
  rest: FaceStyle
  pressed: FaceStyle
  height?: number
  action?: InteriorAction
  interactive?: boolean
}

export const flipper = (name: string, action: InteriorAction, height: number, front: THREE.Object3D[], back: THREE.Object3D[], push = height * 0.4, axis: 'x' | 'y' = 'y'): THREE.Group => {
  const backSide = group(`${name} pressed`, axis === 'y' ? { ry: Math.PI } : { rx: Math.PI }, back)
  const flip = group(name, { z: height / 2 }, [...front, backSide])
  flip.userData.action = action
  flip.userData.press = { offset: [0, 0, -push], rotation: axis === 'y' ? [0, Math.PI, 0] : [Math.PI, 0, 0] }
  return flip
}

const infoStem = (size: number): THREE.Shape => {
  const shape = new THREE.Shape()
  const s = size
  shape.moveTo(-0.13 * s, 0.1 * s)
  shape.lineTo(0.08 * s, 0.1 * s)
  shape.lineTo(0.08 * s, -0.36 * s)
  shape.quadraticCurveTo(0.08 * s, -0.39 * s, 0.11 * s, -0.4 * s)
  shape.lineTo(0.16 * s, -0.41 * s)
  shape.lineTo(0.16 * s, -0.47 * s)
  shape.lineTo(-0.17 * s, -0.47 * s)
  shape.lineTo(-0.17 * s, -0.41 * s)
  shape.lineTo(-0.12 * s, -0.4 * s)
  shape.quadraticCurveTo(-0.09 * s, -0.39 * s, -0.09 * s, -0.36 * s)
  shape.lineTo(-0.09 * s, 0.03 * s)
  shape.lineTo(-0.13 * s, 0.03 * s)
  shape.closePath()
  return shape
}

const infoFace = (options: InfoOptions, style: FaceStyle, height: number): THREE.Object3D[] => {
  const ring = mesh(new THREE.TorusGeometry(options.radius * 0.94, options.radius * 0.035, 12, 96), plastic(style.ring, { roughness: 0.3 }), { z: height / 2 - options.radius * 0.03 }, 'info ring')
  const glyphMaterial = plastic(style.glyph, { roughness: 0.22, clearcoat: 0.6 })
  const depth = options.radius * 0.16
  const stem = mesh(extrude(infoStem(options.radius * 1.75), depth, depth * 0.35, 6), glyphMaterial, { z: height / 2 - depth * 0.2, y: -options.radius * 0.04 }, 'info stem')
  const dot = mesh(sphere(options.radius * 0.25, 32, 20), glyphMaterial, { y: options.radius * 0.5, z: height / 2 + options.radius * 0.04, sz: 0.8 }, 'info dot')
  return [ring, stem, dot]
}

export const infoButton = (options: InfoOptions, t: Transform = {}): THREE.Group => {
  const height = options.height ?? options.radius * 0.3
  const body = mesh(transform(faceForward(lathe(cylinderProfile(options.radius, height, options.radius * 0.14, 6), 72)), { z: -height / 2 }), plastic('#f4f4f2', { roughness: 0.18, clearcoat: 0.7 }), {}, 'info body')
  const front = [body, ...infoFace(options, options.rest, height)]
  const button = options.interactive === false ? group('info', { z: height / 2 }, front) : flipper('info', options.action ?? 'info', height, front, infoFace(options, options.pressed, height), height * 0.35)
  return group('info button', t, [button])
}

export const speaker = (
  width: number,
  height: number,
  t: Transform = {},
  lamps: readonly (readonly [number, number])[] = [
    [-0.13, -0.3],
    [0.13, -0.3],
  ],
): THREE.Group => {
  const shell = sphere(0.5, 48, 32)
  const positions = shell.getAttribute('position')
  for (let n = 0; n < positions.count; ++n) {
    const y = positions.getY(n)
    const taper = 1 - (y + 0.5) * 0.18
    positions.setX(n, positions.getX(n) * taper)
  }
  shell.computeVertexNormals()
  const gray = plastic('#a7aaad', { roughness: 0.24, clearcoat: 0.5 })
  const housing = mesh(shell, gray, { sx: width, sy: height, sz: width * 0.5 }, 'speaker shell')
  const panel = mesh(sphere(0.5, 40, 24), plastic('#7c8084', { roughness: 0.35 }), { y: -height * 0.06, z: width * 0.09, sx: width * 0.72, sy: height * 0.74, sz: width * 0.3 }, 'speaker panel')
  const slotMaterial = plastic('#141517', { roughness: 0.6, clearcoat: 0 })
  const slots: THREE.BufferGeometry[] = []
  const slotWidths = [0.36, 0.5, 0.58, 0.5, 0.36]
  for (let n = 0; n < slotWidths.length; ++n) {
    const slotWidth = width * slotWidths[n]
    slots.push(transform(extrude(roundedRect(slotWidth, height * 0.045, height * 0.02), width * 0.08, width * 0.01, 6), { y: height * (0.2 - n * 0.085), z: width * 0.2 }))
  }
  const grille = mesh(merge(slots), slotMaterial, {}, 'speaker slots')
  const goldMaterial = plastic('#d79a12', { roughness: 0.25, clearcoat: 0.6, emissive: '#5a3400', emissiveIntensity: 0.4 })
  const darkMaterial = plastic('#3a2600', { roughness: 0.5 })
  const lights: THREE.Object3D[] = []
  for (const [lampX, lampY] of lamps) {
    const x = lampX * width
    const y = lampY * height
    lights.push(mesh(faceForward(cylinder(width * 0.075, width * 0.05, width * 0.012, 32)), goldMaterial, { x, y, z: width * 0.21 }, 'speaker light'))
    lights.push(mesh(faceForward(cylinder(width * 0.03, width * 0.055, width * 0.006, 24)), darkMaterial, { x, y, z: width * 0.21 }, 'speaker light center'))
  }
  return group('speaker', t, [housing, panel, grille, ...lights])
}

export const pixelShape = (view: CabView, points: readonly (readonly [number, number])[], depth: number, center: THREE.Vector3): THREE.BufferGeometry => {
  const shape = new THREE.Shape()
  for (let n = 0; n < points.length; ++n) {
    const point = view.at(points[n][0], points[n][1], depth).sub(center)
    if (n === 0) {
      shape.moveTo(point.x, point.y)
    } else {
      shape.lineTo(point.x, point.y)
    }
  }
  shape.closePath()
  return new THREE.ShapeGeometry(shape)
}

export const arrowPixels = (left: number, top: number, width: number, height: number): [number, number][] => {
  const shaftTop = top + height * 0.3
  const shaftBottom = top + height * 0.7
  const head = left + width - height * 1.05
  return [
    [left, shaftBottom],
    [head, shaftBottom],
    [head, top + height],
    [left + width, top + height / 2],
    [head, top],
    [head, shaftTop],
    [left, shaftTop],
  ]
}

export const barPixels = (left: number, top: number, width: number, height: number): [number, number][] => [
  [left, top + height],
  [left + width, top + height],
  [left + width, top],
  [left, top],
]

export const meterTrack = (view: CabView, kind: InteriorMeter, points: readonly (readonly [number, number])[], depth: number): THREE.Group => {
  let sumX = 0
  let sumY = 0
  for (const [x, y] of points) {
    sumX += x
    sumY += y
  }
  const center = view.at(sumX / points.length, sumY / points.length, depth)
  const track = mesh(pixelShape(view, points, depth, center), plastic('#0b0b0c', { roughness: 0.45, clearcoat: 0.2 }), {}, `${kind} track`)
  const fill = mesh(pixelShape(view, points, depth, center), plastic(kind === 'speed' ? SPEED_FILL : FUEL_FILL, { roughness: 0.35, emissive: kind === 'speed' ? SPEED_FILL : FUEL_FILL, emissiveIntensity: 0.25 }), { z: 0.0008 }, `${kind} meter`)
  track.castShadow = false
  fill.castShadow = false
  fill.userData.meter = kind
  fill.userData.meterAxis = kind === 'speed' ? 'x' : 'y'
  const result = group(`${kind} gauge`, {}, [track, fill])
  result.position.copy(center)
  return result
}
