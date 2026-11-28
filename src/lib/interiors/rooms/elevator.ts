import * as THREE from 'three'
import { group, mesh } from '../kit/bricks.ts'
import { compensateLightScale } from '../kit/room.ts'
import { tagSurface } from '../tags.ts'
import { RIDE_X, RIDE_Z } from './deck/layout.ts'
import { buildCabin, CABIN_EYE } from './elevator/cabin.ts'
import { RIDE_BASE_HEIGHT } from './elevator-sync.ts'

const CABIN_SCALE = 0.3
const LANDING_WIDTH = 2.24
const LANDING_DISTANCE = 1.2

export const FLOOR2_LANDING = 'floor 2 landing'
export const FLOOR2_MOVIE_RECT = [156, 0, 484, 480] as const

const landing = (): THREE.Mesh => {
  const [left, top, right, bottom] = FLOOR2_MOVIE_RECT
  const view = mesh(new THREE.PlaneGeometry(LANDING_WIDTH, (LANDING_WIDTH * (bottom - top)) / (right - left)), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 }), { y: CABIN_EYE, z: -LANDING_DISTANCE }, FLOOR2_LANDING)
  view.visible = false
  view.userData.surfaceWritesDepth = true
  return tagSurface(view, FLOOR2_MOVIE_RECT)
}

export const buildElevRide = (): THREE.Group => {
  const root = group('elevride')
  root.userData.island = true
  const cabin = buildCabin({ interactive: true, exterior: false })
  compensateLightScale(cabin, CABIN_SCALE)
  cabin.matrixAutoUpdate = false
  cabin.matrix
    .makeTranslation(RIDE_X, RIDE_BASE_HEIGHT, RIDE_Z)
    .multiply(new THREE.Matrix4().makeScale(CABIN_SCALE, CABIN_SCALE, CABIN_SCALE))
    .multiply(new THREE.Matrix4().makeTranslation(0, -CABIN_EYE, 0))
  cabin.add(landing())
  root.add(cabin)
  return root
}
