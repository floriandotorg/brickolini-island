import { type Direction, nearestInDirection, PadButton, type PadTracker } from './gamepad.ts'

const FOCUSABLE = 'button, input, select, a[href], [tabindex]:not([tabindex="-1"])'

const isShown = (element: HTMLElement): boolean => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden'

const isUsable = (element: Element): element is HTMLElement => element instanceof HTMLElement && !(element instanceof HTMLInputElement && element.type === 'hidden') && !element.matches(':disabled') && element.tabIndex >= 0 && isShown(element)

const keyOn = (element: HTMLElement, key: string): void => {
  element.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }))
}

const navigationBounds = (element: HTMLElement): DOMRect => (element instanceof HTMLInputElement && element.type === 'checkbox' ? (element.closest('label') ?? element) : element).getBoundingClientRect()

const focusVisibly = (element: HTMLElement): void => element.focus({ focusVisible: true })

const isExpandedCombobox = (element: HTMLElement): boolean => element.getAttribute('role') === 'combobox' && element.getAttribute('aria-expanded') === 'true'

export const menuRoot = (): HTMLElement | null => {
  const dialog = document.querySelector<HTMLDialogElement>('dialog[open]')
  if (dialog != null) {
    return dialog
  }
  const menu = document.getElementById('menu')
  return menu != null && !menu.classList.contains('hidden') && isShown(menu) ? menu : null
}

export class GamepadMenu {
  private _root: HTMLElement | null = null

  public reset(): void {
    this._root = null
  }

  public update(root: HTMLElement, tracker: PadTracker): void {
    const focusables = [...root.querySelectorAll(FOCUSABLE)].filter(isUsable)
    const focused = document.activeElement instanceof HTMLElement && root.contains(document.activeElement) && isUsable(document.activeElement) ? document.activeElement : null
    if (root !== this._root || focused == null) {
      this._root = root
      const preferred = root.querySelector<HTMLElement>('#play-button, .tab.is-active') ?? focusables[0]
      if (preferred != null) {
        focusVisibly(preferred)
      }
      return
    }
    const direction = tracker.direction()
    if (direction != null) {
      this._navigate(focused, focusables, direction)
    }
    if (tracker.pressed(PadButton.A)) {
      if (isExpandedCombobox(focused)) {
        keyOn(focused, 'Enter')
      } else {
        focused.click()
      }
    }
    if (tracker.pressed(PadButton.B) || (tracker.pressed(PadButton.Start) && root instanceof HTMLDialogElement)) {
      if (isExpandedCombobox(focused)) {
        keyOn(focused, 'Escape')
      } else if (root instanceof HTMLDialogElement) {
        root.close()
      }
    }
    if (tracker.pressed(PadButton.LeftBumper) || tracker.pressed(PadButton.RightBumper)) {
      this._switchTab(root, tracker.pressed(PadButton.RightBumper) ? 1 : -1)
    }
  }

  private _navigate(focused: HTMLElement, focusables: HTMLElement[], direction: Direction): void {
    const horizontal = direction === 'left' || direction === 'right'
    if (isExpandedCombobox(focused)) {
      if (!horizontal) {
        keyOn(focused, direction === 'down' ? 'ArrowDown' : 'ArrowUp')
      }
      return
    }
    if (horizontal && focused instanceof HTMLInputElement && focused.type === 'range') {
      const step = Math.max(Number(focused.step) || 1, (Number(focused.max) - Number(focused.min)) / 20)
      focused.valueAsNumber = Math.max(Number(focused.min), Math.min(Number(focused.max), focused.valueAsNumber + (direction === 'right' ? step : -step)))
      focused.dispatchEvent(new Event('input', { bubbles: true }))
      focused.dispatchEvent(new Event('change', { bubbles: true }))
      return
    }
    if (horizontal && focused.getAttribute('role') === 'tab') {
      keyOn(focused, direction === 'right' ? 'ArrowRight' : 'ArrowLeft')
      return
    }
    const others = focusables.filter(element => element !== focused)
    const index = nearestInDirection(navigationBounds(focused), others.map(navigationBounds), direction)
    const next = others[index]
    if (next != null) {
      focusVisibly(next)
      next.scrollIntoView({ block: 'nearest' })
    }
  }

  private _switchTab(root: HTMLElement, step: number): void {
    const tabs = [...root.querySelectorAll<HTMLElement>('[role="tab"]')].filter(isShown)
    const current = tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true')
    const next = tabs[(current + step + tabs.length) % tabs.length]
    if (next != null && tabs.length > 1) {
      next.click()
      focusVisibly(next)
    }
  }
}
