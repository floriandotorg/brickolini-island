import type * as THREE from 'three'
import { tagControl, tagImage, tagPressed, tagSurface } from '../tags.ts'
import type { RoomContext } from './index.ts'
import { buildRotundaRoom, prepareInfoCenter } from './rotunda/hall.ts'
import type { RotundaView } from './rotunda/view-camera.ts'

export { prepareInfoCenter } from './rotunda/hall.ts'
export type { RotundaView } from './rotunda/view-camera.ts'

export const buildRotundaView = (view: RotundaView, act: number): THREE.Group => {
  const { room, infomain } = buildRotundaRoom(view, act, view === 'infomain' ? 'act' : 'none')
  for (const image of infomain.images.values()) {
    image.visible = false
  }
  for (const [key, object] of infomain.pressed) {
    object.visible = key.endsWith(':off')
  }
  return room
}

const MAP_PRESS: [number, number, number] = [0, 0.04, -0.35]
const CHARACTERS = ['Mama_Ctl', 'Papa_Ctl', 'Pepper_Ctl', 'Nick_Ctl', 'Laura_Ctl']

const tagArrow = (name: string, object: THREE.Object3D): boolean => {
  if (!name.endsWith('Arrow_Ctl')) {
    return false
  }
  tagControl(object, name, undefined, { offset: [0, -0.03, 0] })
  return true
}

export const buildInfoMain = async (context: RoomContext): Promise<THREE.Group | null> => {
  await prepareInfoCenter()
  const center = buildRotundaRoom('infomain', context.act, 'both')
  const book = (await import('./books.ts')).buildRegBookFlight(center.infomain.bookRest)
  center.room.add(tagControl(book, 'Book_Ctl', undefined, {}))
  const parts = center.infomain
  for (const [name, object] of center.controls.infomain) {
    if (tagArrow(name, object)) {
      continue
    }
    if (name === 'Door_Ctl' || name === 'Radio_Ctl' || CHARACTERS.includes(name)) {
      tagControl(object, name, undefined, {})
    } else if (name === 'BigInfo_Ctl') {
      tagControl(object, name, undefined, { offset: [0, 0, 0.002] })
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
  tagImage(center.normalLights, 'infomain.45', false)
  tagImage(center.redLights, 'infomain.45', true)
  tagSurface(parts.surfaces.map, [183, 72, 463, 288])
  tagSurface(parts.surfaces.portraits, [198, 76, 446, 132])
  tagSurface(parts.surfaces.name, [218, 40, 426, 75])
  return center.room
}

const buildRing = (view: 'infodoor' | 'elevbott', act: number): THREE.Group => {
  const center = buildRotundaRoom(view, act, 'act')
  for (const [name, object] of center.controls[view]) {
    if (tagArrow(name, object)) {
      continue
    }
    if (name === 'Door_Ctl') {
      tagControl(object, name, undefined, { rotation: [0, -0.5, 0] })
    } else {
      tagControl(object, name, undefined, { offset: [0, -0.02, 0] })
    }
  }
  return center.room
}

export const buildInfoDoor = async (context: RoomContext): Promise<THREE.Group | null> => {
  await prepareInfoCenter()
  return buildRing('infodoor', context.act)
}

export const buildElevBott = async (context: RoomContext): Promise<THREE.Group | null> => {
  await prepareInfoCenter()
  return buildRing('elevbott', context.act)
}

export const buildInfoScor = async (context: RoomContext): Promise<THREE.Group | null> => {
  await prepareInfoCenter()
  const center = buildRotundaRoom('infoscor', context.act, 'act')
  for (const [key, object] of center.controls.infoscor) {
    const [name, state] = key.split('#')
    if (tagArrow(name, object)) {
      continue
    }
    if (state != null) {
      tagControl(object, name, Number(state), { offset: [0, 0, 0.06] })
    } else {
      tagControl(object, name, undefined, { offset: [0, 0.05, 0] })
    }
  }
  return center.room
}
