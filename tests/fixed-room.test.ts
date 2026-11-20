import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createRoomShell } from '../src/lib/interiors/room-shell.ts'

test('room surfaces project the source image onto the original frame and extend beyond both edges', () => {
  const shell = createRoomShell(new THREE.Texture(), { floor: 322, ceiling: 52, depth: 9, trim: 0x234997, open: false })
  const camera = new THREE.PerspectiveCamera(50, 4 / 3)
  const wall = shell.getObjectByName('Original room')
  assert.ok(wall instanceof THREE.Mesh)
  const positions = wall.geometry.getAttribute('position')
  const uv = wall.geometry.getAttribute('uv')
  for (let n = 0; n < positions.count; ++n) {
    const projected = new THREE.Vector3().fromBufferAttribute(positions, n).project(camera)
    assert.ok(Math.abs(projected.x - (uv.getX(n) * 2 - 1)) < 0.00001)
    assert.ok(Math.abs(projected.y - (uv.getY(n) * 2 - 1)) < 0.00001)
  }
  assert.ok(shell.getObjectByName('Left wing'))
  assert.ok(shell.getObjectByName('Right wing'))
})
