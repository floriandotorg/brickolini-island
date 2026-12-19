import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import { rolldown } from 'rolldown'
import type { Plugin, ResolvedConfig } from 'vite'
import { type WdbManifest, wdbChunks, wdbSections } from '../src/lib/assets/wdb-sections.ts'
import { COMPRESSED_EXTENSIONS } from '../src/lib/net/compressed.ts'

const gzipAsync = promisify(gzip)

const walk = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const path = join(dir, entry.name)
        return entry.isDirectory() || (entry.isSymbolicLink() && statSync(path).isDirectory()) ? walk(path) : [path]
      })
    : []

const splitWdb = (outDir: string): void => {
  const source = join(outDir, 'org', 'world.wdb')
  if (!existsSync(source)) {
    return
  }
  const file = readFileSync(source)
  const sections = wdbSections(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength))
  const chunks = wdbChunks(sections, 24 * 1024)
  const target = join(outDir, 'org', 'wdb')
  mkdirSync(target, { recursive: true })
  writeFileSync(join(target, 'head.bin'), file.subarray(0, sections.head))
  for (const { file: name, ranges } of chunks) {
    writeFileSync(join(target, name), Buffer.concat(ranges.map(([start, end]) => file.subarray(start, end))))
  }
  const manifest: WdbManifest = { size: sections.size, head: sections.head, chunks }
  writeFileSync(join(target, 'index.json'), JSON.stringify(manifest))
}

const precompress = async (outDir: string, cacheDir: string): Promise<void> => {
  mkdirSync(cacheDir, { recursive: true })
  const pattern = new RegExp(`\\.(${COMPRESSED_EXTENSIONS.join('|')})$`, 'i')
  const files = [...walk(join(outDir, 'org')), ...walk(join(outDir, 'hd'))].filter(path => pattern.test(path))
  let next = 0
  const worker = async () => {
    while (next < files.length) {
      const path = files[next++]
      const content = readFileSync(path)
      const cached = join(cacheDir, `${createHash('sha1').update(content).digest('hex')}.gz`)
      if (!existsSync(cached)) {
        writeFileSync(cached, await gzipAsync(content, { level: 9 }))
      }
      writeFileSync(`${path}.gz`, readFileSync(cached))
    }
  }
  await Promise.all(Array.from({ length: availableParallelism() }, worker))
}

const filesVersion = (publicDir: string): string => {
  const hash = createHash('sha1')
  hash.update(`layout-1:${COMPRESSED_EXTENSIONS.join(',')}\n`)
  for (const path of walk(publicDir).sort()) {
    const { size, mtimeMs } = statSync(path)
    hash.update(`${relative(publicDir, path)}:${size}:${Math.round(mtimeMs)}\n`)
  }
  return hash.digest('hex').slice(0, 12)
}

const buildServiceWorker = async (root: string, outDir: string, buildId: string, version: string): Promise<void> => {
  const bundle = await rolldown({
    input: resolve(root, 'src/service-worker/index.ts'),
    transform: { define: { __BUILD_ID__: JSON.stringify(buildId), __FILES_VERSION__: JSON.stringify(version) } },
  })
  await bundle.write({ file: join(outDir, 'sw.js'), format: 'iife', minify: true })
  await bundle.close()
}

