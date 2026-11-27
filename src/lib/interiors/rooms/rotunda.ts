import type * as THREE from 'three'
import { tagControl, tagImage, tagPressed, tagSurface } from '../tags.ts'
import type { RoomContext } from './index.ts'
import { buildInfoCenter, buildInfoScorView, buildRingView } from './rotunda/hall.ts'
import type { RotundaView } from './rotunda/view-camera.ts'

export type { RotundaView } from './rotunda/view-camera.ts'

export const buildRotundaView = (view: RotundaView, act: number): THREE.Group => {
  if (view === 'infomain') {
    return buildInfoCenter(act, 'act').hall
  }
  if (view === 'infoscor') {
    return buildInfoScorView(act).room
  }
  return buildRingView(view, act).room
}

const MAP_PRESS: [number, number, number] = [0, 0.04, -0.35]

export const buildInfoMain = (context: RoomContext): THREE.Group | null => {
  const parts = buildInfoCenter(context.act, 'both').infomain
  for (const [name, object] of parts.controls) {
    if (name.endsWith('Arrow_Ctl')) {
      tagControl(object, name, undefined, { offset: [0, -0.03, 0] })
    } else if (name === 'Door_Ctl' || name === 'Radio_Ctl') {
      tagControl(object, name, undefined, {})
    } else if (name === 'Book_Ctl') {
      tagControl(object, name, undefined, { offset: [0, 0.06, 0] })
    } else if (name === 'BigInfo_Ctl') {
      tagControl(object, name, undefined, { offset: [0, 0, 0.01] })
    } else if (name.length > 0 && ['Mama_Ctl', 'Papa_Ctl', 'Pepper_Ctl', 'Nick_Ctl', 'Laura_Ctl'].includes(name)) {
      tagControl(object, name, undefined, {})
    } else {
      tagControl(object, name, undefined, { offset: MAP_PRESS })
    }
  }
  for (const [key, object] of parts.pressed) {
    tagPressed(object, !key.endsWith(':off'))
  }
  for (const [key, object] of parts.images) {
    tagImage(object, key)
  }
  tagImage(parts.normalLights, 'infomain.45', false)
  tagImage(parts.redLights, 'infomain.45', true)
  tagSurface(parts.surfaces.map, [183, 72, 463, 288])
  tagSurface(parts.surfaces.portraits, [198, 76, 446, 132])
  tagSurface(parts.surfaces.name, [218, 40, 426, 75])
  return parts.room
}

const buildTaggedRing = (view: 'infodoor' | 'elevbott', act: number): THREE.Group => {
  const parts = buildRingView(view, act)
  for (const [name, object] of parts.viewControls) {
    if (name === 'Door_Ctl') {
      tagControl(object, name, undefined, { rotation: [0, -0.5, 0] })
    } else if (name.endsWith('Arrow_Ctl')) {
      tagControl(object, name, undefined, { offset: [0, -0.03, 0] })
    } else {
      tagControl(object, name, undefined, { offset: [0, -0.02, 0] })
    }
  }
  return parts.room
}

export const buildInfoDoor = (context: RoomContext): THREE.Group | null => buildTaggedRing('infodoor', context.act)

export const buildInfoScor = (context: RoomContext): THREE.Group | null => {
  const parts = buildInfoScorView(context.act)
  for (const [key, object] of parts.scoreControls) {
    const [name, state] = key.split('#')
    if (state != null) {
      tagControl(object, name, Number(state), { offset: [0, 0, 0.06] })
    } else if (name.endsWith('Arrow_Ctl')) {
      tagControl(object, name, undefined, { offset: [0, -0.03, 0] })
    } else {
      tagControl(object, name, undefined, { offset: [0, 0.05, 0] })
    }
  }
  tagSurface(parts.surface, [0, 8, 224, 418])
  return parts.room
}

export const buildElevBott = (context: RoomContext): THREE.Group | null => buildTaggedRing('elevbott', context.act)
