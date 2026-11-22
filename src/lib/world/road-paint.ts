export type MarkingSpec = { pxPerWorld: number; whiteWidth: number; greenWidth: number; gap: number; green: readonly number[] }
export type MarkingMeasurement = { whiteWidth: number; greenWidth: number; gap: number; green: number[] }

const FAR = 1e20
const MISPLACED_RATIO = 0.75
const MIN_FRAGMENT = 2
const BOUNDARY_BAND = 24
const MIN_BOUNDARY_ANGLE = 0.2
const MAX_RUN_FRACTION = 0.15
const MAX_GAP_WORLD = 1.5
const WHITE_COLOR = [255, 255, 255]
const MIN_SEAM_LINES = 2
const MATCH_REWARD = 1e6
const SEAM_BAND_PER_SHIFT = 2.5
const MAX_UNMATCHED = 1
const MAX_SEAM_RATIO = 2.4
const SEAM_TRACK_SLACK = 2
const MIN_LINE_ELONGATION = 10
const END_TOLERANCE = 1.2
const END_PROBE = 4
const END_RADIUS = 2
const TANGENT_RADIUS = 10

type PixelClass = 0 | 1 | 2
const GREY: PixelClass = 0
const WHITE: PixelClass = 1
const GREEN: PixelClass = 2

const classify = (pixels: Uint8ClampedArray, count: number): Uint8Array => {
  const classes = new Uint8Array(count)
  for (let n = 0; n < count; ++n) {
    const red = pixels[n * 4]
    const green = pixels[n * 4 + 1]
    const blue = pixels[n * 4 + 2]
    classes[n] = red > 190 && green > 190 && blue > 190 ? WHITE : green > red + 40 && green > blue + 20 ? GREEN : GREY
  }
  return classes
}

const maskOf = (classes: Uint8Array, kind: PixelClass): Uint8Array => classes.map(value => (value === kind ? 1 : 0))

const transform1d = (source: Float64Array, length: number, target: Float64Array, argument: Int32Array, hull: Int32Array, bounds: Float64Array): void => {
  let k = 0
  hull[0] = 0
  bounds[0] = -FAR
  bounds[1] = FAR
  for (let q = 1; q < length; ++q) {
    let intersection = (source[q] + q * q - (source[hull[k]] + hull[k] * hull[k])) / (2 * q - 2 * hull[k])
    while (intersection <= bounds[k]) {
      --k
      intersection = (source[q] + q * q - (source[hull[k]] + hull[k] * hull[k])) / (2 * q - 2 * hull[k])
    }
    ++k
    hull[k] = q
    bounds[k] = intersection
    bounds[k + 1] = FAR
  }
  k = 0
  for (let q = 0; q < length; ++q) {
    while (bounds[k + 1] < q) {
      ++k
    }
    target[q] = (q - hull[k]) ** 2 + source[hull[k]]
    argument[q] = hull[k]
  }
}

export const distanceTransform = (mask: Uint8Array, width: number, height: number): { distance: Float32Array; nearest: Int32Array } => {
  const size = Math.max(width, height)
  const source = new Float64Array(size)
  const target = new Float64Array(size)
  const argument = new Int32Array(size)
  const hull = new Int32Array(size)
  const bounds = new Float64Array(size + 1)
  const columnDistance = new Float64Array(width * height)
  const columnRow = new Int32Array(width * height)
  for (let x = 0; x < width; ++x) {
    for (let y = 0; y < height; ++y) {
      source[y] = mask[y * width + x] !== 0 ? 0 : FAR
    }
    transform1d(source, height, target, argument, hull, bounds)
    for (let y = 0; y < height; ++y) {
      columnDistance[y * width + x] = target[y]
      columnRow[y * width + x] = argument[y]
    }
  }
  const distance = new Float32Array(width * height)
  const nearest = new Int32Array(width * height)
  for (let y = 0; y < height; ++y) {
    for (let x = 0; x < width; ++x) {
      source[x] = columnDistance[y * width + x]
    }
    transform1d(source, width, target, argument, hull, bounds)
    for (let x = 0; x < width; ++x) {
      distance[y * width + x] = Math.sqrt(target[x])
      nearest[y * width + x] = columnRow[y * width + argument[x]] * width + argument[x]
    }
  }
  return { distance, nearest }
}

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

