import assert from 'node:assert/strict'
import test from 'node:test'
import { seamlessSwitch } from '../src/lib/info-transition.ts'

test('3D info center routes stay seamless even before the next scene is cached', () => {
  for (const world of ['infodoor', 'elevbott', 'infoscor', 'regbook', 'histbook', 'elevride', 'observe'] as const) {
    assert.equal(seamlessSwitch('infomain', world, true, false, false), true)
    assert.equal(seamlessSwitch(world, 'infomain', false, false, true), false)
  }
  assert.equal(seamlessSwitch('infodoor', 'act1', true, true, false), true)
  assert.equal(seamlessSwitch('act1', 'infomain', true, false, false), true)
})

test('unrelated switches keep the existing cache and transition rules', () => {
  assert.equal(seamlessSwitch('garage', 'act1', true, true, false), false)
  assert.equal(seamlessSwitch('garage', 'act1', true, true, true), true)
  assert.equal(seamlessSwitch('garage', 'act1', true, false, true), false)
})
