import { MissingFile } from '../net/network.ts'
import { getFile, getFileRange, getFileUrl } from './load'
import { WDB } from './wdb'
import { GLOBAL_SECTION, type WdbChunk, type WdbManifest, wdbChunks, wdbSections } from './wdb-sections.ts'

const isRange = (value: unknown): value is [number, number] => Array.isArray(value) && value.length === 2 && value.every(item => typeof item === 'number')

const isChunk = (value: unknown): value is WdbChunk =>
  value != null && typeof value === 'object' && 'file' in value && typeof value.file === 'string' && 'owners' in value && Array.isArray(value.owners) && value.owners.every(owner => typeof owner === 'string') && 'ranges' in value && Array.isArray(value.ranges) && value.ranges.every(isRange)

const isManifest = (value: unknown): value is WdbManifest => value != null && typeof value === 'object' && 'size' in value && typeof value.size === 'number' && 'head' in value && typeof value.head === 'number' && 'chunks' in value && Array.isArray(value.chunks) && value.chunks.every(isChunk)

const CHUNK_MIN_BYTES = 24 * 1024
const HEAD_GUESS_BYTES = 512 * 1024

type ChunkFiller = (chunk: WdbChunk, bytes: Uint8Array) => Promise<void>

const sparseFile = async (manifest: WdbManifest, head: Uint8Array, fill: ChunkFiller): Promise<WDB.File> => {
  const bytes = new Uint8Array(manifest.size)
  bytes.set(head.subarray(0, manifest.head))
  const loaded = new Map<string, Promise<void>>()
  const loadChunk = (chunk: WdbChunk): Promise<void> => {
    const existing = loaded.get(chunk.file)
    if (existing != null) {
      return existing
    }
    const pending = fill(chunk, bytes).catch(error => {
      loaded.delete(chunk.file)
      throw error
    })
    loaded.set(chunk.file, pending)
    return pending
  }
  const ensureSection = async (name: string): Promise<void> => {
    await Promise.all(manifest.chunks.filter(chunk => chunk.owners.includes(name)).map(loadChunk))
  }
  await ensureSection(GLOBAL_SECTION)
  return new WDB.File(bytes.buffer, ensureSection)
}

const loadPrebuilt = async (): Promise<WDB.File> => {
  const folder = getFileUrl('wdb')
  const [manifestBytes, head] = await Promise.all([getFile(`${folder}/index.json`), getFile(`${folder}/head.bin`)])
  const manifest: unknown = JSON.parse(new TextDecoder().decode(manifestBytes))
  if (!isManifest(manifest) || head.byteLength !== manifest.head) {
    throw new Error('Invalid wdb manifest')
  }
  return sparseFile(manifest, new Uint8Array(head), async (chunk, bytes) => {
    const data = await getFile(`${folder}/${chunk.file}`)
    let cursor = 0
    for (const [start, end] of chunk.ranges) {
      bytes.set(new Uint8Array(data, cursor, end - start), start)
      cursor += end - start
    }
  })
}

const parseHead = (head: Uint8Array<ArrayBuffer>, total: number): WdbManifest | null => {
  try {
    const sections = wdbSections(head.buffer, total)
    return { size: total, head: sections.head, chunks: wdbChunks(sections, CHUNK_MIN_BYTES) }
  } catch {
    return null
  }
}

const loadByRanges = async (): Promise<WDB.File> => {
  const url = getFileUrl('world.wdb')
  let head = new Uint8Array(new ArrayBuffer(0))
  let wanted = HEAD_GUESS_BYTES
  for (;;) {
    const slice = await getFileRange(url, head.byteLength, wanted)
    if (slice.start === 0 && slice.bytes.byteLength === slice.total && slice.total > wanted) {
      return new WDB.File(slice.bytes)
    }
    if (slice.total == null) {
      throw new Error('Unknown world database size')
    }
    const joined = new Uint8Array(head.byteLength + slice.bytes.byteLength)
    joined.set(head)
    joined.set(new Uint8Array(slice.bytes), head.byteLength)
    head = joined
    const manifest = parseHead(head, slice.total)
    if (manifest != null) {
      return await sparseFile(manifest, head, async (chunk, bytes) => {
        await Promise.all(
          chunk.ranges.map(async ([start, end]) => {
            const part = await getFileRange(url, start, end)
            bytes.set(new Uint8Array(part.bytes, start - part.start, end - start), start)
          }),
        )
      })
    }
    if (head.byteLength >= slice.total) {
      throw new Error('Invalid world database')
    }
    wanted = Math.min(slice.total, head.byteLength * 2)
  }
}

export const loadWdb = async (): Promise<WDB.File> => {
  if (!import.meta.env.DEV) {
    try {
      return await loadPrebuilt()
    } catch (error) {
      if (!(error instanceof MissingFile)) {
        throw error
      }
    }
    return await loadByRanges()
  }
  return new WDB.File(await getFile(getFileUrl('world.wdb')))
}
