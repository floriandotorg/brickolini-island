import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { BuildingInterior } from '../src/lib/interiors/building-interior.ts'
import { findBookFlight, poseBookFlight } from '../src/lib/interiors/rooms/books/flight.ts'
import { tileFace } from '../src/lib/interiors/rooms/books/tiles.ts'
import * as books from '../src/lib/interiors/rooms/books.ts'
import { viewCamera } from '../src/lib/interiors/rooms/rotunda/view-camera.ts'

test('the book backdrop leaves the map buttons unlit during registration', async () => {
  const room = await books.buildRegBook({ act: 1 })
  const map = room.getObjectByName('map panel')
  assert.ok(map)
  const outlines = map.children.filter(child => child.name.endsWith(' highlight'))
  assert.equal(outlines.length, 7)
  assert.ok(outlines.every(outline => !outline.visible))
})

test('each populated registration check responds at its visible position and clears its hover when the pointer leaves', async () => {
  const interior = new BuildingInterior()
  const room = await interior.show('regbook', { act: 1 })
  const book = findBookFlight(room)
  const display = books.regBookNameDisplay(room)
  const checks = books.regBookChecks(room)
  assert.ok(room && book && display && checks)
  const camera = viewCamera('infomain')
  for (const progress of [0.85, 1]) {
    poseBookFlight(book, null, progress)
    room.updateMatrixWorld(true)
    for (let n = 0; n < 10; ++n) {
      const tile = interior.controlObject(`Check${n}_Ctl`)
      assert.ok(tile)
      const face = tileFace(tile)
      assert.ok(face)
      const point = face.getWorldPosition(new THREE.Vector3()).project(camera)
      display(n, '')
      assert.equal(checks.pick(camera, point.x, point.y), null)
      display(n, 'ABC')
      const row = checks.pick(camera, point.x, point.y)
      assert.equal(row, n)
      if (n > 0) {
        const glyph = () => face.geometry.getAttribute('uv').getX(0)
        const normal = glyph()
        checks.highlight(row)
        assert.notEqual(glyph(), normal)
        checks.highlight(null)
        assert.equal(glyph(), normal)
      }
    }
  }
  interior.clear()
})

test('closing the registration book keeps the curtain clear while the Info Center takes over', async () => {
  const room = await books.buildRegBook({ act: 1 })
  const curtain = room.getObjectByName(books.BOOK_CURTAIN)
  const flight = books.regBookFlight(room, true)
  assert.ok(curtain instanceof THREE.Mesh && flight)
  assert.equal(flight.canPick(), false)
  assert.equal(flight.update(1.6, false), false)
  assert.equal(flight.canPick(), true)
  assert.ok(curtain.material.opacity > 0.9)
  assert.equal(flight.update(0.6, true), false)
  assert.equal(flight.update(0.7, true), true)
  assert.equal(flight.update(1, true), false)
  assert.ok(curtain.material.opacity < 0.001)
})
