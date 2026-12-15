import type { WorldName } from './world/world.ts'

const center = new Set<WorldName>(['infomain', 'infodoor', 'infoscor', 'elevbott', 'regbook', 'histbook', 'elevride', 'observe'])

export const seamlessSwitch = (from: WorldName, to: WorldName, buildingInteriors3d: boolean, requested: boolean, cached: boolean): boolean => (buildingInteriors3d && (center.has(from) || center.has(to))) || (requested && cached)
