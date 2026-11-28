import { type BakeInput, type BakeResult, bakeScene } from './bake.ts'

type Pending = { resolve: (result: BakeResult) => void; reject: (reason: unknown) => void }

const pending = new Map<number, Pending>()
let worker: Worker | null = null
let sequence = 0

const startWorker = (): Worker => {
  const created = new Worker(new URL('./bake-worker.ts', import.meta.url), { type: 'module' })
  created.onmessage = (event: MessageEvent<{ id: number; result: BakeResult }>) => {
    pending.get(event.data.id)?.resolve(event.data.result)
    pending.delete(event.data.id)
  }
  created.onerror = event => {
    for (const request of pending.values()) {
      request.reject(new Error(event.message))
    }
    pending.clear()
    created.terminate()
    worker = null
  }
  return created
}

export const bakeInBackground = (input: BakeInput): Promise<BakeResult> => {
  if (typeof Worker === 'undefined') {
    return Promise.resolve(bakeScene(input))
  }
  worker ??= startWorker()
  const id = ++sequence
  const result = new Promise<BakeResult>((resolve, reject) => pending.set(id, { resolve, reject }))
  worker.postMessage({ id, input }, [input.positions.buffer, input.surface.buffer, input.indices.buffer])
  return result
}
