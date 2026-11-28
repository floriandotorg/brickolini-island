import type * as THREE from 'three'
import { gasStationFootprint, gasStationOffice } from './garadoor.ts'
import { workshop } from './garage.ts'
import { gasStationView } from './pivot.ts'
import { pivotRoom } from './pivot-room.ts'

export const buildGarage = async (): Promise<THREE.Group> => pivotRoom('garage', 'main', { main: await workshop(), door: await gasStationOffice() })

export const buildGaraDoor = async (): Promise<THREE.Group> => {
  const root = pivotRoom('garage', 'door', { main: await workshop(), door: await gasStationOffice() })
  root.userData.camera = gasStationView()
  root.userData.island = true
  root.userData.hide = ['gas']
  root.userData.footprint = gasStationFootprint()
  return root
}
