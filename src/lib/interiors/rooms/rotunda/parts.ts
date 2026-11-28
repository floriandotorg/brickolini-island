import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { arrowSign, canvasTexture, circle, drawInfoGlyph } from '../../kit/decals.ts'
import { cone, cylinder, lathe, merge, roundedBox, transform } from '../../kit/geometry.ts'
import { decal, emissive, paint, plastic, printed, translucent } from '../../kit/materials.ts'

export const RED = '#c4141c'
export const BLUE = '#0a3fcf'
export const YELLOW = '#f2c21a'

export const smoothPath = (points: readonly (readonly [number, number])[], segments = 64): THREE.Vector2[] => {
  if (points.length < 3) {
    return points.map(([x, z]) => new THREE.Vector2(x, z))
  }
  const curve = new THREE.SplineCurve(points.map(([x, z]) => new THREE.Vector2(x, z)))
  return curve.getSpacedPoints(segments)
}

const pathLength = (path: readonly THREE.Vector2[]): number => {
  let length = 0
  for (let n = 1; n < path.length; ++n) {
    length += path[n].distanceTo(path[n - 1])
  }
  return length
}

const pointAt = (path: readonly THREE.Vector2[], distance: number): { point: THREE.Vector2; angle: number } => {
  let remaining = distance
  for (let n = 1; n < path.length; ++n) {
    const segment = path[n].distanceTo(path[n - 1])
    if (remaining <= segment || n === path.length - 1) {
      const t = segment > 0 ? Math.min(1, remaining / segment) : 0
      const point = path[n - 1].clone().lerp(path[n], t)
      return { point, angle: Math.atan2(path[n].x - path[n - 1].x, path[n].y - path[n - 1].y) }
    }
    remaining -= segment
  }
  return { point: path[0].clone(), angle: 0 }
}

const SEGMENT_TEMPLATE_LENGTH = 1

const stretchedAlongZ = (template: THREE.BufferGeometry, length: number): THREE.BufferGeometry => {
  const geometry = new THREE.BufferGeometry().copy(template)
  const positions = geometry.getAttribute('position')
  const shift = (length - SEGMENT_TEMPLATE_LENGTH) / 2
  for (let n = 0; n < positions.count; ++n) {
    const z = positions.getZ(n)
    if (Math.abs(z) > 1e-9) {
      positions.setZ(n, z + Math.sign(z) * shift)
    }
  }
  return geometry
}

export const railSegments = (path: readonly THREE.Vector2[], y: number, width: number, height: number, overhang: number): THREE.BufferGeometry[] => {
  const parts: THREE.BufferGeometry[] = []
  const radius = Math.min(width, height) * 0.25
  const template = roundedBox(width, height, SEGMENT_TEMPLATE_LENGTH, radius, 2)
  for (let n = 1; n < path.length; ++n) {
    const from = path[n - 1]
    const to = path[n]
    const length = from.distanceTo(to)
    if (length < 1e-4) {
      continue
    }
    const extra = n === 1 || n === path.length - 1 ? overhang : width * 0.12
    const angle = Math.atan2(to.x - from.x, to.y - from.y)
    const middle = from.clone().add(to).multiplyScalar(0.5)
    const segment = length + extra > radius * 2.2 ? stretchedAlongZ(template, length + extra) : roundedBox(width, height, length + extra, radius, 2)
    parts.push(transform(segment, { x: middle.x, y, z: middle.y, ry: angle }))
  }
  template.dispose()
  return parts
}

export interface RailingOptions {
  height?: number
  spacing?: number
  postEvery?: number
  topWidth?: number
}

interface RailingStyle {
  height: number
  spacing: number
  postEvery: number
  topWidth: number
}

const styleOf = (options: RailingOptions): RailingStyle => ({ height: options.height ?? 0.72, spacing: options.spacing ?? 0.3, postEvery: options.postEvery ?? 4, topWidth: options.topWidth ?? 0.13 })

