import assert from 'node:assert/strict'
import { test } from 'node:test'
import { distanceTransform, measureMarkings, repaintMarkings, warpSeam } from '../src/lib/world/road-paint.ts'

const GREY = [128, 128, 128]
const WHITE = [250, 250, 250]
const GREEN = [0, 120, 45]

const image = (size: number, rows: (y: number) => number[]) => {
  const pixels = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; ++y) {
    for (let x = 0; x < size; ++x) {
      pixels.set([...rows(y), 255], (y * size + x) * 4)
    }
  }
  return pixels
}

const column = (pixels: Uint8ClampedArray, size: number, x: number): string => {
  let result = ''
  for (let y = 0; y < size; ++y) {
    const index = (y * size + x) * 4
    const [red, green, blue] = [pixels[index], pixels[index + 1], pixels[index + 2]]
    result += red > 190 && green > 190 && blue > 190 ? 'W' : green > red + 40 && green > blue + 20 ? 'G' : '.'
  }
  return result
}

test('distance transform reports euclidean distance and the nearest set pixel', () => {
  const mask = new Uint8Array(5 * 4)
  mask[1 * 5 + 1] = 1
  mask[3 * 5 + 4] = 1
  const { distance, nearest } = distanceTransform(mask, 5, 4)
  assert.equal(distance[1 * 5 + 1], 0)
  assert.ok(Math.abs(distance[0] - Math.SQRT2) < 1e-6)
  assert.equal(nearest[0], 1 * 5 + 1)
  assert.equal(distance[3 * 5 + 3], 1)
  assert.equal(nearest[2 * 5 + 4], 3 * 5 + 4)
})

test('marking measurement finds edge line width, green width and the gap between them', () => {
  const pixels = image(64, y => (y >= 10 && y < 15 ? WHITE : y >= 19 && y < 22 ? GREEN : GREY))
  const measured = measureMarkings(pixels, 64, 64, 10, 10)
  assert.ok(measured != null)
  assert.ok(Math.abs(measured.whiteWidth - 0.5) < 0.11)
  assert.ok(Math.abs(measured.greenWidth - 0.3) < 0.11)
  assert.ok(Math.abs(measured.gap - 0.4) < 0.11)
})

test('green lines hugging thin white lines are widened and moved to the reference spacing', () => {
  const size = 64
  const pixels = image(size, y => (y >= 10 && y < 13 ? WHITE : y >= 13 && y < 15 ? GREEN : GREY))
  const changed = repaintMarkings(pixels, size, size, { pxPerWorld: 10, whiteWidth: 0.5, greenWidth: 0.3, gap: 0.4, green: GREEN })
  assert.ok(changed)
  for (const x of [5, 32, 60]) {
    const result = column(pixels, size, x)
    assert.equal(result.slice(0, 9), '.........')
    assert.equal(result.slice(9, 14), 'WWWWW')
    assert.equal(result.slice(14, 18), '....')
    assert.equal(result.slice(18, 21), 'GGG')
    assert.equal(result.slice(22), '.'.repeat(size - 22))
  }
})

test('textures that already keep a gap between white and green are left alone', () => {
  const size = 64
  const pixels = image(size, y => (y >= 10 && y < 15 ? WHITE : y >= 19 && y < 22 ? GREEN : GREY))
  const before = pixels.slice()
  assert.equal(repaintMarkings(pixels, size, size, { pxPerWorld: 10, whiteWidth: 0.5, greenWidth: 0.3, gap: 0.4, green: GREEN }), false)
  assert.deepEqual(pixels, before)
})

test('green ends stay where the original green ended along the white line', () => {
  const size = 64
  const pixels = image(size, y => (y >= 10 && y < 13 ? WHITE : GREY))
  for (let y = 13; y < 15; ++y) {
    for (let x = 0; x < 32; ++x) {
      pixels.set([...GREEN, 255], (y * size + x) * 4)
    }
  }
  assert.ok(repaintMarkings(pixels, size, size, { pxPerWorld: 10, whiteWidth: 0.5, greenWidth: 0.3, gap: 0.4, green: GREEN }))
  assert.equal(column(pixels, size, 20).slice(18, 21), 'GGG')
  assert.equal(column(pixels, size, 40).slice(14, 30), '.'.repeat(16))
})

test('diagonal lines leaving the texture keep their green right up to the border', () => {
  const size = 64
  const pixels = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; ++y) {
    for (let x = 0; x < size; ++x) {
      const across = (y - x - 30) / Math.SQRT2
      pixels.set([...(across >= 0 && across < 2.2 ? WHITE : across >= -1.6 && across < 0 ? GREEN : GREY), 255], (y * size + x) * 4)
    }
  }
  assert.ok(repaintMarkings(pixels, size, size, { pxPerWorld: 10, whiteWidth: 0.5, greenWidth: 0.3, gap: 0.4, green: GREEN }))
  const lastGreen = (x: number) => column(pixels, size, x).lastIndexOf('G')
  assert.ok(lastGreen(0) > 0)
  assert.ok(Math.abs(lastGreen(20) - lastGreen(0) - 20) <= 1)
})

