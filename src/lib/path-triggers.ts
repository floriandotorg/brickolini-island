export const triggerMatches = (flags: number, inbound: boolean, player: boolean, ignoreDirection = false): boolean => {
  const actorMask = player ? 0x01000000 : 0x0e000000
  const directionMask = ignoreDirection ? 0x30000000 : inbound ? 0x10000000 : 0x20000000
  return (flags & actorMask) !== 0 && (flags & directionMask) !== 0
}

type Point = { x: number; y: number; z: number }

export type TriggerBoundary<T extends { flags: number; projection: number }> = { origin: Point; direction: Point | null; triggers: readonly T[] }

const along = (point: Point, origin: Point, direction: Point): number => (point.x - origin.x) * direction.x + (point.y - origin.y) * direction.y + (point.z - origin.z) * direction.z

export const passedTriggers = <T extends { flags: number; projection: number }>(boundaries: readonly TriggerBoundary<T>[], from: Point, to: Point, player: boolean, ignoreDirection: boolean): { trigger: T; direction: 'inbound' | 'outbound' }[] => {
  const passed: { trigger: T; direction: 'inbound' | 'outbound' }[] = []
  for (const boundary of new Set(boundaries)) {
    const direction = boundary.direction
    if (direction == null) {
      continue
    }
    const start = along(from, boundary.origin, direction)
    const end = along(to, boundary.origin, direction)
    for (const trigger of boundary.triggers) {
      if (end > start && trigger.projection >= start && trigger.projection < end && triggerMatches(trigger.flags, true, player, ignoreDirection)) {
        passed.push({ trigger, direction: 'inbound' })
      }
      if (end < start && trigger.projection >= end && trigger.projection < start && triggerMatches(trigger.flags, false, player, ignoreDirection)) {
        passed.push({ trigger, direction: 'outbound' })
      }
    }
  }
  return passed
}
