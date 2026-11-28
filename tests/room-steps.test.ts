import assert from 'node:assert/strict'
import test from 'node:test'
import type * as THREE from 'three'
import { plastic, resetMaterialCache } from '../src/lib/interiors/kit/materials.ts'
import { inSteps, oneAtATime } from '../src/lib/interiors/kit/steps.ts'

test('steps run in order on the same target', async () => {
  const order = await inSteps<number[]>([], [list => list.push(1), list => list.push(2), list => list.push(3)])
  assert.deepEqual(order, [1, 2, 3])
})

const busy = (milliseconds: number): void => {
  const start = performance.now()
  while (performance.now() - start < milliseconds) {
    Math.sqrt(start)
  }
}

test('a room keeps its own materials while other builders run between its steps', async () => {
  const room: THREE.Material[] = []
  const others: THREE.Material[] = []
  setTimeout(() => {
    resetMaterialCache()
    others.push(plastic('red'))
    resetMaterialCache()
  }, 0)
  await oneAtATime(() =>
    inSteps(room, [
      list => {
        list.push(plastic('red'))
        busy(30)
      },
      list => list.push(plastic('red')),
    ]),
  )
  assert.equal(others.length, 1)
  assert.equal(room[0], room[1])
  assert.notEqual(room[0], others[0])
  assert.notEqual(plastic('red'), room[0])
})

test('rooms are built one after the other', async () => {
  const events: string[] = []
  const build = (name: string): Promise<void> =>
    oneAtATime(async () => {
      events.push(`${name} start`)
      await new Promise(resolve => setTimeout(resolve, 5))
      events.push(`${name} end`)
    })
  const failing = oneAtATime(async () => {
    throw new Error('broken room')
  })
  await Promise.all([assert.rejects(failing), build('police'), build('garage')])
  assert.deepEqual(events, ['police start', 'police end', 'garage start', 'garage end'])
  const [first] = await oneAtATime(() => inSteps<THREE.Material[]>([], [list => list.push(plastic('blue'))]))
  const [second] = await oneAtATime(() => inSteps<THREE.Material[]>([], [list => list.push(plastic('blue'))]))
  assert.notEqual(first, second)
})
