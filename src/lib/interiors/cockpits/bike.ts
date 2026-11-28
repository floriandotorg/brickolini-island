import * as THREE from 'three'
import { group, mesh } from '../kit/bricks.ts'
import { cylinder, lathe, merge, sphere } from '../kit/geometry.ts'
import { plastic } from '../kit/materials.ts'
import { inParts } from '../kit/steps.ts'
import { dashButton } from './parts/dash-button.ts'
import { infoFaceTexture } from './parts/dash-icons.ts'
import { handlebarRigInParts, steeringGroup } from './parts/handlebar-rig.ts'
import { along, screenPoint } from './parts/screen-space.ts'

const RED = '#c8090b'
const WHITE = '#f4f4f2'
const STEER_ANGLE = 0.2

const stem = (top: THREE.Vector3, radius: number): THREE.Mesh => mesh(along(cylinder(radius * 0.98, 0.6, 0.01, 48), top.clone().setY(top.y - 0.6), new THREE.Vector3(0, 1, 0)), plastic(RED, { roughness: 0.28, clearcoat: 0.5 }), {}, 'stem')

const lamp = (): THREE.Mesh => {
  const center = screenPoint(320, 437, 1.0)
  const profile: [number, number][] = [
    [0, 0],
    [0.05, 0.003],
    [0.083, 0.016],
    [0.099, 0.036],
    [0.104, 0.056],
    [0.102, 0.066],
    [0.094, 0.07],
    [0, 0.07],
  ]
  return mesh(along(lathe(profile, 72), center, new THREE.Vector3(0, 0, -1)), plastic(WHITE, { roughness: 0.4, clearcoat: 0.3, emissive: WHITE, emissiveIntensity: 0.12 }), {}, 'lamp')
}

const info = (): THREE.Group => {
  const center = screenPoint(320, 411, 0.925)
  const button = dashButton({ radius: 0.0436, height: 0.01, dome: 0.009, texture: infoFaceTexture('green', '#1d8a2c'), body: WHITE, name: 'info button' }, { x: center.x, y: center.y, z: center.z - 0.012, rx: Math.PI / 2 })
  button.userData.action = 'info'
  button.userData.press = { offset: [0, 0, -0.007] }
  return button
}

const bell = (top: THREE.Vector3): THREE.Group => {
  const white = plastic(WHITE, { roughness: 0.25, clearcoat: 0.6 })
  const black = plastic('#151617', { roughness: 0.3, clearcoat: 0.6 })
  const base = mesh(cylinder(0.042, 0.046, 0.006, 56), white, { y: -0.01 }, 'bell base')
  const flange = mesh(cylinder(0.057, 0.012, 0.004, 56), white, { y: 0.036 }, 'bell flange')
  const cap = mesh(cylinder(0.037, 0.03, 0.006, 56), white, { y: 0.047 }, 'bell cap')
  const leverStart = new THREE.Vector3(0.03, 0.064, 0)
  const leverEnd = new THREE.Vector3(0.115, 0.08, 0.004)
  const lever = mesh(merge([along(cylinder(0.0035, leverStart.distanceTo(leverEnd), 0.001, 12), leverStart, leverEnd.clone().sub(leverStart)), sphere(0.0085, 20, 12).translate(leverEnd.x, leverEnd.y, leverEnd.z)]), black, {}, 'bell lever')
  const result = group('bell', { y: top.y, z: top.z, rx: 0.22 }, [base, flange, cap, lever])
  result.userData.action = 'horn'
  result.userData.press = { rotation: [0, 0.95, 0] }
  return result
}

export const buildBike = async (): Promise<THREE.Group> => {
  const rig = await handlebarRigInParts({ centerY: 351, endY: 375, color: RED })
  const top = rig.center.clone().setY(rig.center.y + rig.radius)
  const parts = await inParts<THREE.Object3D>([() => stem(rig.center, rig.radius), lamp, info, () => bell(top)])
  return group('bike cockpit', {}, [steeringGroup(rig.center, STEER_ANGLE, [rig.bar, ...parts, ...rig.arms])])
}
