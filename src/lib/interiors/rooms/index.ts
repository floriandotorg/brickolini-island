import type * as THREE from 'three'
import type { WorldName } from '../../world/world'
import { resetMaterialCache } from '../kit/materials.ts'
import { oneAtATime } from '../kit/steps.ts'

export interface RoomContext {
  act: number
}

type RoomBuilder = (context: RoomContext) => THREE.Group | null | Promise<THREE.Group | null>

const builders: Partial<Record<WorldName, () => Promise<RoomBuilder>>> = {
  hospital: async () => (await import('./hospital.ts')).buildHospital,
  police: async () => (await import('./police-station.ts')).buildPolice,
  polidoor: async () => (await import('./police-station.ts')).buildPoliDoor,
  garage: async () => (await import('./gas-station.ts')).buildGarage,
  garadoor: async () => (await import('./gas-station.ts')).buildGaraDoor,
  infomain: async () => (await import('./rotunda.ts')).buildInfoMain,
  infodoor: async () => (await import('./rotunda.ts')).buildInfoDoor,
  infoscor: async () => (await import('./rotunda.ts')).buildInfoScor,
  elevbott: async () => (await import('./rotunda.ts')).buildElevBott,
  regbook: async () => (await import('./books.ts')).buildRegBook,
  histbook: async () => (await import('./books.ts')).buildHistBook,
  elevride: async () => (await import('./elevator.ts')).buildElevRide,
  observe: async () => (await import('./deck.ts')).buildObserve,
  copter: async () => (await import('./bays.ts')).buildCopterBay,
  dunecar: async () => (await import('./bays.ts')).buildDuneCarBay,
  jetski: async () => (await import('./bays.ts')).buildJetskiBay,
  racecar: async () => (await import('./bays.ts')).buildRaceCarBay,
  jukeboxw: async () => (await import('./jukebox.ts')).buildJukebox,
}

const DECK_VIEWS: readonly WorldName[] = ['elevopen', 'seaview', 'elevdown']

export const roomWorld = (world: WorldName): WorldName => (DECK_VIEWS.includes(world) ? 'observe' : world)

export const hasRoom = (world: WorldName): boolean => builders[world] != null

export const buildRoom = async (world: WorldName, context: RoomContext): Promise<THREE.Group | null> => {
  const load = builders[world]
  if (load == null) {
    return null
  }
  const build = await load()
  return oneAtATime(async () => {
    resetMaterialCache()
    const model = await build(context)
    resetMaterialCache()
    if (model != null) {
      model.name = `room:${world}`
    }
    return model
  })
}
