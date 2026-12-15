import assert from 'node:assert/strict'
import { test } from 'node:test'
import { rollingVelocity, vehicleSteering } from '../src/lib/world/vehicle-steering.ts'

for (const type of ['bike', 'moto', 'racecar', 'ambul', 'towtk', 'dunecar'] as const) {
  test(`${type} can steer while parked and turns with signed travel`, () => {
    const stopped = vehicleSteering(type, 1, 0)
    const slow = vehicleSteering(type, 1, 1)
    const fast = vehicleSteering(type, 1, 20)
    assert.equal(stopped.steer, 1)
    assert.equal(stopped.yawRate, 0)
    assert.equal(stopped.lean, 0)
    assert.ok(slow.yawRate > 0 && slow.yawRate < fast.yawRate)
    assert.equal(vehicleSteering(type, 1, -1).yawRate, -slow.yawRate)
    assert.equal(vehicleSteering(type, -1, 1).yawRate, -slow.yawRate)
    assert.equal(vehicleSteering(type, 1, -1).steer, slow.steer)
    if (type === 'bike' || type === 'moto') {
      assert.ok(fast.steer > 0 && fast.steer < slow.steer)
      assert.ok(fast.lean > slow.lean)
    } else {
      assert.equal(fast.steer, 1)
      assert.equal(fast.lean, 0)
    }
  })
}

test('blocked travel stops turning and wheel roll even with the throttle held', () => {
  assert.equal(rollingVelocity(12, 0, 0.1), 0)
  assert.equal(rollingVelocity(12, 0.3, 0.1), 0.3 / 0.1)
  assert.equal(rollingVelocity(-12, 0.3, 0.1), -0.3 / 0.1)
  assert.equal(rollingVelocity(0, 0.3, 0.1), 0)
  assert.equal(rollingVelocity(12, 0.3, 0), 0)
  assert.equal(rollingVelocity(12, 2, 0.1), 12)
})
