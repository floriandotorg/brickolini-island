import * as THREE from 'three'
import { group } from '../../kit/bricks.ts'
import { compensateLightScale } from '../../kit/room.ts'
import { buildInfoMainParts, type InfoMainParts } from './infomain.ts'
import { buildScoreWing, scoreSurface } from './infoscor.ts'
import { HALL_FLOOR, placeHallInView, placeInHall, viewScale } from './layout.ts'
import { buildCenterLights, type InfoCenterLights } from './lights.ts'
import { buildRailings } from './railings.ts'
import { doorSector, elevatorSector, type RingView, ringToView } from './ring.ts'
import { buildShell, ceilingAt } from './shell.ts'
import type { RotundaView } from './view-camera.ts'

export interface InfoCenter {
  hall: THREE.Group
  infomain: InfoMainParts
  controls: Record<RotundaView, Map<string, THREE.Object3D>>
  scoreSurface: THREE.Mesh
  normalLights: THREE.Group
  redLights: THREE.Group
}

const ringCeiling =
  (view: RingView) =>
  (x: number, z: number): number => {
    const scale = viewScale(view)
    const hall = new THREE.Vector3(x, 0, z).applyMatrix4(ringToView(view))
    const placed = placeInHall(group('probe', { x: hall.x, z: hall.z }), view)
    return (ceilingAt(placed.position.x) - HALL_FLOOR) / scale
  }

const sector = (view: RingView, build: (controls: Map<string, THREE.Object3D>, ceiling: (x: number, z: number) => number) => THREE.Group, controls: Map<string, THREE.Object3D>): THREE.Group => {
  const result = build(controls, ringCeiling(view))
  placeInHall(result, view, ringToView(view))
  compensateLightScale(result, viewScale(view))
  return result
}

export const buildInfoCenter = (act: number, lights: InfoCenterLights): InfoCenter => {
  const infomain = buildInfoMainParts()
  const hall = infomain.room
  hall.add(buildShell())
  const score = buildScoreWing()
  placeInHall(score.wing, 'infoscor')
  const surface = placeInHall(scoreSurface(), 'infoscor')
  if (!(surface instanceof THREE.Mesh)) {
    throw new Error('Score surface must be a mesh')
  }
  const doorControls = new Map<string, THREE.Object3D>()
  const elevatorControls = new Map<string, THREE.Object3D>()
  hall.add(score.wing, surface, sector('infodoor', doorSector, doorControls), sector('elevbott', elevatorSector, elevatorControls))
  const railings = buildRailings()
  hall.add(railings.root)
  const centerLights = buildCenterLights(lights, act)
  hall.add(centerLights.root)
  const controls: Record<RotundaView, Map<string, THREE.Object3D>> = {
    infomain: new Map([...infomain.controls, ...railings.arrows.infomain]),
    infoscor: new Map([...score.controls, ...railings.arrows.infoscor]),
    infodoor: new Map([...doorControls, ...railings.arrows.infodoor]),
    elevbott: new Map([...elevatorControls, ...railings.arrows.elevbott]),
  }
  for (const [view, map] of Object.entries(controls)) {
    for (const [key, object] of map) {
      const [name, state] = key.split('#')
      object.userData.rotundaControl = { view, name, state: Number(state ?? 1) }
    }
  }
  return { hall, infomain, controls, scoreSurface: surface, normalLights: centerLights.normal, redLights: centerLights.red }
}

export const buildRotundaRoom = (view: RotundaView, act: number, lights: InfoCenterLights): InfoCenter & { room: THREE.Group } => {
  const center = buildInfoCenter(act, lights)
  return { ...center, room: placeHallInView(center.hall, view) }
}
