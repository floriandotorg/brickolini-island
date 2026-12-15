export interface CaptureView {
  mouseWasd: boolean
  vehicleMode: boolean
  locked: boolean
  finePointer: boolean
}

export const needsCaptureHint = (view: CaptureView): boolean => view.mouseWasd && !view.vehicleMode && !view.locked && view.finePointer

export interface CaptureTarget {
  requestPointerLock?: () => Promise<void> | undefined
}

const ANSWER_TIMEOUT = 1000

const answeredByEvents = (events: EventTarget, timeout: number): Promise<void> =>
  new Promise(resolve => {
    const done = (): void => {
      clearTimeout(timer)
      events.removeEventListener('pointerlockchange', done)
      events.removeEventListener('pointerlockerror', done)
      resolve()
    }
    const timer = setTimeout(done, timeout)
    events.addEventListener('pointerlockchange', done)
    events.addEventListener('pointerlockerror', done)
  })

export const requestCapture = async (target: CaptureTarget, events: EventTarget, isLocked: () => boolean, timeout = ANSWER_TIMEOUT): Promise<boolean> => {
  if (typeof target.requestPointerLock !== 'function') {
    return false
  }
  try {
    const answer = target.requestPointerLock()
    await (answer ?? answeredByEvents(events, timeout))
  } catch {
    return false
  }
  return isLocked()
}

export const pointerMode = (capture: boolean, walking: boolean, driving: boolean) => {
  if (!capture) {
    return 'native'
  }
  return walking && !driving ? 'crosshair' : 'cursor'
}

const cursorSpeed = 2

export const moveCursor = (point: { x: number; y: number }, movement: Pick<MouseEvent, 'movementX' | 'movementY'>, bounds: Pick<DOMRect, 'width' | 'height'>) => ({
  x: Math.max(0, Math.min(bounds.width - 1, point.x + movement.movementX * cursorSpeed)),
  y: Math.max(0, Math.min(bounds.height - 1, point.y + movement.movementY * cursorSpeed)),
})
