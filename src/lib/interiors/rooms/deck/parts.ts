import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { arrowSign } from '../../kit/decals.ts'
import { cylinder, extrude, sweep, transform } from '../../kit/geometry.ts'
import { plastic, printed } from '../../kit/materials.ts'
import { tagControl } from '../../tags.ts'

export const RAIL = '#4cb2f2'
export const POST = '#93a8cc'
export const STEM = '#a6cdf0'
export const FLOOR = '#2a3748'
export const COLLAR = '#1f4a86'
export const FRAME = '#0d3556'

export const RAIL_TOP = 0.77

export interface DeckPlan {
  x: number
  z: number
  halfX: number
  halfZ: number
  radii: { pp: number; mp: number; mm: number; pm: number }
}

interface LoopPoint {
  point: THREE.Vector2
  normal: THREE.Vector2
}

const planLoop = (plan: DeckPlan, offset: (normal: THREE.Vector2) => number, step = 0.04): LoopPoint[] => {
  const corners: [number, number, number, number][] = [
    [plan.x + plan.halfX - plan.radii.pp, plan.z + plan.halfZ - plan.radii.pp, plan.radii.pp, 0],
    [plan.x - plan.halfX + plan.radii.mp, plan.z + plan.halfZ - plan.radii.mp, plan.radii.mp, Math.PI / 2],
    [plan.x - plan.halfX + plan.radii.mm, plan.z - plan.halfZ + plan.radii.mm, plan.radii.mm, Math.PI],
    [plan.x + plan.halfX - plan.radii.pm, plan.z - plan.halfZ + plan.radii.pm, plan.radii.pm, Math.PI * 1.5],
  ]
  const centers: { point: THREE.Vector2; normal: THREE.Vector2 }[] = []
  for (const [n, [cx, cz, radius, start]] of corners.entries()) {
    const arcSteps = Math.max(8, Math.ceil(((Math.PI / 2) * radius) / step))
    for (let m = 0; m <= arcSteps; ++m) {
      const angle = start + (m / arcSteps) * (Math.PI / 2)
      const normal = new THREE.Vector2(Math.cos(angle), Math.sin(angle))
      centers.push({ point: new THREE.Vector2(cx, cz).addScaledVector(normal, radius), normal })
    }
    const [nextX, nextZ, nextRadius, nextStart] = corners[(n + 1) % 4]
    const from = centers[centers.length - 1].point
    const normal = centers[centers.length - 1].normal
    const to = new THREE.Vector2(nextX, nextZ).addScaledVector(new THREE.Vector2(Math.cos(nextStart), Math.sin(nextStart)), nextRadius)
    const lineSteps = Math.ceil(from.distanceTo(to) / step)
    for (let m = 1; m < lineSteps; ++m) {
      centers.push({ point: from.clone().lerp(to, m / lineSteps), normal: normal.clone() })
    }
  }
  return centers.map(({ point, normal }) => ({ point: point.clone().addScaledVector(normal, offset(normal)), normal }))
}

export const deckFloor = (plan: DeckPlan, edge: number, material: THREE.Material): THREE.Mesh => {
  const outline = planLoop(plan, () => edge, 0.08).map(({ point }) => point)
  const geometry = extrude(new THREE.Shape(outline), 0.3, 0.02, 24)
  geometry.rotateX(Math.PI / 2)
  return mesh(geometry, material, {}, 'deck floor')
}

export interface SignOptions {
  base: THREE.Vector3
  disc: THREE.Vector3
  radius: number
  direction: 'left' | 'right'
  control: string
  bend?: number
  yaw?: number
}

export const signPost = (options: SignOptions): THREE.Group => {
  const result = group(`${options.direction} sign`)
  const collarHeight = options.radius * 1.1
  const collarRadius = options.radius * 0.8
  const collar = plastic(COLLAR, { roughness: 0.4 })
  result.add(mesh(cylinder(collarRadius, collarHeight, 0.035, 48), collar, { x: options.base.x, y: options.base.y - collarHeight, z: options.base.z }, 'collar'))
  result.add(mesh(cylinder(collarRadius * 0.75, 0.05, 0.02, 48), collar, { x: options.base.x, y: options.base.y, z: options.base.z }, 'collar cap'))
  const start = options.base.clone().setY(options.base.y + 0.02)
  const end = options.disc.clone().setY(options.disc.y - options.radius * 0.7)
  const lean = end.clone().sub(start)
  const lower = start.clone().add(new THREE.Vector3(lean.x * 0.3, lean.y * 0.3, lean.z * 0.3))
  const upper = start.clone().add(new THREE.Vector3(lean.x * (0.7 + (options.bend ?? 0)), lean.y * 0.7, lean.z * 0.7))
  result.add(mesh(sweep([start, lower, upper, end], options.radius * 0.26, 48, 24), plastic(STEM, { roughness: 0.4, clearcoat: 0.1 }), {}, 'stem'))
  const disc = group('disc', { x: options.disc.x, y: options.disc.y, z: options.disc.z, ry: options.yaw ?? 0 })
  disc.add(mesh(transform(cylinder(options.radius, 0.06, 0.02, 64), { rx: Math.PI / 2 }), plastic('#a9bdd8', { roughness: 0.45, clearcoat: 0.1 })))
  disc.add(mesh(new THREE.CircleGeometry(options.radius * 0.97, 64), printed(arrowSign(options.direction, 512, { arrow: '#a50d14', background: '#e4ebf3', ring: '#c2d2e6' }), { roughness: 0.7, clearcoat: 0 }), { z: -0.003, ry: Math.PI }, 'arrow'))
  result.add(disc)
  tagControl(result, options.control, undefined, { offset: [0, -0.03, 0] })
  return result
}
