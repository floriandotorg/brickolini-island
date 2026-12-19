import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Ray, Vector3 } from 'three'
import { smallTargetDistance } from '../src/lib/click-target.ts'

const box = new Box3(new Vector3(-1, 0, -1), new Vector3(1, 1, 1))

test('a ray through a small target hits it directly', () => {
  const ray = new Ray(new Vector3(0, 0.5, 5), new Vector3(0, 0, -1))
  assert.equal(smallTargetDistance(ray, box), 4)
})

test('padding forgives a near miss on a distant target', () => {
  const ray = new Ray(new Vector3(1.1, 0.5, 10), new Vector3(0, 0, -1))
  assert.ok(Math.abs(smallTargetDistance(ray, box) - 8.85) < 1e-9)
})

test('padding does not steal aim that grazes a target right next to the camera', () => {
  const ray = new Ray(new Vector3(0, 1.05, 1.2), new Vector3(0, 0.3, -1).normalize())
  assert.equal(smallTargetDistance(ray, box), Number.POSITIVE_INFINITY)
})

test('standing inside a target box leaves picking to the regular mesh raycast', () => {
  const ray = new Ray(new Vector3(0, 0.5, 0), new Vector3(1, 0.2, 0).normalize())
  assert.equal(smallTargetDistance(ray, box), Number.POSITIVE_INFINITY)
})