export const measureMarkings = (pixels: Uint8ClampedArray, width: number, height: number, pxPerWorldU: number, pxPerWorldV: number): MarkingMeasurement | null => {
  const classes = classify(pixels, width * height)
  const whiteWidths: number[] = []
  const greenWidths: number[] = []
  const gaps: number[] = []
  const scan = (length: number, at: (index: number) => number, scale: number) => {
    const runs: { kind: PixelClass; start: number; end: number }[] = []
    let start = 0
    for (let n = 1; n <= length; ++n) {
      if (n === length || classes[at(n)] !== classes[at(start)]) {
        if (classes[at(start)] !== GREY && n - start < length * MAX_RUN_FRACTION && start > 0 && n < length) {
          runs.push({ kind: classes[at(start)] === WHITE ? WHITE : GREEN, start, end: n })
        }
        start = n
      }
    }
    for (let n = 0; n + 1 < runs.length; ++n) {
      const [first, second] = [runs[n], runs[n + 1]]
      const gap = (second.start - first.end) / scale
      if (first.kind !== second.kind && gap < MAX_GAP_WORLD) {
        const [white, green] = first.kind === WHITE ? [first, second] : [second, first]
        whiteWidths.push((white.end - white.start) / scale)
        greenWidths.push((green.end - green.start) / scale)
        gaps.push(gap)
      }
    }
  }
  for (let x = 0; x < width; x += 4) {
    scan(height, y => y * width + x, pxPerWorldV)
  }
  for (let y = 0; y < height; y += 4) {
    scan(width, x => y * width + x, pxPerWorldU)
  }
  if (gaps.length === 0) {
    return null
  }
  const green = averageColor(
    pixels,
    indicesWhere(width * height, n => classes[n] === GREEN),
  )
  return { whiteWidth: median(whiteWidths), greenWidth: median(greenWidths), gap: median(gaps), green: green.map(Math.round) }
}

const components = (mask: ArrayLike<number>, width: number, height: number): number[][] => {
  const visited = new Uint8Array(mask.length)
  const result: number[][] = []
  for (let start = 0; start < mask.length; ++start) {
    if (mask[start] === 0 || visited[start] !== 0) {
      continue
    }
    const component = [start]
    visited[start] = 1
    for (let cursor = 0; cursor < component.length; ++cursor) {
      const index = component[cursor]
      const x = index % width
      const y = Math.floor(index / width)
      for (const [neighbourX, neighbourY] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ]) {
        const neighbour = neighbourY * width + neighbourX
        if (neighbourX >= 0 && neighbourY >= 0 && neighbourX < width && neighbourY < height && mask[neighbour] !== 0 && visited[neighbour] === 0) {
          visited[neighbour] = 1
          component.push(neighbour)
        }
      }
    }
    result.push(component)
  }
  return result
}

const principalDirection = (indices: readonly number[], width: number): [number, number] => {
  let meanX = 0
  let meanY = 0
  for (const index of indices) {
    meanX += index % width
    meanY += Math.floor(index / width)
  }
  meanX /= indices.length
  meanY /= indices.length
  let xx = 0
  let yy = 0
  let xy = 0
  for (const index of indices) {
    xx += ((index % width) - meanX) ** 2
    yy += (Math.floor(index / width) - meanY) ** 2
    xy += ((index % width) - meanX) * (Math.floor(index / width) - meanY)
  }
  const angle = Math.atan2(2 * xy, xx - yy) / 2
  return [Math.cos(angle), Math.sin(angle)]
}

