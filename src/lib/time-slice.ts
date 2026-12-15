const LIVE_WINDOW = 100
const VSYNC_MARGIN = 4
const SHORTEST_FRAME = 4
const LONGEST_FRAME = 25
const IDLE_SLICE = 12
const MIN_SLICE = 2

let frameStart = Number.NEGATIVE_INFINITY
let minimumDeadline = 0
let frameInterval = 1000 / 60
let waiters: (() => void)[] = []
let channel: MessageChannel | null = null
let releaseTimer: ReturnType<typeof setTimeout> | null = null
let lastResume = 0
let inFrame = false

export const framesLive = (): boolean => performance.now() - frameStart < LIVE_WINDOW

export const sliceDeadline = (): number => (framesLive() ? Math.max(minimumDeadline, frameStart + frameInterval - VSYNC_MARGIN) : Number.POSITIVE_INFINITY)

export const sliceTimeLeft = (): number => sliceDeadline() - performance.now()

const releaseAll = (): void => {
  const ready = waiters
  waiters = []
  for (const resume of ready) {
    resume()
  }
}

const releaseNext = (): void => {
  const resume = waiters.shift()
  if (resume == null) {
    return
  }
  resume()
  if (waiters.length > 0) {
    channel?.port2.postMessage(1)
  }
}

const onMessage = (event: MessageEvent): void => {
  if (event.data === 0) {
    minimumDeadline = performance.now() + MIN_SLICE
  }
  if (performance.now() < sliceDeadline()) {
    releaseNext()
  }
}

export const frameBegan = (time: number): void => {
  const now = performance.now()
  const start = Number.isFinite(time) && time <= now && now - time < LONGEST_FRAME ? time : now
  const elapsed = start - frameStart
  if (elapsed > SHORTEST_FRAME && elapsed < LONGEST_FRAME) {
    frameInterval += (elapsed - frameInterval) * 0.1
  }
  minimumDeadline = 0
  frameStart = start
  inFrame = true
}

export const frameRendered = (): void => {
  inFrame = false
  if (waiters.length === 0) {
    return
  }
  if (channel == null) {
    channel = new MessageChannel()
    channel.port1.onmessage = onMessage
  }
  channel.port2.postMessage(0)
}

export const afterFrame = (): Promise<void> => {
  if (!framesLive()) {
    return new Promise<void>(resolve => setTimeout(resolve, 0)).then(() => {
      lastResume = performance.now()
    })
  }
  return new Promise<void>(resolve => {
    waiters.push(resolve)
    releaseTimer ??= setTimeout(() => {
      releaseTimer = null
      releaseAll()
    }, LIVE_WINDOW * 2)
  }).then(() => {
    lastResume = performance.now()
    if (waiters.length === 0 && releaseTimer != null) {
      clearTimeout(releaseTimer)
      releaseTimer = null
    }
  })
}

export const sliceDue = (): boolean => inFrame || performance.now() >= (framesLive() ? sliceDeadline() : lastResume + IDLE_SLICE)

export const breathe = async (): Promise<void> => {
  if (sliceDue()) {
    await afterFrame()
  }
}

export const timeSlicer = (budget = 8): (() => Promise<void>) => {
  let sliceStart = performance.now()
  return async () => {
    const now = performance.now()
    if (now - sliceStart < budget && now < sliceDeadline()) {
      return
    }
    await afterFrame()
    sliceStart = performance.now()
  }
}
