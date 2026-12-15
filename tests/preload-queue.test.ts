import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PreloadQueue } from '../src/lib/preload-queue.ts'

test('boarding promotes a queued ride ahead of other rooms and coalesces duplicate requests', async () => {
  const calls: string[] = []
  const queue = new PreloadQueue<string>()
  const load = async (name: string) => {
    calls.push(name)
  }
  const first = queue.add('hall', () => load('hall'))
  const book = queue.add('book', () => load('book'))
  const ride = queue.add('ride', () => load('ride'))
  assert.equal(
    ride,
    queue.add('ride', () => load('duplicate'), true),
  )
  await Promise.all([first, book, ride])
  assert.deepEqual(calls, ['hall', 'ride', 'book'])
})

test('in progress requests share work and a later request can reload a discarded world', async () => {
  const queue = new PreloadQueue<string>()
  let runs = 0
  const load = async () => {
    ++runs
    await Promise.resolve()
  }
  const first = queue.add('ride', load)
  await Promise.resolve()
  assert.equal(first, queue.add('ride', load, true))
  await first
  await queue.add('ride', load)
  assert.equal(runs, 2)
})

test('a failed room does not block the ride or poison retries', async () => {
  const queue = new PreloadQueue<string>()
  const failure = queue.add('book', async () => {
    throw new Error('unavailable')
  })
  const ride = queue.add('ride', async () => {})
  await assert.rejects(failure, /unavailable/)
  await ride
  await queue.add('book', async () => {})
})
