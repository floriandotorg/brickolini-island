import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { assemblyPreview } from '../src/lib/interiors/rooms/bays/preview.ts'
import { reef } from '../src/lib/interiors/rooms/elevator/reef.ts'
import { buildScoreWing } from '../src/lib/interiors/rooms/rotunda/infoscor.ts'
import { scoreShow } from '../src/lib/interiors/rooms/rotunda/score-show.ts'

test('switching sets and leaving the book restores every shelf prop', () => {
  const { wing } = buildScoreWing()
  const show = scoreShow(wing)
  for (let n = 1; n <= 3; ++n) {
    const carton = wing.getObjectByName(`carton ${n}`)
    const pieces = wing.getObjectByName(`miniature ${n}`)
    assert.ok(carton && pieces)
    show.start(n, 10)
    show.update(6)
    assert.ok(carton.position.z < -1)
    assert.ok(pieces.children.filter(part => part.visible).length > 5)
    show.update(4)
    assert.equal(carton.position.length(), 0)
    assert.equal(pieces.visible, false)
  }
  show.start(1, 10)
  show.update(3)
  show.start(0, 2.1)
  assert.equal(wing.getObjectByName('carton 1')?.position.z, 0)
  assert.equal(show.update(1.5), false)
  assert.equal(show.update(0.61), true)
  assert.equal(show.update(0.01), false)
  show.stop()
  assert.equal(wing.getObjectByName('history volume')?.position.length(), 0)
})

test('the swimmer dives, stands and escapes while the shark crosses the doorway, and the scene replays', () => {
  const scene = reef()
  const swimmer = scene.root.getObjectByName('swimmer')
  const shark = scene.root.getObjectByName('shark')
  assert.ok(swimmer && shark)
  scene.pose(0)
  const start = swimmer.position.clone()
  scene.pose(3.5)
  assert.ok(swimmer.position.y < start.y)
  const x = shark.position.x
  scene.pose(6.5)
  assert.ok(swimmer.position.y > 3)
  assert.ok(shark.position.x < x)
  scene.pose(0)
  assert.deepEqual(swimmer.position, start)
})

test('vehicle preview assembles in order, loops and leaves playable parts alone', () => {
  const mount = new THREE.Group()
  const parts = [0, 1, 2].map(x => {
    const part = new THREE.Mesh(new THREE.BoxGeometry())
    part.position.x = x
    return part
  })
  const targets = parts.map(source => {
    const target = new THREE.Group()
    target.position.z = source.position.x
    return { source, target }
  })
  const preview = assemblyPreview(mount, targets, 10)
  preview.pose(1)
  assert.equal(preview.model.children.filter(part => part.visible).length, 1)
  preview.pose(9)
  assert.equal(preview.model.children.filter(part => part.visible).length, 3)
  assert.deepEqual(preview.model.children[2].position.toArray(), [0, 0, 2])
  preview.pose(11)
  assert.equal(preview.model.children.filter(part => part.visible).length, 1)
  assert.ok(parts.every(part => part.parent == null && part.visible))
})
