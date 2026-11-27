import * as THREE from 'three'
import { group } from '../../kit/bricks.ts'
import { buildInfoMainParts, type InfoMainLights, type InfoMainParts } from './infomain.ts'
import { buildScoreWing, scoreLights, scoreSurface } from './infoscor.ts'
import { buildRingLights, buildRingVestibule, RING_FLOOR, type RingView, ringViewPlacement, setPlateView } from './ring.ts'

const WING_ROTATION = -Math.PI / 2
const WING_OFFSET = new THREE.Vector3(-16.94, -0.15, -5.47)
const VESTIBULE_OFFSET = new THREE.Vector3(1.6, -2.9, -34)
const UP = new THREE.Vector3(0, 1, 0)

export interface InfoCenter {
  hall: THREE.Group
  vestibule: THREE.Group
  infomain: InfoMainParts
  scoreControls: Map<string, THREE.Object3D>
  elevatorControls: Map<string, THREE.Object3D>
  doorControls: Map<string, THREE.Object3D>
}

export const buildInfoCenter = (act: number, lights: InfoMainLights, arrowView: RingView = 'elevbott'): InfoCenter => {
  const infomain = buildInfoMainParts(act, lights)
  const score = buildScoreWing()
  score.wing.rotation.y = WING_ROTATION
  score.wing.position.copy(WING_OFFSET)
  const ring = buildRingVestibule(arrowView)
  ring.vestibule.position.copy(VESTIBULE_OFFSET)
  infomain.room.add(score.wing, ring.vestibule)
  return { hall: infomain.room, vestibule: ring.vestibule, infomain, scoreControls: score.controls, elevatorControls: ring.elevatorControls, doorControls: ring.doorControls }
}

export const buildInfoScorView = (act: number): InfoCenter & { room: THREE.Group; surface: THREE.Mesh } => {
  const center = buildInfoCenter(act, 'none')
  const room = group('infoscor view')
  const placed = group('info center placed for infoscor', { ry: -WING_ROTATION })
  placed.position.copy(WING_OFFSET).applyAxisAngle(UP, -WING_ROTATION).negate()
  placed.add(center.hall)
  const surface = scoreSurface()
  room.add(placed, scoreLights(), surface)
  return { ...center, room, surface }
}

export const buildRingView = (view: RingView, act: number): InfoCenter & { room: THREE.Group; viewControls: Map<string, THREE.Object3D> } => {
  const center = buildInfoCenter(act, 'none', view)
  const placement = ringViewPlacement(view)
  const room = group(`${view} view`, { x: placement.x, y: RING_FLOOR, z: placement.z })
  const turned = group('turned', { ry: -placement.angle })
  const shifted = group('shifted')
  shifted.position.copy(VESTIBULE_OFFSET).negate()
  shifted.add(center.hall)
  turned.add(shifted)
  room.add(turned)
  center.vestibule.add(buildRingLights(view))
  setPlateView(center.vestibule, view)
  const viewControls = view === 'elevbott' ? center.elevatorControls : center.doorControls
  return { ...center, room, viewControls }
}
