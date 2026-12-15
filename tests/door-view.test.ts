import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { DOOR_END, doorViewMatrix } from '../src/lib/world/door-view.ts'

const portal = new THREE.Object3D()
portal.position.set(3, -2, 8)
portal.rotation.y = 1.1
portal.scale.setScalar(2.4)
portal.updateMatrixWorld()
const spawn = { position: new THREE.Vector3(-80, 9, -10), quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.7) }

const viewAt = (x: number, z: number) => {
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(x, DOOR_END[1], z).applyMatrix4(portal.matrixWorld)
  camera.quaternion.copy(portal.quaternion)
  camera.rotateY(Math.PI)
  camera.updateMatrixWorld()
  return doorViewMatrix(portal, spawn).multiply(camera.matrixWorld)
}

test('the last door frame matches the island eye and facing direction', () => {
  const view = viewAt(0, DOOR_END[2])
  assert.ok(new THREE.Vector3().setFromMatrixPosition(view).distanceTo(new THREE.Vector3(-80, 10.25, -10)) < 1e-6)
  assert.ok(new THREE.Vector3(0, 0, -1).transformDirection(view).distanceTo(new THREE.Vector3(0, 0, -1).applyQuaternion(spawn.quaternion)) < 1e-6)
})

test('walking forward and left in the doorway moves forward and left on the island', () => {
  const position = new THREE.Vector3().setFromMatrixPosition(viewAt(0.5, 0))
  const local = position.sub(spawn.position).applyQuaternion(spawn.quaternion.clone().invert())
  assert.ok(local.x < 0 && local.z > 0)
})
