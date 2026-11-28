import { type AnimationAction, isAnimationAction, isAudioAction, isPositionalAudioAction } from '../action-types'
import { loadAudioBuffer } from './audio'
import { getAction, getActionFileUrl } from './load'

const animationBuffers = new Map<string, Promise<ArrayBuffer>>()

export const getAnimationBuffer = (action: AnimationAction): Promise<ArrayBuffer> => {
  const url = getActionFileUrl(action)
  const existing = animationBuffers.get(url)
  if (existing != null) {
    return existing
  }
  const loading = getAction(action).catch(error => {
    animationBuffers.delete(url)
    throw error
  })
  animationBuffers.set(url, loading)
  return loading
}

const hasFile = (action: unknown): boolean => action != null && typeof action === 'object' && 'fileType' in action && action.fileType != null

export const preloadAction = (action: unknown): void => {
  if (hasFile(action)) {
    if (isAnimationAction(action)) {
      void getAnimationBuffer(action).catch(() => undefined)
    } else if (isAudioAction(action) || isPositionalAudioAction(action)) {
      void loadAudioBuffer(action).catch(() => undefined)
    }
  }
  if (action != null && typeof action === 'object' && 'children' in action && Array.isArray(action.children)) {
    for (const child of action.children) {
      preloadAction(child)
    }
  }
}

let queue: unknown[] = []
let draining = false

const idle = (): Promise<void> => new Promise(resolve => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => resolve(), { timeout: 500 }) : setTimeout(resolve, 50)))

const drain = async (): Promise<void> => {
  draining = true
  while (queue.length > 0) {
    await idle()
    preloadAction(queue.shift())
  }
  draining = false
}

export const preloadActions = (actions: readonly unknown[]): void => {
  queue = [...actions, ...queue.filter(queued => !actions.includes(queued))]
  if (!draining) {
    void drain()
  }
}

export const cancelPreloads = (): void => {
  queue = []
}
