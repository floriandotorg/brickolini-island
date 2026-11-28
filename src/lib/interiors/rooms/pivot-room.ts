import * as THREE from 'three'
import { keepIndoors } from '../kit/indoor.ts'
import { compensateLightScale } from '../kit/room.ts'
import { isImageTag } from '../tags.ts'
import { framePose, frameToWorld, type PivotMain, type PivotView, pivotLayout } from './pivot.ts'

export const HALF_NAME: Record<PivotView, string> = { main: 'half:main', door: 'half:door' }

const ISLAND_LAMP_SAMPLERS = 3

const spareIslandSamplers = (halves: Record<PivotView, THREE.Object3D>): void => {
  let samplers = 0
  halves.door.traverse(object => {
    if (object instanceof THREE.SpotLight) {
      samplers += (object.castShadow ? 1 : 0) + (object.map != null ? 1 : 0)
    }
  })
  halves.main.traverse(object => {
    if (!(object instanceof THREE.Light)) {
      return
    }
    object.castShadow = false
    if (object instanceof THREE.SpotLight && object.map != null && ++samplers > ISLAND_LAMP_SAMPLERS) {
      object.map = null
      object.intensity = 0
    }
  })
}

const silence = (half: THREE.Object3D): void => {
  half.traverse(object => {
    object.userData.control = undefined
    const image: unknown = object.userData.image
    if (object.userData.pressedVariant === true || (isImageTag(image) && image.visibleWhenShown)) {
      object.visible = false
    }
    object.userData.image = undefined
  })
}

export const pivotRoom = (main: PivotMain, role: PivotView, halves: Record<PivotView, THREE.Object3D>): THREE.Group => {
  const layout = pivotLayout(main)
  const other: PivotView = role === 'main' ? 'door' : 'main'
  const root = new THREE.Group()
  const placed = new THREE.Group()
  placed.name = 'placed'
  frameToWorld(layout, role).multiply(frameToWorld(layout, other).invert()).decompose(placed.position, placed.quaternion, placed.scale)
  halves.main.name = HALF_NAME.main
  halves.door.name = HALF_NAME.door
  silence(halves[other])
  placed.add(halves[other])
  compensateLightScale(halves[other], placed.scale.x)
  if (role === 'door') {
    spareIslandSamplers(halves)
  }
  root.add(halves[role], placed)
  keepIndoors(root)
  root.updateMatrixWorld(true)
  const up = new THREE.Vector3(0, 1, 0).transformDirection(frameToWorld(layout, role))
  root.traverse(object => {
    if (object instanceof THREE.HemisphereLight && object.parent != null) {
      object.position.copy(object.parent.worldToLocal(up.clone()))
    }
  })
  const center = framePose(layout, 'main').position.lerp(framePose(layout, 'door').position, 0.5).applyMatrix4(frameToWorld(layout, role))
  root.userData.environmentCenter = center.toArray()
  root.userData.fixedExposure = true
  return root
}
