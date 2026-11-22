import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { isRubberMaterial, replaceWheel, splitRubber } from '../src/lib/assets/tire-geometry.ts'
import type { WDB } from '../src/lib/assets/wdb.ts'

type Triangle = readonly [WDB.Vertex, WDB.Vertex, WDB.Vertex]

const createMesh = (materialName: string, triangles: readonly Triangle[]): WDB.Mesh => ({
  vertices: triangles.flatMap(triangle => triangle.map((vertex): WDB.Vertex => [...vertex])),
  normals: triangles.flatMap(() => [0, 1, 2].map((): WDB.Vertex => [0, 1, 0])),
  uvs: [],
  indices: triangles.flatMap((_, n) => [n * 3, n * 3 + 1, n * 3 + 2]),
  color: { red: 0x21, green: 0x21, blue: 0x21, alpha: 1 },
  useColorAlias: false,
  textureName: '',
  materialName,
  shading: 1,
})

const ring = (radius: number, angle: number, axial: number, axis: 'x' | 'y', center: WDB.Vertex): WDB.Vertex => {
  const [x, y, z] = center
  return axis === 'x' ? [x + axial, y + radius * Math.cos(angle), z + radius * Math.sin(angle)] : [x + radius * Math.cos(angle), y + axial, z + radius * Math.sin(angle)]
}

const cylinder = (center: WDB.Vertex, radius: number, width: number, innerRadius: number, axis: 'x' | 'y' = 'x', segments = 8): Triangle[] => {
  const triangles: Triangle[] = []
  for (let n = 0; n < segments; ++n) {
    const a = (n / segments) * Math.PI * 2
    const b = ((n + 1) / segments) * Math.PI * 2
    const half = width / 2
    triangles.push([ring(radius, a, -half, axis, center), ring(radius, b, -half, axis, center), ring(radius, b, half, axis, center)])
    triangles.push([ring(radius, a, -half, axis, center), ring(radius, b, half, axis, center), ring(radius, a, half, axis, center)])
    for (const side of [-half, half]) {
      triangles.push([ring(innerRadius, a, side, axis, center), ring(radius, a, side, axis, center), ring(radius, b, side, axis, center)])
      triangles.push([ring(innerRadius, a, side, axis, center), ring(radius, b, side, axis, center), ring(innerRadius, b, side, axis, center)])
    }
  }
  return triangles
}

const box = (min: WDB.Vertex, max: WDB.Vertex): Triangle[] => [
  [min, [max[0], min[1], min[2]], [max[0], max[1], max[2]]],
  [min, [max[0], max[1], max[2]], [min[0], max[1], max[2]]],
]

const triangleCount = (mesh: WDB.Mesh | undefined): number => (mesh == null ? 0 : mesh.indices.length / 3)

test('black tires touching the ground become rubber while black bodywork stays plastic', () => {
  const tires = [...cylinder([-0.5, 0.3, 0], 0.3, 0.2, 0.15), ...cylinder([0.5, 0.3, 0], 0.3, 0.2, 0.15)]
  const bodywork = box([-0.4, 1, -0.5], [0.4, 1.4, 0.5])
  const white = createMesh('lego white', box([-0.6, 0.6, -1], [0.6, 0.9, 1]))
  const result = splitRubber([createMesh('lego black flat', [...tires, ...bodywork]), white], 0)
  const rubber = result.find(mesh => isRubberMaterial(mesh.materialName))
  const plastic = result.find(mesh => mesh.materialName === 'lego black flat')
  assert.equal(triangleCount(rubber), tires.length)
  assert.equal(triangleCount(plastic), bodywork.length)
  assert.equal(rubber?.vertices.length, tires.length * 3)
  assert.ok(rubber?.indices.every(index => index < (rubber?.vertices.length ?? 0)))
  assert.ok(result.includes(white))
})

test('thin disks, upright cylinders and raised rings are not tires', () => {
  const sign = cylinder([0, 0.125, 0], 0.125, 0.01, 0)
  const upright = cylinder([2, 0.2, 0], 0.3, 0.4, 0.1, 'y')
  const steeringWheel = cylinder([4, 1.5, 0], 0.2, 0.05, 0.15)
  const meshes = [createMesh('lego black', [...sign, ...upright, ...steeringWheel])]
  assert.deepEqual(splitRubber(meshes, 0), meshes)
})

test('slick wheels are swapped for the detailed part while nearby bodywork is kept', () => {
  const slick = [createMesh('lego black', [...cylinder([-0.6, 0, 0], 0.3, 0.2, 0.15), ...cylinder([0.6, 0, 0], 0.3, 0.2, 0.15)]), createMesh('indir-f-whl', cylinder([0, 0, 0], 0.15, 1.4, 0))]
  const detailed = [createMesh('lego black', [...cylinder([-0.6, 0, 0], 0.3, 0.2, 0.15, 'x', 24), ...cylinder([0.6, 0, 0], 0.3, 0.2, 0.15, 'x', 24)]), createMesh('indir-f-whl', cylinder([0, 0, 0], 0.15, 1.4, 0, 'x', 24))]
  const matrix = new THREE.Matrix4().compose(new THREE.Vector3(0, 0.3, 1), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI), new THREE.Vector3(1, 1, 1))
  const toModel = (mesh: WDB.Mesh): WDB.Mesh => ({ ...mesh, vertices: mesh.vertices.map(vertex => new THREE.Vector3(...vertex).applyMatrix4(matrix).toArray()) })
  const bodyBlack = createMesh('lego black', box([-0.05, 0.55, 0.95], [0.05, 0.58, 1.05]))
  const body = createMesh('lego red', box([-0.7, 0.4, 0.8], [0.7, 0.8, 1.2]))
  const island = [toModel(slick[0]), body, toModel(slick[1])]
  const merged = { ...island[0], vertices: [...island[0].vertices, ...bodyBlack.vertices], normals: [...island[0].normals, ...bodyBlack.normals], indices: [...island[0].indices, ...bodyBlack.indices.map(index => index + island[0].vertices.length)] }
  const result = replaceWheel([merged, body, island[2]], { lods: [slick, detailed], matrix, isHub: name => name === 'indir-f-whl' })
  assert.ok(result != null)
  const black = result.filter(mesh => mesh.materialName === 'lego black')
  assert.deepEqual(black.map(triangleCount), [bodyBlack.indices.length / 3, triangleCount(detailed[0])])
  assert.ok(result.includes(body))
  const hubs = result.filter(mesh => mesh.materialName === 'indir-f-whl')
  assert.deepEqual(hubs.map(triangleCount), [triangleCount(detailed[1])])
  const expected = new THREE.Vector3(...detailed[0].vertices[0]).applyMatrix4(matrix)
  assert.ok(new THREE.Vector3(...black[1].vertices[0]).distanceTo(expected) < 1e-6)
})

test('wheels are left alone when the model has nothing at the wheel position', () => {
  const detailed = [createMesh('lego black', cylinder([0.6, 0, 0], 0.3, 0.2, 0.15))]
  const body = createMesh('lego red', box([-0.7, 0.4, 0.8], [0.7, 0.8, 1.2]))
  assert.equal(replaceWheel([body], { lods: [detailed], matrix: new THREE.Matrix4().makeTranslation(5, 0, 0), isHub: () => false }), null)
})