const elongation = (indices: readonly number[], width: number): number => {
  const [directionX, directionY] = principalDirection(indices, width)
  let low = Number.POSITIVE_INFINITY
  let high = Number.NEGATIVE_INFINITY
  for (const index of indices) {
    const along = (index % width) * directionX + Math.floor(index / width) * directionY
    low = Math.min(low, along)
    high = Math.max(high, along)
  }
  const length = high - low + 1
  return (length * length) / indices.length
}

const smoothCoverage = (coverage: Float32Array, width: number, height: number): Float32Array => {
  const horizontal = new Float32Array(coverage.length)
  const result = new Float32Array(coverage.length)
  for (let y = 0; y < height; ++y) {
    for (let x = 0; x < width; ++x) {
      const index = y * width + x
      horizontal[index] = (coverage[index] * 2 + (x > 0 ? coverage[index - 1] : coverage[index]) + (x < width - 1 ? coverage[index + 1] : coverage[index])) / 4
    }
  }
  for (let y = 0; y < height; ++y) {
    for (let x = 0; x < width; ++x) {
      const index = y * width + x
      result[index] = (horizontal[index] * 2 + (y > 0 ? horizontal[index - width] : horizontal[index]) + (y < height - 1 ? horizontal[index + width] : horizontal[index])) / 4
    }
  }
  return result
}

const blend = (pixels: Uint8ClampedArray, index: number, color: readonly number[], amount: number): void => {
  for (let channel = 0; channel < 3; ++channel) {
    pixels[index * 4 + channel] = Math.round(pixels[index * 4 + channel] + (color[channel] - pixels[index * 4 + channel]) * amount)
  }
}

const averageColor = (pixels: Uint8ClampedArray, indices: Iterable<number>): number[] => {
  const sum = [0, 0, 0]
  let count = 0
  for (const index of indices) {
    for (let channel = 0; channel < 3; ++channel) {
      sum[channel] += pixels[index * 4 + channel]
    }
    ++count
  }
  return sum.map(value => value / Math.max(count, 1))
}

const indicesWhere = function* (count: number, predicate: (index: number) => boolean): Generator<number> {
  for (let n = 0; n < count; ++n) {
    if (predicate(n)) {
      yield n
    }
  }
}

type Padded = { pixels: Uint8ClampedArray; width: number; height: number }

