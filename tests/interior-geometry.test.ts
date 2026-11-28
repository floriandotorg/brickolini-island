import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { lathe, merge, smoothNormals, transform } from '../src/lib/interiors/kit/geometry.ts'

const ATTRIBUTES = ['position', 'normal', 'uv']

const referenceFlat = (geometry: THREE.BufferGeometry): THREE.BufferGeometry => {
  const flat = geometry.index == null ? geometry : geometry.toNonIndexed()
  for (const name of Object.keys(flat.attributes)) {
    if (!ATTRIBUTES.includes(name)) {
      flat.deleteAttribute(name)
    }
  }
  if (flat.getAttribute('normal') == null) {
    flat.computeVertexNormals()
  }
  if (flat.getAttribute('uv') == null) {
    flat.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(flat.getAttribute('position').count * 2), 2))
  }
  return flat
}

const referenceMerge = (geometries: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const merged = geometries.length === 1 ? referenceFlat(geometries[0]) : mergeGeometries(geometries.map(referenceFlat), false)
  if (merged == null) {
    throw new Error('reference merge failed')
  }
  return merged
}

const bare = (): THREE.BufferGeometry => {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0.5], 3))
  geometry.setIndex([0, 1, 2, 2, 1, 3])
  return geometry
}

const withColor = (): THREE.BufferGeometry => {
  const geometry = new THREE.PlaneGeometry(1, 2, 2, 2).toNonIndexed()
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 3), 3))
  return geometry
}

const samples = (): THREE.BufferGeometry[] => [new THREE.BoxGeometry(1, 2, 3), new RoundedBoxGeometry(1, 1, 1, 2, 0.1), new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(1, 0.5), new THREE.Vector2(0.5, 1)], 12), new THREE.SphereGeometry(1, 8, 6).translate(2, 0, 0), bare(), withColor()]

const sameAttributes = (merged: THREE.BufferGeometry, expected: THREE.BufferGeometry): void => {
  const actual = merged.index == null ? merged : merged.toNonIndexed()
  assert.deepEqual(Object.keys(actual.attributes).sort(), [...ATTRIBUTES].sort())
  for (const name of ATTRIBUTES) {
    assert.deepEqual(Array.from(actual.getAttribute(name).array), Array.from(expected.getAttribute(name).array), name)
    assert.equal(actual.getAttribute(name).itemSize, expected.getAttribute(name).itemSize)
  }
}

test('merging matches the reference merge for indexed, plain and bare geometries', () => {
  sameAttributes(merge(samples()), referenceMerge(samples()))
  for (let n = 0; n < samples().length; ++n) {
    sameAttributes(merge([samples()[n]]), referenceMerge([samples()[n]]))
  }
})

test('merged smooth parts keep their shared vertices', () => {
  const merged = merge(samples())
  assert.ok(merged.index != null)
  assert.ok(merged.getAttribute('position').count < referenceMerge(samples()).getAttribute('position').count)
  assert.equal(merge([new RoundedBoxGeometry(1, 1, 1, 2, 0.1), withColor()]).index, null)
  const large = merge(Array.from({ length: 40 }, () => new THREE.SphereGeometry(1, 64, 32)))
  assert.ok(large.index?.array instanceof Uint32Array)
  sameAttributes(large, referenceMerge(Array.from({ length: 40 }, () => new THREE.SphereGeometry(1, 64, 32))))
})

test('smooth normals match the three.js vertex normals', () => {
  for (let n = 0; n < samples().length; ++n) {
    const expected = samples()[n]
    expected.computeVertexNormals()
    const actual = smoothNormals(samples()[n])
    assert.deepEqual(Array.from(actual.getAttribute('normal').array), Array.from(expected.getAttribute('normal').array))
  }
})

test('lathes keep the smooth normals of the reference construction', () => {
  const points: [number, number][] = [
    [0, 0],
    [0.4, 0.1],
    [0.3, 0.6],
    [0, 0.7],
  ]
  const expected = new THREE.LatheGeometry(
    points.map(([x, y]) => new THREE.Vector2(x, y)),
    16,
    0.3,
    4,
  )
  expected.computeVertexNormals()
  const actual = lathe(points, 16, 0.3, 4)
  assert.deepEqual(Array.from(actual.getAttribute('normal').array), Array.from(expected.getAttribute('normal').array))
  assert.deepEqual(Array.from(actual.getAttribute('position').array), Array.from(expected.getAttribute('position').array))
})

test('transforming matches applying the composed matrix', () => {
  const placement = { x: 1, y: -2, z: 0.5, rx: 0.3, ry: -1.1, rz: 2, sx: 1.5, sy: 0.7, sz: 2 }
  const matrix = new THREE.Matrix4().compose(new THREE.Vector3(1, -2, 0.5), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, -1.1, 2, 'YXZ')), new THREE.Vector3(1.5, 0.7, 2))
  for (let n = 0; n < samples().length; ++n) {
    const expected = samples()[n]
    expected.computeBoundingBox()
    expected.applyMatrix4(matrix)
    const actual = samples()[n]
    actual.computeBoundingBox()
    transform(actual, placement)
    for (const name of Object.keys(expected.attributes)) {
      assert.deepEqual(Array.from(actual.getAttribute(name).array), Array.from(expected.getAttribute(name).array), name)
    }
    assert.deepEqual(actual.boundingBox?.min.toArray(), expected.boundingBox?.min.toArray())
    assert.deepEqual(actual.boundingBox?.max.toArray(), expected.boundingBox?.max.toArray())
  }
})
