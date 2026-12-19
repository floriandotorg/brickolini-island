import * as THREE from 'three'
import { breathe } from '../time-slice.ts'
import { type DetailedWheel, replaceWheel, splitRubber } from './tire-geometry'
import { WDB } from './wdb'

type WheelPlacement = { readonly part: string; readonly position: readonly [number, number, number] }
type WheelSet = { readonly world: string; readonly quaternion: readonly [number, number, number, number]; readonly wheels: readonly WheelPlacement[]; readonly hub?: string }

const RACE_CAR_WHEELS: WheelSet = {
  world: 'bldr',
  quaternion: [0, 1, 0, 0],
  wheels: [
    { part: 'rcwhl1y0', position: [0.0013, 0.3125, -1.3376] },
    { part: 'rcwhl2y0', position: [0.0013, 0.3125, 1.1624] },
  ],
}

const DETAILED_WHEELS: Readonly<Record<string, WheelSet>> = {
  dunebugy: {
    world: 'bldd',
    quaternion: [-0.030844, 0.706434, -0.030844, 0.706434],
    wheels: [
      { part: 'dbfrxly0', position: [0, 0.403735, -0.738975] },
      { part: 'dbbkxly0', position: [-0.000008, 0.415389, 0.828474] },
    ],
  },
  rcuser: RACE_CAR_WHEELS,
  rcblack: { ...RACE_CAR_WHEELS, hub: 'lego white flat' },
  rcblue: { ...RACE_CAR_WHEELS, hub: 'lego white flat' },
  rcgreen: { ...RACE_CAR_WHEELS, hub: 'lego white flat' },
  rcred: { ...RACE_CAR_WHEELS, hub: 'lego white flat' },
  rcyell: { ...RACE_CAR_WHEELS, hub: 'lego white flat' },
}

const preparedLods = new WeakMap<readonly WDB.Lod[], readonly WDB.Lod[]>()

const findRoi = (rois: readonly WDB.Roi[], name: string): WDB.Roi | null => {
  for (const roi of rois) {
    if (roi.name.toLowerCase() === name) {
      return roi
    }
    const child = findRoi(roi.children, name)
    if (child != null) {
      return child
    }
  }
  return null
}

const detailedWheels = async (wdb: WDB.File, set: WheelSet, hubColor: WDB.Color | null): Promise<DetailedWheel[]> => {
  const world = await wdb.loadWorld(set.world)
  const quaternion = new THREE.Quaternion(...set.quaternion).normalize()
  return set.wheels.flatMap(({ part, position }) => {
    const roi = findRoi(world?.models.map(model => model.roi) ?? [], part)
    if (roi == null || roi.data.type !== 'lods') {
      return []
    }
    const { hub } = set
    const lods = roi.data.lods.map(lod => lod.meshes.map(mesh => (!/^inh-/i.test(mesh.materialName) ? mesh : hub == null || hubColor == null ? { ...mesh, materialName: mesh.materialName.replace(/^inh-/i, 'INDIR-') } : { ...mesh, materialName: hub, color: hubColor })))
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(...position), quaternion, new THREE.Vector3(1, 1, 1))
    const isHub = (materialName: string): boolean => (hub == null ? /^indir-[fg]-/i.test(materialName) && materialName.toLowerCase().endsWith(part) : materialName.toLowerCase() === hub)
    return [{ lods, matrix, isHub }]
  })
}

const lowestPoint = (meshes: readonly WDB.Mesh[]): number => {
  let lowest = Number.POSITIVE_INFINITY
  for (const mesh of meshes) {
    for (const vertex of mesh.vertices) {
      lowest = Math.min(lowest, vertex[1])
    }
  }
  return lowest
}

const withRubber = (lod: WDB.Lod, meshesBeforeOffset: readonly WDB.Mesh[]): WDB.Lod => {
  if (![...meshesBeforeOffset, ...lod.meshesAfterOffset].some(mesh => mesh.materialName.toLowerCase().startsWith('lego black'))) {
    return meshesBeforeOffset === lod.meshesBeforeOffset ? lod : new WDB.Lod([...meshesBeforeOffset], lod.meshesAfterOffset)
  }
  const groundY = lowestPoint([...meshesBeforeOffset, ...lod.meshesAfterOffset])
  return new WDB.Lod(splitRubber(meshesBeforeOffset, groundY), splitRubber(lod.meshesAfterOffset, groundY))
}

export const prepareVehicleLods = async (name: string, lods: readonly WDB.Lod[] | null, getWdb: () => Promise<WDB.File>): Promise<readonly WDB.Lod[] | null> => {
  if (lods == null) {
    return null
  }
  const cached = preparedLods.get(lods)
  if (cached != null) {
    return cached
  }
  const set = DETAILED_WHEELS[name]
  const hubColor = lods.at(-1)?.meshes.find(mesh => mesh.materialName.toLowerCase() === set?.hub)?.color ?? null
  const wheels = set == null ? [] : await detailedWheels(await getWdb(), set, hubColor)
  const last = lods.at(-1)
  let detailed = last?.meshesBeforeOffset ?? []
  for (const wheel of wheels) {
    await breathe()
    detailed = replaceWheel(detailed, wheel) ?? detailed
  }
  const prepared: WDB.Lod[] = []
  for (const lod of lods) {
    await breathe()
    prepared.push(withRubber(lod, lod === last ? detailed : lod.meshesBeforeOffset))
  }
  preparedLods.set(lods, prepared)
  return prepared
}