const extendAcrossBoundary = (pixels: Uint8ClampedArray, width: number, height: number, footprint: Uint8Array, pad: number, green: readonly number[]): Padded => {
  const paddedWidth = width + pad * 2
  const paddedHeight = height + pad * 2
  const paddedCount = paddedWidth * paddedHeight
  const sourceClasses = classify(pixels, width * height)
  const grey = averageColor(
    pixels,
    indicesWhere(width * height, n => sourceClasses[n] === GREY),
  )
  const padded = new Uint8ClampedArray(paddedCount * 4)
  const inside = new Uint8Array(paddedCount)
  for (let n = 0; n < paddedCount; ++n) {
    padded.set([...grey, 255], n * 4)
  }
  for (let y = 0; y < height; ++y) {
    for (let x = 0; x < width; ++x) {
      if (footprint[y * width + x] !== 0) {
        const target = (y + pad) * paddedWidth + x + pad
        padded.set(pixels.subarray((y * width + x) * 4, (y * width + x) * 4 + 4), target * 4)
        inside[target] = 1
      }
    }
  }
  const classes = classify(padded, paddedCount)
  const toOutside = distanceTransform(
    inside.map(value => 1 - value),
    paddedWidth,
    paddedHeight,
  )
  for (const kind of [WHITE, GREEN]) {
    const band = new Uint8Array(paddedCount)
    for (let n = 0; n < paddedCount; ++n) {
      band[n] = inside[n] !== 0 && classes[n] === kind && toOutside.distance[n] < BOUNDARY_BAND ? 1 : 0
    }
    const touchingMask = new Uint8Array(paddedCount)
    for (let n = 0; n < paddedCount; ++n) {
      touchingMask[n] = band[n] !== 0 && toOutside.distance[n] <= 1.5 ? 1 : 0
    }
    const bandComponents = components(band, paddedWidth, paddedHeight)
    const componentOf = new Int32Array(paddedCount).fill(-1)
    bandComponents.forEach((component, componentIndex) => {
      for (const index of component) {
        componentOf[index] = componentIndex
      }
    })
    for (const touching of components(touchingMask, paddedWidth, paddedHeight)) {
      let outwardX = 0
      let outwardY = 0
      let centerX = 0
      let centerY = 0
      for (const index of touching) {
        const outside = toOutside.nearest[index]
        outwardX += (outside % paddedWidth) - (index % paddedWidth)
        outwardY += Math.floor(outside / paddedWidth) - Math.floor(index / paddedWidth)
        centerX += index % paddedWidth
        centerY += Math.floor(index / paddedWidth)
      }
      centerX /= touching.length
      centerY /= touching.length
      const outwardLength = Math.hypot(outwardX, outwardY)
      if (outwardLength === 0) {
        continue
      }
      const nearby = bandComponents[componentOf[touching[0]]].filter(index => Math.hypot((index % paddedWidth) - centerX, Math.floor(index / paddedWidth) - centerY) <= BOUNDARY_BAND)
      let [directionX, directionY] = principalDirection(nearby, paddedWidth)
      const facing = (directionX * outwardX + directionY * outwardY) / outwardLength
      if (Math.abs(facing) < MIN_BOUNDARY_ANGLE) {
        continue
      }
      if (facing < 0) {
        directionX = -directionX
        directionY = -directionY
      }
      const color = kind === WHITE ? WHITE_COLOR : green
      const steps = pad / Math.abs(facing) + 2
      for (const index of touching) {
        for (let step = 0.5; step <= steps; step += 0.5) {
          const x = Math.round((index % paddedWidth) + directionX * step)
          const y = Math.round(Math.floor(index / paddedWidth) + directionY * step)
          if (x < 0 || y < 0 || x >= paddedWidth || y >= paddedHeight) {
            break
          }
          if (inside[y * paddedWidth + x] === 0) {
            padded.set([...color, 255], (y * paddedWidth + x) * 4)
          }
        }
      }
    }
  }
  return { pixels: padded, width: paddedWidth, height: paddedHeight }
}

