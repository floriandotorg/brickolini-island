import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export interface Transform {
  x?: number
  y?: number
  z?: number
  rx?: number
  ry?: number
  rz?: number
  s?: number
  sx?: number
  sy?: number
  sz?: number
}

const matrix = new THREE.Matrix4()
const euler = new THREE.Euler()
const quaternion = new THREE.Quaternion()
const position = new THREE.Vector3()
const scale = new THREE.Vector3()

type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute

const plainArray = (attribute: Attribute | undefined, itemSize: number): Float32Array | null => (attribute instanceof THREE.BufferAttribute && attribute.array instanceof Float32Array && attribute.itemSize === itemSize && !attribute.normalized ? attribute.array : null)

const normalMatrix = new THREE.Matrix3()

export const transform = <T extends THREE.BufferGeometry>(geometry: T, t: Transform): T => {
  euler.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0, 'YXZ')
  quaternion.setFromEuler(euler)
  position.set(t.x ?? 0, t.y ?? 0, t.z ?? 0)
  scale.set(t.sx ?? t.s ?? 1, t.sy ?? t.s ?? 1, t.sz ?? t.s ?? 1)
  matrix.compose(position, quaternion, scale)
  const positions = plainArray(geometry.getAttribute('position'), 3)
  const normal = geometry.getAttribute('normal')
  const normals = plainArray(normal, 3)
  if (positions == null || (normal != null && normals == null) || geometry.getAttribute('tangent') != null) {
    geometry.applyMatrix4(matrix)
    return geometry
  }
  const m = matrix.elements
  for (let n = 0; n < positions.length; n += 3) {
    const x = positions[n]
    const y = positions[n + 1]
    const z = positions[n + 2]
    positions[n] = m[0] * x + m[4] * y + m[8] * z + m[12]
    positions[n + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]
    positions[n + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]
  }
  geometry.getAttribute('position').needsUpdate = true
  if (normals != null) {
    const e = normalMatrix.getNormalMatrix(matrix).elements
    for (let n = 0; n < normals.length; n += 3) {
      const x = normals[n]
      const y = normals[n + 1]
      const z = normals[n + 2]
      const nx = e[0] * x + e[3] * y + e[6] * z
      const ny = e[1] * x + e[4] * y + e[7] * z
      const nz = e[2] * x + e[5] * y + e[8] * z
      const inverse = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1)
      normals[n] = nx * inverse
      normals[n + 1] = ny * inverse
      normals[n + 2] = nz * inverse
    }
    normal.needsUpdate = true
  }
  if (geometry.boundingBox != null) {
    geometry.computeBoundingBox()
  }
  if (geometry.boundingSphere != null) {
    geometry.computeBoundingSphere()
  }
  return geometry
}

const unitNormals = (normals: Float32Array, from: number, to: number): void => {
  for (let n = from; n < to; n += 3) {
    const x = normals[n]
    const y = normals[n + 1]
    const z = normals[n + 2]
    const inverse = 1 / (Math.sqrt(x * x + y * y + z * z) || 1)
    normals[n] = x * inverse
    normals[n + 1] = y * inverse
    normals[n + 2] = z * inverse
  }
}

const faceNormals = (positions: Float32Array, normals: Float32Array, from: number, to: number): void => {
  for (let n = from; n < to; n += 9) {
    const cbx = positions[n + 6] - positions[n + 3]
    const cby = positions[n + 7] - positions[n + 4]
    const cbz = positions[n + 8] - positions[n + 5]
    const abx = positions[n] - positions[n + 3]
    const aby = positions[n + 1] - positions[n + 4]
    const abz = positions[n + 2] - positions[n + 5]
    const x = cby * abz - cbz * aby
    const y = cbz * abx - cbx * abz
    const z = cbx * aby - cby * abx
    for (let corner = n; corner < n + 9; corner += 3) {
      normals[corner] = x
      normals[corner + 1] = y
      normals[corner + 2] = z
    }
  }
  unitNormals(normals, from, to)
}

