import assert from 'node:assert/strict'
import test from 'node:test'
import { passedTriggers, triggerMatches } from '../src/lib/path-triggers.ts'

test('island structs filter actor kind and direction independently', () => {
  for (const flags of [0x11ffffff, 0x21ffffff, 0x31ffffff, 0x3fffffff]) {
    assert.equal(triggerMatches(flags, true, true), flags !== 0x21ffffff)
    assert.equal(triggerMatches(flags, false, true), flags !== 0x11ffffff)
    assert.equal(triggerMatches(flags, true, false), flags === 0x3fffffff)
    assert.equal(triggerMatches(flags, false, false), flags === 0x3fffffff)
  }
  assert.equal(triggerMatches(0x11ffffff, false, true, true), true)
  assert.equal(triggerMatches(0x11ffffff, false, false, true), false)
  assert.equal(triggerMatches(0x01000000, true, true), false)
})

const jail = {
  origin: { x: -88.3, y: 0, z: -50.8 },
  direction: { x: -0.99, y: 0, z: 0.12 },
  triggers: [
    { flags: 0x11ffffff, projection: 0, data: 302 },
    { flags: 0x21ffffff, projection: 0, data: 303 },
    { flags: 0x11ffffff, projection: 2.4, data: 18 },
  ],
}

test('a trigger on the entry edge fires when the step starts in the previous boundary', () => {
  const passed = passedTriggers([jail], { x: -87.5, y: 0, z: -50.6 }, { x: -88.6, y: 0, z: -50.5 }, true, false)
  assert.deepEqual(
    passed.map(({ trigger, direction }) => [trigger.data, direction]),
    [[302, 'inbound']],
  )
})

test('each boundary along a step is checked once and outbound steps match outbound structs', () => {
  const passed = passedTriggers([jail, jail], { x: -91.5, y: 0, z: -50.2 }, { x: -87.5, y: 0, z: -50.7 }, true, false)
  assert.deepEqual(
    passed.map(({ trigger, direction }) => [trigger.data, direction]),
    [[303, 'outbound']],
  )
})

test('boundaries without a direction never fire', () => {
  assert.deepEqual(passedTriggers([{ ...jail, direction: null }], { x: -87, y: 0, z: -50 }, { x: -92, y: 0, z: -50 }, true, false), [])
})
