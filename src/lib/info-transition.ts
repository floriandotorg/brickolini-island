import type { WorldName } from './world/world.ts'

const center = new Set<WorldName>(['infomain', 'infodoor', 'infoscor', 'elevbott', 'regbook', 'histbook', 'elevride', 'observe'])

export const seamlessSwitch = (from: WorldName, to: WorldName, interiors3d: boolean, requested: boolean, cached: boolean): boolean => (interiors3d && (center.has(from) || center.has(to))) || (requested && cached)
