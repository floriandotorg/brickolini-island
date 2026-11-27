import * as THREE from 'three'
import { cylinder, merge } from '../../kit/geometry.ts'
import { along } from './screen-space.ts'

export const bentPath = (points: readonly THREE.Vector3[], bend: number): THREE.CurvePath<THREE.Vector3> => {
  const path = new THREE.CurvePath<THREE.Vector3>()
  let start = points[0].clone()
  for (let n = 1; n < points.length - 1; ++n) {
    const corner = points[n]
    const toPrevious = points[n - 1].clone().sub(corner)
    const toNext = points[n + 1].clone().sub(corner)
    const radius = Math.min(bend, toPrevious.length() / 2, toNext.length() / 2)
    const entry = corner.clone().addScaledVector(toPrevious.normalize(), radius)
    const exit = corner.clone().addScaledVector(toNext.normalize(), radius)
    path.add(new THREE.LineCurve3(start, entry))
    path.add(new THREE.QuadraticBezierCurve3(entry, corner.clone(), exit))
    start = exit
  }
  path.add(new THREE.LineCurve3(start, points[points.length - 1].clone()))
  return path
}

export const tubeGeometry = (points: readonly THREE.Vector3[], radius: number, bend: number, options: { segments?: number; capped?: boolean } = {}): THREE.BufferGeometry => {
  const path = bentPath(points, bend)
  const parts: THREE.BufferGeometry[] = [new THREE.TubeGeometry(path, options.segments ?? 200, radius, 40, false)]
  if (options.capped !== false) {
    const capHeight = radius * 0.5
    for (const [point, tangent] of [
      [path.getPoint(0), path.getTangent(0).negate()],
      [path.getPoint(1), path.getTangent(1)],
    ] as const) {
      parts.push(along(cylinder(radius, capHeight, radius * 0.3, 40), point.clone().addScaledVector(tangent, -capHeight * 0.6), tangent))
    }
  }
  return merge(parts)
}

export const mirrored = (points: readonly THREE.Vector3[]): THREE.Vector3[] => [...points.map(point => new THREE.Vector3(-point.x, point.y, point.z)).reverse(), ...points]
