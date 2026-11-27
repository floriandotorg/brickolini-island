import type * as THREE from 'three'
import { STUD } from '../../kit/bricks.ts'
import { cylinderProfile, extrude, lathe, merge, polygon, roundedBox, transform } from '../../kit/geometry.ts'

export interface KnobOptions {
  radius?: number
  height?: number
  pitch?: number
  offsetX?: number
  offsetZ?: number
}

export const knob = (radius = STUD * 0.3, height = STUD * 0.2): THREE.BufferGeometry => {
  const bevel = radius * 0.1
  return transform(lathe(cylinderProfile(radius, height + bevel, bevel, 4), 56, Math.PI), { y: -bevel })
}

export const knobs = (columns: number, rows: number, top: number, options: KnobOptions = {}): THREE.BufferGeometry => {
  const pitch = options.pitch ?? STUD
  const parts: THREE.BufferGeometry[] = []
  for (let n = 0; n < columns; ++n) {
    for (let m = 0; m < rows; ++m) {
      parts.push(transform(knob(options.radius, options.height), { x: (n - (columns - 1) / 2) * pitch + (options.offsetX ?? 0), y: top, z: (m - (rows - 1) / 2) * pitch + (options.offsetZ ?? 0) }))
    }
  }
  return merge(parts)
}

export interface Bounds {
  left: number
  right: number
  top: number
  bottom: number
  front: number
  back: number
}

export const block = (bounds: Bounds, radius = 0.025): THREE.BufferGeometry => transform(roundedBox(bounds.right - bounds.left, bounds.top - bounds.bottom, bounds.back - bounds.front, radius, 4), { x: (bounds.left + bounds.right) / 2, y: (bounds.top + bounds.bottom) / 2, z: -(bounds.front + bounds.back) / 2 })

export const plan = (points: readonly (readonly [x: number, depth: number])[], top: number, bottom: number, bevel = 0.02): THREE.BufferGeometry => transform(extrude(polygon(points.map(([x, depth]) => [x, -depth])), top - bottom, bevel), { rx: Math.PI / 2, y: top })
