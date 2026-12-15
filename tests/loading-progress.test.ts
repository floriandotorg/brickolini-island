import assert from 'node:assert/strict'
import { test } from 'node:test'
import { afterFrame, frameBegan, frameRendered, sliceDue, timeSlicer } from '../src/lib/time-slice.ts'
import { inBackground, markFrameEnd, quietly, urgently, warmPrograms, warmProgramsBeforeFrame } from '../src/lib/warm-up.ts'

test('a late frame still gives the loader a bounded slice for a batch of items', async t => {
  let now = 100
  t.mock.method(performance, 'now', () => now)
  const Channel = MessageChannel
  class TestChannel {
    port1 = { onmessage: (_event: { data: number }) => {} }
    port2 = { postMessage: (data: number) => queueMicrotask(() => this.port1.onmessage({ data })) }
  }
  Reflect.set(globalThis, 'MessageChannel', TestChannel)
  t.after(() => {
    globalThis.MessageChannel = Channel
  })
  frameBegan(now - 20)
  const resume = afterFrame()
  frameRendered()
  await resume
  assert.equal(sliceDue(), false)
  const breathe = timeSlicer()
  for (let n = 0; n < 100; ++n) {
    await breathe()
    now += 0.005
  }
  now += 5
  assert.equal(sliceDue(), true)
})

test('linked shaders finish warming when the GPU stays one frame behind', async t => {
  let frame = 0
  t.mock.method(performance, 'now', () => 1000 + frame * 16)
  let warmed = false
  class Context {
    TIMEOUT_EXPIRED = 1
    fenceSync = () => ({ polls: 0 })
    deleteSync = () => {}
    flush = () => {}
    clientWaitSync = (sync: { polls: number }) => (++sync.polls === 1 ? this.TIMEOUT_EXPIRED : 0)
  }
  const gl = new Context()
  const program = {
    isReady: () => true,
    getUniforms: () => {
      warmed = true
    },
    getAttributes: () => {},
  }
  const renderer = { getContext: () => gl, info: { programs: [program] } }
  Reflect.set(globalThis, 'WebGL2RenderingContext', Context)
  Reflect.set(globalThis, 'requestAnimationFrame', (resume: () => void) => {
    ++frame
    warmProgramsBeforeFrame(renderer)
    markFrameEnd(renderer)
    if (frame > 10) {
      throw new Error('Shader warm-up starved')
    }
    resume()
  })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'WebGL2RenderingContext')
    Reflect.deleteProperty(globalThis, 'requestAnimationFrame')
  })
  markFrameEnd(renderer)
  await warmPrograms(renderer)
  assert.ok(warmed)
})

test('overlapping destination preparation and switching keep priority until both finish', async () => {
  await quietly(async () => {
    assert.ok(inBackground())
    await urgently(async () => {
      assert.equal(inBackground(), false)
      await assert.rejects(
        urgently(async () => {
          throw new Error('Failed to prepare destination')
        }),
      )
      assert.equal(inBackground(), false)
    })
    assert.ok(inBackground())
  })
  assert.equal(inBackground(), false)
})
