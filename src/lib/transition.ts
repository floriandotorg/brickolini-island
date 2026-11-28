export type TransitionOptions = { speedMs?: number; keepMusic?: boolean }

const COLUMNS = 64
const ROWS = 48
const TICKS = 16

export class Transition {
  public readonly speedMs: number
  public readonly order: number[]
  public readonly shifts: number[]
  public ticks = 0
  public readonly totalTicks = TICKS

  public constructor({ speedMs = 50 }: TransitionOptions = {}) {
    if (!Number.isFinite(speedMs) || speedMs <= 0) {
      throw new Error('Transition speed must be positive')
    }
    this.speedMs = speedMs
    this.order = Array.from({ length: COLUMNS }, (_, n) => n)
    for (let n = COLUMNS - 1; n > 0; --n) {
      const other = Math.floor(Math.random() * (n + 1))
      const value = this.order[n]
      this.order[n] = this.order[other]
      this.order[other] = value
    }
    this.shifts = Array.from({ length: ROWS }, () => Math.floor(Math.random() * COLUMNS))
  }

  public update(elapsedMs: number): boolean {
    this.ticks = Math.min(this.totalTicks, Math.floor(elapsedMs / this.speedMs))
    return this.ticks === this.totalTicks
  }
}
