let nextSelectId = 0

export const enhanceSelect = (select: HTMLSelectElement): (() => void) => {
  const id = `win98-select-${++nextSelectId}`
  const wrapper = document.createElement('div')
  wrapper.className = 'win98-select'
  const button = document.createElement('button')
  button.type = 'button'
  button.id = `${id}-button`
  button.className = 'win98-select-button'
  button.setAttribute('role', 'combobox')
  button.setAttribute('aria-haspopup', 'listbox')
  button.setAttribute('aria-expanded', 'false')
  button.setAttribute('aria-controls', `${id}-list`)
  const value = document.createElement('span')
  value.className = 'win98-select-value'
  const arrow = document.createElement('span')
  arrow.className = 'win98-select-arrow'
  arrow.setAttribute('aria-hidden', 'true')
  button.append(value, arrow)
  const list = document.createElement('ul')
  list.id = `${id}-list`
  list.className = 'win98-select-list'
  list.popover = 'manual'
  list.setAttribute('role', 'listbox')
  const options = [...select.options].map((option, n) => {
    const item = document.createElement('li')
    item.id = `${id}-option-${n}`
    item.setAttribute('role', 'option')
    item.textContent = option.textContent
    list.append(item)
    return item
  })
  const label = select.id === '' ? null : document.querySelector<HTMLLabelElement>(`label[for="${select.id}"]`)
  if (label != null) {
    label.id = label.id === '' ? `${id}-label` : label.id
    label.htmlFor = button.id
    button.setAttribute('aria-labelledby', `${label.id} ${button.id}`)
  }
  select.hidden = true
  select.tabIndex = -1
  select.after(wrapper)
  wrapper.append(button, list)

  let active = select.selectedIndex
  const isOpen = (): boolean => button.getAttribute('aria-expanded') === 'true'

  const setActive = (index: number): void => {
    active = Math.max(0, Math.min(options.length - 1, index))
    for (const [n, item] of options.entries()) {
      item.classList.toggle('is-active', n === active)
      item.setAttribute('aria-selected', String(n === active))
    }
    button.setAttribute('aria-activedescendant', options[active].id)
    options[active].scrollIntoView({ block: 'nearest' })
  }

  const sync = (): void => {
    value.textContent = select.selectedOptions[0]?.textContent ?? ''
    if (!isOpen()) {
      active = select.selectedIndex
    }
  }

  const position = (): void => {
    const rect = button.getBoundingClientRect()
    list.style.minWidth = `${rect.width}px`
    list.style.left = `${rect.left}px`
    const below = window.innerHeight - rect.bottom
    const height = list.offsetHeight
    list.style.top = `${below >= height || below >= rect.top ? rect.bottom : Math.max(0, rect.top - height)}px`
  }

  const close = (): void => {
    if (!isOpen()) {
      return
    }
    button.setAttribute('aria-expanded', 'false')
    button.removeAttribute('aria-activedescendant')
    list.hidePopover()
    window.removeEventListener('resize', close)
    document.removeEventListener('pointerdown', closeOnOutside, true)
    document.removeEventListener('scroll', closeOnScroll, true)
  }

  const closeOnScroll = (event: Event): void => {
    if (event.target !== list) {
      close()
    }
  }

  const closeOnOutside = (event: PointerEvent): void => {
    if (event.target instanceof Node && !wrapper.contains(event.target)) {
      close()
    }
  }

  const open = (): void => {
    if (isOpen() || select.disabled) {
      return
    }
    button.setAttribute('aria-expanded', 'true')
    list.showPopover()
    setActive(select.selectedIndex)
    position()
    window.addEventListener('resize', close)
    document.addEventListener('pointerdown', closeOnOutside, true)
    document.addEventListener('scroll', closeOnScroll, true)
  }

  const choose = (index: number): void => {
    close()
    if (index !== select.selectedIndex) {
      select.selectedIndex = index
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }
    sync()
  }

  button.addEventListener('click', () => {
    if (isOpen()) {
      close()
    } else {
      open()
    }
  })
  button.addEventListener('blur', close)
  button.addEventListener('keydown', event => {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (!isOpen()) {
      if (step !== 0 || event.key === 'Enter' || event.key === ' ' || event.key === 'F4') {
        event.preventDefault()
        open()
      }
      return
    }
    if (step !== 0) {
      event.preventDefault()
      setActive(active + step)
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      setActive(event.key === 'Home' ? 0 : options.length - 1)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      choose(active)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
    } else if (event.key === 'Tab') {
      choose(active)
    }
  })
  list.addEventListener('pointerdown', event => event.preventDefault())
  for (const [n, item] of options.entries()) {
    item.addEventListener('pointermove', () => setActive(n))
    item.addEventListener('click', () => choose(n))
  }
  select.closest('dialog')?.addEventListener('close', close)
  sync()
  return sync
}