export const smoothNormals = <T extends THREE.BufferGeometry>(geometry: T): T => {
  const positions = plainArray(geometry.getAttribute('position'), 3)
  const index = geometry.index
  if (positions == null) {
    geometry.computeVertexNormals()
    return geometry
  }
  const existing = plainArray(geometry.getAttribute('normal'), 3)
  const normals = existing ?? new Float32Array(positions.length)
  if (existing == null) {
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  }
  if (index == null) {
    faceNormals(positions, normals, 0, positions.length)
  } else {
    normals.fill(0)
    const indices = index.array
    for (let n = 0; n < indices.length; n += 3) {
      const a = indices[n] * 3
      const b = indices[n + 1] * 3
      const c = indices[n + 2] * 3
      const cbx = positions[c] - positions[b]
      const cby = positions[c + 1] - positions[b + 1]
      const cbz = positions[c + 2] - positions[b + 2]
      const abx = positions[a] - positions[b]
      const aby = positions[a + 1] - positions[b + 1]
      const abz = positions[a + 2] - positions[b + 2]
      const x = cby * abz - cbz * aby
      const y = cbz * abx - cbx * abz
      const z = cbx * aby - cby * abx
      normals[a] += x
      normals[a + 1] += y
      normals[a + 2] += z
      normals[b] += x
      normals[b + 1] += y
      normals[b + 2] += z
      normals[c] += x
      normals[c + 1] += y
      normals[c + 2] += z
    }
    unitNormals(normals, 0, normals.length)
  }
  geometry.getAttribute('normal').needsUpdate = true
  return geometry
}

const copyAttribute = (attribute: Attribute, itemSize: number, target: Float32Array, offset: number): void => {
  const source = plainArray(attribute, itemSize)
  if (source != null) {
    target.set(source.subarray(0, attribute.count * itemSize), offset)
    return
  }
  for (let n = 0; n < attribute.count; ++n) {
    for (let component = 0; component < itemSize; ++component) {
      target[offset + n * itemSize + component] = attribute.getComponent(n, component)
    }
  }
}

const gather = (attribute: Attribute, index: THREE.BufferAttribute | null, itemSize: number, target: Float32Array, offset: number): void => {
  if (index == null) {
    copyAttribute(attribute, itemSize, target, offset)
    return
  }
  for (let n = 0; n < index.count; ++n) {
    const vertex = index.getX(n)
    for (let component = 0; component < itemSize; ++component) {
      target[offset + n * itemSize + component] = attribute.getComponent(vertex, component)
    }
  }
}

const MAX_SHORT_INDEX = 65535

export const merge = (geometries: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const shaded = (geometry: THREE.BufferGeometry): boolean => geometry.getAttribute('normal') != null
  const shared = (geometry: THREE.BufferGeometry): THREE.BufferAttribute | null => (shaded(geometry) ? geometry.index : null)
  const vertices = (geometry: THREE.BufferGeometry): number => (shaded(geometry) ? geometry.getAttribute('position').count : (geometry.index?.count ?? geometry.getAttribute('position').count))
  const corners = (geometry: THREE.BufferGeometry): number => shared(geometry)?.count ?? vertices(geometry)
  const total = geometries.reduce((sum, geometry) => sum + vertices(geometry), 0)
  const indexed = geometries.some(geometry => shared(geometry) != null)
  const positions = new Float32Array(total * 3)
  const normals = new Float32Array(total * 3)
  const uvs = new Float32Array(total * 2)
  const cornerCount = geometries.reduce((sum, geometry) => sum + corners(geometry), 0)
  const indices = !indexed ? null : total > MAX_SHORT_INDEX ? new Uint32Array(cornerCount) : new Uint16Array(cornerCount)
  let offset = 0
  let corner = 0
  for (const geometry of geometries) {
    const count = vertices(geometry)
    const position = geometry.getAttribute('position')
    const normal = geometry.getAttribute('normal')
    const uv = geometry.getAttribute('uv')
    const flattened = normal == null ? geometry.index : null
    gather(position, flattened, 3, positions, offset * 3)
    if (normal == null) {
      faceNormals(positions, normals, offset * 3, (offset + count) * 3)
    } else {
      copyAttribute(normal, 3, normals, offset * 3)
    }
    if (uv != null) {
      gather(uv, flattened, 2, uvs, offset * 2)
    }
    if (indices != null) {
      const index = shared(geometry)
      const source = index?.array
      for (let n = 0; n < corners(geometry); ++n) {
        indices[corner + n] = offset + (source == null ? n : source[n])
      }
      corner += corners(geometry)
    }
    offset += count
  }
  const merged = new THREE.BufferGeometry()
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  if (indices != null) {
    merged.setIndex(new THREE.BufferAttribute(indices, 1))
  }
  return merged
}

const prototypes = new Map<string, THREE.BufferGeometry>()