const blendStyles = (from: RailingStyle, to: RailingStyle, weight: number): RailingStyle => ({
  height: THREE.MathUtils.lerp(from.height, to.height, weight),
  spacing: THREE.MathUtils.lerp(from.spacing, to.spacing, weight),
  postEvery: weight < 0.5 ? from.postEvery : to.postEvery,
  topWidth: THREE.MathUtils.lerp(from.topWidth, to.topWidth, weight),
})

const taperedRail = (path: readonly THREE.Vector2[], length: number, styleAt: (fraction: number) => RailingStyle, shape: (style: RailingStyle) => { y: number; width: number; height: number }): THREE.BufferGeometry[] => {
  const parts: THREE.BufferGeometry[] = []
  let travelled = 0
  for (let n = 1; n < path.length; ++n) {
    const from = path[n - 1]
    const to = path[n]
    const segment = from.distanceTo(to)
    if (segment < 1e-4) {
      continue
    }
    const style = styleAt((travelled + segment / 2) / length)
    travelled += segment
    const { y, width, height } = shape(style)
    const extra = n === 1 || n === path.length - 1 ? style.topWidth : width * 0.12
    const middle = from.clone().add(to).multiplyScalar(0.5)
    parts.push(transform(roundedBox(width, height, segment + extra, Math.min(width, height) * 0.25, 2), { x: middle.x, y, z: middle.y, ry: Math.atan2(to.x - from.x, to.y - from.y) }))
  }
  return parts
}

const barDistances = (length: number, styleAt: (fraction: number) => RailingStyle): number[] => {
  const distances = [0]
  while (distances[distances.length - 1] < length) {
    const last = distances[distances.length - 1]
    distances.push(last + styleAt(Math.min(1, last / length)).spacing)
  }
  const overshoot = distances[distances.length - 1] - length
  const previousGap = distances[distances.length - 1] - distances[distances.length - 2]
  if (distances.length > 2 && overshoot > previousGap / 2) {
    distances.pop()
  }
  const total = distances[distances.length - 1]
  return distances.map(distance => (distance / total) * length)
}

export const railing = (path: readonly THREE.Vector2[], floor: number, options: RailingOptions = {}, endOptions: RailingOptions = options, blend: (fraction: number) => number = fraction => fraction): THREE.Group => {
  const from = styleOf(options)
  const to = styleOf(endOptions)
  const uniform = options === endOptions
  const styleAt = (fraction: number): RailingStyle => (uniform ? from : blendStyles(from, to, THREE.MathUtils.clamp(blend(fraction), 0, 1)))
  const result = group('railing')
  const parts: THREE.BufferGeometry[] = []
  const length = pathLength(path)
  if (uniform) {
    const topHeight = from.height * 0.1
    parts.push(...railSegments(path, floor + from.height - topHeight / 2, from.topWidth, topHeight, from.topWidth))
    parts.push(...railSegments(path, floor + from.height * 0.08, from.topWidth * 0.9, from.height * 0.16, from.topWidth))
  } else {
    parts.push(...taperedRail(path, length, styleAt, style => ({ y: floor + style.height * 0.95, width: style.topWidth, height: style.height * 0.1 })))
    parts.push(...taperedRail(path, length, styleAt, style => ({ y: floor + style.height * 0.08, width: style.topWidth * 0.9, height: style.height * 0.16 })))
  }
  const uniformCount = Math.max(1, Math.round(length / from.spacing))
  const distances = uniform ? Array.from({ length: uniformCount + 1 }, (_, n) => (n / uniformCount) * length) : barDistances(length, styleAt)
  const studs: THREE.BufferGeometry[] = []
  for (let n = 0; n < distances.length; ++n) {
    const { point, angle } = pointAt(path, distances[n])
    const { height, topWidth, postEvery } = styleAt(distances[n] / length)
    const post = n % postEvery === 0 || n === distances.length - 1
    const radius = post ? topWidth * 0.42 : topWidth * 0.26
    parts.push(transform(cylinder(radius, height * 0.9, radius * 0.2, 16), { x: point.x, y: floor, z: point.y }))
    if (post) {
      studs.push(transform(cylinder(topWidth * 0.36, topWidth * 0.35, topWidth * 0.06, 20), { x: point.x, y: floor + height, z: point.y }))
      parts.push(transform(roundedBox(topWidth * 1.5, height * 0.05, topWidth * 1.5, 0.01, 2), { x: point.x, y: floor + height * 0.025, z: point.y, ry: angle }))
    }
  }
  const red = plastic(RED, { roughness: 0.3 })
  result.add(mesh(merge(parts), red, {}, 'railing bars'))
  result.add(mesh(merge(studs), red, {}, 'railing studs'))
  return result
}

