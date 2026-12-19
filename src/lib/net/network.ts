import { isGzip } from './compressed.ts'
import { reportDirectRetry } from './network-status.ts'
import { resilientFetch } from './resilient-fetch.ts'

const workerControlled = (): boolean => typeof navigator !== 'undefined' && navigator.serviceWorker?.controller != null

export const networkFetch = async (url: string, headers: HeadersInit = {}): Promise<Response> => {
  if (workerControlled()) {
    return await fetch(url, { headers })
  }
  let settle: (() => void) | null = null
  const recover = (): void => {
    settle?.()
    settle = null
  }
  try {
    return await resilientFetch(new Request(new URL(url, document.baseURI), { headers }), {
      onRetry: () => {
        settle ??= reportDirectRetry()
      },
      onHealthy: recover,
    })
  } catch (error) {
    recover()
    throw error
  }
}

export class MissingFile extends Error {}

const online = (): Promise<void> =>
  navigator.onLine
    ? Promise.resolve()
    : new Promise(resolve => {
        addEventListener('online', () => resolve(), { once: true })
      })

export const persistently = async <T>(task: () => Promise<T>, rounds = 4): Promise<T> => {
  for (let round = 1; ; ++round) {
    try {
      return await task()
    } catch (error) {
      if (error instanceof MissingFile || round >= rounds) {
        throw error
      }
      await online()
      await new Promise(resolve => setTimeout(resolve, 2000 * round))
    }
  }
}

export const downloadBytes = async (url: string): Promise<ArrayBuffer> => {
  const response = await networkFetch(url)
  if (response.status === 404) {
    throw new MissingFile(`Missing ${url}`)
  }
  if (!response.ok) {
    throw new Error(`Failed to load ${url}: HTTP ${response.status}`)
  }
  return await response.arrayBuffer()
}

export const gunzip = async (buffer: ArrayBuffer): Promise<ArrayBuffer> => {
  if (!isGzip(new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength)))) {
    return buffer
  }
  return await new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

export interface ByteSlice {
  bytes: ArrayBuffer
  start: number
  total: number | null
}

export const downloadRange = async (url: string, start: number, end: number): Promise<ByteSlice> => {
  const response = await networkFetch(url, { range: `bytes=${start}-${end - 1}` })
  if (response.status === 404) {
    throw new MissingFile(`Missing ${url}`)
  }
  if (response.status === 200) {
    const bytes = await response.arrayBuffer()
    return { bytes, start: 0, total: bytes.byteLength }
  }
  const match = response.headers.get('content-range')?.match(/^bytes (\d+)-\d+\/(\d+|\*)$/)
  if (response.status !== 206 || match == null || Number(match[1]) !== start) {
    throw new Error(`Failed to load ${url} bytes ${start}-${end}: HTTP ${response.status}`)
  }
  return { bytes: await response.arrayBuffer(), start, total: match[2] === '*' ? null : Number(match[2]) }
}
