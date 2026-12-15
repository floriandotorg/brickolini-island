type Key = { timeAndFlags: { time: number } }
type KeyTree = { translationKeys: Key[]; rotationKeys: Key[]; scaleKeys: Key[]; morphKeys: Key[]; children: KeyTree[] }

export const animationTimes = (root: KeyTree) => {
  const transforms = new Set([0])
  const visibility = new Set([0])
  const visit = (node: KeyTree): void => {
    for (const keys of [node.translationKeys, node.rotationKeys, node.scaleKeys]) {
      for (const key of keys) {
        transforms.add(key.timeAndFlags.time)
      }
    }
    for (const key of node.morphKeys) {
      visibility.add(key.timeAndFlags.time)
    }
    for (const child of node.children) {
      visit(child)
    }
  }
  visit(root)
  const times = [...transforms].sort((a, b) => a - b)
  const duration = times[times.length - 1]
  return { transforms: times, visibility: [...visibility].filter(time => time <= duration).sort((a, b) => a - b) }
}

export const getBeforeAndAfter = <T extends Key>(keys: T[], time: number): { before: T; after: T | undefined } => {
  let low = 0
  let high = keys.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (keys[mid].timeAndFlags.time <= time) {
      low = mid + 1
    } else {
      high = mid
    }
  }
  const before = keys[Math.max(0, low - 1)]
  if (before == null) {
    throw new Error('No keyframes found')
  }
  return { before, after: keys[low] }
}