const signTexture = (direction: 'left' | 'right'): THREE.Texture => arrowSign(direction, 512, { arrow: '#c8141c', background: '#f7f7f4', ring: '#b8bcbf' })

export interface SignPostOptions {
  radius?: number
  pole?: number
  poleRadius?: number
  stand?: number
}

export const signPost = (direction: 'left' | 'right', options: SignPostOptions = {}): { root: THREE.Group; sign: THREE.Group } => {
  const radius = options.radius ?? 0.18
  const pole = options.pole ?? 0.62
  const stand = options.stand ?? 0
  const poleRadius = options.poleRadius ?? 0.055
  const root = group(`${direction} sign post`)
  const red = plastic(RED)
  let base = 0
  if (stand > 0) {
    root.add(mesh(roundedBox(0.42, 0.07, 0.42, 0.015), red, { y: 0.035 }))
    root.add(mesh(cylinder(0.07, stand, 0.01, 20), red, { y: 0.07 }))
    root.add(mesh(roundedBox(0.5, 0.06, 0.24, 0.015), red, { y: stand + 0.04 }))
    base = stand + 0.07
  }
  const yellow = plastic(YELLOW, { roughness: 0.32 })
  root.add(mesh(cylinder(0.16, 0.2, 0.02, 40), yellow, { y: base }))
  root.add(mesh(cylinder(0.11, 0.05, 0.01, 32), yellow, { y: base + 0.2 }))
  const white = plastic('#eef0f0', { roughness: 0.25 })
  root.add(mesh(cone(poleRadius, poleRadius * 0.7, pole, 0.005, 24), white, { y: base + 0.22 }))
  const sign = group('sign', { y: base + 0.22 + pole + radius * 0.85 })
  sign.add(mesh(transform(cylinder(radius, 0.045, 0.012, 48), { rx: Math.PI / 2, z: 0.0225 }), white))
  const face = printed(signTexture(direction), { roughness: 0.3 })
  sign.add(mesh(transform(new THREE.CircleGeometry(radius * 0.985, 48), {}), face, { z: -0.0235, ry: Math.PI }))
  sign.add(mesh(new THREE.CircleGeometry(radius * 0.985, 48), printed(signTexture(direction === 'left' ? 'right' : 'left'), { roughness: 0.3 }), { z: 0.0235 }))
  root.add(sign)
  return { root, sign }
}

export const emblemTexture = (): THREE.Texture =>
  canvasTexture(1024, 1024, (context, width) => {
    const r = width / 2
    circle(context, r, r, r * 0.995, '#f4f4f2')
    circle(context, r, r, r * 0.9, '#7c7c7c')
    circle(context, r, r, r * 0.77, '#f4f4f2')
    drawInfoGlyph(context, r, r, r * 1.62, '#cc1016')
  })

export const floorEmblem = (radius: number, rotation = 0): THREE.Mesh => {
  const material = decal(emblemTexture(), { roughness: 0.32, clearcoat: 0.4 })
  return mesh(transform(new THREE.CircleGeometry(radius, 96), { rx: -Math.PI / 2 }), material, { y: 0.004, ry: rotation }, 'floor emblem')
}

