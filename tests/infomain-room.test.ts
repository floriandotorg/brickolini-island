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

test('the radio has a solid cabinet, five open grille slots and projecting controls', () => {
  const radio = interior.controlObject('Radio_Ctl')
  assert.ok(radio)
  radio.traverse(object => {
    if (object instanceof THREE.Mesh) {
      assert.ok(!(object.geometry instanceof THREE.PlaneGeometry))
      assert.ok(object.material.map == null)
    }
  })
  const ray = new THREE.Raycaster()
  const front = (x: number, y: number) => {
    ray.set(radio.localToWorld(new THREE.Vector3(x, y, -1)), new THREE.Vector3(0, 0, 1).transformDirection(radio.matrixWorld))
    const hit = ray.intersectObject(radio)[0]
    assert.ok(hit)
    return hit.distance
  }
  for (let n = -2; n <= 2; ++n) {
    assert.ok(front(n * 0.135, 1) > front((n + 0.5) * 0.135, 1) + 0.04)
  }
  for (const x of [-0.31, 0.31]) {
    assert.ok(front(x, 0.2) < front(0, 0.2) - 0.1)
  }
  for (const [x, y] of [
    [35, 249],
    [61, 249],
    [50, 283],
    [75, 281],
    [61, 270],
  ]) {
    assert.equal(pick(x, y), 'Radio_Ctl')
  }
})

test('the radio lights only the recessed dial when switched on', () => {
  const radio = interior.controlObject('Radio_Ctl')
  assert.ok(radio)
  const ray = new THREE.Raycaster()
  ray.setFromCamera(new THREE.Vector2(61 / 320 - 1, 1 - 270 / 240), camera)
  for (const pressed of [false, true, false]) {
    interior.setControl('Radio_Ctl', { visible: true, pressed })
    const hits = ray.intersectObject(radio).filter(hit => hit.object.visible && hit.object.userData.pressedVariant != null)
    assert.equal(hits.length, 1)
    const dial = hits[0].object
    assert.equal(dial.userData.pressedVariant, pressed)
    assert.ok(dial instanceof THREE.Mesh && dial.material instanceof THREE.MeshStandardMaterial)
    assert.equal(dial.material.emissive.getHex() !== 0, pressed)
  }
})
