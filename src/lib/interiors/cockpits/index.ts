import type * as THREE from 'three'
import type { VehicleType } from '../../vehicle-types.ts'

type CockpitBuilder = () => THREE.Group | null | Promise<THREE.Group | null>

const builders: Record<VehicleType, () => Promise<CockpitBuilder>> = {
  bike: async () => (await import('./bike.ts')).buildBike,
  moto: async () => (await import('./moto.ts')).buildMoto,
  skate: async () => (await import('./skate.ts')).buildSkate,
  ambul: async () => (await import('./ambul.ts')).buildAmbulance,
  towtk: async () => (await import('./towtk.ts')).buildTowTruck,
  helicopter: async () => (await import('./helicopter.ts')).buildHelicopter,
  dunecar: async () => (await import('./dunecar.ts')).buildDuneCar,
  jetski: async () => (await import('./jetski.ts')).buildJetski,
  racecar: async () => (await import('./racecar.ts')).buildRaceCar,
}

export const buildCockpit = async (type: VehicleType): Promise<THREE.Group | null> => {
  const build = await builders[type]()
  const model = await build()
  if (model != null) {
    model.name = `cockpit:${type}`
  }
  return model
}
