import * as THREE from 'three'
import { cylinderProfile, extrude, lathe, merge, reusedGeometry, roundedBox, type Transform, transform } from './geometry.ts'

export const STUD = 0.32
export const PLATE = 0.128
export const BRICK = PLATE * 3
const GAP = STUD * 0.012
const BEVEL = STUD * 0.04
const STUD_RADIUS = STUD * 0.3
const STUD_HEIGHT = STUD * 0.2

export interface BrickScale {
  stud?: number
}

const studGeometry = (scale: number, hollow: boolean): THREE.BufferGeometry => reusedGeometry(`stud:${scale}:${hollow}`, () => buildStud(scale, hollow))

const buildStud = (scale: number, hollow: boolean): THREE.BufferGeometry => {
  const radius = STUD_RADIUS * scale
  const height = STUD_HEIGHT * scale
  const bevel = radius * 0.12
  if (!hollow) {
    return lathe([...cylinderProfile(radius, height + bevel, bevel, 3).map(([x, y]): [number, number] => [x, y - bevel])], 28)
  }
  const inner = radius * 0.62
  return lathe(
    [
      [inner, height * 0.6],
      [inner, height - bevel * 0.4],
      [inner + bevel * 0.4, height],
      [radius - bevel, height],
      [radius, height - bevel],
      [radius, -bevel],
    ],
    28,
  )
}

export const studs = (columns: number, rows: number, top: number, options: { scale?: number; hollow?: boolean; offsetX?: number; offsetZ?: number } = {}): THREE.BufferGeometry[] => {
  const scale = options.scale ?? 1
  const pitch = STUD * scale
  const result: THREE.BufferGeometry[] = []
  for (let n = 0; n < columns; ++n) {
    for (let m = 0; m < rows; ++m) {
      result.push(transform(studGeometry(scale, options.hollow ?? false), { x: (n - (columns - 1) / 2) * pitch + (options.offsetX ?? 0), y: top, z: (m - (rows - 1) / 2) * pitch + (options.offsetZ ?? 0) }))
    }
  }
  return result
}

export interface BrickOptions {
  studs?: boolean
  scale?: number
  hollowStuds?: boolean
}

const optionsKey = (options: BrickOptions): string => `${options.scale ?? 1}:${options.studs ?? true}:${options.hollowStuds ?? false}`

export const brickGeometry = (columns: number, rows: number, plates: number, options: BrickOptions = {}): THREE.BufferGeometry =>
  reusedGeometry(`brick:${columns}:${rows}:${plates}:${optionsKey(options)}`, () => {
    const scale = options.scale ?? 1
    const width = columns * STUD * scale - GAP * 2 * scale
    const depth = rows * STUD * scale - GAP * 2 * scale
    const height = plates * PLATE * scale - GAP * scale
    const body = transform(roundedBox(width, height, depth, BEVEL * scale, 2), { y: height / 2 })
    return options.studs === false ? body : merge([body, ...studs(columns, rows, height, { scale, hollow: options.hollowStuds })])
  })

export const roundBrickGeometry = (diameter: number, plates: number, options: BrickOptions = {}): THREE.BufferGeometry =>
  reusedGeometry(`round-brick:${diameter}:${plates}:${optionsKey(options)}`, () => {
    const scale = options.scale ?? 1
    const radius = (diameter * STUD * scale) / 2 - GAP * scale
    const height = plates * PLATE * scale - GAP * scale
    const body = lathe(cylinderProfile(radius, height, BEVEL * scale * 1.2), 48)
    return options.studs === false ? body : merge([body, ...studs(1, 1, height, { scale, hollow: options.hollowStuds })])
  })

export const slopeGeometry = (columns: number, rows: number, plates: number, options: BrickOptions & { flat?: number; lip?: number } = {}): THREE.BufferGeometry =>
  reusedGeometry(`slope:${columns}:${rows}:${plates}:${optionsKey(options)}:${options.flat ?? 1}:${options.lip ?? 0.5}`, () => {
    const scale = options.scale ?? 1
    const width = columns * STUD * scale - GAP * 2 * scale
    const depth = rows * STUD * scale - GAP * 2 * scale
    const height = plates * PLATE * scale - GAP * scale
    const flat = (options.flat ?? 1) * STUD * scale - GAP * scale
    const lip = Math.min((options.lip ?? 0.5) * PLATE * scale, height)
    const shape = new THREE.Shape()
    shape.moveTo(-depth / 2, 0)
    shape.lineTo(depth / 2, 0)
    shape.lineTo(depth / 2, height)
    shape.lineTo(depth / 2 - flat, height)
    shape.lineTo(-depth / 2, lip)
    shape.closePath()
    const body = extrude(shape, width, BEVEL * scale * 0.8, 4)
    transform(body, { z: -width / 2 })
    body.rotateY(Math.PI / 2)
    const parts = [body]
    if (options.studs !== false && (options.flat ?? 1) > 0) {
      const flatRows = Math.round(options.flat ?? 1)
      for (const stud of studs(columns, flatRows, height, { scale, hollow: options.hollowStuds })) {
        parts.push(transform(stud, { z: depth / 2 - (flatRows * STUD * scale) / 2 }))
      }
    }
    return merge(parts)
  })

export const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, t: Transform = {}, name = ''): THREE.Mesh => {
  const result = new THREE.Mesh(geometry, material)
  result.name = name
  place(result, t)
  result.castShadow = true
  result.receiveShadow = true
  return result
}

export const place = <T extends THREE.Object3D>(object: T, t: Transform): T => {
  object.position.set(t.x ?? 0, t.y ?? 0, t.z ?? 0)
  object.rotation.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0, 'YXZ')
  object.scale.set(t.sx ?? t.s ?? 1, t.sy ?? t.s ?? 1, t.sz ?? t.s ?? 1)
  return object
}

export const group = (name: string, t: Transform = {}, children: THREE.Object3D[] = []): THREE.Group => {
  const result = new THREE.Group()
  result.name = name
  place(result, t)
  for (const child of children) {
    result.add(child)
  }
  return result
}
