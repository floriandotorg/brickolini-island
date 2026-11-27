import * as THREE from 'three'
import { group } from '../kit/bricks.ts'
import { compensateLightScale } from '../kit/room.ts'
import { RIDE_X, RIDE_Z } from './deck/layout.ts'
import { buildCabin, CABIN_EYE } from './elevator/cabin.ts'
import { RIDE_BASE_HEIGHT } from './elevator-sync.ts'

const CABIN_SCALE = 0.3

export const buildElevRide = (): THREE.Group => {
  const root = group('elevride')
  root.userData.island = true
  const cabin = buildCabin({ interactive: true, lights: 'ride' })
  compensateLightScale(cabin, CABIN_SCALE)
  cabin.matrixAutoUpdate = false
  cabin.matrix
    .makeTranslation(RIDE_X, RIDE_BASE_HEIGHT, RIDE_Z)
    .multiply(new THREE.Matrix4().makeScale(CABIN_SCALE, CABIN_SCALE, CABIN_SCALE))
    .multiply(new THREE.Matrix4().makeTranslation(0, -CABIN_EYE, 0))
  root.add(cabin)
  return root
}
