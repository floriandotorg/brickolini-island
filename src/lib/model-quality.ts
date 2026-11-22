export const lodIndex = (count: number, maximum: number | null): number => Math.max(0, Math.min(count - 1, Math.floor(maximum ?? count)))
export const islandModelName = (names: readonly string[]): string | undefined => ['isle_hi', 'isle', 'isle_lo'].map(selected => names.find(name => name.toLowerCase() === selected)).find(name => name != null)
