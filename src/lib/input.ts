export type NavigationFlags = { up: boolean; down: boolean; left: boolean; right: boolean; ctrl: boolean }
export type InputPoint = { x: number; y: number }
export type Gesture = 'click' | 'dragStart' | 'drag' | 'dragEnd'
export type AnalogInput = { forward: number; turn: number; strafe: number; turbo: boolean }

export class InputManager {
  public inputDisabled = false
  public allowSpaceWhileDisabled = false
  public buttonDownActsAsSpace = false
  public mouseWasd = false
  public vehicleMode = false
  private _mouseLook = { x: 0, y: 0 }
  private _analog: AnalogInput | null = null
  public readonly keys = new Set<string>()
  private readonly _touchKeys = new Set<string>()
  public dragging = false
  public onGesture: (kind: Gesture, point: InputPoint) => void = () => {}
  private _sticky = false
  private _down: InputPoint | null = null
  private _point = { x: 320, y: 240 }
  private _downTime = 0

  public disable(): void {
    this.inputDisabled = true
    this.allowSpaceWhileDisabled = false
    this.clear()
  }

  public enable(): void {
    this.inputDisabled = false
    this.clear()
  }

  public clear(): void {
    this.keys.clear()
    this._touchKeys.clear()
    this._mouseLook = { x: 0, y: 0 }
    this._analog = null
    if (this.dragging) {
      this.onGesture('dragEnd', this._point)
    }
    this._down = null
    this.dragging = false
    this._sticky = false
  }

  public acceptsKey(code: string): boolean {
    return !this.inputDisabled || (this.allowSpaceWhileDisabled && code === 'Space')
  }

  public keyDown(code: string): void {
    if (!this.inputDisabled) {
      this.keys.add(code)
    }
  }

  public keyUp(code: string): void {
    this.keys.delete(code)
  }

  public setTouchKeys(codes: readonly string[]): void {
    this._touchKeys.clear()
    if (!this.inputDisabled) {
      for (const code of codes) {
        this._touchKeys.add(code)
      }
    }
  }

  public getNavigationFlags(): NavigationFlags {
    const held = (...codes: string[]) => !this.inputDisabled && codes.some(code => this.keys.has(code) || this._touchKeys.has(code))
    return {
      up: held('ArrowUp', 'Numpad8') || (this.mouseWasd && held('KeyW')),
      down: held('ArrowDown', 'Numpad2') || (this.mouseWasd && held('KeyS')),
      left: held('ArrowLeft', 'Numpad4') || (this.mouseWasd && this.vehicleMode && held('KeyA')),
      right: held('ArrowRight', 'Numpad6') || (this.mouseWasd && this.vehicleMode && held('KeyD')),
      ctrl: held('ControlLeft', 'ControlRight') || this.analog?.turbo === true,
    }
  }

  public setAnalog(analog: AnalogInput | null): void {
    this._analog = analog
  }

  public get analog(): AnalogInput | null {
    return this.inputDisabled ? null : this._analog
  }

  public get strafe(): number {
    if (!this.mouseWasd || this.vehicleMode || this.inputDisabled) {
      return 0
    }
    return Math.max(-1, Math.min(1, Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA')) + (this._analog?.strafe ?? 0)))
  }

  public mouseMove(x: number, y: number): void {
    if (this.mouseWasd && !this.vehicleMode && !this.inputDisabled && Number.isFinite(x) && Number.isFinite(y)) {
      this._mouseLook.x += x
      this._mouseLook.y += y
    }
  }

  public consumeMouseLook(): InputPoint {
    const movement = this._mouseLook
    this._mouseLook = { x: 0, y: 0 }
    return movement
  }

  public pointerDown(point: InputPoint, now: number): boolean {
    if (this._sticky) {
      this.clear()
      return false
    }
    this._point = point
    this._down = point
    this._downTime = now
    return true
  }

  public pointerMove(point: InputPoint): void {
    this._point = point
    if (this._down == null) {
      return
    }
    if (!this.dragging && (point.x - this._down.x) ** 2 + (point.y - this._down.y) ** 2 > 25) {
      this._startDrag()
    }
    if (this.dragging) {
      this.onGesture('drag', point)
    }
  }

  public pointerUp(): void {
    if (this._down != null) {
      this.onGesture(this.dragging ? 'dragEnd' : 'click', this.dragging ? this._point : this._down)
    }
    this._down = null
    this.dragging = false
  }

  public toggleSticky(): void {
    if (this._sticky) {
      this.clear()
    } else {
      this._sticky = true
      this._down = this._point
      this._startDrag()
    }
  }

  public update(now: number): void {
    if (this._down != null && !this.dragging && now - this._downTime >= 1000) {
      this._startDrag()
    }
  }

  private _startDrag(): void {
    if (this._down != null) {
      this.dragging = true
      this.onGesture('dragStart', this._down)
    }
  }
}
