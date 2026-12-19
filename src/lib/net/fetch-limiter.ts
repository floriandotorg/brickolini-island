interface Waiter {
  priority: number
  grant: (release: () => void) => void
}

export class FetchLimiter {
  public active = 0
  private readonly _waiting: Waiter[] = []
  private readonly _limit: number
  private readonly _maxHoldMs: number

  public constructor(limit: number, maxHoldMs = Number.POSITIVE_INFINITY) {
    this._limit = limit
    this._maxHoldMs = maxHoldMs
  }

  public acquire = (priority: number): Promise<() => void> =>
    new Promise(grant => {
      if (this.active < this._limit) {
        grant(this.claim())
        return
      }
      const index = this._waiting.findIndex(waiter => waiter.priority < priority)
      this._waiting.splice(index < 0 ? this._waiting.length : index, 0, { priority, grant })
    })

  private claim = (): (() => void) => {
    ++this.active
    let released = false
    const release = () => {
      if (released) {
        return
      }
      released = true
      clearTimeout(expiry)
      --this.active
      const next = this._waiting.shift()
      if (next != null) {
        next.grant(this.claim())
      }
    }
    const expiry = Number.isFinite(this._maxHoldMs) ? setTimeout(release, this._maxHoldMs) : undefined
    return release
  }
}
