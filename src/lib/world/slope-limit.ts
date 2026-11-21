import { Vector3 } from 'three'

export const MAX_CLIMB_SLOPE = (40 * Math.PI) / 180

export const limitClimb = (move: Vector3, groundNormal: Vector3, maxSlope = MAX_CLIMB_SLOPE): Vector3 => {
  const limited = move.clone()
  if (groundNormal.y >= Math.cos(maxSlope)) {
    return limited
  }
  const downhill = new Vector3(groundNormal.x, 0, groundNormal.z)
  if (downhill.lengthSq() === 0) {
    return limited
  }
  downhill.normalize()
  const uphill = -limited.dot(downhill)
  if (uphill > 0) {
    limited.addScaledVector(downhill, uphill)
  }
  return limited
}
