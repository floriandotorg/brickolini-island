import * as THREE from 'three'
import { group } from '../kit/bricks.ts'
import { compensateLightScale } from '../kit/room.ts'
import { RIDE_X, RIDE_Z } from './deck/layout.ts'
import { buildCabin, CABIN_EYE, CABIN_LAYER } from './elevator/cabin.ts'
import { reef } from './elevator/reef.ts'
import { RIDE_BASE_HEIGHT } from './elevator-sync.ts'

const CABIN_SCALE = 0.3

const landings = new WeakMap<THREE.Object3D, ReturnType<typeof reef>>()

export const secondFloor = (room: THREE.Object3D | null) => (room == null ? null : (landings.get(room) ?? null))

export const buildElevRide = (): THREE.Group => {
  const root = group('elevride')
  root.userData.island = true
  const cabin = buildCabin({ interactive: true, exterior: false })
  const landing = reef()
  landing.root.visible = false
  landing.root.traverse(object => object.layers.set(CABIN_LAYER))
  cabin.add(landing.root)
  landings.set(root, landing)
  compensateLightScale(cabin, CABIN_SCALE)
  cabin.matrixAutoUpdate = false
  cabin.matrix
    .makeTranslation(RIDE_X, RIDE_BASE_HEIGHT, RIDE_Z)
    .multiply(new THREE.Matrix4().makeScale(CABIN_SCALE, CABIN_SCALE, CABIN_SCALE))
    .multiply(new THREE.Matrix4().makeTranslation(0, -CABIN_EYE, 0))
  root.add(cabin)
  return root
}
