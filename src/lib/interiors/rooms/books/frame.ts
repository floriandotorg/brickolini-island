import * as THREE from 'three'

export interface CameraPose {
  position: readonly [number, number, number]
  quaternion: readonly [number, number, number, number]
  verticalFov: number
}

export interface PixelRect {
  x: number
  y: number
  width: number
  height: number
}

export interface PixelFrame {
  group: THREE.Group
  unit: number
  focal: number
  at: (px: number, py: number, z?: number) => THREE.Vector3
  rect: (left: number, top: number, right: number, bottom: number, z?: number) => PixelRect
}

export const verticalFovFromHorizontal = (horizontalFov: number): number => 2 * Math.atan(Math.tan((horizontalFov * Math.PI) / 360) / (4 / 3)) * (180 / Math.PI)

export const pixelFrame = (pose: CameraPose, depth: number): PixelFrame => {
  const quaternion = new THREE.Quaternion(...pose.quaternion)
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion)
  const focal = 240 / Math.tan((pose.verticalFov * Math.PI) / 360)
  const unit = depth / focal
  const group = new THREE.Group()
  group.name = 'pixel frame'
  group.position.set(...pose.position).addScaledVector(forward, depth)
  group.quaternion.copy(quaternion)
  group.scale.setScalar(unit)
  const at = (px: number, py: number, z = 0): THREE.Vector3 => {
    const scale = (focal - z) / focal
    return new THREE.Vector3((px - 320) * scale, (240 - py) * scale, z)
  }
  const rect = (left: number, top: number, right: number, bottom: number, z = 0): PixelRect => {
    const min = at(left, bottom, z)
    const max = at(right, top, z)
    return { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, width: max.x - min.x, height: max.y - min.y }
  }
  return { group, unit, focal, at, rect }
}

export interface RoomCamera {
  position: [number, number, number]
  target: [number, number, number]
  fov: number
}

export const lookAtPose = (camera: RoomCamera): CameraPose => {
  const matrix = new THREE.Matrix4().lookAt(new THREE.Vector3(...camera.position), new THREE.Vector3(...camera.target), new THREE.Vector3(0, 1, 0))
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(matrix)
  return { position: camera.position, quaternion: [quaternion.x, quaternion.y, quaternion.z, quaternion.w], verticalFov: camera.fov }
}

export const roomCameraFrom = (pose: CameraPose, distance = 10): RoomCamera => {
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion(...pose.quaternion))
  const target = new THREE.Vector3(...pose.position).addScaledVector(forward, distance)
  return { position: [...pose.position], target: [target.x, target.y, target.z], fov: pose.verticalFov }
}