const repaintPadded = (pixels: Uint8ClampedArray, width: number, height: number, spec: MarkingSpec): boolean => {
  const count = width * height
  const classes = classify(pixels, count)
  const whiteMask = maskOf(classes, WHITE)
  const greenMask = maskOf(classes, GREEN)
  const toWhite = distanceTransform(whiteMask, width, height)
  const toGreen = distanceTransform(greenMask, width, height)
  const greenDistances: number[] = []
  for (let n = 0; n < count; ++n) {
    if (greenMask[n] !== 0) {
      greenDistances.push(toWhite.distance[n])
    }
  }
  const gap = spec.gap * spec.pxPerWorld
  const greenWidth = spec.greenWidth * spec.pxPerWorld
  const whiteWidth = spec.whiteWidth * spec.pxPerWorld
  if (greenDistances.length === 0) {
    return false
  }
  const isWhite = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < width && y < height && whiteMask[y * width + x] !== 0
  const thicknesses: number[] = []
  for (let n = 0; n < count; ++n) {
    const nearest = toWhite.nearest[n]
    const length = toWhite.distance[n]
    if (greenMask[n] === 0 || length === 0) {
      continue
    }
    const startX = nearest % width
    const startY = Math.floor(nearest / width)
    const stepX = (startX - (n % width)) / length
    const stepY = (startY - Math.floor(n / width)) / length
    let thickness = 0
    while (thickness < whiteWidth * 4 && isWhite(Math.round(startX + stepX * thickness), Math.round(startY + stepY * thickness))) {
      ++thickness
    }
    thicknesses.push(thickness)
  }
  if (thicknesses.length === 0) {
    return false
  }
  const widen = Math.max(0, (whiteWidth - median(thicknesses)) / 2)
  const greyColor = averageColor(
    pixels,
    indicesWhere(count, n => classes[n] === GREY && toWhite.distance[n] > 3 && toGreen.distance[n] > 3),
  )
  const whiteColor = averageColor(
    pixels,
    indicesWhere(count, n => whiteMask[n] !== 0),
  )
  const lineComponent = new Uint8Array(count)
  for (const component of components(whiteMask, width, height)) {
    if (elongation(component, width) >= MIN_LINE_ELONGATION) {
      for (const index of component) {
        lineComponent[index] = 1
      }
    }
  }
  const tangents = new Map<number, [number, number]>()
  const tangentAt = (index: number): [number, number] => {
    const cached = tangents.get(index)
    if (cached != null) {
      return cached
    }
    const centerX = index % width
    const centerY = Math.floor(index / width)
    const nearby: number[] = []
    for (let y = Math.max(0, centerY - TANGENT_RADIUS); y <= Math.min(height - 1, centerY + TANGENT_RADIUS); ++y) {
      for (let x = Math.max(0, centerX - TANGENT_RADIUS); x <= Math.min(width - 1, centerX + TANGENT_RADIUS); ++x) {
        if (lineComponent[y * width + x] !== 0) {
          nearby.push(y * width + x)
        }
      }
    }
    const tangent = principalDirection(nearby, width)
    tangents.set(index, tangent)
    return tangent
  }
  const added = new Float32Array(count)
  for (let n = 0; n < count; ++n) {
    const nearest = toWhite.nearest[n]
    const distance = toWhite.distance[n]
    if (whiteMask[n] !== 0 || lineComponent[nearest] === 0 || distance > widen + 1) {
      continue
    }
    const [tangentX, tangentY] = tangentAt(nearest)
    const ahead = ((n % width) - (nearest % width)) * tangentX + (Math.floor(n / width) - Math.floor(nearest / width)) * tangentY
    if (Math.abs(ahead) > END_TOLERANCE) {
      const probeX = Math.round((nearest % width) + Math.sign(ahead) * tangentX * END_PROBE)
      const probeY = Math.round(Math.floor(nearest / width) + Math.sign(ahead) * tangentY * END_PROBE)
      let continues = false
      for (let y = probeY - END_RADIUS; y <= probeY + END_RADIUS && !continues; ++y) {
        for (let x = probeX - END_RADIUS; x <= probeX + END_RADIUS && !continues; ++x) {
          continues = x >= 0 && y >= 0 && x < width && y < height && (x - probeX) ** 2 + (y - probeY) ** 2 <= END_RADIUS * END_RADIUS && lineComponent[y * width + x] !== 0
        }
      }
      if (!continues) {
        continue
      }
    }
    added[n] = Math.min(1, Math.max(0, widen + 1 - distance))
  }
  const smoothed = smoothCoverage(
    added.map((value, index) => (whiteMask[index] !== 0 ? 1 : value)),
    width,
    height,
  )
  const newWhite = new Uint8Array(count)
  for (let n = 0; n < count; ++n) {
    if (whiteMask[n] === 0 && toGreen.distance[n] <= 1.5) {
      blend(pixels, n, greyColor, 1)
    }
    const x = n % width
    const widened = added[n] > 0 || (x > 0 && added[n - 1] > 0) || (x < width - 1 && added[n + 1] > 0) || (n >= width && added[n - width] > 0) || (n + width < count && added[n + width] > 0)
    const coverage = whiteMask[n] !== 0 ? 1 : widened ? smoothed[n] : 0
    if (coverage > 0) {
      blend(pixels, n, whiteColor, coverage)
    }
    newWhite[n] = coverage >= 0.5 ? 1 : 0
  }
  const toNewWhite = distanceTransform(newWhite, width, height)
  const reach = gap + greenWidth + widen + 2
  const greenCoverage = new Float32Array(count)
  for (let n = 0; n < count; ++n) {
    const distance = toNewWhite.distance[n]
    const edge = distance - 0.5
    const band = Math.min(1, Math.max(0, Math.min(edge - gap + 0.5, gap + greenWidth - edge + 0.5)))
    if (newWhite[n] !== 0 || band === 0) {
      continue
    }
    const nearest = toNewWhite.nearest[n]
    const originX = nearest % width
    const originY = Math.floor(nearest / width)
    const towardX = ((n % width) - originX) / distance
    const towardY = (Math.floor(n / width) - originY) / distance
    for (let step = -Math.ceil(widen) - 1; step <= reach; ++step) {
      const x = Math.round(originX + towardX * step)
      const y = Math.round(originY + towardY * step)
      if (x >= 0 && y >= 0 && x < width && y < height && greenMask[y * width + x] !== 0) {
        greenCoverage[n] = band
        break
      }
    }
  }
  for (const component of components(greenCoverage, width, height)) {
    if (component.length >= greenWidth * greenWidth * MIN_FRAGMENT) {
      for (const index of component) {
        blend(pixels, index, spec.green, greenCoverage[index])
      }
    }
  }
  return true
}

