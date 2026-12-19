import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { GLOBAL_SECTION, wdbChunks, wdbSections } from '../src/lib/assets/wdb-sections.ts'

const writer = () => {
  const bytes: number[] = []
  const u32 = (value: number) => {
    bytes.push(value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff)
  }
  const str = (value: string) => {
    u32(value.length)
    bytes.push(...[...value].map(char => char.charCodeAt(0)))
  }
  return { bytes, u32, str }
}

const syntheticWdb = (): ArrayBuffer => {
  const header = writer()
  header.u32(2)
  header.str('Alpha')
  header.u32(1)
  header.str('part')
  header.u32(0)
  header.u32(1000)
  header.u32(0)
  header.str('Beta')
  header.u32(0)
  header.u32(2)
  for (const offset of [1100, 1300]) {
    header.str('model')
    header.u32(0)
    header.u32(offset)
    header.str('')
    for (let n = 0; n < 9; ++n) {
      header.u32(0)
    }
    header.bytes.push(1)
  }
  header.u32(0)
  header.u32(1)
  header.str('frame')
  header.u32(2)
  header.u32(2)
  header.u32(1)
  header.bytes.push(0, 0, 0, 1, 2, 3, 4)
  header.u32(0)
  const globalStart = header.bytes.length
  const buffer = new Uint8Array(1400)
  buffer.set(header.bytes)
  assert.ok(globalStart < 1000)
  return buffer.buffer
}

test('splits a wdb into head, global and per world sections', () => {
  const buffer = syntheticWdb()
  const sections = wdbSections(buffer)
  assert.equal(sections.size, 1400)
  assert.deepEqual(sections.sections[GLOBAL_SECTION], [[sections.head, 1000]])
  assert.deepEqual(sections.sections.alpha, [[1000, 1100]])
  assert.deepEqual(sections.sections.beta, [[1100, 1400]])
})

const realWdb = 'public/org/world.wdb'

test('the real wdb sections tile the file after the head', { skip: !existsSync(realWdb) }, () => {
  const file = readFileSync(realWdb)
  const { head, size, sections } = wdbSections(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength))
  assert.equal(size, file.byteLength)
  const ranges = Object.values(sections)
    .flat()
    .sort((a, b) => a[0] - b[0])
  let cursor = head
  for (const [start, end] of ranges) {
    assert.ok(start <= cursor, `gap before ${start}`)
    assert.ok(end > start)
    cursor = Math.max(cursor, end)
  }
  assert.equal(cursor, size)
  assert.ok(sections.imain != null && sections.isle != null && sections[GLOBAL_SECTION] != null)
})

test('chunks store shared bytes once and cover every section', () => {
  const sections = { a: [[100, 200]] as [number, number][], b: [[150, 300]] as [number, number][], global: [[50, 100]] as [number, number][] }
  const chunks = wdbChunks({ size: 300, head: 50, sections }, 0)
  const owned = (name: string) =>
    chunks
      .filter(chunk => chunk.owners.includes(name))
      .flatMap(chunk => chunk.ranges)
      .sort((x, y) => x[0] - y[0])
  assert.deepEqual(owned('a'), [
    [100, 150],
    [150, 200],
  ])
  assert.deepEqual(owned('b'), [
    [150, 200],
    [200, 300],
  ])
  assert.deepEqual(owned('global'), [[50, 100]])
  const total = chunks.flatMap(chunk => chunk.ranges).reduce((sum, [start, end]) => sum + end - start, 0)
  assert.equal(total, 250)
})

test('small chunks merge into one shared chunk', () => {
  const sections = { a: [[0, 1000]] as [number, number][], b: [[1000, 1010]] as [number, number][], c: [[1010, 1020]] as [number, number][] }
  const chunks = wdbChunks({ size: 1020, head: 0, sections }, 100)
  assert.equal(chunks.length, 2)
  assert.deepEqual(chunks[1].owners, ['b', 'c'])
  assert.deepEqual(chunks[1].ranges, [[1000, 1020]])
})

test('sections can be computed from the head bytes and the total size alone', () => {
  const buffer = syntheticWdb()
  const full = wdbSections(buffer)
  const partial = wdbSections(buffer.slice(0, full.head), buffer.byteLength)
  assert.deepEqual(partial, full)
})
