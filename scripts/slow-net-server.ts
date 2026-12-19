import { createReadStream, readFileSync, statSync } from 'node:fs'
import { createServer, type ServerResponse } from 'node:http'
import { extname, join, normalize, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'

const root = resolve(process.argv[2] ?? 'dist')
const port = Number(process.env.PORT ?? 5199)
const latencyMs = Number(process.env.LATENCY ?? 120)
const jitterMs = Number(process.env.JITTER ?? 180)
const bytesPerSecond = Number(process.env.KBPS ?? 900) * 1024
const failRate = Number(process.env.FAIL ?? 0.04)
const stallRate = Number(process.env.STALL ?? 0.02)
const stallMs = Number(process.env.STALL_MS ?? 45000)
const maxConnections = Number(process.env.CONNECTIONS ?? 6)
const errorRate = Number(process.env.ERROR ?? 0.01)
const failFirst = process.env.FAIL_FIRST == null ? null : new RegExp(process.env.FAIL_FIRST)
const stallFirst = process.env.STALL_FIRST == null ? null : new RegExp(process.env.STALL_FIRST)
const quiet = process.env.QUIET === '1'
const seen = new Set<string>()

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.webp': 'image/webp',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
}
const compressible = new Set(['.html', '.js', '.css', '.json', '.svg'])

let tokens = 0
let lastRefill = Date.now()
const waiters: (() => void)[] = []
const refill = () => {
  const now = Date.now()
  tokens = Math.min(bytesPerSecond / 4, tokens + ((now - lastRefill) / 1000) * bytesPerSecond)
  lastRefill = now
}
setInterval(() => {
  refill()
  while (waiters.length > 0 && tokens > 0) {
    waiters.shift()?.()
  }
}, 20)
const takeBandwidth = async (size: number) => {
  for (;;) {
    refill()
    if (tokens > 0) {
      tokens -= size
      return
    }
    await new Promise<void>(done => waiters.push(done))
  }
}

let active = 0
const slots: (() => void)[] = []
const acquire = async () => {
  if (active >= maxConnections) {
    await new Promise<void>(done => slots.push(done))
  }
  ++active
}
const release = () => {
  --active
  slots.shift()?.()
}

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms))
const stats = { requests: 0, bytes: 0, failed: 0, stalled: 0, started: Date.now() }

const send = async (res: ServerResponse, chunks: AsyncIterable<Buffer> | Buffer[], fault: 'fail' | 'stall' | null, total: number) => {
  let sent = 0
  const pieceSize = Math.max(1024, Math.min(16384, Math.floor(total / 4)))
  for await (const chunk of chunks) {
    for (let n = 0; n < chunk.length; n += pieceSize) {
      const piece = chunk.subarray(n, n + pieceSize)
      if (fault != null && sent > total / 3) {
        if (fault === 'stall') {
          ++stats.stalled
          await Promise.race([sleep(stallMs), new Promise(done => res.once('close', done))])
        } else {
          ++stats.failed
        }
        res.destroy()
        return sent
      }
      await takeBandwidth(piece.length)
      if (res.destroyed) {
        return sent
      }
      if (!res.write(piece)) {
        await new Promise(done => res.once('drain', done))
      }
      sent += piece.length
    }
  }
  res.end()
  return sent
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const path = decodeURIComponent(url.pathname)
  const started = Date.now()
  await acquire()
  let released = false
  const releaseOnce = () => {
    if (!released) {
      released = true
      release()
    }
  }
  res.on('close', releaseOnce)
  try {
    await sleep(latencyMs + Math.random() * jitterMs)
    let file = normalize(join(root, path))
    if (!file.startsWith(root)) {
      res.writeHead(403).end()
      return
    }
    let size = 0
    try {
      let stat = statSync(file)
      if (stat.isDirectory()) {
        file = join(file, 'index.html')
        stat = statSync(file)
      }
      size = stat.size
    } catch {
      res.writeHead(404).end()
      if (!quiet) {
        console.log(`${((Date.now() - stats.started) / 1000).toFixed(1)}s 404 ${path}`)
      }
      return
    }
    ++stats.requests
    const ext = extname(file).toLowerCase()
    const roll = Math.random()
    const spared = ext === '.html'
    const forced = failFirst?.test(path) === true && !seen.has(path)
    const forcedStall = stallFirst?.test(path) === true && !seen.has(path)
    seen.add(path)
    if (!forced && !forcedStall && !spared && roll > 1 - errorRate) {
      res.writeHead(503).end()
      console.log(`503 ${path}`)
      return
    }
    const fault = spared ? null : forcedStall ? 'stall' : forced || (size > 4096 && roll < failRate) ? 'fail' : size > 4096 && roll < failRate + stallRate ? 'stall' : null
    const headers: Record<string, string | number> = { 'content-type': types[ext] ?? 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': process.env.CACHE === '1' ? 'max-age=600' : 'no-store' }
    const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/)
    let sent = 0
    if (compressible.has(ext) && (req.headers['accept-encoding'] ?? '').includes('gzip')) {
      const body = gzipSync(readFileSync(file))
      res.writeHead(200, { ...headers, 'content-encoding': 'gzip', 'content-length': body.length })
      sent = await send(res, [body], fault, body.length)
    } else if (range != null) {
      const start = range[1] === '' ? size - Number(range[2]) : Number(range[1])
      const end = range[1] !== '' && range[2] !== '' ? Math.min(Number(range[2]), size - 1) : size - 1
      if (start >= size || start > end) {
        res.writeHead(416, { 'content-range': `bytes */${size}` }).end()
        console.log(`416 ${req.headers.range} ${path}`)
        return
      }
      res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 })
      sent = await send(res, createReadStream(file, { start, end }), fault, end - start + 1)
    } else {
      res.writeHead(200, { ...headers, 'content-length': size })
      sent = await send(res, createReadStream(file), fault, size)
    }
    stats.bytes += sent
    if (!quiet) {
      const elapsed = ((Date.now() - stats.started) / 1000).toFixed(1)
      console.log(`${elapsed}s ${fault ?? 'ok'} ${(sent / 1024).toFixed(0)}KB ${Date.now() - started}ms ${path}`)
    }
  } finally {
    releaseOnce()
  }
}).listen(port, () => {
  console.log(`serving ${root} on http://localhost:${port} latency=${latencyMs}+${jitterMs}ms ${bytesPerSecond / 1024}KB/s fail=${failRate} stall=${stallRate} error=${errorRate} connections=${maxConnections}`)
})

setInterval(() => {
  if (!quiet) {
    console.log(`[stats] ${stats.requests} requests ${(stats.bytes / 1048576).toFixed(1)}MB failed=${stats.failed} stalled=${stats.stalled}`)
  }
}, 10000)
