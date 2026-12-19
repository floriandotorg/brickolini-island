export interface ResilientFetchOptions {
  fetcher?: (request: Request) => Promise<Response>
  attempts?: number
  headerTimeoutMs?: number
  stallTimeoutMs?: number
  backoffMs?: (failures: number) => number
  acquire?: () => Promise<() => void>
  onRetry?: (reason: unknown, failures: number) => void
  onHealthy?: () => void
  signal?: AbortSignal
}

interface Connection {
  response: Response
  release: () => void
  close: () => void
}

class NetworkStall extends Error {}
class UnresumableDownload extends Error {}

const retryableStatus = new Set([408, 425, 429, 500, 502, 503, 504])

const defaultBackoff = (failures: number): number => Math.min(8000, 400 * 2 ** (failures - 1)) * (0.75 + Math.random() * 0.5)

const parseRange = (header: string | null): { start: number; end: number | null } | null => {
  const match = header?.match(/^bytes=(\d+)-(\d*)$/)
  if (match == null) {
    return null
  }
  return { start: Number(match[1]), end: match[2] === '' ? null : Number(match[2]) }
}

const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(signal.reason)
      },
      { once: true },
    )
  })

const readWithin = <T>(reader: ReadableStreamDefaultReader<T>, ms: number): Promise<ReadableStreamReadResult<T>> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new NetworkStall('Download stalled')), ms)
    reader.read().then(
      result => {
        clearTimeout(timer)
        resolve(result)
      },
      error => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })

const identityOf = (response: Response): string | null => response.headers.get('etag') ?? response.headers.get('last-modified')

const startOf = (response: Response): number | null => {
  const match = response.headers.get('content-range')?.match(/^bytes (\d+)-/)
  return match == null ? null : Number(match[1])
}

export const resilientFetch = async (request: Request, options: ResilientFetchOptions = {}): Promise<Response> => {
  const { fetcher = (input: Request) => fetch(input), attempts = 10, headerTimeoutMs = 15000, stallTimeoutMs = 5000, backoffMs = defaultBackoff, acquire, onRetry, onHealthy, signal } = options
  const range = parseRange(request.headers.get('range'))
  const rangeStart = range?.start ?? 0
  const mode = request.mode === 'navigate' ? 'same-origin' : request.mode
  let failures = 0
  let encoded = false

  const fail = async (reason: unknown): Promise<void> => {
    if (signal?.aborted) {
      throw signal.reason
    }
    ++failures
    if (failures >= attempts) {
      throw reason
    }
    onRetry?.(reason, failures)
    await sleep(backoffMs(failures), signal)
  }

  const connect = async (delivered: number): Promise<Connection> => {
    for (;;) {
      signal?.throwIfAborted()
      const release = acquire == null ? () => {} : await acquire()
      const controller = new AbortController()
      const forwardAbort = () => controller.abort(signal?.reason)
      signal?.addEventListener('abort', forwardAbort)
      const detach = () => {
        signal?.removeEventListener('abort', forwardAbort)
        release()
      }
      const close = () => {
        detach()
        controller.abort(new DOMException('Connection closed', 'AbortError'))
      }
      const headers = new Headers(request.headers)
      if (delivered > 0 && !encoded) {
        headers.set('range', `bytes=${rangeStart + delivered}-${range?.end ?? ''}`)
      }
      const timer = setTimeout(() => controller.abort(new NetworkStall('No response')), headerTimeoutMs)
      try {
        const response = await fetcher(new Request(request.url, { method: request.method, headers, credentials: request.credentials, mode, signal: controller.signal }))
        clearTimeout(timer)
        if (retryableStatus.has(response.status) && failures + 1 < attempts) {
          void response.body?.cancel()
          throw new Error(`HTTP ${response.status}`)
        }
        if (failures > 0) {
          onHealthy?.()
        }
        return { response, release: detach, close }
      } catch (error) {
        clearTimeout(timer)
        close()
        await fail(error)
      }
    }
  }

  const first = await connect(0)
  const body = first.response.body
  if (request.method !== 'GET' || body == null || !first.response.ok) {
    first.release()
    onHealthy?.()
    return first.response
  }

  encoded = first.response.headers.has('content-encoding')
  const declaredLength = Number(first.response.headers.get('content-length'))
  const expectedLength = !encoded && Number.isFinite(declaredLength) && declaredLength > 0 ? declaredLength : null
  const identity = identityOf(first.response)
  let current = first
  let reader = body.getReader()
  let delivered = 0
  let skip = 0

  const resume = async (): Promise<'resumed' | 'complete'> => {
    current = await connect(delivered)
    const { response } = current
    const total = Number(response.headers.get('content-range')?.match(/^bytes \*\/(\d+)$/)?.[1])
    if (response.status === 416 && !encoded && Number.isFinite(total) && total <= rangeStart + delivered) {
      current.close()
      return 'complete'
    }
    const changed = identity != null && identityOf(response) != null && identityOf(response) !== identity
    const wanted = rangeStart + delivered
    const start = response.status === 206 ? startOf(response) : response.status === 200 ? 0 : null
    if (changed || response.body == null || start == null || start > wanted) {
      current.close()
      throw new UnresumableDownload(`Cannot resume ${request.url}`)
    }
    skip = encoded ? delivered : wanted - start
    reader = response.body.getReader()
    return 'resumed'
  }

  const stream = new ReadableStream<Uint8Array>({
    pull: async controller => {
      for (;;) {
        try {
          const { done, value } = await readWithin(reader, stallTimeoutMs)
          if (done) {
            if (expectedLength != null && delivered < expectedLength) {
              throw new NetworkStall('Body ended early')
            }
            current.close()
            controller.close()
            onHealthy?.()
            return
          }
          let chunk = value
          if (skip > 0) {
            const dropped = Math.min(skip, chunk.length)
            skip -= dropped
            chunk = chunk.subarray(dropped)
          }
          if (expectedLength != null) {
            chunk = chunk.subarray(0, expectedLength - delivered)
          }
          if (chunk.length === 0) {
            continue
          }
          delivered += chunk.length
          failures = 0
          controller.enqueue(chunk)
          if (expectedLength != null && delivered >= expectedLength) {
            current.close()
            controller.close()
            onHealthy?.()
          }
          return
        } catch (error) {
          current.close()
          try {
            await fail(error)
            if ((await resume()) === 'complete') {
              controller.close()
              onHealthy?.()
              return
            }
          } catch (fatal) {
            controller.error(fatal)
            onHealthy?.()
            return
          }
        }
      }
    },
    cancel: () => {
      current.close()
      onHealthy?.()
    },
  })

  const headers = new Headers(first.response.headers)
  if (encoded) {
    headers.delete('content-encoding')
    headers.delete('content-length')
  }
  return new Response(stream, { status: first.response.status, statusText: first.response.statusText, headers })
}
