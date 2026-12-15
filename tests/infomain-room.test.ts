import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { BuildingInterior } from '../src/lib/interiors/building-interior.ts'
import { findBookFlight, poseBookFlight } from '../src/lib/interiors/rooms/books/flight.ts'
import { viewCamera } from '../src/lib/interiors/rooms/rotunda/view-camera.ts'

const interior = new BuildingInterior()
const room = await interior.show('infomain', { act: 1 })
assert.ok(room)
room.updateMatrixWorld(true)
const camera = viewCamera('infomain')
const pick = (x: number, y: number) => interior.pick(camera, x / 320 - 1, 1 - y / 240, () => true)?.name

test('the folded registration book is the clickable desk book throughout takeoff', () => {
  const book = findBookFlight(room)
  assert.ok(book)
  assert.ok(interior.controlObject('Book_Ctl')?.getObjectByName('book flight') === book.flight)
  assert.equal(book.leaf.rotation.y, Math.PI)
  assert.equal(pick(324, 310), 'Book_Ctl')
  const anchor = room.getObjectByName('book rest')
  assert.ok(anchor)
  const bounds = new THREE.Box3().setFromObject(book.flight, true)
  assert.ok(Math.abs(bounds.min.y - anchor.getWorldPosition(new THREE.Vector3()).y) < 0.005)
  const start = book.flight.getWorldPosition(new THREE.Vector3())
  poseBookFlight(book, anchor, 0)
  assert.ok(start.distanceTo(book.flight.getWorldPosition(new THREE.Vector3())) < 1e-5)
  poseBookFlight(book, anchor, 0.5)
  assert.ok(book.flight.getWorldPosition(new THREE.Vector3()).z < start.z)
  poseBookFlight(book, anchor, 1)
  assert.equal(book.leaf.rotation.y, 0)
  poseBookFlight(book, anchor, 0)
  room.updateMatrixWorld(true)
})

test('the two main railings have mirrored bars and attached arrow controls', () => {
  const rails = room.getObjectsByProperty('name', 'main railing')
  assert.equal(rails.length, 2)
  const [left, right] = rails.map(rail => new THREE.Box3().setFromObject(rail, true))
  assert.ok(left.getSize(new THREE.Vector3()).distanceTo(right.getSize(new THREE.Vector3())) < 0.001)
  assert.equal(pick(30, 310), 'LeftArrow_Ctl')
  assert.equal(pick(599, 308), 'RightArrow_Ctl')
})

test('the radio dial is clickable and lights up in front of the cabinet', () => {
  const radio = interior.controlObject('Radio_Ctl')
  assert.ok(radio)
  for (const pressed of [false, true, false]) {
    interior.setControl('Radio_Ctl', { visible: true, pressed })
    assert.equal(pick(60, 270), 'Radio_Ctl')
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(60 / 320 - 1, 1 - 270 / 240), camera)
    const face = ray.intersectObject(radio).find(hit => hit.object.visible)
    assert.equal(face?.object.userData.pressedVariant, pressed)
  }
})
