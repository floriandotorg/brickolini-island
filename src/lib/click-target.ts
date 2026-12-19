import { Box3, type Ray, Vector3 } from 'three'

const SMALL_CLICK_TARGET_PADDING = 0.15
const PADDED_HIT_MIN_DISTANCE = 2
const padded = new Box3()
const point = new Vector3()

export const smallTargetDistance = (ray: Ray, box: Box3): number => {
  if (box.containsPoint(ray.origin)) {
    return Number.POSITIVE_INFINITY
  }
  const direct = ray.intersectBox(box, point)
  if (direct != null) {
    return direct.distanceTo(ray.origin)
  }
  const distance = ray.intersectBox(padded.copy(box).expandByScalar(SMALL_CLICK_TARGET_PADDING), point)?.distanceTo(ray.origin) ?? Number.POSITIVE_INFINITY
  return distance >= PADDED_HIT_MIN_DISTANCE ? distance : Number.POSITIVE_INFINITY
}
