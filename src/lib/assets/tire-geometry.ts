import * as THREE from 'three'
import type { WDB } from './wdb'

type Tire = { readonly triangles: ReadonlyMap<number, ReadonlySet<number>>; readonly center: THREE.Vector3; readonly axis: 0 | 2; readonly radius: number; readonly halfWidth: number }

export type DetailedWheel = { readonly lods: readonly (readonly WDB.Mesh[])[]; readonly matrix: THREE.Matrix4; readonly isHub: (materialName: string) => boolean }

const RUBBER_SUFFIX = ' rubber'
const RUBBER_COLOR: WDB.Color = { red: 0x26, green: 0x26, blue: 0x26, alpha: 1 }
const MATCH_DISTANCE = 0.002
const MATCH_CELL = 0.01

export const isRubberMaterial = (materialName: string): boolean => materialName.toLowerCase().endsWith(RUBBER_SUFFIX)

const isBlackPlastic = (mesh: WDB.Mesh): boolean => mesh.textureName === '' && mesh.materialName.toLowerCase().startsWith('lego black') && !isRubberMaterial(mesh.materialName)

const positionKey = (vertex: WDB.Vertex): string => vertex.map(value => Math.round(value * 10000)).join(',')

const findTires = (meshes: readonly WDB.Mesh[], groundY: number): Tire[] => {
  const triangles: { mesh: number; triangle: number; vertices: WDB.Vertex[] }[] = []
  meshes.forEach((mesh, meshIndex) => {
    if (!isBlackPlastic(mesh)) {
      return
    }
    for (let n = 0; n < mesh.indices.length; n += 3) {
      triangles.push({ mesh: meshIndex, triangle: n / 3, vertices: [mesh.vertices[mesh.indices[n]], mesh.vertices[mesh.indices[n + 1]], mesh.vertices[mesh.indices[n + 2]]] })
    }
  })
  const parents = triangles.map((_, n) => n)
  const root = (index: number): number => {
    let current = index
    while (parents[current] !== current) {
      parents[current] = parents[parents[current]]
      current = parents[current]
    }
    return current
  }
  const owners = new Map<string, number>()
  triangles.forEach(({ vertices }, n) => {
    for (const vertex of vertices) {
      const key = positionKey(vertex)
      const owner = owners.get(key)
      if (owner == null) {
        owners.set(key, n)
      } else {
        parents[root(n)] = root(owner)
      }
    }
  })
  const components = new Map<number, typeof triangles>()
  triangles.forEach((triangle, n) => {
    const component = components.get(root(n)) ?? []
    component.push(triangle)
    components.set(root(n), component)
  })
  const tires: Tire[] = []
  for (const component of components.values()) {
    const bounds = new THREE.Box3()
    for (const { vertices } of component) {
      for (const vertex of vertices) {
        bounds.expandByPoint(new THREE.Vector3(...vertex))
      }
    }
    const size = bounds.getSize(new THREE.Vector3())
    const center = bounds.getCenter(new THREE.Vector3())
    const axis = size.x <= size.z ? 0 : 2
    const across = size.getComponent(2 - axis)
    const diameter = Math.max(size.y, across)
    const width = size.getComponent(axis)
    if (diameter <= 0 || Math.abs(size.y - across) > diameter * 0.08 || width >= diameter || bounds.min.y - groundY > diameter * 0.1) {
      continue
    }
    const innerRadius = Math.min(...component.flatMap(({ vertices }) => vertices.map(vertex => Math.hypot(vertex[1] - center.y, vertex[2 - axis] - center.getComponent(2 - axis)))))
    if (width < diameter * 0.2 && innerRadius < diameter * 0.25) {
      continue
    }
    const tireTriangles = new Map<number, Set<number>>()
    for (const { mesh, triangle } of component) {
      const set = tireTriangles.get(mesh) ?? new Set<number>()
      set.add(triangle)
      tireTriangles.set(mesh, set)
    }
    tires.push({ triangles: tireTriangles, center, axis, radius: diameter / 2, halfWidth: width / 2 })
  }
  return tires
}

const selectTriangles = (mesh: WDB.Mesh, keep: (triangle: number) => boolean, overrides: Partial<WDB.Mesh> = {}): WDB.Mesh | null => {
  const remap = new Map<number, number>()
  const indices: number[] = []
  for (let n = 0; n < mesh.indices.length; n += 3) {
    if (!keep(n / 3)) {
      continue
    }
    for (let corner = 0; corner < 3; ++corner) {
      const source = mesh.indices[n + corner]
      const target = remap.get(source) ?? remap.size
      remap.set(source, target)
      indices.push(target)
    }
  }
  if (indices.length === 0) {
    return null
  }
  const sources = [...remap.keys()]
  return {
    ...mesh,
    vertices: sources.map(source => mesh.vertices[source]),
    normals: sources.map(source => mesh.normals[source]),
    uvs: mesh.uvs.length > 0 ? sources.map(source => mesh.uvs[source]) : [],
    indices,
    ...overrides,
  }
}