export const reusedGeometry = (key: string, build: () => THREE.BufferGeometry): THREE.BufferGeometry => {
  let prototype = prototypes.get(key)
  if (prototype == null) {
    prototype = build()
    prototypes.set(key, prototype)
  }
  return new THREE.BufferGeometry().copy(prototype)
}

export const roundedBox = (width: number, height: number, depth: number, radius: number, segments = 3): THREE.BufferGeometry => {
  const safe = Math.max(1e-4, Math.min(radius, width / 2 - 1e-5, height / 2 - 1e-5, depth / 2 - 1e-5))
  return reusedGeometry(`rounded-box:${width}:${height}:${depth}:${segments}:${safe}`, () => new RoundedBoxGeometry(width, height, depth, segments, safe))
}

export const box = (width: number, height: number, depth: number): THREE.BufferGeometry => new THREE.BoxGeometry(width, height, depth)

export const lathe = (points: readonly (readonly [number, number])[], segments = 40, start = 0, length = Math.PI * 2): THREE.BufferGeometry => {
  const geometry = new THREE.LatheGeometry(
    points.map(([x, y]) => new THREE.Vector2(Math.max(0, x), y)),
    segments,
    start,
    length,
  )
  return smoothNormals(geometry)
}

const arc = (cx: number, cy: number, radius: number, from: number, to: number, steps: number): [number, number][] => {
  const points: [number, number][] = []
  for (let n = 0; n <= steps; ++n) {
    const angle = from + ((to - from) * n) / steps
    points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius])
  }
  return points
}

export const wallArc = (radius: number, bottom: number, top: number, from: number, to: number): THREE.BufferGeometry =>
  lathe(
    [
      [radius, bottom],
      [radius, top],
    ],
    Math.max(8, Math.ceil(((to - from) / Math.PI) * 48)),
    from,
    to - from,
  )

export const cylinderProfile = (radius: number, height: number, bevel: number, steps = 3): [number, number][] => {
  const b = Math.min(bevel, radius * 0.5, height * 0.5)
  return [[0, 0], ...arc(radius - b, b, b, -Math.PI / 2, 0, steps), ...arc(radius - b, height - b, b, 0, Math.PI / 2, steps), [0, height]]
}

export const cylinder = (radius: number, height: number, bevel = radius * 0.06, segments = 40): THREE.BufferGeometry => lathe(cylinderProfile(radius, height, bevel), segments)

export const tube = (outer: number, inner: number, height: number, bevel = (outer - inner) * 0.2, segments = 40): THREE.BufferGeometry => {
  const b = Math.min(bevel, (outer - inner) * 0.45, height * 0.45)
  return lathe([[inner + b, 0], ...arc(outer - b, b, b, -Math.PI / 2, 0, 3), ...arc(outer - b, height - b, b, 0, Math.PI / 2, 3), ...arc(inner + b, height - b, b, Math.PI / 2, Math.PI, 3), ...arc(inner + b, b, b, Math.PI, Math.PI * 1.5, 3)], segments)
}

export const cone = (bottom: number, top: number, height: number, bevel = 0.01, segments = 40): THREE.BufferGeometry => {
  const b = Math.min(bevel, height * 0.3)
  return lathe(
    [
      [0, 0],
      [bottom - b, 0],
      [bottom, b],
      [top, height - b],
      [top - b, height],
      [0, height],
    ],
    segments,
  )
}

export const roundedRect = (width: number, height: number, radius: number, cx = 0, cy = 0): THREE.Shape => {
  const r = Math.min(radius, width / 2, height / 2)
  const x = cx - width / 2
  const y = cy - height / 2
  const shape = new THREE.Shape()
  shape.moveTo(x + r, y)
  shape.lineTo(x + width - r, y)
  shape.quadraticCurveTo(x + width, y, x + width, y + r)
  shape.lineTo(x + width, y + height - r)
  shape.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
  shape.lineTo(x + r, y + height)
  shape.quadraticCurveTo(x, y + height, x, y + height - r)
  shape.lineTo(x, y + r)
  shape.quadraticCurveTo(x, y, x + r, y)
  return shape
}

export const polygon = (points: readonly (readonly [number, number])[]): THREE.Shape => new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))

