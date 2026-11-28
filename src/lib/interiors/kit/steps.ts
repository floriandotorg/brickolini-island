import { afterFrame, sliceDeadline } from '../../time-slice.ts'
import { inBackground } from '../../warm-up.ts'
import { type MaterialCache, withMaterialCache } from './materials.ts'

const BACKGROUND_SLICE = 4
const URGENT_SLICE = 6

let sliceStart = 0
let materials: MaterialCache | null = null

const breathe = async (): Promise<void> => {
  const background = inBackground()
  const now = performance.now()
  if (now - sliceStart < (background ? BACKGROUND_SLICE : URGENT_SLICE) && now < sliceDeadline()) {
    return
  }
  await afterFrame()
  sliceStart = performance.now()
}

export type Step<T> = (target: T) => void

export const inSteps = async <T>(target: T, steps: readonly (Step<T> | readonly Step<T>[])[]): Promise<T> => {
  for (const step of steps.flat()) {
    await breathe()
    withMaterialCache(materials ?? new Map(), () => step(target))
  }
  return target
}

export const inParts = async <T>(parts: readonly (() => T | T[])[]): Promise<T[]> => {
  const cache: MaterialCache = new Map()
  const built: T[] = []
  for (const part of parts) {
    await breathe()
    const made = withMaterialCache(cache, part)
    if (Array.isArray(made)) {
      built.push(...made)
    } else {
      built.push(made)
    }
  }
  return built
}

let queue: Promise<unknown> = Promise.resolve()

export const oneAtATime = <T>(work: () => Promise<T>): Promise<T> => {
  const result = queue.then(async () => {
    materials = new Map()
    try {
      return await work()
    } finally {
      materials = null
    }
  })
  queue = result.catch(() => {})
  return result
}
