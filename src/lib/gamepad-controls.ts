import { activePadIndex, type GamepadBinding, type GamepadBindings, type GamepadSlot, PadButton, type PadLike, type PadSnapshot, PadTracker, readPad, type StickVector } from './gamepad.ts'
import { GamepadMenu, menuRoot } from './gamepad-menu.ts'
import type { AnalogInput } from './input.ts'

export type GamepadContext = 'paused' | 'cutscene' | 'busy' | 'walk' | 'drive' | 'cursor'
export type PointerButton = 'primary' | 'secondary'

export interface GamepadHost {
  context(): GamepadContext
  bindings(): GamepadBindings
  setActive(active: boolean): void
  setAnalog(analog: AnalogInput | null): void
  look(stick: StickVector, delta: number): void
  moveCursor(stick: StickVector, delta: number): void
  showCursor(visible: boolean): void
  pointer(button: PointerButton, pressed: boolean): void
  key(code: string): void
  resume(): void
  soundBlocked(): boolean
}

type HintContext = GamepadContext | 'menu' | 'dialog'
type HintBadge = 'a' | 'b' | 'x' | 'y' | 'lb' | 'rb' | 'lt' | 'rt' | 'start'
type Hint = [HintBadge, string]

const XBOX_BADGES: Record<HintBadge, string> = { a: 'A', b: 'B', x: 'X', y: 'Y', lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', start: 'Menu' }
const PLAYSTATION_BADGES: Record<HintBadge, string> = { a: '✕', b: '○', x: '□', y: '△', lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', start: 'Options' }
const SLOT_BUTTONS: Record<GamepadSlot, number> = { b: PadButton.B, y: PadButton.Y, lb: PadButton.LeftBumper, rb: PadButton.RightBumper }
const HINT_VISIBLE_MS = 6000
const DRIVE_CURSOR_IDLE_MS = 2500
const ACTIVATION_STICK = 0.5
const INPUT_POLL_MS = 10

const curve = (stick: StickVector, exponent: number): StickVector => {
  const magnitude = Math.hypot(stick.x, stick.y)
  if (magnitude === 0) {
    return stick
  }
  const scale = magnitude ** exponent / magnitude
  return { x: stick.x * scale, y: stick.y * scale }
}

const isPlayStation = (id: string): boolean => !/xbox|045e|xinput/i.test(id) && /054c|playstation|dualsense|dualshock|wireless controller/i.test(id)

const bound = (bindings: GamepadBindings, slot: GamepadSlot): Hint[] => {
  const binding = bindings[slot]
  return binding == null ? [] : [[slot, binding.label]]
}

export const gamepadHints = (context: HintContext, bindings: GamepadBindings): Hint[] => {
  switch (context) {
    case 'menu':
    case 'dialog':
      return [
        ['a', 'Select'],
        ['b', 'Back'],
      ]
    case 'paused':
      return [['a', 'Resume']]
    case 'cutscene':
    case 'busy':
      return [['a', 'Skip']]
    case 'walk':
      return [['a', 'Interact'], ...bound(bindings, 'b'), ['x', 'Skip'], ...bound(bindings, 'y'), ['rt', 'Run'], ['start', 'Settings']]
    case 'drive':
      return [['rt', 'Gas'], ['lt', 'Brake'], ...bound(bindings, 'b'), ...bound(bindings, 'y'), ...bound(bindings, 'lb'), ...bound(bindings, 'rb')]
    case 'cursor':
      return [['a', 'Click'], ...bound(bindings, 'b'), ['x', 'Skip'], ...bound(bindings, 'y'), ['start', 'Settings']]
  }
}

export class GamepadControls {
  private readonly _tracker = new PadTracker()
  private readonly _menu = new GamepadMenu()
  private readonly _hints = Object.assign(document.createElement('div'), { id: 'gamepad-hints' })
  private readonly _soundNotice = Object.assign(document.createElement('div'), { id: 'gamepad-sound', textContent: 'Sound is off. Click or press any key to turn it on.' })
  private _index = -1
  private _padId = ''
  private _active = false
  private _lastTime = 0
  private _context: HintContext | null = null
  private _hintKey = ''
  private _hintShownAt = Number.NEGATIVE_INFINITY
  private _cursorUsedAt = Number.NEGATIVE_INFINITY
  private readonly _heldPointers = new Set<PointerButton>()
  private readonly _heldBindings = new Map<GamepadSlot, GamepadBinding>()

  public constructor(private readonly _host: GamepadHost) {
    document.body.append(this._hints, this._soundNotice)
    const deactivate = (event: Event): void => {
      if (event.isTrusted) {
        this._setActive(false)
      }
    }
    document.addEventListener('keydown', deactivate, true)
    document.addEventListener(
      'pointerdown',
      event => {
        if (event.pointerType === 'mouse' || event.pointerType === 'touch') {
          deactivate(event)
        }
      },
      true,
    )
    document.addEventListener(
      'mousemove',
      event => {
        if (Math.abs(event.movementX) + Math.abs(event.movementY) > 4) {
          deactivate(event)
        }
      },
      true,
    )
    requestAnimationFrame(this._frame)
    setInterval(() => this._poll(performance.now()), INPUT_POLL_MS)
  }

  public get active(): boolean {
    return this._active
  }

  private _frame = (time: number): void => {
    requestAnimationFrame(this._frame)
    this._poll(time)
  }

  private _poll(time: number): void {
    if (time <= this._lastTime) {
      return
    }
    const delta = Math.min(0.05, Math.max(0, (time - this._lastTime) / 1000))
    this._lastTime = time
    const pads: readonly ((PadLike & { id: string }) | null)[] = navigator.getGamepads?.() ?? []
    const index = activePadIndex(pads, this._index)
    const pad = index < 0 ? null : pads[index]
    if (pad == null) {
      this._index = -1
      this._setActive(false)
      return
    }
    const snapshot = readPad(pad)
    if (index !== this._index || pad.id !== this._padId) {
      this._index = index
      this._padId = pad.id
      this._tracker.reset()
    }
    this._tracker.update(snapshot, time)
    if (!this._active && this._wantsActivation(snapshot)) {
      this._setActive(true)
    }
    this._soundNotice.classList.toggle('visible', this._active && this._host.soundBlocked())
    if (!this._active) {
      return
    }
    const root = menuRoot()
    if (root != null) {
      this._enter(root instanceof HTMLDialogElement ? 'dialog' : 'menu', {}, time)
      this._menu.update(root, this._tracker)
      this._hints.classList.toggle('visible', time - this._hintShownAt < HINT_VISIBLE_MS)
      return
    }
    const context = this._host.context()
    const bindings = context === 'walk' || context === 'drive' || context === 'cursor' ? this._host.bindings() : {}
    this._enter(context, bindings, time)
    this._play(context, bindings, snapshot, delta, time)
    this._hints.classList.toggle('visible', time - this._hintShownAt < HINT_VISIBLE_MS)
  }

  private _wantsActivation(snapshot: PadSnapshot): boolean {
    return snapshot.pressed.some((_, index) => this._tracker.pressed(index)) || Math.max(Math.hypot(snapshot.move.x, snapshot.move.y), Math.hypot(snapshot.look.x, snapshot.look.y)) > ACTIVATION_STICK || snapshot.rightTrigger > ACTIVATION_STICK
  }

  private _setActive(active: boolean): void {
    if (this._active === active) {
      return
    }
    this._active = active
    this._releaseHeld()
    this._context = null
    this._hintKey = ''
    document.body.classList.toggle('gamepad-active', active)
    this._hints.classList.remove('visible')
    this._host.setActive(active)
  }

  private _releaseHeld(): void {
    for (const button of this._heldPointers) {
      this._host.pointer(button, false)
    }
    this._heldPointers.clear()
    for (const binding of this._heldBindings.values()) {
      binding.release?.()
    }
    this._heldBindings.clear()
    this._host.setAnalog(null)
  }

  private _enter(context: HintContext, bindings: GamepadBindings, time: number): void {
    const hints = gamepadHints(context, bindings)
    const key = `${context}|${hints.map(([badge, label]) => `${badge}:${label}`).join(',')}`
    if (context !== this._context) {
      this._releaseHeld()
      this._menu.reset()
      this._context = context
      this._cursorUsedAt = Number.NEGATIVE_INFINITY
      this._host.showCursor(context !== 'drive')
    }
    if (context === 'busy') {
      this._hintShownAt = Number.NEGATIVE_INFINITY
      return
    }
    if (key === this._hintKey) {
      return
    }
    this._hintKey = key
    this._hintShownAt = context === 'menu' ? Number.NEGATIVE_INFINITY : context === 'dialog' ? Number.POSITIVE_INFINITY : time
    this._renderHints(hints)
  }

  private _play(context: GamepadContext, bindings: GamepadBindings, snapshot: PadSnapshot, delta: number, time: number): void {
    const pressed = (button: number): boolean => this._tracker.pressed(button)
    if (pressed(PadButton.Back)) {
      this._host.key('Escape')
    }
    switch (context) {
      case 'paused':
        if (snapshot.pressed.some((_, index) => pressed(index))) {
          this._host.resume()
        }
        return
      case 'cutscene':
        if (pressed(PadButton.A) || pressed(PadButton.B) || pressed(PadButton.X) || pressed(PadButton.Start)) {
          this._host.key('Space')
        }
        return
      case 'busy':
        if (pressed(PadButton.A) || pressed(PadButton.B) || pressed(PadButton.X)) {
          this._host.key('Space')
        }
        if (pressed(PadButton.Start)) {
          this._host.key('F2')
        }
        return
    }
    if (pressed(PadButton.Start)) {
      this._host.key('F2')
      return
    }
    if (pressed(PadButton.X)) {
      this._host.key('Space')
    }
    for (const slot of ['b', 'y', 'lb', 'rb'] satisfies GamepadSlot[]) {
      this._bindingButton(slot, bindings[slot])
    }
    if (bindings.b == null && pressed(PadButton.B)) {
      this._host.key('Space')
    }
    if (context === 'cursor' && bindings.y == null) {
      this._pointerButton(PadButton.Y, 'secondary')
    }
    this._pointerButton(PadButton.A, 'primary')
    const turbo = this._tracker.held(PadButton.LeftStick) || (bindings.rb == null && this._tracker.held(PadButton.RightBumper)) || snapshot.rightTrigger > 0.5
    switch (context) {
      case 'walk':
        this._host.setAnalog({ forward: -snapshot.move.y, turn: 0, strafe: snapshot.move.x, turbo })
        this._host.look(curve(snapshot.look, 2), delta)
        return
      case 'drive': {
        const throttle = Math.max(-1, Math.min(1, -snapshot.move.y + snapshot.rightTrigger - snapshot.leftTrigger))
        this._host.setAnalog({ forward: throttle, turn: snapshot.move.x, strafe: 0, turbo: false })
        if (snapshot.look.x !== 0 || snapshot.look.y !== 0) {
          if (time - this._cursorUsedAt > DRIVE_CURSOR_IDLE_MS) {
            this._host.showCursor(true)
          }
          this._cursorUsedAt = time
          this._host.moveCursor(snapshot.look, delta)
        } else if (time - this._cursorUsedAt > DRIVE_CURSOR_IDLE_MS && !this._heldPointers.has('primary') && Number.isFinite(this._cursorUsedAt)) {
          this._cursorUsedAt = Number.NEGATIVE_INFINITY
          this._host.showCursor(false)
        }
        return
      }
      case 'cursor': {
        const stick = Math.hypot(snapshot.move.x, snapshot.move.y) >= Math.hypot(snapshot.look.x, snapshot.look.y) ? snapshot.move : { x: snapshot.look.x * 0.5, y: snapshot.look.y * 0.5 }
        this._host.setAnalog(null)
        this._host.moveCursor(stick, delta)
        return
      }
    }
  }

  private _pointerButton(button: number, pointer: PointerButton): void {
    if (this._tracker.pressed(button) && !this._heldPointers.has(pointer)) {
      this._heldPointers.add(pointer)
      this._host.pointer(pointer, true)
    } else if (this._tracker.released(button) && this._heldPointers.delete(pointer)) {
      this._host.pointer(pointer, false)
    }
  }

  private _bindingButton(slot: GamepadSlot, binding: GamepadBinding | undefined): void {
    const button = SLOT_BUTTONS[slot]
    if (this._tracker.pressed(button) && binding?.press()) {
      this._heldBindings.set(slot, binding)
    } else if (this._tracker.released(button)) {
      this._heldBindings.get(slot)?.release?.()
      this._heldBindings.delete(slot)
    }
  }

  private _renderHints(hints: Hint[]): void {
    const badges = isPlayStation(this._padId) ? PLAYSTATION_BADGES : XBOX_BADGES
    this._hints.replaceChildren(
      ...hints.map(([badge, label]) => {
        const item = document.createElement('span')
        const wide = !['a', 'b', 'x', 'y'].includes(badge)
        item.append(Object.assign(document.createElement('kbd'), { className: wide ? 'pad-wide' : `pad-${badge}`, textContent: badges[badge] }), label)
        return item
      }),
    )
  }
}
