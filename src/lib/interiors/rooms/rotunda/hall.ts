import * as THREE from 'three'
import { afterFrame } from '../../../time-slice.ts'
import { group } from '../../kit/bricks.ts'
import { cloneTree } from '../../kit/clone.ts'
import { resetMaterialCache } from '../../kit/materials.ts'
import { compensateLightScale } from '../../kit/room.ts'
import { doorGlassAt, doorTexture } from './door-glass.ts'
import { buildInfoMainParts, type InfoMainParts } from './infomain.ts'
import { buildScoreWing, loadPackaging } from './infoscor.ts'
import { HALL_FLOOR, placeHallInView, placeInHall, viewScale } from './layout.ts'
import { buildCenterLights, type InfoCenterLights } from './lights.ts'
import { buildRailings } from './railings.ts'
import { DOOR_PORTAL, doorSector, elevatorSector, type RingView, ringToView } from './ring.ts'
import { buildShell, ceilingAt } from './shell.ts'
import type { RotundaView } from './view-camera.ts'

export interface InfoCenter {
  hall: THREE.Group
  infomain: InfoMainParts
  controls: Record<RotundaView, Map<string, THREE.Object3D>>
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

type HallParts = Omit<InfoCenter, 'normalLights' | 'redLights'>

const hallSteps = (): { steps: (() => void)[]; finish: () => HallParts } => {
  const doorControls = new Map<string, THREE.Object3D>()
  const elevatorControls = new Map<string, THREE.Object3D>()
  let infomain: InfoMainParts | null = null
  let score: ReturnType<typeof buildScoreWing> | null = null
  let door: THREE.Group | null = null
  let elevator: THREE.Group | null = null
  let railings: ReturnType<typeof buildRailings> | null = null
  const steps = [
    () => {
      infomain = buildInfoMainParts()
      infomain.room.add(buildShell())
    },
    () => {
      score = buildScoreWing()
      placeInHall(score.wing, 'infoscor')
    },
    () => {
      door = sector('infodoor', doorSector, doorControls)
    },
    () => {
      elevator = sector('elevbott', elevatorSector, elevatorControls)
    },
    () => {
      railings = buildRailings()
    },
  ]
  const finish = (): HallParts => {
    if (infomain == null || score == null || door == null || elevator == null || railings == null) {
      throw new Error('Info center hall is incomplete')
    }
    const room = infomain.room
    room.add(score.wing, door, elevator, railings.root)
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
    return { hall: room, infomain, controls }
  }
  return { steps, finish }
}

let template: HallParts | null = null

const copyHallParts = (source: HallParts): HallParts => {
  const { root, copyOf, meshCopyOf } = cloneTree(source.hall)
  const copyMap = (map: Map<string, THREE.Object3D>): Map<string, THREE.Object3D> => new Map([...map].map(([key, object]) => [key, copyOf(object)]))
  return {
    hall: root,
    infomain: {
      room: root,
      controls: copyMap(source.infomain.controls),
      pressed: copyMap(source.infomain.pressed),
      images: copyMap(source.infomain.images),
      surfaces: { map: meshCopyOf(source.infomain.surfaces.map), portraits: meshCopyOf(source.infomain.surfaces.portraits), name: meshCopyOf(source.infomain.surfaces.name) },
      bookRest: copyOf(source.infomain.bookRest),
    },
    controls: { infomain: copyMap(source.controls.infomain), infoscor: copyMap(source.controls.infoscor), infodoor: copyMap(source.controls.infodoor), elevbott: copyMap(source.controls.elevbott) },
  }
}

let preparing: Promise<void> | null = null

export const prepareInfoCenter = (): Promise<void> => {
  preparing ??= (async () => {
    await loadPackaging()
    const { steps, finish } = hallSteps()
    for (const step of steps) {
      if (template != null) {
        return
      }
      resetMaterialCache()
      step()
      resetMaterialCache()
      await afterFrame()
    }
    template ??= finish()
  })()
  return preparing
}

const buildTemplate = (): HallParts => {
  const { steps, finish } = hallSteps()
  for (const step of steps) {
    step()
  }
  return finish()
}

export const buildInfoCenter = (act: number, lights: InfoCenterLights): InfoCenter => {
  template ??= buildTemplate()
  const parts = copyHallParts(template)
  const centerLights = buildCenterLights(lights, act)
  parts.hall.add(centerLights.root)
  return { ...parts, normalLights: centerLights.normal, redLights: centerLights.red }
}

export const buildRotundaRoom = (view: RotundaView, act: number, lights: InfoCenterLights): InfoCenter & { room: THREE.Group } => {
  const center = buildInfoCenter(act, lights)
  const room = placeHallInView(center.hall, view)
  const portal = room.getObjectByName(DOOR_PORTAL)
  const pane = portal == null ? null : doorGlassAt(portal)
  if (pane != null && portal != null) {
    portal.getWorldDirection(pane.uniforms.outward.value)
    pane.uniforms.preview.value = doorTexture()
  }
  room.userData.fixedExposure = true
  return { ...center, room }
}
