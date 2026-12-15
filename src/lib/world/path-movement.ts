import { Line3, Quaternion, Vector3 } from 'three'
import type { Boundary } from '../assets/boundary.ts'
import { MAX_CLIMB_SLOPE } from './slope-limit.ts'

type PathPosition = { boundary: Boundary; position: Vector3 }

const floorAt = (boundary: Boundary, point: Vector3): Vector3 | null => {
  const origin = boundary.edges[0].getCCWVertex(boundary)
  const x = point.x - origin.x
  const z = point.z - origin.z
  for (const { pointA: a, pointB: b } of boundary.edges) {
    const ax = a.x - origin.x
    const az = a.z - origin.z
    const bx = b.x - origin.x
    const bz = b.z - origin.z
    const area = ax * bz - az * bx
    if (Math.abs(area) < 1e-10) {
      continue
    }
    const u = (x * bz - z * bx) / area
    const v = (z * ax - x * az) / area
    if (u >= -1e-8 && v >= -1e-8 && u + v <= 1 + 1e-8) {
      return point.clone().setY(origin.y + u * (a.y - origin.y) + v * (b.y - origin.y))
    }
  }
  return null
}

export const locatePath = (boundaries: readonly Boundary[], current: Boundary | null, feet: Vector3, flying: boolean): PathPosition | null => {
  const segment = new Line3()
  const candidate = new Vector3()
  if (current != null) {
    const position = floorAt(current, feet)
    if (position != null && Math.abs(position.y - feet.y) < 0.1) {
      return { boundary: current, position }
    }
    for (const edge of current.edges) {
      segment.set(edge.pointA, edge.pointB).closestPointToPoint(feet, true, candidate)
      if (candidate.distanceToSquared(feet) < 1e-10) {
        return { boundary: current, position: candidate }
      }
    }
  }

  let closest: PathPosition | null = null
  let distance = Number.POSITIVE_INFINITY
  for (const boundary of boundaries) {
    if (Boolean(boundary.flags & 4) !== flying || Math.abs(boundary.up.y) < 1e-6) {
      continue
    }
    const position = floorAt(boundary, feet)
    if (position != null) {
      const d = position.distanceToSquared(feet)
      if (d < distance) {
        closest = { boundary, position }
        distance = d
      }
      continue
    }
    for (const edge of boundary.edges) {
      segment.set(edge.pointA, edge.pointB).closestPointToPoint(feet, true, candidate)
      const d = candidate.distanceToSquared(feet)
      if (d < distance) {
        closest = { boundary, position: candidate.clone() }
        distance = d
      }
    }
  }
  return closest
}

export const walkOnPath = (start: PathPosition, displacement: Vector3): PathPosition => moveOnPath(start, displacement, true)

export const moveOnPath = (start: PathPosition, displacement: Vector3, walking = false): PathPosition => {
  let { boundary, position } = start
  const remaining = displacement.clone()
  for (let n = 0; n < 32 && remaining.lengthSq() > 1e-16; ++n) {
    const target = position.clone().add(remaining)
    const hit = boundary.intersect(position, target)
    if (hit == null) {
      return { boundary, position: floorAt(boundary, target) ?? position }
    }

    remaining.subVectors(target, hit.crossing)
    position = hit.crossing
    const { edge } = hit
    const next = edge.faceA === boundary ? edge.faceB : edge.faceA
    if (next != null && edge.isTraversableFromFace(boundary)) {
      const up = next.normal
      const across = remaining.clone().applyQuaternion(new Quaternion().setFromUnitVectors(boundary.normal, up))
      if (!walking || across.y >= -1e-8 || up.y >= Math.cos(MAX_CLIMB_SLOPE)) {
        remaining.copy(across)
        boundary = next
        position = floorAt(boundary, position) ?? position
        continue
      }
    }
    remaining.projectOnVector(edge.pointB.clone().sub(edge.pointA))
  }
  return { boundary, position }
}
