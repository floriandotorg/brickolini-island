import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FetchLimiter } from '../src/lib/net/fetch-limiter.ts'
import { resilientFetch } from '../src/lib/net/resilient-fetch.ts'

const payload = new Uint8Array(1000).map((_, index) => index % 251)

type Behavior = 'ok' | 'error' | 'stall' | 'hang' | 'network' | 503 | 404 | 'ignore-range' | 'truncate'

const streamOf = (bytes: Uint8Array, behavior: Behavior): ReadableStream<Uint8Array> => {
  let offset = 0
  return new ReadableStream<Uint8Array>({
    pull: async controller => {
      if (offset >= bytes.length) {
        controller.close()
        return
      }
      if (offset >= bytes.length / 2 && (behavior === 'error' || behavior === 'stall' || behavior === 'truncate')) {
        if (behavior === 'error') {
          controller.error(new TypeError('connection reset'))
        } else if (behavior === 'truncate') {
          controller.close()
        } else {
          await new Promise(() => {})
        }
        return
      }
      const chunk = bytes.subarray(offset, offset + 100)
      offset += chunk.length
      controller.enqueue(chunk)
    },
  })
}

const fakeServer = (behaviors: Behavior[], options: { etag?: string } = {}) => {
  const requests: { range: string | null }[] = []
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init)
    const range = request.headers.get('range')
    requests.push({ range })
    const behavior = behaviors.shift() ?? 'ok'
    if (behavior === 'network') {
      throw new TypeError('Failed to fetch')
    }
    if (behavior === 'hang') {
      return await new Promise<Response>((_, reject) => request.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))
    }
    if (typeof behavior === 'number') {
      return new Response('nope', { status: behavior })
    }
    const headers: Record<string, string> = options.etag == null ? {} : { etag: options.etag }
    const match = range?.match(/bytes=(\d+)-(\d*)/)
    if (match != null && behavior !== 'ignore-range') {
      const start = Number(match[1])
      const end = match[2] === '' ? payload.length - 1 : Number(match[2])
      const slice = payload.subarray(start, end + 1)
      return new Response(streamOf(slice, behavior), { status: 206, headers: { ...headers, 'content-length': String(slice.length), 'content-range': `bytes ${start}-${end}/${payload.length}` } })
    }
    return new Response(streamOf(payload, behavior), { status: 200, headers: { ...headers, 'content-length': String(payload.length) } })
  }
  return { fetcher, requests }
}

const fast = { backoffMs: () => 1, headerTimeoutMs: 50, stallTimeoutMs: 50 }

const bytesOf = async (response: Response) => new Uint8Array(await response.arrayBuffer())

test('returns the body when nothing fails', async () => {
  const server = fakeServer(['ok'])
  const response = await resilientFetch(new Request('http://x/a'), { ...fast, fetcher: server.fetcher })
  assert.deepEqual(await bytesOf(response), payload)
  assert.equal(server.requests.length, 1)
})

test('retries network errors and retryable status codes', async () => {
  const server = fakeServer(['network', 503, 'ok'])
  const response = await resilientFetch(new Request('http://x/a'), { ...fast, fetcher: server.fetcher })
  assert.equal(response.status, 200)
  assert.deepEqual(await bytesOf(response), payload)
  assert.equal(server.requests.length, 3)
})

test('does not retry 404', async () => {
  const server = fakeServer([404])
  const response = await resilientFetch(new Request('http://x/a'), { ...fast, fetcher: server.fetcher })
  assert.equal(response.status, 404)
  assert.equal(server.requests.length, 1)
})

test('gives up after the attempt budget', async () => {
  const server = fakeServer(['network', 'network', 'network'])
  await assert.rejects(resilientFetch(new Request('http://x/a'), { ...fast, attempts: 3, fetcher: server.fetcher }))
  assert.equal(server.requests.length, 3)
})

test('times out requests that never answer', async () => {
  const server = fakeServer(['hang', 'ok'])
  const response = await resilientFetch(new Request('http://x/a'), { ...fast, fetcher: server.fetcher })
  assert.deepEqual(await bytesOf(response), payload)
})

test('resumes a broken body with a range request', async () => {
  const server = fakeServer(['error', 'ok'])
  const response = await resilientFetch(new Request('http://x/a'), { ...fast, fetcher: server.fetcher })
  assert.deepEqual(await bytesOf(response), payload)
  assert.deepEqual(
    server.requests.map(request => request.range),
    [null, 'bytes=500-'],
  )
})

