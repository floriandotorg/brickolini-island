const SHOW_AFTER_MS = 1500

let badge: HTMLDivElement | null = null
let showTimer: ReturnType<typeof setTimeout> | null = null
let directRetries = 0
let workerRetries = 0

const render = (): void => {
  const struggling = directRetries + workerRetries > 0
  if (!struggling) {
    if (showTimer != null) {
      clearTimeout(showTimer)
      showTimer = null
    }
    badge?.classList.add('hidden')
    return
  }
  showTimer ??= setTimeout(() => {
    showTimer = null
    if (directRetries + workerRetries === 0) {
      return
    }
    if (badge == null) {
      badge = document.createElement('div')
      badge.className = 'pointer-events-none fixed top-16 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-black/75 px-3 py-1.5 text-sm text-white'
      badge.setAttribute('role', 'status')
      badge.textContent = 'Weak connection. Still loading…'
      document.body.append(badge)
    }
    badge.classList.remove('hidden')
  }, SHOW_AFTER_MS)
}

export const reportDirectRetry = (): (() => void) => {
  ++directRetries
  render()
  let settled = false
  return () => {
    if (!settled) {
      settled = true
      --directRetries
      render()
    }
  }
}

export const watchNetworkStatus = (): void => {
  navigator.serviceWorker?.addEventListener('message', event => {
    const data: unknown = event.data
    if (data != null && typeof data === 'object' && 'type' in data && data.type === 'network' && 'retrying' in data && typeof data.retrying === 'number') {
      workerRetries = data.retrying
      render()
    }
  })
  addEventListener('offline', render)
}
