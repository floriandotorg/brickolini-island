import type * as THREE from 'three'
import { ObjectBVH, SAH } from 'three-mesh-bvh'

export class BoundaryRaycastIndex {
  private readonly _bvh: ObjectBVH | null
  private readonly _order = new Map<THREE.Object3D, number>()

  public constructor(meshes: THREE.Mesh[]) {
    for (let n = 0; n < meshes.length; ++n) {
      meshes[n].updateWorldMatrix(true, false)
      this._order.set(meshes[n], n)
    }
    this._bvh = meshes.length === 0 ? null : new ObjectBVH(meshes, { strategy: SAH, verbose: false })
  }

  public intersect(raycaster: THREE.Raycaster): THREE.Intersection[] {
    const hits: THREE.Intersection[] = []
    this._bvh?.shapecast({
      intersectsBounds: box => raycaster.ray.intersectsBox(box),
      intersectsObject: object => {
        if (object.layers.test(raycaster.layers)) {
          object.raycast(raycaster, hits)
        }
      },
    })
    return hits.sort((a, b) => a.distance - b.distance || (this._order.get(a.object) ?? 0) - (this._order.get(b.object) ?? 0) || (a.faceIndex ?? 0) - (b.faceIndex ?? 0))
  }
}

type Point = { x: number; y: number; z: number }

const segmentDistance = (point: Point, a: Point, b: Point): number => {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const dz = b.z - a.z
  const length = dx * dx + dy * dy + dz * dz
  const t = length === 0 ? 0 : Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy + (point.z - a.z) * dz) / length))
  return Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t), point.z - (a.z + dz * t))
}

export const nearestOutline = <T extends { points: readonly Point[] }>(outlines: readonly T[], position: Point, reach: number): T | null => {
  let nearest: T | null = null
  let nearestDistance = reach
  for (const outline of outlines) {
    for (let n = 0; n < outline.points.length; ++n) {
      const distance = segmentDistance(position, outline.points[n], outline.points[(n + 1) % outline.points.length])
      if (distance < nearestDistance) {
        nearest = outline
        nearestDistance = distance
      }
    }
  }
  return nearest
}
