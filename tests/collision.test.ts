import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { CollisionResolver } from '../src/lib/world/collision.ts'

test('swept collision stops tunneling and slides along a sphere', () => {
  const resolver = new CollisionResolver()
  const contacts = new Set<string>()
  const collider = { center: new THREE.Vector3(), radius: 1, dynamic: true, roi: 'actor' }
  const straight = resolver.collideAndGlide(new THREE.Vector3(-3, 0, 0), new THREE.Vector3(3, 0, 0), 0, [collider], contacts)
  assert.ok(straight.x < -1)
  assert.ok(contacts.has('actor'))
  const glided = resolver.collideAndGlide(new THREE.Vector3(-3, 0, 0.7), new THREE.Vector3(3, 0, 0.7), 0, [collider])
  assert.ok(glided.z > 0.7)
  assert.ok(glided.length() >= 1)
})

test('penetration pushes out of dynamic actors and ignores fixed ones', () => {
  const resolver = new CollisionResolver()
  const collider = { center: new THREE.Vector3(), radius: 1, dynamic: true, roi: 'actor' }
  assert.equal(resolver.resolvePenetration(new THREE.Vector3(0.5, 0, 0), 0, [collider]).x, 0.5)
  assert.equal(resolver.resolvePenetration(new THREE.Vector3(0.5, 0, 0), 0, [{ ...collider, dynamic: false }]).length(), 0)
})

test('animated obstacles block inward movement during overlap but allow escape and sliding', () => {
  const resolver = new CollisionResolver()
  const obstacle = { center: new THREE.Vector3(), radius: 1, dynamic: false, roi: 'animation' }
  for (const x of [-1, -0.5]) {
    const from = new THREE.Vector3(x, 0, 0)
    const move = (dx: number, dz: number) => resolver.collideAndGlide(from, new THREE.Vector3(x + dx, 0, dz), 0, [obstacle])
    assert.deepEqual(move(3, 0), from)
    assert.deepEqual(move(1, 1), new THREE.Vector3(x, 0, 1))
    assert.deepEqual(move(-1, 0), new THREE.Vector3(x - 1, 0, 0))
  }
})

test('height offset cannot turn a head-on hit into a slide over an animated obstacle', () => {
  const resolver = new CollisionResolver()
  const obstacle = { center: new THREE.Vector3(0, 0.8, 0), radius: 1, dynamic: false, roi: 'animation' }
  const stopped = resolver.collideAndGlide(new THREE.Vector3(-2, 0, 0), new THREE.Vector3(2, 0, 0), 0, [obstacle])
  assert.ok(stopped.x <= -0.6)
  assert.equal(stopped.y, 0)
})