const bootstrap = (html: string, base: string): string => {
  const scripts: string[] = []
  const preloads: string[] = []
  const styles: string[] = []
  const stripped = html
    .replace(/\s*<script type="module" crossorigin src="([^"]+)"><\/script>/g, (_, src: string) => {
      scripts.push(src)
      return ''
    })
    .replace(/\s*<link rel="modulepreload" crossorigin href="([^"]+)">/g, (_, href: string) => {
      preloads.push(href)
      return ''
    })
    .replace(/\s*<link rel="stylesheet" crossorigin href="([^"]+)">/g, (_, href: string) => {
      styles.push(href)
      return ''
    })
  if (scripts.length === 0) {
    return html
  }
  const assets = JSON.stringify({ scripts, preloads, styles, worker: `${base}sw.js`, scope: base })
  const loader = `<style>html{background:#000}html:not(.booted) body{visibility:hidden}</style>
<script>(() => {
  const assets = ${assets}
  const root = document.documentElement
  let started = false
  let registered = false
  const add = (tag, attributes) => {
    const element = Object.assign(document.createElement(tag), attributes)
    element.crossOrigin = ''
    document.head.append(element)
    return element
  }
  const failed = () => {
    const tries = Number(sessionStorage.getItem('boot-retries') ?? 0)
    if (tries < 3) {
      sessionStorage.setItem('boot-retries', String(tries + 1))
      setTimeout(() => location.reload(), 2000)
    }
  }
  const start = () => {
    if (started) {
      return
    }
    started = true
    let pendingStyles = assets.styles.length
    const styled = () => {
      if (--pendingStyles <= 0) {
        root.classList.add('booted')
      }
    }
    if (pendingStyles === 0) {
      root.classList.add('booted')
    }
    for (const href of assets.styles) {
      add('link', { rel: 'stylesheet', href, onload: styled, onerror: styled })
    }
    for (const href of assets.preloads) {
      add('link', { rel: 'modulepreload', href })
    }
    for (const src of assets.scripts) {
      add('script', { type: 'module', src, onerror: failed })
    }
    watch()
    setTimeout(refreshImages, 5000)
    setTimeout(refreshImages, 15000)
  }
  const refreshImages = () => {
    if (workers?.controller == null) {
      return
    }
    for (const image of [...document.images]) {
      if (!image.complete) {
        const target = image.parentElement instanceof HTMLPictureElement ? image.parentElement : image
        target.replaceWith(target.cloneNode(true))
      }
    }
  }
  const ready = () => root.classList.contains('app-ready')
  const watch = () => {
    const began = Date.now()
    let note = null
    const timer = setInterval(() => {
      if (ready()) {
        clearInterval(timer)
        note?.remove()
        sessionStorage.removeItem('boot-retries')
        return
      }
      const waited = Date.now() - began
      if (waited > 6000 && note == null) {
        root.classList.add('booted')
        note = Object.assign(document.createElement('p'), { textContent: 'Slow connection. Still loading…' })
        note.style.cssText = 'color:#9ca3af;font-size:14px'
        document.getElementById('menu')?.append(note)
      }
      if (waited > (workers?.controller == null ? 15000 : 30000)) {
        clearInterval(timer)
        failed()
      }
    }, 1000)
    workers?.addEventListener('controllerchange', () => {
      if (!ready()) {
        clearInterval(timer)
        failed()
      }
    })
  }
  const workers = navigator.serviceWorker
  if (workers == null || !isSecureContext) {
    start()
    return
  }
  if (workers.controller != null || sessionStorage.getItem('worker-stalled') != null) {
    start()
  } else {
    workers.addEventListener('controllerchange', start, { once: true })
    const giveUp = () => {
      if (!started) {
        sessionStorage.setItem('worker-stalled', '1')
        start()
      }
    }
    setTimeout(() => {
      if (!registered) {
        giveUp()
      }
    }, 6000)
    setTimeout(giveUp, 15000)
  }
  workers.addEventListener('controllerchange', () => sessionStorage.removeItem('worker-stalled'))
  const register = attempt =>
    workers.register(assets.worker, { scope: assets.scope }).then(() => {
      registered = true
    }, () => {
      if (attempt < 5) {
        setTimeout(() => register(attempt + 1), 1000 * attempt)
      } else {
        start()
      }
    })
  register(1)
})()</script>`
  return stripped.replace('</head>', `${loader}\n</head>`)
}

export const networkPlugin = (): Plugin => {
  let config: ResolvedConfig | null = null
  const buildId = Date.now().toString(36)
  return {
    name: 'slow-network',
    apply: 'build',
    configResolved: resolved => {
      config = resolved
    },
    transformIndexHtml: {
      order: 'post',
      handler: (html, context) => (context.filename.endsWith('index.html') ? bootstrap(html, config?.base ?? '/') : html),
    },
    closeBundle: async () => {
      if (config == null) {
        return
      }
      const outDir = resolve(config.root, config.build.outDir)
      splitWdb(outDir)
      await precompress(outDir, resolve(config.root, 'node_modules/.cache/precompress'))
      await buildServiceWorker(config.root, outDir, buildId, filesVersion(config.publicDir))
    },
  }
}
