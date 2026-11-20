import * as THREE from 'three'
import cameras from '../../../assets/interiors/building-cameras.json' with { type: 'json' }

const ORIGINAL_ASPECT = 4 / 3

export const InfoCenterViews = ['infomain', 'infoscor', 'infodoor', 'elevbott'] as const
export type InfoCenterView = (typeof InfoCenterViews)[number]

export const isInfoCenterView = (name: string): name is InfoCenterView => InfoCenterViews.some(view => view === name)

export const infoCenterViews = cameras

export interface CameraPose {
  position: THREE.Vector3
  quaternion: THREE.Quaternion
  verticalFov: number
}

const UP = new THREE.Vector3(0, 1, 0)

export const verticalFov = (horizontalFov: number): number => THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(horizontalFov) / 2) / ORIGINAL_ASPECT))

export const rotundaToView = (view: InfoCenterView): THREE.Matrix4 => {
  const description = infoCenterViews[view]
  return new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(description.rotundaYaw)).setPosition(new THREE.Vector3().fromArray(description.rotundaOffset))
}

const lookRotation = (position: THREE.Vector3, target: THREE.Vector3): THREE.Quaternion => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(position, target, UP))

export const viewCameraPose = (view: InfoCenterView): CameraPose => {
  const description = infoCenterViews[view]
  const position = new THREE.Vector3().fromArray(description.position)
  return { position, quaternion: lookRotation(position, new THREE.Vector3().fromArray(description.target)), verticalFov: verticalFov(description.horizontalFov) }
}

export const viewPoseIn = (target: InfoCenterView, frame: InfoCenterView): CameraPose => {
  const pose = viewCameraPose(target)
  const transform = rotundaToView(frame).multiply(rotundaToView(target).invert())
  const rotation = new THREE.Quaternion().setFromRotationMatrix(transform)
  return { position: pose.position.applyMatrix4(transform), quaternion: rotation.multiply(pose.quaternion), verticalFov: pose.verticalFov }
}

const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

export const interpolatePose = (from: CameraPose, to: CameraPose, t: number, result: CameraPose): CameraPose => {
  const eased = ease(THREE.MathUtils.clamp(t, 0, 1))
  result.position.lerpVectors(from.position, to.position, eased)
  result.quaternion.slerpQuaternions(from.quaternion, to.quaternion, eased)
  result.verticalFov = THREE.MathUtils.lerp(from.verticalFov, to.verticalFov, eased)
  return result
}
