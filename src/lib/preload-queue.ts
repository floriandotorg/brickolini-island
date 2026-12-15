interface Entry<Key> {
  key: Key
  run: () => void
  done: Promise<void>
}

export class PreloadQueue<Key> {
  private readonly _pending: Entry<Key>[] = []
  private _running: Entry<Key> | undefined

  public add(key: Key, work: () => Promise<void>, priority = false): Promise<void> {
    if (this._running?.key === key) {
      return this._running.done
    }
    const index = this._pending.findIndex(entry => entry.key === key)
    if (index >= 0) {
      const queued = this._pending[index]
      if (priority) {
        this._pending.splice(index, 1)
        this._pending.unshift(queued)
      }
      return queued.done
    }
    let start = () => {}
    const done = new Promise<void>(resolve => {
      start = resolve
    }).then(work)
    const entry = { key, run: start, done }
    if (priority) {
      this._pending.unshift(entry)
    } else {
      this._pending.push(entry)
    }
    if (this._running == null) {
      this.advance()
    }
    return done
  }

  private advance = (): void => {
    this._running = this._pending.shift()
    if (this._running != null) {
      void this._running.done.then(this.advance, this.advance)
      this._running.run()
    }
  }
}
