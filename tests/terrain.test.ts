import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { blurChannels, downsampleChannels, sampleSplat, type TerrainSplat } from '../src/lib/world/terrain-splat.ts'

test('blurring keeps constant fields and spreads impulses symmetrically', () => {
  const width = 21
  const height = 21
  const constant = new Float32Array(width * height * 2).fill(0.5)
  for (const value of blurChannels(constant, width, height, 2, 2)) {
    assert.ok(Math.abs(value - 0.5) < 1e-5)
  }
  const impulse = new Float32Array(width * height)
  impulse[10 * width + 10] = 1
  const blurred = blurChannels(impulse, width, height, 1, 1.5)
  const at = (x: number, y: number) => blurred[y * width + x]
  assert.ok(at(10, 10) < 1 && at(10, 10) > at(11, 10))
  assert.ok(Math.abs(at(9, 10) - at(11, 10)) < 1e-6)
  assert.ok(Math.abs(at(10, 9) - at(10, 11)) < 1e-6)
  assert.ok(Math.abs(at(9, 9) - at(11, 11)) < 1e-6)
  assert.ok(Math.abs(blurred.reduce((sum, value) => sum + value, 0) - 1) < 1e-4)
})

test('splat sampling maps the first row to the far z edge', () => {
  const weights = new Float32Array(2 * 2 * 4)
  weights.set([1, 0, 0, 0], 0)
  weights.set([0, 1, 0, 0], 4)
  weights.set([0, 0, 1, 0], 8)
  weights.set([0, 0, 0, 1], 12)
  const splat: TerrainSplat = { width: 2, height: 2, bounds: new THREE.Vector4(-10, 10, 20, 20), weights }
  assert.equal(sampleSplat(splat, -5, 5, 0), 1)
  assert.equal(sampleSplat(splat, 5, 5, 1), 1)
  assert.equal(sampleSplat(splat, -5, -5, 2), 1)
  assert.equal(sampleSplat(splat, 5, -5, 3), 1)
  assert.equal(sampleSplat(splat, 50, 0, 0), 0)
})

test('downsampling averages blocks and keeps partial edge blocks', () => {
  const width = 5
  const height = 3
  const data = new Float32Array(width * height * 2)
  for (let n = 0; n < width * height; ++n) {
    data[n * 2] = n % width < 2 ? 1 : 0
    data[n * 2 + 1] = 0.5
  }
  const result = downsampleChannels(data, width, height, 2, 2)
  assert.equal(result.width, 3)
  assert.equal(result.height, 2)
  assert.equal(result.data[0], 1)
  assert.equal(result.data[2], 0)
  assert.equal(result.data[4], 0)
  for (let n = 0; n < result.width * result.height; ++n) {
    assert.ok(Math.abs(result.data[n * 2 + 1] - 0.5) < 1e-6)
  }
})
