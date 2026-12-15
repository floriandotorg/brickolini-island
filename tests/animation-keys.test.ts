import assert from 'node:assert/strict'
import { test } from 'node:test'
import { animationTimes, getBeforeAndAfter } from '../src/lib/assets/animation-keys.ts'

const key = (time: number) => ({ timeAndFlags: { time } })

test('track sampling merges nested times once and clips visibility to the transform duration', () => {
  const child = { translationKeys: [key(30), key(70)], rotationKeys: [key(40)], scaleKeys: [], morphKeys: [key(10), key(100)], children: [] }
  const root = { translationKeys: [], rotationKeys: [key(20), key(30)], scaleKeys: [key(80)], morphKeys: [key(10), key(80)], children: [child] }
  assert.deepEqual(animationTimes(root), { transforms: [0, 20, 30, 40, 70, 80], visibility: [0, 10, 80] })
  assert.deepEqual(animationTimes({ ...child, translationKeys: [], rotationKeys: [] }), { transforms: [0], visibility: [0] })
})

test('key lookup uses the last matching key and the next strictly later one', () => {
  const keys = [key(0), key(5), key(5), key(9)]
  assert.equal(getBeforeAndAfter(keys, 5).before, keys[2])
  assert.equal(getBeforeAndAfter(keys, 5).after, keys[3])
  assert.equal(getBeforeAndAfter(keys, 4).after, keys[1])
  assert.equal(getBeforeAndAfter(keys, 10).before, keys[3])
  assert.equal(getBeforeAndAfter(keys, 10).after, undefined)
  assert.throws(() => getBeforeAndAfter([], 0), /No keyframes/)
})
