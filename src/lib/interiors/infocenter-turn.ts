import * as THREE from 'three'
import { engine } from '../engine'
import { getSettings } from '../settings.ts'
import { switchWorld } from '../switch-world'
import type { Building } from '../world/building'
import type { NormalWorld, World } from '../world/world'
import { type CameraPose, type InfoCenterView, interpolatePose, isInfoCenterView, viewPoseIn } from './infocenter-views.ts'

const TURN_DURATION = 0.75
const BLUR_SHUTTER = 1 / 30
const MAX_BLUR = 0.12

let turning = false

const animateTurn = (world: World, to: CameraPose): Promise<void> => {
  const camera = world.camera
  const from: CameraPose = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), verticalFov: camera.fov }
  const current: CameraPose = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), verticalFov: from.verticalFov }
  const forward = new THREE.Vector3()
  const previous = new THREE.Vector3(0, 0, -1).applyQuaternion(from.quaternion)
  const start = performance.now()
  let last = start
  return new Promise(resolve => {
    const step = () => {
      const now = performance.now()
      const t = (now - start) / 1000 / TURN_DURATION
      interpolatePose(from, to, t, current)
      camera.position.copy(current.position)
      camera.quaternion.copy(current.quaternion)
      camera.fov = current.verticalFov
      camera.updateProjectionMatrix()
      forward.set(0, 0, -1).applyQuaternion(current.quaternion)
      const yawStep = Math.abs(Math.atan2(previous.x * forward.z - previous.z * forward.x, previous.x * forward.x + previous.z * forward.z))
      const frames = Math.max((now - last) / 1000, 1e-3) / BLUR_SHUTTER
      const horizontal = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(current.verticalFov) / 2) * camera.aspect)
      engine.motionBlur.setBlur(t < 1 ? Math.min(MAX_BLUR, yawStep / frames / horizontal) : 0, 0)
      previous.copy(forward)
      last = now
      if (t < 1) {
        requestAnimationFrame(step)
      } else {
        resolve()
      }
    }
    requestAnimationFrame(step)
  })
}

const destination = (view: InfoCenterView): Parameters<typeof switchWorld>[0] => (view === 'infomain' ? { ending: null } : (view satisfies NormalWorld))

export const turnToInfoCenterView = async (world: World, building: Building, to: InfoCenterView): Promise<void> => {
  const from = world.name
  if (!getSettings().interiors3d || !building.hasInterior || !isInfoCenterView(from) || from === to) {
    await switchWorld(destination(to))
    return
  }
  if (turning) {
    return
  }
  turning = true
  const camera = world.camera
  const rest = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), fov: camera.fov }
  const overlaysVisible = building.scene.visible
  building.scene.visible = false
  engine.input.disable()
  try {
    await animateTurn(world, viewPoseIn(to, from))
    await switchWorld(destination(to), { type: 'cut', keepMusic: true })
  } finally {
    building.scene.visible = overlaysVisible
    engine.motionBlur.setBlur(0, 0)
    engine.input.enable()
    camera.position.copy(rest.position)
    camera.quaternion.copy(rest.quaternion)
    camera.fov = rest.fov
    camera.updateProjectionMatrix()
    turning = false
  }
}