const greenMisplaced = (pixels: Uint8ClampedArray, width: number, height: number, spec: MarkingSpec, footprint: Uint8Array): boolean => {
  const classes = classify(pixels, width * height)
  const toWhite = distanceTransform(maskOf(classes, WHITE), width, height)
  const distances: number[] = []
  for (let n = 0; n < width * height; ++n) {
    if (classes[n] === GREEN && footprint[n] !== 0) {
      distances.push(toWhite.distance[n])
    }
  }
  return distances.length > 0 && median(distances) - 0.5 < (spec.gap + spec.greenWidth / 2) * spec.pxPerWorld * MISPLACED_RATIO
}

export const repaintMarkings = (pixels: Uint8ClampedArray, width: number, height: number, spec: MarkingSpec, footprint: Uint8Array = new Uint8Array(width * height).fill(1)): boolean => {
  if (!greenMisplaced(pixels, width, height, spec, footprint)) {
    return false
  }
  const pad = Math.ceil((spec.gap + spec.greenWidth + spec.whiteWidth) * spec.pxPerWorld) + 4
  const padded = extendAcrossBoundary(pixels, width, height, footprint, pad, spec.green)
  if (!repaintPadded(padded.pixels, padded.width, padded.height, spec)) {
    return false
  }
  for (let y = 0; y < height; ++y) {
    pixels.set(padded.pixels.subarray(((y + pad) * padded.width + pad) * 4, ((y + pad) * padded.width + pad + width) * 4), y * width * 4)
  }
  return true
}

export type SeamLine = { kind: 'white' | 'green'; start: number; end: number }
export type SeamWarp = { from: readonly [number, number]; to: readonly [number, number]; inward: readonly [number, number]; band: number; maxShift: number; reference: readonly SeamLine[] }

type Positioned = { kind: string; start: number; end: number }

const orderedMatches = <T extends Positioned, U extends Positioned>(first: readonly T[], second: readonly U[]): [T, U][] => {
  const score = (a: Positioned, b: Positioned) => MATCH_REWARD - Math.abs((a.start + a.end) / 2 - (b.start + b.end) / 2)
  const table = Array.from({ length: first.length + 1 }, () => new Array<number>(second.length + 1).fill(0))
  for (let row = first.length - 1; row >= 0; --row) {
    for (let column = second.length - 1; column >= 0; --column) {
      const paired = first[row].kind === second[column].kind ? table[row + 1][column + 1] + score(first[row], second[column]) : Number.NEGATIVE_INFINITY
      table[row][column] = Math.max(paired, table[row + 1][column], table[row][column + 1])
    }
  }
  const matches: [T, U][] = []
  let row = 0
  let column = 0
  while (row < first.length && column < second.length) {
    if (first[row].kind === second[column].kind && table[row][column] === table[row + 1][column + 1] + score(first[row], second[column])) {
      matches.push([first[row], second[column]])
      ++row
      ++column
    } else if (table[row + 1][column] >= table[row][column + 1]) {
      ++row
    } else {
      ++column
    }
  }
  return matches
}

