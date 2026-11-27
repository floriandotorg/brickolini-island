import * as THREE from 'three'
import { group } from '../../kit/bricks.ts'
import { spot, windowGobo } from '../../kit/room.ts'
import { compensateLightScale, HALL_FLOOR, viewScale, viewToHall } from './layout.ts'
import type { RotundaView } from './view-camera.ts'

const AXIS = 1.6
const CEILING = 5.21
const WALL = 3.7

export type InfoCenterLights = 'both' | 'act' | 'none'

const inView = (view: RotundaView, x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z).applyMatrix4(viewToHall(view))

const scaled = (view: RotundaView, light: THREE.Group): THREE.Group => {
  compensateLightScale(light, viewScale(view))
  return light
}

export const buildLights = (red: boolean): THREE.Group => {
  const result = group(red ? 'red lights' : 'normal lights')
  const tint = (color: string): string => (red ? '#ff5a52' : color)
  result.add(new THREE.HemisphereLight(red ? '#ffd2cc' : '#f1f3f7', '#5d5a55', red ? 0.9 : 1.25))
  for (const sign of [1, -1]) {
    const lamp = AXIS + sign * 4.9
    result.add(spot(tint('#d6ebff'), 110, { x: lamp, y: CEILING - 0.3, z: 2.0 }, { x: AXIS + sign * 6.9, y: -0.4, z: 2.3 }, { angle: 38, penumbra: 1, shadow: false }))
    result.add(spot(tint('#e2f0ff'), 160, { x: AXIS + sign * 3.5, y: CEILING - 0.4, z: -9 }, { x: AXIS + sign * 9.5, y: 0.5, z: 1.5 }, { angle: 24, penumbra: 1, shadow: false }))
  }
  result.add(spot(tint('#fff6ea'), 420, { x: AXIS + 0.8, y: CEILING - 0.4, z: -10 }, { x: AXIS, y: -0.5, z: WALL }, { angle: 30, penumbra: 1, shadow: true, mapSize: 2048, radius: 6 }))
  result.add(spot(tint('#eaf3ff'), 260, { x: -9, y: 4.5, z: -10.5 }, { x: -2.6, y: HALL_FLOOR, z: -4.6 }, { angle: 20, penumbra: 0.25, shadow: true, map: windowGobo(5, 1, 0.14), mapSize: 1024 }))
  result.add(spot(tint('#fff6ea'), 360, { x: AXIS, y: CEILING - 0.4, z: -12 }, { x: AXIS, y: HALL_FLOOR, z: -21 }, { angle: 40, penumbra: 1, shadow: false }))
  result.add(spot(tint('#fff6ea'), 320, { x: AXIS - 1, y: CEILING - 0.4, z: -11.5 }, { x: 11, y: HALL_FLOOR, z: -11.5 }, { angle: 40, penumbra: 1, shadow: false }))
  result.add(spot(tint('#fff0cc'), 900, { x: -9, y: 7, z: -13 }, { x: 4, y: HALL_FLOOR, z: -19 }, { angle: 18, penumbra: 0.35, shadow: true, map: windowGobo(2, 2, 0.12), mapSize: 2048, far: 60 }))
  result.add(scaled('infoscor', spot(tint('#ffffff'), 420, inView('infoscor', 9, 5.5, -6), inView('infoscor', 3, -0.5, 4.2), { angle: 34, penumbra: 1, shadow: true, mapSize: 2048 })))
  result.add(scaled('infoscor', spot(tint('#eef2ff'), 260, inView('infoscor', -4, 5.5, -6), inView('infoscor', -1.5, 0, 4.4), { angle: 36, penumbra: 1, shadow: false })))
  return result
}

export const buildCenterLights = (mode: InfoCenterLights, act: number): { normal: THREE.Group; red: THREE.Group; root: THREE.Group } => {
  const root = group('info center lights')
  const normal = buildLights(false)
  const red = buildLights(true)
  if (mode === 'both') {
    root.add(normal, red)
  } else if (mode === 'act') {
    root.add(act === 1 ? normal : red)
  }
  return { normal, red, root }
}
