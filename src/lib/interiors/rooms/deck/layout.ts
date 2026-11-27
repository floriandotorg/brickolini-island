import * as THREE from 'three'
import { CABIN_CENTER, CABIN_EYE, CABIN_RADIUS, CABIN_SHELL } from '../elevator/cabin.ts'

export const DECK_CAMERA_HEIGHT = 19.4375
export const DECK_EYE = CABIN_EYE
export const DECK_FLOOR = DECK_CAMERA_HEIGHT - DECK_EYE
export const DECK_ORIGIN = new THREE.Vector3(-93.375, DECK_FLOOR, -10.375)
export const DECK_HALF_X = 4.6
export const DECK_HALF_Z = 4
export const DECK_CORNER = 2.6
export const DECK_ROOF = 3.3
export const ELEVATOR_AXIS_Z = DECK_HALF_Z + 0.75
export const RIDE_X = DECK_ORIGIN.x
export const RIDE_Z = DECK_ORIGIN.z + ELEVATOR_AXIS_Z - CABIN_CENTER
export const CABINET_SCALE = DECK_EYE / 1.8
export const CABINET_X = DECK_HALF_X - 0.42 - 3 * CABINET_SCALE
export const CABINET_FRONT_X = CABINET_X + 2.085 * CABINET_SCALE
export const CABINET_HALF_WIDTH = 1.62 * CABINET_SCALE
export const HOUSING_RADIUS = CABIN_RADIUS + CABIN_SHELL + 0.16
export const BENCH_Z = -DECK_HALF_Z + 0.95
export const BENCH_HALF_WIDTH = 1.2
export const TELESCOPE_X = -DECK_HALF_X + 0.95
export const TELESCOPE_Z = -0.9
export const DOORSTEP_Z = ELEVATOR_AXIS_Z - HOUSING_RADIUS - 0.9
export const ARRIVAL_Z = DOORSTEP_Z - 0.7

const WALK_MARGIN = 0.48

export const isWalkable = (x: number, z: number, margin = WALK_MARGIN): boolean => {
  const radius = DECK_CORNER - margin
  const cornerX = Math.max(0, Math.abs(x) - (DECK_HALF_X - margin - radius))
  const cornerZ = Math.max(0, Math.abs(z) - (DECK_HALF_Z - margin - radius))
  if (Math.hypot(cornerX, cornerZ) > radius) {
    return false
  }
  if (x > CABINET_FRONT_X - margin && Math.abs(z) < CABINET_HALF_WIDTH + margin * 0.6) {
    return false
  }
  if (z < BENCH_Z + 0.25 + margin * 0.6 && Math.abs(x) < BENCH_HALF_WIDTH + margin * 0.7) {
    return false
  }
  if (Math.hypot(x - TELESCOPE_X, z - TELESCOPE_Z) < 0.26 + margin) {
    return false
  }
  return Math.hypot(x, z - ELEVATOR_AXIS_Z) > HOUSING_RADIUS + margin
}
