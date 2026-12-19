import { FetchLimiter } from '../lib/net/fetch-limiter.ts'
import { type ResilientFetchOptions, resilientFetch } from '../lib/net/resilient-fetch.ts'

declare const self: ServiceWorkerGlobalScope
declare const __BUILD_ID__: string
declare const __FILES_VERSION__: string

const CODE_CACHE = `code-${__BUILD_ID__}`
const FILES_CACHE = `files-${__FILES_VERSION__}`
const limiter = new FetchLimiter(6, 20000)
let retrying = 0

const broadcast = async (): Promise<void> => {
  for (const client of await self.clients.matchAll({ type: 'window' })) {
    client.postMessage({ type: 'network', retrying })
  }
}

const priorityOf = (request: Request): number | null => {
  switch (request.destination) {
    case 'video':
    case 'audio':
    case 'track':
      return null
    case 'document':
    case 'script':
    case 'style':
    case 'worker':
    case 'sharedworker':
    case 'manifest':
      return 3
    case 'font':
      return 2
    default:
      return 1
  }
}

const networkFetch = async (request: Request, options: ResilientFetchOptions = {}): Promise<Response> => {
  const priority = priorityOf(request)
  let struggling = false
  const settle = () => {
    if (struggling) {
      struggling = false
      --retrying
      void broadcast()
    }
  }
  try {
    return await resilientFetch(request, {
      acquire: priority == null ? undefined : () => limiter.acquire(priority),
      onRetry: () => {
        if (!struggling) {
          struggling = true
          ++retrying
          void broadcast()
        }
      },
      onHealthy: settle,
      ...options,
    })
  } catch (error) {
    settle()
    throw error
  }
}

const cacheWhileStreaming = (response: Response, store: (body: Blob) => Promise<void>): Response => {
  const source = response.body
  if (source == null || !response.ok || response.status !== 200) {
    return response
  }
  const reader = source.getReader()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  const body = new ReadableStream<Uint8Array>({
    pull: async controller => {
      const { done, value } = await reader.read()
      if (done) {
        controller.close()
        void store(new Blob(chunks, { type: response.headers.get('content-type') ?? '' })).catch(() => undefined)
        return
      }
      chunks.push(new Uint8Array(value))
      controller.enqueue(value)
    },
    cancel: reason => reader.cancel(reason),
  })
  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers })
}

const storedHeaders = (response: Response, body: Blob): Headers => {
  const headers = new Headers()
  headers.set('content-type', response.headers.get('content-type') ?? body.type)
  headers.set('content-length', String(body.size))
  for (const name of ['etag', 'last-modified']) {
    const value = response.headers.get(name)
    if (value != null) {
      headers.set(name, value)
    }
  }
  return headers
}

const fetchAndCache = async (request: Request, cacheName: string, key: string): Promise<Response> => {
  const response = await networkFetch(request)
  return cacheWhileStreaming(response, async body => {
    const cache = await caches.open(cacheName)
    await cache.put(key, new Response(body, { headers: storedHeaders(response, body) }))
  })
}

const sliceRange = async (full: Response, rangeHeader: string): Promise<Response> => {
  const blob = await full.blob()
  const match = rangeHeader.match(/^bytes=(\d*)-(\d*)$/)
  if (match == null || (match[1] === '' && match[2] === '')) {
    return new Response(blob, { status: 200, headers: full.headers })
  }
  const start = match[1] === '' ? Math.max(0, blob.size - Number(match[2])) : Number(match[1])
  const end = match[1] === '' || match[2] === '' ? blob.size - 1 : Math.min(Number(match[2]), blob.size - 1)
  if (start >= blob.size || start > end) {
    return new Response(null, { status: 416, headers: { 'content-range': `bytes */${blob.size}` } })
  }
  const headers = new Headers(full.headers)
  headers.set('content-range', `bytes ${start}-${end}/${blob.size}`)
  headers.set('content-length', String(end - start + 1))
  headers.set('accept-ranges', 'bytes')
  return new Response(blob.slice(start, end + 1), { status: 206, headers })
}

const handleRange = async (request: Request, rangeHeader: string, key: string): Promise<Response> => {
  const cached = await caches.match(key)
  if (cached != null) {
    return sliceRange(cached, rangeHeader)
  }
  if (rangeHeader !== 'bytes=0-') {
    return networkFetch(request)
  }
  const plain = new Request(request.url, { credentials: request.credentials })
  const response = await fetchAndCache(plain, FILES_CACHE, key)
  const length = response.headers.get('content-length')
  if (response.status !== 200 || length == null) {
    return response
  }
  const headers = new Headers(response.headers)
  headers.set('content-range', `bytes 0-${Number(length) - 1}/${length}`)
  headers.set('accept-ranges', 'bytes')
  return new Response(response.body, { status: 206, headers })
}

const handleNavigation = async (request: Request, key: string): Promise<Response> => {
  try {
    const response = await networkFetch(request, { attempts: 4, headerTimeoutMs: 12000 })
    if (response.ok) {
      return cacheWhileStreaming(response, async body => {
        const cache = await caches.open(CODE_CACHE)
        await cache.put(key, new Response(body, { headers: storedHeaders(response, body) }))
      })
    }
    return response
  } catch (error) {
    const cached = (await caches.match(key)) ?? (await caches.match(new URL('/', self.location.origin).href))
    if (cached != null) {
      return cached
    }
    throw error
  }
}

const handle = async (request: Request): Promise<Response> => {
  const url = new URL(request.url)
  const key = url.origin + url.pathname
  const rangeHeader = request.headers.get('range')
  if (request.mode === 'navigate') {
    return handleNavigation(request, key)
  }
  if (rangeHeader != null) {
    return handleRange(request, rangeHeader, key)
  }
  const cached = await caches.match(key)
  if (cached != null) {
    return cached
  }
  return fetchAndCache(request, url.pathname.startsWith('/assets/') ? CODE_CACHE : FILES_CACHE, key)
}

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name !== CODE_CACHE && name !== FILES_CACHE) {
          await caches.delete(name)
        }
      }
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin || new URL(request.url).pathname === '/sw.js') {
    return
  }
  event.respondWith(handle(request))
})
