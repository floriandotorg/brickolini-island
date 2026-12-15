import { type Intersection, Matrix3, Mesh, Vector3 } from 'three'
import type { Boundary } from '../assets/boundary.ts'
import { MAX_CLIMB_SLOPE } from './slope-limit.ts'
import { isWaterSurface } from './water.ts'

const MAX_STEP_DOWN = 0.3
const EDGE_TOLERANCE = 0.0005

type Stance = { position: Vector3; boundary?: Boundary }
type GroundAt = (feet: Vector3) => Intersection | undefined
type Sample = { position: Vector3; hit?: Intersection }

const groundNormal = (hit: Intersection | undefined) => hit?.face?.normal.clone().applyNormalMatrix(new Matrix3().getNormalMatrix(hit.object.matrixWorld))

const crossedEdge = (hit: Intersection | undefined, from: Vector3, to: Vector3): Vector3 | null => {
  if (hit?.face == null || !(hit.object instanceof Mesh)) {
    return null
  }
  const { object, face } = hit
  const points = [face.a, face.b, face.c].map(index => object.getVertexPosition(index, new Vector3()).applyMatrix4(object.matrixWorld))
  for (let n = 0; n < points.length; ++n) {
    const a = points[n]
    const edge = points[(n + 1) % points.length].clone().sub(a).setY(0)
    const side = (point: Vector3) => (point.x - a.x) * edge.z - (point.z - a.z) * edge.x
    const start = side(from)
    const end = side(to)
    if (start * end <= 0 && Math.abs(start - end) > 1e-9) {
      return edge
    }
  }
  return null
}

const contactTangent = (safe: Sample, blocked: Sample): Vector3 => {
  const normal = groundNormal(safe.hit)
  const contour = normal == null ? new Vector3() : new Vector3(normal.z, 0, -normal.x)
  if (safe.hit != null && blocked.hit != null && isWaterSurface(blocked.hit.object) && Math.abs(safe.hit.point.y - blocked.hit.point.y) < EDGE_TOLERANCE && contour.lengthSq() > 1e-12) {
    return contour
  }
  return crossedEdge(safe.hit, safe.position, blocked.position) ?? crossedEdge(blocked.hit, safe.position, blocked.position) ?? contour
}

const traceGround = (from: Vector3, target: Stance, groundAt: GroundAt) => {
  const path = target.boundary
  const travel = target.position.clone().sub(from).setY(0).length()
  const strides = Math.max(1, Math.ceil(travel / MAX_STEP_DOWN))
  let safe: Sample = { position: from }
  const sample = (point: Vector3) => {
    const hit = groundAt(path == null ? point.clone().setY(safe.position.y) : point)
    const position = path == null && hit != null ? hit.point : point
    const drop = safe.position.y - position.y
    const normal = drop > 1e-6 ? (path?.normal ?? groundNormal(hit)) : null
    const steep = normal != null && Math.abs(normal.y) < Math.cos(MAX_CLIMB_SLOPE)
    const blocked = (hit == null ? path == null : isWaterSurface(hit.object)) || drop > MAX_STEP_DOWN || steep
    return { position, hit, blocked }
  }
  for (let n = 1; n <= strides; ++n) {
    let next = sample(n === strides ? target.position : from.clone().lerp(target.position, n / strides))
    if (!next.blocked) {
      safe = next
      continue
    }
    safe.hit ??= groundAt(safe.position)
    let distance = Math.hypot(next.position.x - safe.position.x, next.position.z - safe.position.z)
    let fraction = EDGE_TOLERANCE / distance
    while (distance > EDGE_TOLERANCE) {
      const middle = sample(safe.position.clone().lerp(next.position, fraction))
      distance *= middle.blocked ? fraction : 1 - fraction
      fraction = 0.5
      if (middle.blocked) {
        next = middle
      } else {
        safe = middle
      }
    }
    return { position: safe.position, tangent: contactTangent(safe, next) }
  }
  return { position: safe.position, tangent: null }
}

export const walkAndSlide = <T extends Stance>(start: T, displacement: Vector3, move: (from: T, step: Vector3) => T, groundAt: GroundAt): T => {
  const target = move(start, displacement)
  const contact = traceGround(start.position, target, groundAt)
  if (contact.tangent == null) {
    return { ...target, position: contact.position }
  }
  const approach = contact.position.clone().sub(start.position)
  const slide = target.position.clone().sub(contact.position).projectOnVector(contact.tangent)
  if (slide.lengthSq() > 1e-12) {
    const along = move(start, approach.clone().add(slide))
    const result = traceGround(start.position, along, groundAt)
    if (result.tangent == null) {
      return { ...along, position: result.position }
    }
  }
  if (start.boundary == null || approach.lengthSq() === 0) {
    return { ...start, position: contact.position }
  }
  const stop = move(start, approach)
  return traceGround(start.position, stop, groundAt).tangent == null ? stop : start
}
