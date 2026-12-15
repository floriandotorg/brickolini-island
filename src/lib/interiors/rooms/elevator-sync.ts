import type * as THREE from 'three'

export const RIDE_BASE_HEIGHT = 10.1875
export const NEEDLE_NAME = 'elevator needle'
export const FLOOR_MARKER = 'floor marker'

export const FLOOR_HEIGHTS = [RIDE_BASE_HEIGHT, 12.38, 19.4375] as const
export const GAUGE_RAYS = 7

export const gaugeAngle = (floorIndex: number): number => ((floorIndex - 1) * 2 * Math.PI) / GAUGE_RAYS

const floorIndex = (height: number): number => {
  const [ground, middle, deck] = FLOOR_HEIGHTS
  if (height <= middle) {
    return Math.max(0, (height - ground) / (middle - ground))
  }
  return 1 + Math.min(1, (height - middle) / (deck - middle))
}

export const syncRideCabin = (model: THREE.Object3D, cameraHeight: number): void => {
  model.position.y = cameraHeight - RIDE_BASE_HEIGHT
  showCabinHeight(model, cameraHeight)
}

export const showCabinHeight = (model: THREE.Object3D, cameraHeight: number): void => {
  const needle = model.getObjectByName(NEEDLE_NAME)
  if (needle != null) {
    needle.rotation.z = gaugeAngle(floorIndex(cameraHeight))
  }
  const nearest = FLOOR_HEIGHTS.reduce((best, height, index) => (Math.abs(height - cameraHeight) < Math.abs(FLOOR_HEIGHTS[best] - cameraHeight) ? index : best), 0)
  for (let n = 0; n < FLOOR_HEIGHTS.length; ++n) {
    const lit = model.getObjectByName(`${FLOOR_MARKER} ${n + 1}`)?.getObjectByName('lit')
    if (lit != null) {
      lit.visible = n === nearest && Math.abs(FLOOR_HEIGHTS[n] - cameraHeight) < 0.05
    }
  }
}
