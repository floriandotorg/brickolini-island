import * as THREE from 'three'
import { mesh } from '../../kit/bricks.ts'
import { cylinder, tube } from '../../kit/geometry.ts'
import { plastic } from '../../kit/materials.ts'
import { POST, RAIL, RAIL_TOP } from './parts.ts'
import { type DeckView, toPixel } from './view.ts'

const RAIL_THICKNESS = 0.07
const LOWER_TOP = 0.117
const SAMPLES = 1200
const MAX_POSTS = 90
const MAX_STUDS = 4

export interface RailPlan {
  x: number
  z: number
  halfX: number
  halfZ: number
  radius: number
  phase: number
}

export interface RailProfile {
  width: number
  lowerOuter: number
  lowerInner: number
  postInset: number
  spacing: number
  post: number
  stud: number
}

export interface RailVariant {
  plan: RailPlan
  profile: RailProfile
  studs: readonly number[]
  exclude: (point: THREE.Vector2) => boolean
  toWorld: (point: THREE.Vector3) => THREE.Vector3
  view: DeckView
  posts: readonly (readonly [number, number])[]
}

const planLength = (plan: RailPlan, offset: number): number => {
  const r = Math.max(0.01, plan.radius + offset)
  return 4 * (plan.halfX + offset - r) + 4 * (plan.halfZ + offset - r) + 2 * Math.PI * r
}

const planPoint = (plan: RailPlan, offset: number, t: number): THREE.Vector2 => {
  const hx = plan.halfX + offset
  const hz = plan.halfZ + offset
  const r = Math.max(0.01, plan.radius + offset)
  const straightX = 2 * (hx - r)
  const straightZ = 2 * (hz - r)
  const arc = (Math.PI / 2) * r
  const segments: [number, (u: number) => THREE.Vector2][] = [
    [straightX, u => new THREE.Vector2(plan.x + hx - r - u, plan.z + hz)],
    [arc, u => new THREE.Vector2(plan.x - hx + r - Math.sin(u / r) * r, plan.z + hz - r + Math.cos(u / r) * r)],
    [straightZ, u => new THREE.Vector2(plan.x - hx, plan.z + hz - r - u)],
    [arc, u => new THREE.Vector2(plan.x - hx + r - Math.cos(u / r) * r, plan.z - hz + r - Math.sin(u / r) * r)],
    [straightX, u => new THREE.Vector2(plan.x - hx + r + u, plan.z - hz)],
    [arc, u => new THREE.Vector2(plan.x + hx - r + Math.sin(u / r) * r, plan.z - hz + r - Math.cos(u / r) * r)],
    [straightZ, u => new THREE.Vector2(plan.x + hx, plan.z - hz + r + u)],
    [arc, u => new THREE.Vector2(plan.x + hx - r + Math.cos(u / r) * r, plan.z + hz - r + Math.sin(u / r) * r)],
  ]
  const total = segments.reduce((sum, [length]) => sum + length, 0)
  let remaining = (((t + straightX / 2) % total) + total) % total
  for (const [length, at] of segments) {
    if (remaining <= length) {
      return at(remaining)
    }
    remaining -= length
  }
  return segments[0][1](0)
}

const roundedProfile = (inner: number, outer: number, bottom: number, top: number, radius: number): THREE.Vector2[] => {
  const points: THREE.Vector2[] = []
  const corners: [number, number, number][] = [
    [outer - radius, top - radius, 0],
    [inner + radius, top - radius, Math.PI / 2],
    [inner + radius, bottom + radius, Math.PI],
    [outer - radius, bottom + radius, Math.PI * 1.5],
  ]
  for (const [cx, cy, start] of corners) {
    for (let n = 0; n <= 3; ++n) {
      const angle = start + (n / 3) * (Math.PI / 2)
      points.push(new THREE.Vector2(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius))
    }
  }
  return points
}

interface Part {
  positions: number[]
  indices: number[]
}

const sweep = (variant: RailVariant, profile: THREE.Vector2[]): Part => {
  const positions: number[] = []
  const indices: number[] = []
  const length = planLength(variant.plan, 0)
  const center = new THREE.Vector2(variant.plan.x, variant.plan.z)
  for (let n = 0; n < SAMPLES; ++n) {
    const t = (n * length) / SAMPLES
    const point = planPoint(variant.plan, 0, t)
    const ahead = planPoint(variant.plan, 0, t + 0.01)
    const tangent = ahead.sub(point).normalize()
    const normal = new THREE.Vector2(-tangent.y, tangent.x)
    if (normal.dot(point.clone().sub(center)) < 0) {
      normal.negate()
    }
    const hidden = variant.exclude(point) || point.y < -1.2
    const mid = profile.reduce((sum, vertex) => sum.add(vertex), new THREE.Vector2()).divideScalar(profile.length)
    for (const vertex of profile) {
      const at = hidden ? mid : vertex
      const world = variant.toWorld(new THREE.Vector3(point.x + normal.x * at.x, at.y, point.y + normal.y * at.x))
      positions.push(world.x, world.y, world.z)
    }
  }
  const count = profile.length
  for (let n = 0; n < SAMPLES; ++n) {
    const next = (n + 1) % SAMPLES
    for (let m = 0; m < count; ++m) {
      const a = n * count + m
      const b = n * count + ((m + 1) % count)
      const c = next * count + m
      const d = next * count + ((m + 1) % count)
      indices.push(a, b, c, b, d, c)
    }
  }
  return { positions, indices }
}

