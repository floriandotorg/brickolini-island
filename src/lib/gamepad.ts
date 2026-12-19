export const PadButton = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LeftBumper: 4,
  RightBumper: 5,
  LeftTrigger: 6,
  RightTrigger: 7,
  Back: 8,
  Start: 9,
  LeftStick: 10,
  RightStick: 11,
  Up: 12,
  Down: 13,
  Left: 14,
  Right: 15,
} as const

export type GamepadSlot = 'b' | 'y' | 'lb' | 'rb'
export type GamepadBinding = { label: string; press: () => boolean; release?: () => void }
export type GamepadBindings = Partial<Record<GamepadSlot, GamepadBinding>>
export type StickVector = { x: number; y: number }
export type Direction = 'up' | 'down' | 'left' | 'right'
export type Bounds = { left: number; top: number; right: number; bottom: number }
export type PadLike = { connected: boolean; axes: readonly number[]; buttons: readonly { pressed: boolean; value: number }[] }
export type PadSnapshot = { pressed: boolean[]; move: StickVector; look: StickVector; leftTrigger: number; rightTrigger: number }

const STICK_DEAD_ZONE = 0.2
const STICK_SATURATION = 0.95
const TRIGGER_DEAD_ZONE = 0.08
const BUTTON_THRESHOLD = 0.5
const REPEAT_DELAY = 400
const REPEAT_INTERVAL = 110
const CURSOR_SCREENS_PER_SECOND = 1.25

export const radialDeadZone = (x: number, y: number, inner = STICK_DEAD_ZONE, outer = STICK_SATURATION): StickVector => {
  const magnitude = Math.hypot(x, y)
  if (!Number.isFinite(magnitude) || magnitude <= inner) {
    return { x: 0, y: 0 }
  }
  const scaled = Math.min(1, (magnitude - inner) / (outer - inner))
  return { x: (x / magnitude) * scaled, y: (y / magnitude) * scaled }
}

const triggerValue = (value: number): number => (value <= TRIGGER_DEAD_ZONE ? 0 : value)

export const readPad = (pad: PadLike): PadSnapshot => {
  const pressed = pad.buttons.map(button => button.pressed || button.value > BUTTON_THRESHOLD)
  const held = (index: number): number => Number(pressed[index] ?? false)
  const stick = radialDeadZone(pad.axes[0] ?? 0, pad.axes[1] ?? 0)
  const dpadX = held(PadButton.Right) - held(PadButton.Left)
  const dpadY = held(PadButton.Down) - held(PadButton.Up)
  return {
    pressed,
    move: dpadX !== 0 || dpadY !== 0 ? { x: dpadX, y: dpadY } : stick,
    look: radialDeadZone(pad.axes[2] ?? 0, pad.axes[3] ?? 0),
    leftTrigger: triggerValue(pad.buttons[PadButton.LeftTrigger]?.value ?? 0),
    rightTrigger: triggerValue(pad.buttons[PadButton.RightTrigger]?.value ?? 0),
  }
}

export const hasActivity = (snapshot: PadSnapshot): boolean => snapshot.pressed.some(Boolean) || snapshot.move.x !== 0 || snapshot.move.y !== 0 || snapshot.look.x !== 0 || snapshot.look.y !== 0 || snapshot.leftTrigger > 0 || snapshot.rightTrigger > 0

export const activePadIndex = (pads: readonly (PadLike | null)[], previous: number): number => {
  let fallback = -1
  for (let n = 0; n < pads.length; ++n) {
    const pad = pads[n]
    if (pad == null || !pad.connected) {
      continue
    }
    if (hasActivity(readPad(pad))) {
      return n
    }
    if (fallback < 0 || n === previous) {
      fallback = n
    }
  }
  return fallback
}

export const stickDirection = (stick: StickVector, threshold = 0.5): Direction | null => {
  if (Math.max(Math.abs(stick.x), Math.abs(stick.y)) < threshold) {
    return null
  }
  if (Math.abs(stick.x) > Math.abs(stick.y)) {
    return stick.x > 0 ? 'right' : 'left'
  }
  return stick.y > 0 ? 'down' : 'up'
}

export class PadTracker {
  private _previous: boolean[] = []
  private _current: boolean[] = []
  private _direction: Direction | null = null
  private _nextRepeat = 0
  private _repeatFired = false

  public reset(): void {
    this._previous = []
    this._current = []
    this._direction = null
    this._repeatFired = false
  }

  public update(snapshot: PadSnapshot, now: number): void {
    this._previous = this._current
    this._current = snapshot.pressed
    const direction = stickDirection(snapshot.move)
    this._repeatFired = false
    if (direction !== this._direction) {
      this._direction = direction
      this._nextRepeat = now + REPEAT_DELAY
      this._repeatFired = direction != null
    } else if (direction != null && now >= this._nextRepeat) {
      this._nextRepeat = Math.max(now, this._nextRepeat) + REPEAT_INTERVAL
      this._repeatFired = true
    }
  }

  public held(button: number): boolean {
    return this._current[button] ?? false
  }

  public pressed(button: number): boolean {
    return (this._current[button] ?? false) && !(this._previous[button] ?? false)
  }

  public released(button: number): boolean {
    return !(this._current[button] ?? false) && (this._previous[button] ?? false)
  }

  public direction(): Direction | null {
    return this._repeatFired ? this._direction : null
  }
}

export const nearestInDirection = (from: Bounds, candidates: readonly Bounds[], direction: Direction): number => {
  const centerX = (from.left + from.right) / 2
  const centerY = (from.top + from.bottom) / 2
  let best = -1
  let bestScore = Number.POSITIVE_INFINITY
  for (let n = 0; n < candidates.length; ++n) {
    const candidate = candidates[n]
    const x = (candidate.left + candidate.right) / 2
    const y = (candidate.top + candidate.bottom) / 2
    const vertical = direction === 'up' || direction === 'down'
    const along = direction === 'down' ? candidate.top - from.bottom : direction === 'up' ? from.top - candidate.bottom : direction === 'right' ? candidate.left - from.right : from.left - candidate.right
    const centerAlong = direction === 'down' ? y - centerY : direction === 'up' ? centerY - y : direction === 'right' ? x - centerX : centerX - x
    if (centerAlong <= 1 || along < -Math.min(from.bottom - from.top, from.right - from.left) / 2) {
      continue
    }
    const overlap = vertical ? Math.min(from.right, candidate.right) - Math.max(from.left, candidate.left) : Math.min(from.bottom, candidate.bottom) - Math.max(from.top, candidate.top)
    const across = overlap > 0 ? 0 : vertical ? Math.abs(x - centerX) : Math.abs(y - centerY)
    const score = Math.max(0, along) + across * 3
    if (score < bestScore) {
      bestScore = score
      best = n
    }
  }
  return best
}

export const moveCursorWithStick = (point: StickVector, stick: StickVector, delta: number, bounds: { width: number; height: number }, speedScale = 1): StickVector => {
  const magnitude = Math.hypot(stick.x, stick.y)
  if (magnitude === 0) {
    return point
  }
  const speed = Math.min(bounds.width, bounds.height * (4 / 3)) * CURSOR_SCREENS_PER_SECOND * speedScale * magnitude * magnitude * delta
  return {
    x: Math.max(0, Math.min(bounds.width - 1, point.x + (stick.x / magnitude) * speed)),
    y: Math.max(0, Math.min(bounds.height - 1, point.y + (stick.y / magnitude) * speed)),
  }
}