export const domeLamp = (shade: string, radius: number): THREE.Group => {
  const result = group('dome lamp')
  result.add(mesh(lathe([...Array.from({ length: 9 }, (_, n): [number, number] => [Math.cos((n / 8) * (Math.PI / 2)) * radius, -Math.sin((n / 8) * (Math.PI / 2)) * radius * 0.55])], 40), translucent(shade, 0.85, 1.4)))
  result.add(mesh(cylinder(radius * 1.06, 0.04, 0.01, 40), plastic('#1a1d24'), { y: -0.01 }))
  return result
}

export const shadeLamp = (shade: string, top: number, bottom: number, height: number): THREE.Group => {
  const result = group('shade lamp')
  const sides = 8
  const shell = lathe(
    [
      [top * 0.97, height],
      [top, height],
      [bottom, 0],
      [bottom * 0.94, 0.01],
      [top * 0.93, height - 0.01],
    ],
    sides,
  )
  result.add(mesh(shell, translucent(shade, 0.72, 0.9)))
  result.add(mesh(transform(new THREE.TorusGeometry(top, 0.025, 6, sides), { rx: Math.PI / 2, ry: Math.PI / sides }), plastic('#8a1418', { roughness: 0.35 }), { y: height }))
  result.add(mesh(cylinder(bottom * 0.55, height * 1.05, 0.02, 24), translucent('#b9cdf2', 0.8, 0.7), { y: -height * 0.12 }))
  result.add(mesh(cylinder(bottom * 0.3, height * 0.8, 0.01, 16), emissive('#f6f9ff', 1.6), { y: 0 }))
  return result
}

export const wallPaint = (color: string, roughness = 0.75): THREE.MeshStandardMaterial => paint(color, roughness)

export const arcPoints = (centerX: number, centerZ: number, radius: number, from: number, to: number, steps: number): [number, number][] => {
  const points: [number, number][] = []
  for (let n = 0; n <= steps; ++n) {
    const angle = from + ((to - from) * n) / steps
    points.push([centerX + Math.cos(angle) * radius, centerZ + Math.sin(angle) * radius])
  }
  return points
}

export const wallStrip = (points: readonly (readonly [number, number])[], bottom: number | ((x: number, z: number) => number), top: number | ((x: number, z: number) => number), material: THREE.Material): THREE.Mesh => {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  let distance = 0
  for (let n = 0; n < points.length; ++n) {
    const previous = points[Math.max(0, n - 1)]
    const next = points[Math.min(points.length - 1, n + 1)]
    const tangentX = next[0] - previous[0]
    const tangentZ = next[1] - previous[1]
    const length = Math.hypot(tangentX, tangentZ) || 1
    if (n > 0) {
      distance += Math.hypot(points[n][0] - points[n - 1][0], points[n][1] - points[n - 1][1])
    }
    const height = typeof top === 'number' ? top : top(points[n][0], points[n][1])
    const base = typeof bottom === 'number' ? bottom : bottom(points[n][0], points[n][1])
    for (const y of [base, height]) {
      positions.push(points[n][0], y, points[n][1])
      normals.push(-tangentZ / length, 0, tangentX / length)
      uvs.push(distance, y - base)
    }
    if (n > 0) {
      const a = (n - 1) * 2
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  const result = mesh(geometry, material, {}, 'wall strip')
  result.castShadow = false
  return result
}

export const holePath = (path: THREE.Path, divisions = 24): THREE.Path => {
  const points = path.getPoints(divisions)
  const unique = points.filter((point, index) => index === 0 || point.distanceTo(points[index - 1]) > 1e-6)
  if (unique.length > 2 && unique[0].distanceTo(unique[unique.length - 1]) < 1e-6) {
    unique.pop()
  }
  return new THREE.Path(unique)
}
