import assert from 'node:assert/strict'
import test from 'node:test'
import { activePadIndex, moveCursorWithStick, nearestInDirection, PadButton, PadTracker, radialDeadZone, readPad, stickDirection } from '../src/lib/gamepad.ts'

const pad = (overrides: { axes?: number[]; pressed?: number[]; values?: Record<number, number>; connected?: boolean } = {}) => ({
  connected: overrides.connected ?? true,
  axes: overrides.axes ?? [0, 0, 0, 0],
  buttons: Array.from({ length: 17 }, (_, index) => ({ pressed: overrides.pressed?.includes(index) ?? false, value: overrides.values?.[index] ?? (overrides.pressed?.includes(index) ? 1 : 0) })),
})

test('radial dead zone ignores drift and rescales the remaining range to full deflection', () => {
  assert.deepEqual(radialDeadZone(0.1, -0.1), { x: 0, y: 0 })
  const full = radialDeadZone(1, 0)
  assert.equal(full.x, 1)
  assert.equal(full.y, 0)
  const half = radialDeadZone(0, 0.575)
  assert.ok(half.y > 0.45 && half.y < 0.55)
  const diagonal = radialDeadZone(0.8, 0.8)
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 1e-9)
})

test('reading a pad merges the d-pad into the left stick and exposes analog triggers', () => {
  const snapshot = readPad(pad({ pressed: [PadButton.Up, PadButton.Left], values: { [PadButton.RightTrigger]: 0.6 } }))
  assert.ok(snapshot.move.y < -0.99)
  assert.ok(snapshot.move.x < -0.99)
  assert.equal(snapshot.rightTrigger, 0.6)
  assert.equal(snapshot.leftTrigger, 0)
  const stick = readPad(pad({ axes: [0.05, 0.02, 1, 0] }))
  assert.deepEqual(stick.move, { x: 0, y: 0 })
  assert.equal(stick.look.x, 1)
})

test('tracker reports presses and releases once and repeats held directions', () => {
  const tracker = new PadTracker()
  tracker.update(readPad(pad({ pressed: [PadButton.A] })), 0)
  assert.ok(tracker.pressed(PadButton.A))
  assert.ok(tracker.held(PadButton.A))
  tracker.update(readPad(pad({ pressed: [PadButton.A] })), 16)
  assert.ok(!tracker.pressed(PadButton.A))
  tracker.update(readPad(pad()), 32)
  assert.ok(tracker.released(PadButton.A))
  assert.ok(!tracker.held(PadButton.A))

  const repeats: number[] = []
  for (let time = 0; time <= 1000; time += 10) {
    tracker.update(readPad(pad({ pressed: [PadButton.Down] })), 100 + time)
    if (tracker.direction() === 'down') {
      repeats.push(time)
    }
  }
  assert.equal(repeats[0], 0)
  assert.ok(repeats[1] >= 350 && repeats[1] <= 450)
  assert.ok(repeats.length >= 5 && repeats.length <= 9)
})

test('a pad that appears with a button held reports that press, because browsers reveal pads on the first press', () => {
  const tracker = new PadTracker()
  tracker.reset()
  tracker.update(readPad(pad({ pressed: [PadButton.Start] })), 0)
  assert.ok(tracker.pressed(PadButton.Start))
})

test('stick direction picks the dominant axis past the threshold', () => {
  assert.equal(stickDirection({ x: 0.2, y: -0.9 }), 'up')
  assert.equal(stickDirection({ x: 0.9, y: 0.3 }), 'right')
  assert.equal(stickDirection({ x: 0.3, y: 0.2 }), null)
})

test('the active pad is the one that was used most recently', () => {
  const idle = pad()
  const used = pad({ pressed: [PadButton.B] })
  assert.equal(activePadIndex([idle, used], 0), 1)
  assert.equal(activePadIndex([idle, pad()], 1), 1)
  assert.equal(activePadIndex([null, idle], 3), 1)
  assert.equal(activePadIndex([null, pad({ connected: false })], 0), -1)
})

test('nearest element in a direction prefers aligned targets over closer diagonal ones', () => {
  const from = { left: 100, top: 100, right: 200, bottom: 130 }
  const below = { left: 100, top: 200, right: 200, bottom: 230 }
  const diagonal = { left: 260, top: 150, right: 360, bottom: 180 }
  const above = { left: 100, top: 20, right: 200, bottom: 50 }
  assert.equal(nearestInDirection(from, [below, diagonal, above], 'down'), 0)
  assert.equal(nearestInDirection(from, [below, diagonal, above], 'up'), 2)
  assert.equal(nearestInDirection(from, [below, diagonal, above], 'right'), 1)
  assert.equal(nearestInDirection(from, [below, diagonal, above], 'left'), -1)
})

test('stick cursor moves proportionally to the screen and stays inside the bounds', () => {
  const bounds = { width: 800, height: 600 }
  const still = moveCursorWithStick({ x: 400, y: 300 }, { x: 0, y: 0 }, 1 / 60, bounds)
  assert.deepEqual(still, { x: 400, y: 300 })
  const slow = moveCursorWithStick({ x: 400, y: 300 }, { x: 0.3, y: 0 }, 1 / 60, bounds)
  const fast = moveCursorWithStick({ x: 400, y: 300 }, { x: 1, y: 0 }, 1 / 60, bounds)
  assert.ok(slow.x > 400 && fast.x - 400 > (slow.x - 400) * 4)
  const edge = moveCursorWithStick({ x: 795, y: 5 }, { x: 1, y: -1 }, 1, bounds)
  assert.deepEqual(edge, { x: 799, y: 0 })
})
