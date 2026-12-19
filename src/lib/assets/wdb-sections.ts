import { BinaryReader } from './binary-reader.ts'

export const GLOBAL_SECTION = 'global'

export type ByteRange = [number, number]

export interface WdbSections {
  size: number
  head: number
  sections: Record<string, ByteRange[]>
}

export const wdbSections = (buffer: ArrayBuffer, size = buffer.byteLength): WdbSections => {
  const reader = new BinaryReader(buffer)
  const owners: { section: string; offset: number }[] = []
  const numWorlds = reader.readUint32()
  for (let n = 0; n < numWorlds; ++n) {
    const section = reader.readString().toLowerCase()
    const numParts = reader.readUint32()
    for (let m = 0; m < numParts; ++m) {
      reader.readString()
      reader.skip(4)
      owners.push({ section, offset: reader.readUint32() })
    }
    const numModels = reader.readUint32()
    for (let m = 0; m < numModels; ++m) {
      reader.readString()
      reader.skip(4)
      owners.push({ section, offset: reader.readUint32() })
      reader.readString()
      reader.skip(37)
    }
  }
  reader.skip(4)
  const numFrames = reader.readUint32()
  for (let n = 0; n < numFrames; ++n) {
    reader.readString()
    const width = reader.readUint32()
    const height = reader.readUint32()
    const numColors = reader.readUint32()
    reader.skip(numColors * 3 + width * height)
  }
  reader.skip(4)
  const head = reader.position
  owners.push({ section: GLOBAL_SECTION, offset: head })

  const starts = [...new Set(owners.map(owner => owner.offset))].sort((a, b) => a - b)
  const endOf = new Map(starts.map((start, index) => [start, starts[index + 1] ?? size]))
  const sections: Record<string, ByteRange[]> = {}
  for (const { section, offset } of [...owners].sort((a, b) => a.offset - b.offset)) {
    const ranges = sections[section] ?? []
    sections[section] = ranges
    const end = endOf.get(offset) ?? size
    const last = ranges.at(-1)
    if (last?.[1] === offset) {
      last[1] = end
    } else if (last?.[0] !== offset) {
      ranges.push([offset, end])
    }
  }
  return { size, head, sections }
}

export interface WdbChunk {
  file: string
  owners: string[]
  ranges: ByteRange[]
}

const appendRange = (ranges: ByteRange[], start: number, end: number): void => {
  const last = ranges.at(-1)
  if (last?.[1] === start) {
    last[1] = end
  } else {
    ranges.push([start, end])
  }
}

export const wdbChunks = ({ head, size, sections }: WdbSections, minBytes: number): WdbChunk[] => {
  const points = new Set<number>([head, size])
  for (const ranges of Object.values(sections)) {
    for (const [start, end] of ranges) {
      points.add(start)
      points.add(end)
    }
  }
  const sorted = [...points].sort((a, b) => a - b)
  const groups = new Map<string, { owners: string[]; ranges: ByteRange[]; bytes: number }>()
  for (let n = 0; n + 1 < sorted.length; ++n) {
    const start = sorted[n]
    const end = sorted[n + 1]
    const owners = Object.keys(sections)
      .filter(name => sections[name].some(([from, to]) => from <= start && end <= to))
      .sort()
    if (owners.length === 0) {
      continue
    }
    const key = owners.join('+')
    const group = groups.get(key) ?? { owners, ranges: [], bytes: 0 }
    appendRange(group.ranges, start, end)
    group.bytes += end - start
    groups.set(key, group)
  }
  const large = [...groups.values()].filter(group => group.bytes >= minBytes)
  const small = [...groups.values()].filter(group => group.bytes < minBytes)
  if (small.length > 0) {
    const ranges: ByteRange[] = []
    for (const [start, end] of small.flatMap(group => group.ranges).sort((a, b) => a[0] - b[0])) {
      appendRange(ranges, start, end)
    }
    large.push({ owners: [...new Set(small.flatMap(group => group.owners))].sort(), ranges, bytes: 0 })
  }
  return large.map(({ owners, ranges }, index) => ({ file: `c${index}.bin`, owners, ranges }))
}

export interface WdbManifest {
  size: number
  head: number
  chunks: WdbChunk[]
}