export const extrude = (shape: THREE.Shape | THREE.Shape[], depth: number, bevel = 0, curveSegments = 24): THREE.BufferGeometry => {
  const b = Math.min(bevel, depth * 0.45)
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(1e-4, depth - b * 2),
    bevelEnabled: b > 0,
    bevelThickness: b,
    bevelSize: b,
    bevelOffset: -b,
    bevelSegments: 3,
    curveSegments,
  })
  geometry.translate(0, 0, b)
  return geometry
}

export const sweep = (points: readonly THREE.Vector3[], radius: number, segments = 64, radial = 16, closed = false): THREE.BufferGeometry => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...points], closed, 'catmullrom', 0.5), segments, radius, radial, closed)

export const sphere = (radius: number, widthSegments = 32, heightSegments = 16): THREE.BufferGeometry => new THREE.SphereGeometry(radius, widthSegments, heightSegments)

export const plane = (width: number, height: number): THREE.BufferGeometry => new THREE.PlaneGeometry(width, height)

export const ring = (outer: number, inner: number, height: number, start = 0, length = Math.PI * 2, segments = 64): THREE.BufferGeometry => {
  const shape = new THREE.Shape()
  shape.absarc(0, 0, outer, start, start + length, false)
  shape.absarc(0, 0, inner, start + length, start, true)
  const geometry = extrude(shape, height, Math.min(height, outer - inner) * 0.15, segments)
  geometry.rotateX(-Math.PI / 2)
  return geometry
}

export const planarUv = (geometry: THREE.BufferGeometry, axisU: 'x' | 'y' | 'z', axisV: 'x' | 'y' | 'z', scaleU = 1, scaleV = 1, offsetU = 0, offsetV = 0): THREE.BufferGeometry => {
  const positions = geometry.getAttribute('position')
  const uv = new Float32Array(positions.count * 2)
  const value = (n: number, axis: 'x' | 'y' | 'z'): number => (axis === 'x' ? positions.getX(n) : axis === 'y' ? positions.getY(n) : positions.getZ(n))
  for (let n = 0; n < positions.count; ++n) {
    uv[n * 2] = value(n, axisU) * scaleU + offsetU
    uv[n * 2 + 1] = value(n, axisV) * scaleV + offsetV
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return geometry
}

export const chamferedProfile = (width: number, height: number, chamfer = Math.min(width, height) * 0.28): [number, number][] => {
  const x = width / 2
  const y = height / 2
  return [
    [x - chamfer, -y],
    [x, -y + chamfer],
    [x, y - chamfer],
    [x - chamfer, y],
    [-x + chamfer, y],
    [-x, y - chamfer],
    [-x, -y + chamfer],
    [-x + chamfer, -y],
  ]
}

export const profileSweep = (path: readonly THREE.Vector2[], profile: readonly (readonly [number, number])[], y = 0): THREE.BufferGeometry => {
  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []
  const frames = path.map((point, n) => {
    const previous = path[Math.max(0, n - 1)]
    const next = path[Math.min(path.length - 1, n + 1)]
    const tangent = new THREE.Vector2(next.x - previous.x, next.y - previous.y).normalize()
    return { point, normal: new THREE.Vector2(tangent.y, -tangent.x), tangent }
  })
  const place = (n: number, [offset, height]: readonly [number, number]): [number, number, number] => [frames[n].point.x + frames[n].normal.x * offset, y + height, frames[n].point.y + frames[n].normal.y * offset]
  for (let edge = 0; edge < profile.length; ++edge) {
    const from = profile[edge]
    const to = profile[(edge + 1) % profile.length]
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1
    const across = (to[1] - from[1]) / length
    const up = -(to[0] - from[0]) / length
    const base = positions.length / 3
    for (let n = 0; n < frames.length; ++n) {
      positions.push(...place(n, from), ...place(n, to))
      for (let m = 0; m < 2; ++m) {
        normals.push(frames[n].normal.x * across, up, frames[n].normal.y * across)
      }
      if (n > 0) {
        const a = base + (n - 1) * 2
        indices.push(a, a + 1, a + 3, a, a + 3, a + 2)
      }
    }
  }
  for (const [n, sign] of [
    [0, -1],
    [frames.length - 1, 1],
  ]) {
    const base = positions.length / 3
    for (const corner of profile) {
      positions.push(...place(n, corner))
      normals.push(frames[n].tangent.x * sign, 0, frames[n].tangent.y * sign)
    }
    for (let m = 1; m < profile.length - 1; ++m) {
      indices.push(base, sign > 0 ? base + m : base + m + 1, sign > 0 ? base + m + 1 : base + m)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setIndex(indices)
  return geometry
}