const placed = (geometry: THREE.BufferGeometry, variant: RailVariant, at: THREE.Vector3, visible: boolean): Part => {
  const source = geometry.getAttribute('position')
  const positions: number[] = []
  const local = new THREE.Vector3()
  for (let n = 0; n < source.count; ++n) {
    local.fromBufferAttribute(source, n)
    const world = variant.toWorld(visible ? local.clone().add(at) : at.clone())
    positions.push(world.x, world.y, world.z)
  }
  const index = geometry.getIndex()
  const indices = index == null ? Array.from({ length: source.count }, (_, n) => n) : Array.from(index.array)
  geometry.dispose()
  return { positions, indices }
}

const postGeometry = (radius: number): THREE.BufferGeometry[] => {
  const height = RAIL_TOP - RAIL_THICKNESS - LOWER_TOP
  const ring = (outer: number, size: number, y: number): THREE.BufferGeometry => tube(outer, radius * 0.9, size, size * 0.2, 24).translate(0, y, 0)
  return [cylinder(radius, height, 0.01, 20), ring(radius * 1.55, 0.06, 0), ring(radius * 1.35, 0.04, height - 0.04)]
}

const inFrame = (view: DeckView, point: THREE.Vector2): boolean => {
  if (point.y < 0.1) {
    return false
  }
  const [x, y] = toPixel(view, new THREE.Vector3(point.x, 0.45, point.y))
  return x > -10 && x < 650 && y > -10 && y < 490
}

const postPoints = (variant: RailVariant): THREE.Vector2[] => {
  const { plan, profile } = variant
  const length = planLength(plan, -profile.postInset)
  const count = Math.round(length / profile.spacing)
  const generated: THREE.Vector2[] = []
  for (let n = 0; n < count; ++n) {
    const point = planPoint(plan, -profile.postInset, plan.phase + (n * length) / count)
    if (point.y >= -0.4 && !variant.exclude(point) && !inFrame(variant.view, point)) {
      generated.push(point)
    }
  }
  return [...variant.posts.map(([x, z]) => new THREE.Vector2(x, z)), ...generated].slice(0, MAX_POSTS)
}

const posts = (variant: RailVariant): Part[] => {
  const points = postPoints(variant)
  const parts: Part[] = []
  for (let n = 0; n < MAX_POSTS; ++n) {
    const point = points[n]
    const at = point == null ? new THREE.Vector3(variant.plan.x, LOWER_TOP, variant.plan.z) : new THREE.Vector3(point.x, LOWER_TOP, point.y)
    for (const geometry of postGeometry(variant.profile.post)) {
      parts.push(placed(geometry, variant, at, point != null))
    }
  }
  return parts
}

const studs = (variant: RailVariant): Part[] =>
  Array.from({ length: MAX_STUDS }, (_, n) => {
    const t = variant.studs[n]
    const point = planPoint(variant.plan, -variant.profile.width * 0.55, t ?? 0)
    const size = variant.profile.stud
    return placed(tube(size, size * 0.63, size * 0.55, size * 0.1, 32), variant, new THREE.Vector3(point.x, RAIL_TOP, point.y), t != null)
  })

const combine = (parts: Part[]): { positions: Float32Array; indices: number[] } => {
  const positions: number[] = []
  const indices: number[] = []
  for (const part of parts) {
    const offset = positions.length / 3
    for (const value of part.positions) {
      positions.push(value)
    }
    for (const index of part.indices) {
      indices.push(index + offset)
    }
  }
  return { positions: new Float32Array(positions), indices }
}

const normalsOf = (positions: Float32Array, indices: number[]): Float32Array => {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const normal = geometry.getAttribute('normal').array
  geometry.dispose()
  return new Float32Array(normal)
}

const morphMesh = (variants: { positions: Float32Array; indices: number[] }[], active: number, material: THREE.Material, name: string): THREE.Mesh => {
  const geometry = new THREE.BufferGeometry()
  const normals = variants.map(variant => normalsOf(variant.positions, variant.indices))
  geometry.setAttribute('position', new THREE.BufferAttribute(variants[active].positions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals[active], 3))
  geometry.setIndex(variants[0].indices)
  geometry.morphAttributes.position = variants.map(variant => new THREE.BufferAttribute(variant.positions, 3))
  geometry.morphAttributes.normal = normals.map(normal => new THREE.BufferAttribute(normal, 3))
  geometry.computeBoundingSphere()
  const result = mesh(geometry, material, {}, name)
  result.morphTargetInfluences = variants.map((_, n) => (n === active ? 1 : 0))
  result.frustumCulled = false
  return result
}

export const morphRailing = (variants: readonly RailVariant[], active: number): THREE.Group => {
  const result = new THREE.Group()
  result.name = 'railing'
  const rails = variants.map(variant => combine([sweep(variant, roundedProfile(-variant.profile.width, 0, RAIL_TOP - RAIL_THICKNESS, RAIL_TOP, 0.025)), sweep(variant, roundedProfile(-variant.profile.lowerInner, -variant.profile.lowerOuter, 0, LOWER_TOP, 0.03))]))
  result.add(morphMesh(rails, active, plastic(RAIL, { roughness: 0.3 }), 'rails'))
  const postsMesh = morphMesh(
    variants.map(variant => combine([...posts(variant), ...studs(variant)])),
    active,
    plastic(POST, { roughness: 0.35 }),
    'posts',
  )
  postsMesh.castShadow = false
  result.add(postsMesh)
  return result
}
