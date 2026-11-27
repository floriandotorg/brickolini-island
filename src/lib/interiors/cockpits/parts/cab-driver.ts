import * as THREE from 'three'
import { group } from '../../kit/bricks.ts'
import type { Color } from '../../kit/materials.ts'
import { grip, type HandOptions, minifigHand, sleeveArm, wrist } from './cab-hands.ts'
import { steeringWheel } from './cab-steering.ts'
import type { CabView } from './cab-view.ts'

export type PixelDepth = readonly [x: number, y: number, depth: number]

export interface DriverOptions {
  center: readonly [number, number]
  depth: number
  radius: number
  rim: number
  hub: number
  tilt: number
  face: THREE.Texture
  faceColor: Color
  pressedFace?: THREE.Texture
  pressedColor?: Color
  grips: readonly number[]
  hand: HandOptions
  arms: readonly (readonly PixelDepth[])[]
  arm: number
  steer?: number
}

export const driverWheel = (view: CabView, options: DriverOptions): THREE.Group => {
  const pixels = (count: number): number => view.size(count, options.depth)
  const radius = pixels(options.radius)
  const rim = pixels(options.rim)
  const hub = pixels(options.hub)
  const center = view.at(options.center[0], options.center[1], options.depth)
  const { wheel, horn } = steeringWheel({ radius: radius - rim, rim, hub, face: options.face, faceColor: options.faceColor, pressedFace: options.pressedFace, pressedColor: options.pressedColor, steer: options.steer })
  wheel.position.copy(center)
  wheel.rotation.set(-options.tilt, 0, 0)
  wheel.remove(horn)
  const hornMount = group('horn mount', {}, [horn])
  hornMount.position.copy(center)
  hornMount.rotation.set(-options.tilt * 0.35, 0, 0)
  horn.position.z += hub * 0.5
  const root = group('driver', {}, [wheel, hornMount])
  root.updateMatrixWorld(true)
  const hands = group('hands')
  hands.userData.action = 'exit'
  hands.userData.frame = true
  hands.userData.press = { offset: [0, 0, 0] }
  wheel.add(hands)
  const arms = group('arms')
  arms.userData.action = 'exit'
  arms.userData.frame = true
  arms.userData.press = { offset: [0, 0, 0] }
  root.add(arms)
  const local = new THREE.Vector3()
  const tangent = new THREE.Vector3()
  const outward = new THREE.Vector3()
  for (let n = 0; n < options.grips.length; ++n) {
    const angle = options.grips[n]
    local.set(Math.sin(angle), Math.cos(angle), 0).multiplyScalar(radius - rim)
    tangent.set(Math.cos(angle) * 0.25, -1, 0)
    outward.set(Math.sin(angle) * 0.4, 0, -1)
    hands.add(grip(minifigHand(options.hand), local.clone(), tangent, outward))
    const [cuff, elbow, shoulder] = options.arms[n].map(point => view.at(...point))
    const cuffOnWheel = wheel.worldToLocal(cuff.clone())
    const anchor = group('cuff')
    anchor.position.copy(cuffOnWheel)
    hands.add(wrist(local, cuffOnWheel, options.hand.outer * 0.42), anchor)
    arms.add(sleeveArm([elbow, elbow.clone().lerp(shoulder, 0.5), shoulder], options.arm), forearm(options.arm, anchor, elbow))
  }
  return root
}

const forearm = (radius: number, anchor: THREE.Object3D, elbow: THREE.Vector3): THREE.Mesh => {
  const sleeve = sleeveArm([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(0, 1, 0)], radius)
  sleeve.name = 'forearm'
  sleeve.userData.stretch = { anchor, target: elbow.clone() }
  return sleeve
}