const smoothstep = (value: number): number => {
  const clamped = Math.min(1, Math.max(0, value))
  return clamped * clamped * (3 - 2 * clamped)
}

export const warpSeam = (pixels: Uint8ClampedArray, width: number, height: number, seam: SeamWarp): boolean => {
  const source = pixels.slice()
  const length = Math.hypot(seam.to[0] - seam.from[0], seam.to[1] - seam.from[1])
  if (length < 1 || seam.band < 1) {
    return false
  }
  const alongX = (seam.to[0] - seam.from[0]) / length
  const alongY = (seam.to[1] - seam.from[1]) / length
  const point = (along: number, depth: number): [number, number] => [seam.from[0] + alongX * along + seam.inward[0] * depth, seam.from[1] + alongY * along + seam.inward[1] * depth]
  const sample = (x: number, y: number, channel: number): number => {
    const left = Math.min(width - 1, Math.max(0, Math.floor(x - 0.5)))
    const top = Math.min(height - 1, Math.max(0, Math.floor(y - 0.5)))
    const right = Math.min(width - 1, left + 1)
    const bottom = Math.min(height - 1, top + 1)
    const fractionX = Math.min(1, Math.max(0, x - 0.5 - left))
    const fractionY = Math.min(1, Math.max(0, y - 0.5 - top))
    const at = (column: number, row: number) => source[(row * width + column) * 4 + channel]
    return (at(left, top) * (1 - fractionX) + at(right, top) * fractionX) * (1 - fractionY) + (at(left, bottom) * (1 - fractionX) + at(right, bottom) * fractionX) * fractionY
  }
  let margin = seam.band
  const rowLines = (depth: number): SeamLine[] => {
    const lines: SeamLine[] = []
    let current: SeamLine | null = null
    for (let along = -margin; along <= length + margin; along += 0.5) {
      const [x, y] = point(along, depth)
      const column = Math.min(width - 1, Math.max(0, Math.floor(x)))
      const row = Math.min(height - 1, Math.max(0, Math.floor(y)))
      const index = (row * width + column) * 4
      const red = source[index]
      const green = source[index + 1]
      const blue = source[index + 2]
      const kind = red > 190 && green > 190 && blue > 190 ? 'white' : green > red + 40 && green > blue + 20 ? 'green' : null
      if (current != null && current.kind !== kind) {
        current.end = along
        if (current.start > -margin) {
          lines.push(current)
        }
        current = null
      }
      if (current == null && kind != null) {
        current = { kind, start: along, end: along }
      }
    }
    return lines
  }
  const seamRow = rowLines(0.5)
  const matches = orderedMatches(seamRow, seam.reference)
  if (matches.length < MIN_SEAM_LINES || seamRow.length - matches.length > MAX_UNMATCHED || seam.reference.length - matches.length > MAX_UNMATCHED) {
    return false
  }
  const shifts = matches.map(([line, reference]) => ({ start: reference.start - line.start, end: reference.end - line.end }))
  const fits = matches.every(([line, reference], index) => {
    const ratio = (line.end - line.start) / Math.max(reference.end - reference.start, 1e-6)
    return Math.abs(shifts[index].start) <= seam.maxShift && Math.abs(shifts[index].end) <= seam.maxShift && ratio <= MAX_SEAM_RATIO && ratio >= 1 / MAX_SEAM_RATIO
  })
  if (!fits) {
    return false
  }
  const largestShift = Math.max(...shifts.map(shift => Math.max(Math.abs(shift.start), Math.abs(shift.end))))
  const band = Math.max(seam.band, largestShift * SEAM_BAND_PER_SHIFT)
  margin = band
  const depths = Math.ceil(band) + 1
  const trackedRows: SeamLine[][] = []
  let tracked = matches.map(([line]) => ({ ...line }))
  for (let depth = 0; depth < depths; ++depth) {
    const candidates = rowLines(depth + 0.5)
    tracked = tracked.map(line => {
      let best: SeamLine | null = null
      let bestOverlap = 0
      for (const candidate of candidates) {
        const overlap = Math.min(candidate.end, line.end + SEAM_TRACK_SLACK) - Math.max(candidate.start, line.start - SEAM_TRACK_SLACK)
        if (candidate.kind === line.kind && overlap > bestOverlap) {
          best = candidate
          bestOverlap = overlap
        }
      }
      return best ?? line
    })
    trackedRows.push(tracked)
  }
  const fitEdge = (index: number, edge: 'start' | 'end'): ((depth: number) => number) => {
    const values = trackedRows.map((row, depth): [number, number] => [depth, row[index][edge]])
    const meanX = values.reduce((sum, [x]) => sum + x, 0) / values.length
    const meanY = values.reduce((sum, [, y]) => sum + y, 0) / values.length
    const variance = values.reduce((sum, [x]) => sum + (x - meanX) ** 2, 0)
    const slope = variance > 0 ? values.reduce((sum, [x, y]) => sum + (x - meanX) * (y - meanY), 0) / variance : 0
    const offset = values[0][1] - slope * values[0][0]
    return depth => offset + slope * depth
  }
  const edges = matches.map((_, index) => ({ start: fitEdge(index, 'start'), end: fitEdge(index, 'end') }))
  const rows: [number, number][][] = []
  for (let depth = 0; depth < depths; ++depth) {
    const fade = 1 - smoothstep(depth / band)
    const knots: [number, number][] = []
    edges.forEach((edge, index) => {
      knots.push([edge.start(depth) + shifts[index].start * fade, edge.start(depth)], [edge.end(depth) + shifts[index].end * fade, edge.end(depth)])
    })
    if (knots.some((knot, index) => index > 0 && (knot[0] <= knots[index - 1][0] || knot[1] <= knots[index - 1][1]))) {
      return false
    }
    rows.push(knots)
  }
  const corners = [point(-band, 0), point(length + band, 0), point(-band, band), point(length + band, band)]
  const left = Math.max(0, Math.floor(Math.min(...corners.map(corner => corner[0]))))
  const right = Math.min(width - 1, Math.ceil(Math.max(...corners.map(corner => corner[0]))))
  const top = Math.max(0, Math.floor(Math.min(...corners.map(corner => corner[1]))))
  const bottom = Math.min(height - 1, Math.ceil(Math.max(...corners.map(corner => corner[1]))))
  for (let y = top; y <= bottom; ++y) {
    for (let x = left; x <= right; ++x) {
      const relativeX = x + 0.5 - seam.from[0]
      const relativeY = y + 0.5 - seam.from[1]
      const along = relativeX * alongX + relativeY * alongY
      const depth = relativeX * seam.inward[0] + relativeY * seam.inward[1]
      const beyond = Math.max(0, -along, along - length)
      if (beyond >= band || depth < 0 || depth > band) {
        continue
      }
      const alongFade = 1 - smoothstep(beyond / band)
      const knots = rows[Math.min(rows.length - 1, Math.floor(depth))]
      if (knots.length === 0) {
        continue
      }
      let sourceAlong = along + knots[0][1] - knots[0][0]
      if (along >= knots[knots.length - 1][0]) {
        sourceAlong = along + knots[knots.length - 1][1] - knots[knots.length - 1][0]
      } else {
        for (let n = 0; n + 1 < knots.length; ++n) {
          if (along >= knots[n][0] && along < knots[n + 1][0]) {
            const t = (along - knots[n][0]) / (knots[n + 1][0] - knots[n][0])
            sourceAlong = knots[n][1] + (knots[n + 1][1] - knots[n][1]) * t
            break
          }
        }
      }
      const [sourceX, sourceY] = point(along + (sourceAlong - along) * alongFade, depth)
      for (let channel = 0; channel < 3; ++channel) {
        pixels[(y * width + x) * 4 + channel] = Math.round(sample(sourceX, sourceY, channel))
      }
    }
  }
  return true
}
