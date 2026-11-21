import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from 'three'
import { limitClimb, MAX_CLIMB_SLOPE } from '../src/lib/world/slope-limit.ts'

const close = (actual: Vector3, expected: Vector3): void => {
  assert.ok(actual.distanceTo(expected) < 1e-9, `${actual.toArray()} != ${expected.toArray()}`)
}

const slopeNormal = (degrees: number): Vector3 => {
  const angle = (degrees * Math.PI) / 180
  return new Vector3(Math.sin(angle), Math.cos(angle), 0)
}

test('gentle slopes keep the full movement', () => {
  const move = new Vector3(-1, 0, 0.5)
  close(limitClimb(move, slopeNormal(20)), move)
})

test('steep slopes block the uphill component and keep sideways movement', () => {
  close(limitClimb(new Vector3(-1, 0, 0.5), slopeNormal(60)), new Vector3(0, 0, 0.5))
})

test('steep slopes still allow walking downhill', () => {
  const move = new Vector3(1, 0, 0)
  close(limitClimb(move, slopeNormal(60)), move)
})

test('the limit applies right above the maximum slope angle', () => {
  const move = new Vector3(-1, 0, 0)
  const degrees = (MAX_CLIMB_SLOPE * 180) / Math.PI
  close(limitClimb(move, slopeNormal(degrees - 0.5)), move)
  close(limitClimb(move, slopeNormal(degrees + 0.5)), new Vector3(0, 0, 0))
})

test('the original movement vector is not mutated', () => {
  const move = new Vector3(-1, 0, 0)
  limitClimb(move, slopeNormal(60))
  close(move, new Vector3(-1, 0, 0))
})