export const splitRubber = (meshes: readonly WDB.Mesh[], groundY: number): WDB.Mesh[] => {
  const tireTriangles = new Map<number, Set<number>>()
  for (const tire of findTires(meshes, groundY)) {
    for (const [mesh, triangles] of tire.triangles) {
      tireTriangles.set(mesh, new Set([...(tireTriangles.get(mesh) ?? []), ...triangles]))
    }
  }
  if (tireTriangles.size === 0) {
    return [...meshes]
  }
  return meshes.flatMap((mesh, n) => {
    const tire = tireTriangles.get(n)
    if (tire == null) {
      return [mesh]
    }
    const plastic = selectTriangles(mesh, triangle => !tire.has(triangle))
    const rubber = selectTriangles(mesh, triangle => tire.has(triangle), { materialName: `${mesh.materialName}${RUBBER_SUFFIX}`, color: RUBBER_COLOR })
    return [plastic, rubber].filter(part => part != null)
  })
}

const transformMesh = (mesh: WDB.Mesh, matrix: THREE.Matrix4): WDB.Mesh => {
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix)
  return {
    ...mesh,
    vertices: mesh.vertices.map(vertex => new THREE.Vector3(...vertex).applyMatrix4(matrix).toArray()),
    normals: mesh.normals.map(normal => new THREE.Vector3(...normal).applyMatrix3(normalMatrix).normalize().toArray()),
  }
}

const createPointMatcher = (points: readonly THREE.Vector3[]): ((point: THREE.Vector3) => boolean) => {
  const cells = new Map<string, THREE.Vector3[]>()
  const cellKey = (x: number, y: number, z: number): string => `${x},${y},${z}`
  for (const point of points) {
    const key = cellKey(Math.floor(point.x / MATCH_CELL), Math.floor(point.y / MATCH_CELL), Math.floor(point.z / MATCH_CELL))
    const cell = cells.get(key)
    if (cell == null) {
      cells.set(key, [point])
    } else {
      cell.push(point)
    }
  }
  return point => {
    const [x, y, z] = [point.x, point.y, point.z].map(value => Math.floor(value / MATCH_CELL))
    for (let dx = -1; dx <= 1; ++dx) {
      for (let dy = -1; dy <= 1; ++dy) {
        for (let dz = -1; dz <= 1; ++dz) {
          if (cells.get(cellKey(x + dx, y + dy, z + dz))?.some(candidate => candidate.distanceToSquared(point) < MATCH_DISTANCE * MATCH_DISTANCE)) {
            return true
          }
        }
      }
    }
    return false
  }
}

const insideTire = (tire: Tire, point: THREE.Vector3): boolean => {
  const across = 2 - tire.axis
  return Math.abs(point.getComponent(tire.axis) - tire.center.getComponent(tire.axis)) <= tire.halfWidth + 0.02 && Math.hypot(point.y - tire.center.y, point.getComponent(across) - tire.center.getComponent(across)) <= tire.radius * 1.12 + 0.01
}

export const replaceWheel = (meshes: readonly WDB.Mesh[], { lods, matrix, isHub }: DetailedWheel): WDB.Mesh[] | null => {
  const detailed = lods.at(-1)
  if (detailed == null) {
    return null
  }
  const bounds = new THREE.Box3()
  for (const mesh of detailed) {
    for (const vertex of mesh.vertices) {
      bounds.expandByPoint(new THREE.Vector3(...vertex))
    }
  }
  bounds.expandByScalar(0.01)
  const tires = findTires(detailed, bounds.min.y + 0.01)
  const matchesPart = createPointMatcher(lods.flatMap(meshes => meshes.flatMap(mesh => mesh.vertices.map(vertex => new THREE.Vector3(...vertex).applyMatrix4(matrix)))))
  const toPart = matrix.clone().invert()
  let removed = 0
  const remaining = meshes.flatMap(mesh => {
    const black = isBlackPlastic(mesh)
    const hub = isHub(mesh.materialName)
    const replaced = new Set<number>()
    for (let n = 0; n < mesh.indices.length; n += 3) {
      const points = [0, 1, 2].map(corner => new THREE.Vector3(...mesh.vertices[mesh.indices[n + corner]]))
      const local = points.map(point => point.clone().applyMatrix4(toPart))
      if (!local.every(point => bounds.containsPoint(point))) {
        continue
      }
      if (hub || points.every(matchesPart) || (black && tires.some(tire => local.every(point => insideTire(tire, point))))) {
        replaced.add(n / 3)
      }
    }
    removed += replaced.size
    if (replaced.size === 0) {
      return [mesh]
    }
    const kept = selectTriangles(mesh, triangle => !replaced.has(triangle))
    return kept == null ? [] : [kept]
  })
  if (removed === 0) {
    return null
  }
  return [...remaining, ...detailed.map(mesh => transformMesh(mesh, matrix))]
}
