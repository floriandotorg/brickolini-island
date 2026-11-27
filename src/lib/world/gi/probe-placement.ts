import * as THREE from 'three'
import type { MeshBVH } from 'three-mesh-bvh'
import { sphericalFibonacci } from './probe-math.ts'

export type ProbeState = 'active' | 'idle' | 'buried'
export type ProbePlacement = { position: THREE.Vector3; state: ProbeState }

type ProbeHit = { direction: THREE.Vector3; distance: number; backface: boolean }

const directions = Array.from({ length: 32 }, (_, n) => sphericalFibonacci(n, 32))
const buriedFraction = 0.25
const clearance = 0.6
const escapeMargin = 0.3
const maximumShift = 0.45
const escapeAttempts = 3
const ray = new THREE.Ray()
const nearest = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 }

const castProbeRays = (bvh: MeshBVH, position: THREE.Vector3, reach: number): ProbeHit[] => {
  const surface = bvh.geometry.getAttribute('surface')
  const hits: ProbeHit[] = []
  for (const direction of directions) {
    ray.origin.copy(position)
    ray.direction.copy(direction)
    const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, reach)
    if (hit?.face == null) {
      continue
    }
    const doubleSided = surface != null && surface.getW(hit.face.a) > 0.5
    hits.push({ direction, distance: hit.distance, backface: !doubleSided && hit.face.normal.dot(direction) > 0 })
  }
  return hits
}

const closest = (hits: ProbeHit[]): ProbeHit | null => hits.reduce<ProbeHit | null>((best, hit) => (best == null || hit.distance < best.distance ? hit : best), null)

export const placeProbe = (bvh: MeshBVH, nominal: THREE.Vector3, spacing: THREE.Vector3): ProbePlacement => {
  const reach = spacing.length()
  if (bvh.closestPointToPoint(nominal, nearest, 0, reach) == null) {
    return { position: nominal.clone(), state: 'idle' }
  }
  const limit = spacing.clone().multiplyScalar(maximumShift)
  const lower = nominal.clone().sub(limit)
  const upper = nominal.clone().add(limit)
  const position = nominal.clone()
  for (let attempt = 0; attempt <= escapeAttempts; ++attempt) {
    const backfaces = castProbeRays(bvh, position, reach * 2).filter(hit => hit.backface)
    if (backfaces.length <= directions.length * buriedFraction) {
      const surface = bvh.closestPointToPoint(position, nearest, 0, clearance)
      if (surface != null && surface.distance > 0.0001) {
        position.addScaledVector(position.clone().sub(surface.point).normalize(), clearance - surface.distance).clamp(lower, upper)
      }
      return { position, state: 'active' }
    }
    const exit = closest(backfaces)
    if (exit == null) {
      break
    }
    position.addScaledVector(exit.direction, exit.distance + escapeMargin).clamp(lower, upper)
  }
  return { position: nominal.clone(), state: 'buried' }
}