test('resumes a stalled body', async () => {
  const server = fakeServer(['stall', 'ok'])
  const response = await resilientFetch(new Request('http://x/a'), { ...fast, fetcher: server.fetcher })
  assert.deepEqual(await bytesOf(response), payload)
  assert.equal(server.requests[1].range, 'bytes=500-')
})

test('resumes a body that ended before its content length', async () => {
  const server = fakeServer(['truncate', 'ok'])
  const response = await resilientFetch(new Request('http://x/a'), { ...fast, fetcher: server.fetcher })
  assert.deepEqual(await bytesOf(response), payload)
})

test('skips already delivered bytes when the server ignores ranges', async () => {
  const server = fakeServer(['error', 'ignore-range'])
  const response = await resilientFetch(new Request('http://x/a'), { ...fast, fetcher: server.fetcher })
  assert.deepEqual(await bytesOf(response), payload)
})

test('resumes inside a requested range', async () => {
  const server = fakeServer(['error', 'ok'])
  const response = await resilientFetch(new Request('http://x/a', { headers: { range: 'bytes=200-599' } }), { ...fast, fetcher: server.fetcher })
  assert.equal(response.status, 206)
  assert.deepEqual(await bytesOf(response), payload.subarray(200, 600))
  assert.equal(server.requests[1].range, 'bytes=400-599')
})

test('keeps resuming while the download makes progress', async () => {
  const server = fakeServer(['error', 'error', 'error', 'error', 'ok'])
  const response = await resilientFetch(new Request('http://x/a'), { ...fast, attempts: 2, fetcher: server.fetcher })
  assert.deepEqual(await bytesOf(response), payload)
})

test('fails when the file changes between attempts', async () => {
  let etag = 'a'
  const server = fakeServer(['error', 'ok'])
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await server.fetcher(input, init)
    const headers = new Headers(response.headers)
    headers.set('etag', etag)
    etag = 'b'
    return new Response(response.body, { status: response.status, headers })
  }
  const response = await resilientFetch(new Request('http://x/a'), { ...fast, fetcher })
  await assert.rejects(response.arrayBuffer())
})

test('limiter serves higher priority first and releases slots', async () => {
  const limiter = new FetchLimiter(1)
  const order: string[] = []
  const releaseFirst = await limiter.acquire(0)
  const low = limiter.acquire(0).then(release => {
    order.push('low')
    release()
  })
  const high = limiter.acquire(1).then(release => {
    order.push('high')
    release()
  })
  releaseFirst()
  releaseFirst()
  await Promise.all([low, high])
  assert.deepEqual(order, ['high', 'low'])
  assert.equal(limiter.active, 0)
})

test('reports recovery after retries in the headers and in the body', async () => {
  const server = fakeServer(['network', 'error', 'ok'])
  const events: string[] = []
  const response = await resilientFetch(new Request('http://x/a'), { ...fast, fetcher: server.fetcher, onRetry: () => events.push('retry'), onHealthy: () => events.push('healthy') })
  assert.deepEqual(events, ['retry', 'healthy'])
  await bytesOf(response)
  assert.deepEqual(events, ['retry', 'healthy', 'retry', 'healthy', 'healthy'])
})

test('treats an unsatisfiable resume at the end of the file as complete', async () => {
  let calls = 0
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init)
    ++calls
    if (calls === 1) {
      let sent = false
      const body = new ReadableStream<Uint8Array>({
        pull: controller => {
          if (sent) {
            controller.error(new TypeError('connection reset'))
            return
          }
          sent = true
          controller.enqueue(payload)
        },
      })
      return new Response(body, { status: 200 })
    }
    assert.equal(request.headers.get('range'), `bytes=${payload.length}-`)
    return new Response(null, { status: 416, headers: { 'content-range': `bytes */${payload.length}` } })
  }
  const response = await resilientFetch(new Request('http://x/a'), { ...fast, fetcher })
  assert.deepEqual(await bytesOf(response), payload)
})

test('limiter frees a slot that is held for too long', async () => {
  const limiter = new FetchLimiter(1, 20)
  await limiter.acquire(0)
  const started = Date.now()
  const release = await limiter.acquire(0)
  assert.ok(Date.now() - started >= 15)
  release()
  assert.equal(limiter.active, 0)
})
