import type * as THREE from 'three'

export const RIDE_BASE_HEIGHT = 10.1875
export const NEEDLE_NAME = 'elevator needle'
export const FLOOR_MARKER = 'floor marker'

export const FLOOR_HEIGHTS = [RIDE_BASE_HEIGHT, 12.38, 19.4375] as const
const NEEDLE_ANGLES = [-1.17, 0, 1.17] as const

const needleAngle = (height: number): number => {
  if (height <= FLOOR_HEIGHTS[1]) {
    const t = Math.min(1, Math.max(0, (height - FLOOR_HEIGHTS[0]) / (FLOOR_HEIGHTS[1] - FLOOR_HEIGHTS[0])))
    return NEEDLE_ANGLES[0] + (NEEDLE_ANGLES[1] - NEEDLE_ANGLES[0]) * t
  }
  const t = Math.min(1, (height - FLOOR_HEIGHTS[1]) / (FLOOR_HEIGHTS[2] - FLOOR_HEIGHTS[1]))
  return NEEDLE_ANGLES[1] + (NEEDLE_ANGLES[2] - NEEDLE_ANGLES[1]) * t
}

export const syncRideCabin = (model: THREE.Object3D, cameraHeight: number): void => {
  model.position.y = cameraHeight - RIDE_BASE_HEIGHT
  showCabinHeight(model, cameraHeight)
}

export const showCabinHeight = (model: THREE.Object3D, cameraHeight: number): void => {
  const needle = model.getObjectByName(NEEDLE_NAME)
  if (needle != null) {
    needle.rotation.z = needleAngle(cameraHeight)
  }
  const nearest = FLOOR_HEIGHTS.reduce((best, height, index) => (Math.abs(height - cameraHeight) < Math.abs(FLOOR_HEIGHTS[best] - cameraHeight) ? index : best), 0)
  for (let n = 0; n < FLOOR_HEIGHTS.length; ++n) {
    const lit = model.getObjectByName(`${FLOOR_MARKER} ${n + 1}`)?.getObjectByName('lit')
    if (lit != null) {
      lit.visible = n === nearest && Math.abs(FLOOR_HEIGHTS[n] - cameraHeight) < 0.05
    }
  }
}
