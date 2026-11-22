import assert from 'node:assert/strict'
import test from 'node:test'
import { islandModelName, lodIndex } from '../src/lib/model-quality.ts'

test('model detail uses the highest level unless a debug cap is set', () => {
  assert.equal(lodIndex(6, null), 5)
  assert.equal(lodIndex(6, 0), 0)
  assert.equal(lodIndex(6, 3.6), 3)
  assert.equal(lodIndex(2, 5), 1)
})

test('island model prefers the high detail mesh and falls back to an available mesh', () => {
  assert.equal(islandModelName(['isle', 'isle_lo', 'isle_hi']), 'isle_hi')
  assert.equal(islandModelName(['isle', 'isle_lo']), 'isle')
  assert.equal(islandModelName(['isle_lo']), 'isle_lo')
  assert.equal(islandModelName(['plant']), undefined)
})
