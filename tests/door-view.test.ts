import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { buildRotundaRoom } from '../src/lib/interiors/rooms/rotunda/hall.ts'
import { DOOR_PORTAL } from '../src/lib/interiors/rooms/rotunda/ring.ts'
import { viewCamera } from '../src/lib/interiors/rooms/rotunda/view-camera.ts'
import { advanceDoorExit, DOOR_END, DoorView, doorViewMatrix, islandBlend } from '../src/lib/world/door-view.ts'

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

test('the island surface covers the tiled floor and the view beyond the threshold', () => {
  const view = new DoorView()
  const anchor = new THREE.Group()
  view.attach(anchor)
  anchor.updateMatrixWorld()
  for (const z of [-6.5, 0, 1.15, 2, DOOR_END[2]]) {
    const eye = new THREE.Vector3(0, 1.5, z)
    for (const y of [-0.18, 0, 0.02]) {
      const ray = new THREE.Raycaster(eye, new THREE.Vector3(0, y, 1).normalize())
      const hit = ray.intersectObject(anchor)[0]
      assert.ok(hit && hit.point.y > 0 && hit.point.z > 1.1)
    }
  }
  view.dispose()
  assert.equal(anchor.children.length, 0)
})

test('the island draws over the hall floor without adding box corners to screen-space shadows', () => {
  const { room } = buildRotundaRoom('infodoor', 1, 'act')
  const anchor = room.getObjectByName(DOOR_PORTAL)
  const floor = room.getObjectByName('floor')
  assert.ok(anchor && floor)
  const view = new DoorView()
  view.attach(anchor)
  const surface = anchor.getObjectByName('island through revolving door')
  assert.ok(surface instanceof THREE.Mesh)
  assert.equal(surface.material.depthWrite, false)
  assert.equal(surface.material.depthTest, true)
  assert.equal(surface.material.transparent, false)
  assert.ok(surface.renderOrder > floor.renderOrder)
  view.dispose()
})

test('the rotunda camera sees the island through both panes before the hall floor', () => {
  const { room } = buildRotundaRoom('infodoor', 1, 'act')
  const anchor = room.getObjectByName(DOOR_PORTAL)
  assert.ok(anchor)
  const view = new DoorView()
  view.attach(anchor)
  room.updateMatrixWorld(true)
  const ray = new THREE.Raycaster()
  for (const y of [-0.13, 0, 0.2]) {
    ray.setFromCamera(new THREE.Vector2(0.1, y), viewCamera('infodoor'))
    const hits = ray.intersectObject(room, true).filter(hit => hit.object instanceof THREE.Mesh && (!hit.object.material.transparent || hit.object.material.name === 'revolving glass'))
    for (const hit of hits.slice(0, 2)) {
      assert.ok(hit.object instanceof THREE.Mesh && hit.object.material instanceof THREE.ShaderMaterial)
      assert.equal(hit.object.material.name, 'revolving glass')
      assert.ok(hit.object.material.uniforms.preview.value instanceof THREE.Texture)
    }
    assert.equal(hits[2].object.parent, anchor)
  }
  view.dispose()
})

test('walking starts immediately and stays behind the glass until the island is ready', () => {
  const beginning = advanceDoorExit(0, 0.1, false)
  assert.ok(beginning > 0)
  const waiting = advanceDoorExit(beginning, 2, false)
  assert.ok(waiting < 1)
  assert.equal(islandBlend(waiting), 0)
  assert.equal(advanceDoorExit(waiting, 1, false), waiting)
  assert.ok(islandBlend(advanceDoorExit(waiting, 0.1, true)) > 0)
  assert.equal(islandBlend(0.82), 1)
  assert.equal(advanceDoorExit(waiting, 2, true), 1)
})

test('all four panes follow the hall reflection and the doorway as it switches to the live island', () => {
  const { room } = buildRotundaRoom('infodoor', 1, 'act')
  const anchor = room.getObjectByName(DOOR_PORTAL)
  assert.ok(anchor)
  const scene = new THREE.Scene()
  scene.add(room)
  scene.environment = new THREE.CubeTexture()
  scene.environmentRotation.y = Math.PI / 2
  const view = new DoorView()
  view.attach(anchor, scene)
  const surface = anchor.getObjectByName('island through revolving door')
  assert.ok(surface instanceof THREE.Mesh)
  const panes: THREE.ShaderMaterial[] = []
  room.traverse(object => {
    if (object instanceof THREE.Mesh && object.material instanceof THREE.ShaderMaterial && object.material.name === 'revolving glass') {
      panes.push(object.material)
    }
  })
  assert.equal(panes.length, 4)
  for (const pane of panes) {
    assert.equal(pane.uniforms.hall.value, scene.environment)
    const reflected = new THREE.Vector3(1, 0, 0).applyEuler(scene.environmentRotation).applyMatrix3(pane.uniforms.toHall.value)
    assert.ok(reflected.distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-6)
    assert.equal(pane.uniforms.island, surface.material.uniforms.island)
    assert.equal(pane.uniforms.blend, surface.material.uniforms.blend)
  }
  surface.material.uniforms.blend.value = 1
  view.reset()
  assert.equal(panes[0].uniforms.blend.value, 0)
  view.dispose()
})
