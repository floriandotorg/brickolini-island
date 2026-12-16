import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { shareHallEnvironment } from '../src/lib/interiors/rooms/rotunda/environment.ts'
import { hallToView, placeHallInView } from '../src/lib/interiors/rooms/rotunda/layout.ts'
import { buildLights } from '../src/lib/interiors/rooms/rotunda/lights.ts'
import { ceilingAt } from '../src/lib/interiors/rooms/rotunda/shell.ts'

test('the hall sky stays overhead when switching camera frames', () => {
  for (const view of ['infomain', 'infoscor', 'infodoor', 'elevbott'] as const) {
    const room = placeHallInView(buildLights(false), view)
    const fill = room.getObjectByProperty('isHemisphereLight', true)
    assert.ok(fill instanceof THREE.HemisphereLight)
    assert.ok(fill.getWorldPosition(new THREE.Vector3()).normalize().y > 0.999, view)
  }
})

test('the hall ceiling does not block its spotlights', () => {
  buildLights(false).traverse(object => {
    if (object instanceof THREE.SpotLight) {
      const position = object.getWorldPosition(new THREE.Vector3())
      assert.ok(position.y < ceilingAt(position.x), position.toArray().join(', '))
    }
  })
})

test('rotunda views share one capture, rotate it with the hall and release it after the last view', async () => {
  let captures = 0
  let disposals = 0
  const capture = async () => {
    ++captures
    const target = new THREE.WebGLRenderTarget()
    target.addEventListener('dispose', () => ++disposals)
    return target
  }
  const main = shareHallEnvironment(1, 'infomain', capture)
  const score = shareHallEnvironment(1, 'infoscor', capture)
  const red = shareHallEnvironment(2, 'infodoor', capture)
  assert.equal(await main.target, await score.target)
  assert.notEqual(await red.target, await main.target)
  assert.equal(captures, 2)
  const forward = new THREE.Vector3(0, 0, 1)
  assert.ok(
    forward
      .clone()
      .applyEuler(score.rotation)
      .distanceTo(forward.transformDirection(hallToView('infoscor'))) < 1e-6,
  )
  main.release()
  assert.equal(disposals, 0)
  score.release()
  red.release()
  await Promise.resolve()
  assert.equal(disposals, 2)
})
