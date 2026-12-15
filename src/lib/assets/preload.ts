import { isAnimationAction, isAudioAction, isPositionalAudioAction } from '../action-types'
import { loadAnimation } from './animation'
import { loadAudioBuffer } from './audio'

const hasFile = (action: unknown): boolean => action != null && typeof action === 'object' && 'fileType' in action && action.fileType != null

export const preloadAction = (action: unknown): void => {
  if (hasFile(action)) {
    if (isAnimationAction(action)) {
      void loadAnimation(action).catch(() => undefined)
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
