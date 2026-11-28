import assert from 'node:assert/strict'
import test from 'node:test'
import { needsCaptureHint, requestCapture } from '../src/lib/pointer-capture.ts'

const walking = { mouseWasd: true, vehicleMode: false, locked: false, finePointer: true }

test('the hint shows only while mouse and WASD play waits for a click', () => {
  assert.equal(needsCaptureHint(walking), true)
  assert.equal(needsCaptureHint({ ...walking, locked: true }), false)
  assert.equal(needsCaptureHint({ ...walking, mouseWasd: false }), false)
  assert.equal(needsCaptureHint({ ...walking, vehicleMode: true }), false)
  assert.equal(needsCaptureHint({ ...walking, finePointer: false }), false)
})

const page = (): { events: EventTarget; state: { locked: boolean } } => ({ events: new EventTarget(), state: { locked: false } })

test('a granted request reports the capture', async () => {
  const { events, state } = page()
  const target = {
    requestPointerLock: async (): Promise<void> => {
      state.locked = true
    },
  }
  assert.equal(await requestCapture(target, events, () => state.locked), true)
})

test('a request without a user gesture reports the failure instead of throwing', async () => {
  const { events, state } = page()
  const rejected = { requestPointerLock: (): Promise<void> => Promise.reject(new Error('A user gesture is required to request Pointer Lock')) }
  assert.equal(await requestCapture(rejected, events, () => state.locked), false)
  const thrown = {
    requestPointerLock: (): Promise<void> => {
      throw new Error('not allowed')
    },
  }
  assert.equal(await requestCapture(thrown, events, () => state.locked), false)
})

test('a capture that is released right away counts as failed', async () => {
  const { events, state } = page()
  const target = {
    requestPointerLock: async (): Promise<void> => {
      state.locked = true
      state.locked = false
    },
  }
  assert.equal(await requestCapture(target, events, () => state.locked), false)
})

test('browsers without pointer lock report the failure', async () => {
  const { events, state } = page()
  assert.equal(await requestCapture({}, events, () => state.locked), false)
})

test('browsers that answer with events are followed through those events', async () => {
  const granted = page()
  const grantingTarget = {
    requestPointerLock: (): undefined => {
      queueMicrotask(() => {
        granted.state.locked = true
        granted.events.dispatchEvent(new Event('pointerlockchange'))
      })
      return undefined
    },
  }
  assert.equal(await requestCapture(grantingTarget, granted.events, () => granted.state.locked), true)
  const denied = page()
  const denyingTarget = {
    requestPointerLock: (): undefined => {
      queueMicrotask(() => denied.events.dispatchEvent(new Event('pointerlockerror')))
      return undefined
    },
  }
  assert.equal(await requestCapture(denyingTarget, denied.events, () => denied.state.locked), false)
  const silent = page()
  assert.equal(await requestCapture({ requestPointerLock: (): undefined => undefined }, silent.events, () => silent.state.locked, 20), false)
})
