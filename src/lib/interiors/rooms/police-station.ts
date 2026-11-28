import type * as THREE from 'three'
import { policeLobbyView } from './pivot.ts'
import { pivotRoom } from './pivot-room.ts'
import { policeDesk } from './police.ts'
import { policeFootprint, policeLobby } from './polidoor.ts'

export const buildPolice = async (): Promise<THREE.Group> => pivotRoom('police', 'main', { main: await policeDesk(), door: await policeLobby() })

export const buildPoliDoor = async (): Promise<THREE.Group> => {
  const root = pivotRoom('police', 'door', { main: await policeDesk(), door: await policeLobby() })
  root.userData.camera = policeLobbyView()
  root.userData.island = true
  root.userData.hide = ['policsta', 'motobk']
  root.userData.footprint = policeFootprint()
  return root
}
