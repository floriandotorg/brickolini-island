import type * as THREE from 'three'
import { imageTexture } from '../kit/decals.ts'
import { gasStationFootprint, gasStationOffice } from './garadoor.ts'
import { workshop } from './garage.ts'
import { gasStationView } from './pivot.ts'
import { pivotRoom } from './pivot-room.ts'

const garage = async (view: 'main' | 'door'): Promise<THREE.Group> => {
  const [calendar, sign] = await Promise.all([imageTexture('/interiors/garage-calendar.webp'), imageTexture('/interiors/buggy-sign.webp')])
  return pivotRoom('garage', view, { main: await workshop(calendar, sign), door: await gasStationOffice(calendar) })
}

export const buildGarage = (): Promise<THREE.Group> => garage('main')

export const buildGaraDoor = async (): Promise<THREE.Group> => {
  const root = await garage('door')
  root.userData.camera = gasStationView()
  root.userData.island = true
  root.userData.hide = ['gas']
  root.userData.footprint = gasStationFootprint()
  return root
}
