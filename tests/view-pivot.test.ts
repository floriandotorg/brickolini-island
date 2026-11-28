import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { indoorLights } from '../src/lib/interiors/kit/indoor.ts'
import { createLayout, framePose, frameToWorld, type PivotLayout, pivotLayout, transformPose, turnPose, turnSweep, type ViewPose, yawOf } from '../src/lib/interiors/rooms/pivot.ts'

const pose = (position: [number, number, number], yaw: number, pitch: number, fov: number): ViewPose => ({
  position: new THREE.Vector3(...position),
  quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')),
  fov,
})

const forward = (quaternion: THREE.Quaternion): THREE.Vector3 => new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion)

const sample = (): PivotLayout =>
  createLayout({
    mainView: pose([-5, 1, -8], 2.5, -0.1, 30),
    mainFloor: -1,
    doorView: pose([-70, 2.25, -90], -1.2, 0, 40),
    frameToDoor: new THREE.Matrix4().makeTranslation(-60, 1, -80).multiply(new THREE.Matrix4().makeRotationY(0.7)),
    frameFloor: 0.25,
    scale: 0.5,
  })

test('both views share one standpoint and one floor in the room frame', () => {
  const layout = sample()
  const main = framePose(layout, 'main')
  const door = framePose(layout, 'door')
  assert.ok(Math.abs(main.position.x - door.position.x) < 1e-6)
  assert.ok(Math.abs(main.position.z - door.position.z) < 1e-6)
  assert.ok(Math.abs(door.position.y - 1.25) < 1e-6)
  assert.ok(Math.abs(main.position.y - (0.25 + 2 * 0.5)) < 1e-6)
  const floor = new THREE.Vector3(3, -1, 4).applyMatrix4(layout.frameToMain.clone().invert())
  assert.ok(Math.abs(floor.y - 0.25) < 1e-6)
})

test('each world sees its own view through its original camera', () => {
  const layout = sample()
  for (const view of ['main', 'door'] as const) {
    const original = view === 'main' ? layout.mainView : layout.doorView
    const rest = transformPose(frameToWorld(layout, view), turnPose(layout, view))
    assert.ok(rest.position.distanceTo(original.position) < 1e-6)
    assert.ok(forward(rest.quaternion).angleTo(forward(original.quaternion)) < 1e-6)
    assert.equal(rest.fov, original.fov)
  }
})

test('a turn sweeps through the chosen side and ends on the other view', () => {
  const layout = sample()
  const left = turnSweep(layout, 'door', 'main', 'left')
  const right = turnSweep(layout, 'door', 'main', 'right')
  assert.ok(left > 0 && right < 0)
  assert.ok(Math.abs(left - right - Math.PI * 2) < 1e-6)
  assert.ok(Math.abs(turnSweep(layout, 'main', 'door', 'right') + left) < 1e-6)
  const start = framePose(layout, 'door')
  const end = framePose(layout, 'main')
  for (const side of ['left', 'right'] as const) {
    assert.ok(forward(turnPose(layout, 'door', 'main', side, 0).quaternion).angleTo(forward(start.quaternion)) < 1e-6)
    assert.ok(forward(turnPose(layout, 'door', 'main', side, 1).quaternion).angleTo(forward(end.quaternion)) < 1e-6)
  }
  const half = turnPose(layout, 'door', 'main', 'left', 0.5)
  assert.ok(Math.abs(THREE.MathUtils.euclideanModulo(yawOf(half.quaternion) - yawOf(start.quaternion), Math.PI * 2) - left / 2) < 1e-6)
  assert.equal(half.fov, 35)
  assert.ok(Math.abs(half.position.y - (start.position.y + end.position.y) / 2) < 1e-6)
})

test('a turn handed over between the worlds continues at the same pose', () => {
  const layout = sample()
  const leaving = turnPose(layout, 'door', 'main', 'left', 0.5)
  const arriving = turnPose(layout, 'main', 'door', 'right', 0.5)
  assert.ok(leaving.position.distanceTo(arriving.position) < 1e-6)
  assert.ok(forward(leaving.quaternion).angleTo(forward(arriving.quaternion)) < 1e-6)
})

test('the stations place the desk and the workshop behind the door views', () => {
  for (const station of ['police', 'garage'] as const) {
    const layout = pivotLayout(station)
    const main = forward(framePose(layout, 'main').quaternion).setY(0).normalize()
    const door = forward(framePose(layout, 'door').quaternion).setY(0).normalize()
    assert.ok(main.dot(door) < -0.7)
    assert.ok(main.z > 0.7)
  }
})

test('indoorLights keeps only the lamps of the room', () => {
  const source = THREE.ShaderChunk.lights_fragment_begin
  const indoor = indoorLights(source)
  assert.ok(!indoor.includes('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'))
  assert.ok(!indoor.includes('#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )'))
  assert.ok(!indoor.includes('getAmbientLightIrradiance( ambientLightColor )'))
  assert.ok(indoor.includes('#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )'))
  assert.ok(indoor.includes('getHemisphereLightIrradiance'))
})