test('lines cut at the edge of the used texture area keep full width and green up to the cut', () => {
  const size = 64
  const pixels = image(size, () => GREY)
  for (let y = 0; y < size; ++y) {
    for (let x = 0; x < 40; ++x) {
      if (y >= 10 && y < 13) {
        pixels.set([...WHITE, 255], (y * size + x) * 4)
      } else if (y >= 13 && y < 15) {
        pixels.set([...GREEN, 255], (y * size + x) * 4)
      }
    }
  }
  const footprint = new Uint8Array(size * size).map((_, index) => (index % size < 40 ? 1 : 0))
  assert.ok(repaintMarkings(pixels, size, size, { pxPerWorld: 10, whiteWidth: 0.9, greenWidth: 0.3, gap: 0.4, green: GREEN }, footprint))
  for (const x of [30, 37, 39, 44]) {
    assert.equal(column(pixels, size, x).slice(6, 24), '.WWWWWWWWW....GGG.')
  }
})

const row = (pixels: Uint8ClampedArray, size: number, y: number): string => {
  let result = ''
  for (let x = 0; x < size; ++x) {
    const index = (y * size + x) * 4
    result += pixels[index] > 190 && pixels[index + 1] > 190 ? 'W' : pixels[index + 1] > pixels[index] + 40 ? 'G' : '.'
  }
  return result
}

test('seam warp moves lines onto the reference at the seam and fades back into the tile', () => {
  const size = 64
  const pixels = image(size, () => GREY)
  for (let y = 0; y < size; ++y) {
    for (let x = 0; x < size; ++x) {
      if (x >= 20 && x < 24) {
        pixels.set([...WHITE, 255], (y * size + x) * 4)
      } else if (x >= 40 && x < 44) {
        pixels.set([...GREEN, 255], (y * size + x) * 4)
      }
    }
  }
  const warped = warpSeam(pixels, size, size, {
    from: [0, 0],
    to: [size, 0],
    inward: [0, 1],
    band: 20,
    maxShift: 12,
    reference: [
      { kind: 'white', start: 30, end: 34 },
      { kind: 'green', start: 46, end: 50 },
    ],
  })
  assert.ok(warped)
  assert.equal(row(pixels, size, 0).indexOf('W'), 30)
  assert.equal(row(pixels, size, 0).lastIndexOf('W'), 33)
  assert.equal(row(pixels, size, 0).indexOf('G'), 46)
  assert.equal(row(pixels, size, 30).indexOf('W'), 20)
  assert.equal(row(pixels, size, 30).indexOf('G'), 40)
  const middle = row(pixels, size, 10).indexOf('W')
  assert.ok(middle > 22 && middle < 30)
})

test('seam warp refuses seams whose lines do not correspond to the reference', () => {
  const size = 64
  const pixels = image(size, () => GREY)
  for (let y = 0; y < size; ++y) {
    for (let x = 20; x < 24; ++x) {
      pixels.set([...WHITE, 255], (y * size + x) * 4)
    }
  }
  const before = pixels.slice()
  const seam = { from: [0, 0] as const, to: [size, 0] as const, inward: [0, 1] as const, band: 20, maxShift: 12 }
  assert.equal(warpSeam(pixels, size, size, { ...seam, reference: [{ kind: 'white', start: 50, end: 54 }] }), false)
  assert.equal(
    warpSeam(pixels, size, size, {
      ...seam,
      reference: [
        { kind: 'white', start: 22, end: 26 },
        { kind: 'green', start: 40, end: 44 },
      ],
    }),
    false,
  )
  assert.deepEqual(pixels, before)
})

test('crosswalk stripes and other short blocks keep their shape while lines are widened', () => {
  const size = 64
  const pixels = image(size, y => (y >= 10 && y < 13 ? WHITE : y >= 13 && y < 15 ? GREEN : GREY))
  for (let y = 30; y < 54; ++y) {
    for (let x = 20; x < 26; ++x) {
      pixels.set([...WHITE, 255], (y * size + x) * 4)
    }
  }
  assert.ok(repaintMarkings(pixels, size, size, { pxPerWorld: 10, whiteWidth: 0.5, greenWidth: 0.3, gap: 0.4, green: GREEN }))
  assert.equal(column(pixels, size, 40).slice(9, 14), 'WWWWW')
  assert.equal(row(pixels, size, 40).slice(18, 28), '..WWWWWW..')
  assert.equal(column(pixels, size, 22).slice(28, 56), `..${'W'.repeat(24)}..`)
  assert.deepEqual([...pixels.slice((40 * size + 19) * 4, (40 * size + 19) * 4 + 3)], GREY)
})

test('widened lines end flush where the line ends instead of growing ears', () => {
  const size = 64
  const pixels = image(size, () => GREY)
  for (let y = 0; y < size; ++y) {
    for (let x = 0; x < size; ++x) {
      if (y >= 10 && y < 13 && x < 40) {
        pixels.set([...WHITE, 255], (y * size + x) * 4)
      } else if (y >= 13 && y < 15) {
        pixels.set([...GREEN, 255], (y * size + x) * 4)
      }
    }
  }
  for (let y = 30; y < 33; ++y) {
    for (let x = 0; x < size; ++x) {
      pixels.set([...WHITE, 255], (y * size + x) * 4)
    }
  }
  assert.ok(repaintMarkings(pixels, size, size, { pxPerWorld: 10, whiteWidth: 0.9, greenWidth: 0.3, gap: 0.4, green: GREEN }))
  assert.equal(column(pixels, size, 38).slice(7, 16), 'W'.repeat(9))
  for (const x of [41, 42, 43]) {
    assert.equal(column(pixels, size, x).slice(5, 10), '.....')
  }
})
