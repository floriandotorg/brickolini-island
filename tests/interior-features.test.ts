import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { BuildingInterior } from '../src/lib/interiors/building-interior.ts'
import { type CameraPose, InfoCenterViews, interpolatePose, rotundaToView, viewCameraPose, viewPoseIn } from '../src/lib/interiors/infocenter-views.ts'
import { configureInteriorCamera, getVehicleInteriorAsset, VehicleInterior } from '../src/lib/interiors/vehicle-interior.ts'
import { VehicleTypes } from '../src/lib/vehicle-types.ts'

const box = (name: string, position: [number, number, number], color = '#ffffff'): THREE.Mesh => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial({ color }))
  mesh.name = name
  mesh.position.set(...position)
  return mesh
}

const group = (name: string, userData: Record<string, unknown>, ...children: THREE.Object3D[]): THREE.Group => {
  const value = new THREE.Group()
  value.name = name
  Object.assign(value.userData, userData)
  value.add(...children)
  return value
}

const cockpit = (): THREE.Group => {
  const paint = new THREE.MeshStandardMaterial({ color: '#00ff00' })
  const fender = box('Fender', [0.3, -0.3, -1])
  const fenderEdge = box('Fender edge', [0.45, -0.3, -1])
  fender.material = paint
  fenderEdge.material = paint
  const dots = [1, 2, 3].map(index => {
    const dot = box(`Dot ${index}`, [index * 0.05, 0.3, -1])
    dot.userData.interiorIndicator = index
    return dot
  })
  return group(
    'Cockpit',
    {},
    group('Painted', { interiorColor: 'c_dbfrfny4' }, fender, fenderEdge),
    group('Act 1', { interiorVariant: 'act1' }, group('Take off', { interiorAction: 'takeoff' }, box('Take off button', [-0.2, 0, -1]))),
    group('Act 3', { interiorVariant: 'act3' }, group('Pizza', { interiorAction: 'pizza' }, box('Pizza button', [-0.2, 0, -1])), ...dots),
    group('Wheel', { interiorSteer: 30 }, group('Hands', { interiorAction: 'exit' }, box('Hand', [0.2, 0, -1]))),
  )
}

const camera = (): THREE.PerspectiveCamera => {
  const value = new THREE.PerspectiveCamera(50, 4 / 3, 0.01, 10)
  configureInteriorCamera(value, 640, 480)
  value.updateMatrixWorld(true)
  return value
}

const ndc = (object: THREE.Object3D, view: THREE.PerspectiveCamera): [number, number] => {
  const point = object.getWorldPosition(new THREE.Vector3()).project(view)
  return [point.x, point.y]
}

test('every vehicle has a 3D interior asset when enabled', () => {
  for (const type of VehicleTypes) {
    assert.equal(getVehicleInteriorAsset(type, true), `/models/interiors/${type}.glb`)
    assert.equal(getVehicleInteriorAsset(type, false), null)
  }
})

test('variants show only the active state and hidden controls cannot be picked', async () => {
  const interior = new VehicleInterior(async () => cockpit())
  await interior.show('helicopter', true, { variants: ['act3'] })
  const model = interior.model
  assert.ok(model != null)
  model.updateMatrixWorld(true)
  assert.equal(model.getObjectByName('Act 1')?.visible, false)
  assert.equal(model.getObjectByName('Act 3')?.visible, true)
  const view = camera()
  const button = model.getObjectByName('Pizza button')
  assert.ok(button != null)
  assert.equal(interior.pick(view, ...ndc(button, view)), 'pizza')
  await interior.show('helicopter', true, { variants: ['act1'] })
  const act1 = interior.model
  assert.ok(act1 != null)
  act1.updateMatrixWorld(true)
  const takeOff = act1.getObjectByName('Take off button')
  assert.ok(takeOff != null)
  assert.equal(interior.pick(view, ...ndc(takeOff, view)), 'takeoff')
})

test('disabled actions block their controls without falling through', async () => {
  const interior = new VehicleInterior(async () => cockpit())
  await interior.show('helicopter', true, { variants: ['act3'], disabledActions: ['exit'] })
  const model = interior.model
  assert.ok(model != null)
  model.updateMatrixWorld(true)
  const hand = model.getObjectByName('Hand')
  assert.ok(hand != null)
  const view = camera()
  assert.equal(interior.pick(view, ...ndc(hand, view)), null)
})

test('customizable parts take the player color and share one painted material', async () => {
  const requested: string[] = []
  const interior = new VehicleInterior(async () => cockpit())
  await interior.show('dunecar', true, {
    paint: key => {
      requested.push(key)
      return '#ff0000'
    },
  })
  const model = interior.model
  assert.ok(model != null)
  const fender = model.getObjectByName('Fender')
  const edge = model.getObjectByName('Fender edge')
  const hand = model.getObjectByName('Hand')
  assert.ok(fender instanceof THREE.Mesh && edge instanceof THREE.Mesh && hand instanceof THREE.Mesh)
  assert.ok(fender.material instanceof THREE.MeshStandardMaterial && hand.material instanceof THREE.MeshStandardMaterial)
  assert.equal(fender.material.color.getHexString(), 'ff0000')
  assert.equal(fender.material, edge.material)
  assert.equal(hand.material.color.getHexString(), 'ffffff')
  assert.ok(requested.every(key => key === 'c_dbfrfny4'))
})

test('independently painted bodywork keeps its selected colors when the base material is shared', async () => {
  const front = box('Front', [0, 0, -1])
  const edge = box('Edge', [0, 0, -1])
  edge.material = front.material
  const interior = new VehicleInterior(async () => group('Race car', {}, group('Front paint', { interiorColor: 'front' }, front), group('Edge paint', { interiorColor: 'edge' }, edge)))
  await interior.show('racecar', true, { paint: key => (key === 'front' ? '#ff0000' : '#0000ff') })
  assert.equal(front.material.color.getHexString(), 'ff0000')
  assert.equal(edge.material.color.getHexString(), '0000ff')
})

test('indicators light up to the counter', async () => {
  const interior = new VehicleInterior(async () => cockpit())
  await interior.show('helicopter', true, { variants: ['act3'] })
  const model = interior.model
  assert.ok(model != null)
  const lit = () => [1, 2, 3].map(index => model.getObjectByName(`Dot ${index}`)?.visible)
  assert.deepEqual(lit(), [false, false, false])
  interior.setIndicators(2)
  assert.deepEqual(lit(), [true, true, false])
  interior.setIndicators(15)
  assert.deepEqual(lit(), [true, true, true])
})

test('steering groups turn smoothly with the turn input and return to rest', async () => {
  const interior = new VehicleInterior(async () => cockpit())
  await interior.show('ambul', true)
  const wheel = interior.model?.getObjectByName('Wheel')
  assert.ok(wheel != null)
  const angle = () => 2 * Math.atan2(wheel.quaternion.y, wheel.quaternion.w)
  interior.lean(1, 1 / 60)
  const first = angle()
  assert.ok(first > 0)
  for (let n = 0; n < 120; ++n) {
    interior.lean(1, 1 / 60)
  }
  assert.ok(Math.abs(angle() - THREE.MathUtils.degToRad(30)) < 1e-3)
  for (let n = 0; n < 240; ++n) {
    interior.lean(0, 1 / 60)
  }
  assert.ok(Math.abs(angle()) < 1e-3)
})

const room = (): THREE.Group => {
  const light = new THREE.Object3D()
  light.name = 'Lamp'
  light.position.set(0, 3, 0)
  light.userData.interiorLight = JSON.stringify({ type: 'spot', color: '#ffeedd', intensity: 40, angle: 25, castShadow: true })
  const ambient = new THREE.Object3D()
  ambient.userData.interiorLight = { type: 'ambient', intensity: 0.3 }
  return group(
    'Room',
    {},
    box('Wall', [0, 0, -5]),
    group('Arrow', { interiorControl: 'LeftArrow_Ctl' }, group('Arrow off', { interiorState: 'up' }, box('Arrow plate', [0, 0, -4])), group('Arrow on', { interiorState: 'down' }, box('Arrow lit', [0, 0, -4]))),
    group('Info', { interiorControl: 'Info_Ctl' }, box('Info sign', [1, 0, -4])),
    group('Led', { interiorImage: 'hospital.6' }, box('Led lit', [2, 0, -4])),
    group('Led off', { interiorImageHidden: 'hospital.6' }, box('Led unlit', [2, 0, -4])),
    light,
    ambient,
  )
}

test('building rooms create their described lights, pointing spots along the anchor', async () => {
  const interior = new BuildingInterior(async () => room())
  const model = await interior.show('/room.glb', true)
  assert.equal(interior.lights.length, 2)
  const spot = interior.lights.find(light => light instanceof THREE.SpotLight)
  assert.ok(spot instanceof THREE.SpotLight)
  assert.equal(spot.castShadow, true)
  assert.equal(spot.intensity, 40)
  assert.ok(Math.abs(spot.angle - THREE.MathUtils.degToRad(25)) < 1e-6)
  assert.ok(spot.target.position.y < spot.position.y)
  assert.equal(spot.parent?.name, 'Lamp')
  assert.equal(spot.target.parent?.name, 'Lamp')
  assert.ok(model.getObjectById(spot.id) != null)
  assert.ok(interior.lights.some(light => light instanceof THREE.AmbientLight))
  const withoutShadows = new BuildingInterior(async () => room())
  await withoutShadows.show('/room.glb', false)
  assert.ok(withoutShadows.lights.every(light => !light.castShadow))
})

test('building controls mirror pressed and visible states, images mirror visibility', async () => {
  const interior = new BuildingInterior(async () => room())
  const model = await interior.show('/room.glb', false)
  assert.ok(interior.hasControl('LeftArrow_Ctl'))
  assert.ok(!interior.hasControl('Door_Ctl'))
  const visible = (name: string) => model.getObjectByName(name)?.visible
  interior.setControl('LeftArrow_Ctl', { visible: true, pressed: true })
  assert.deepEqual([visible('Arrow off'), visible('Arrow on')], [false, true])
  interior.setControl('LeftArrow_Ctl', { visible: true, pressed: false })
  assert.deepEqual([visible('Arrow off'), visible('Arrow on')], [true, false])
  const info = model.getObjectByName('Info')
  assert.ok(info != null)
  const rest = info.position.clone()
  interior.setControl('Info_Ctl', { visible: true, pressed: true })
  assert.ok(info.position.y < rest.y)
  interior.setControl('Info_Ctl', { visible: false, pressed: false })
  assert.deepEqual(info.position, rest)
  assert.equal(info.visible, false)
  interior.setImage('hospital.6', false)
  assert.deepEqual([visible('Led'), visible('Led off')], [false, true])
  interior.setImage('hospital.6', true)
  assert.deepEqual([visible('Led'), visible('Led off')], [true, false])
  interior.clear()
  assert.equal(interior.model, null)
})

test('sleeves bend with the steering: wrist follows the wheel, shoulder stays, rest is restored', async () => {
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 8, 30), new THREE.MeshStandardMaterial())
  sleeve.name = 'Sleeve'
  sleeve.position.set(0.3, -0.5, -1)
  const wheel = group('Steering wheel', { interiorSteer: 30 }, box('Rim', [0, 0, -1]))
  wheel.position.set(0, 0, -1)
  const model = group('Car', {}, wheel, group('Arm', { interiorAction: 'exit', interiorBend: JSON.stringify({ steer: 'Steering wheel', from: [0.3, 1, -0.8], to: [0.3, 1, -0.2] }) }, sleeve))
  const interior = new VehicleInterior(async () => model)
  await interior.show('ambul', true)
  const positions = sleeve.geometry.getAttribute('position')
  const rest = Float32Array.from(positions.array)
  const ends = () => {
    let top = 0
    let bottom = 0
    for (let n = 0; n < positions.count; ++n) {
      if (positions.getY(n) > positions.getY(top)) {
        top = n
      }
      if (positions.getY(n) < positions.getY(bottom)) {
        bottom = n
      }
    }
    return { top, bottom }
  }
  const { top, bottom } = ends()
  for (let n = 0; n < 200; ++n) {
    interior.lean(1, 1 / 60)
  }
  const moved = (index: number) => Math.hypot(positions.getX(index) - rest[index * 3], positions.getY(index) - rest[index * 3 + 1], positions.getZ(index) - rest[index * 3 + 2])
  assert.ok(moved(bottom) < 1e-4, 'shoulder end stays fixed')
  const wristInModel = new THREE.Vector3().fromBufferAttribute(positions, top).add(sleeve.position)
  const expected = new THREE.Vector3(rest[top * 3], rest[top * 3 + 1], rest[top * 3 + 2]).add(sleeve.position).sub(wheel.position).applyQuaternion(wheel.quaternion).add(wheel.position)
  assert.ok(moved(top) > 0.05, 'wrist end follows the wheel')
  assert.ok(wristInModel.distanceTo(expected) < 1e-4, 'wrist stays attached to the hand')
  for (let n = 0; n < 400; ++n) {
    interior.lean(0, 1 / 60)
  }
  assert.ok(moved(top) < 1e-3 && moved(bottom) < 1e-4, 'returns to rest')
})

const samePose = (a: CameraPose, b: CameraPose): boolean => a.position.distanceTo(b.position) < 1e-6 && Math.abs(a.quaternion.angleTo(b.quaternion)) < 1e-6 && Math.abs(a.verticalFov - b.verticalFov) < 1e-6

test('turning between info center views ends exactly at the target view as seen in the shared rotunda', () => {
  for (const from of InfoCenterViews) {
    assert.ok(samePose(viewPoseIn(from, from), viewCameraPose(from)))
    for (const to of InfoCenterViews) {
      const end = viewPoseIn(to, from)
      const backInRotunda = end.position.clone().applyMatrix4(rotundaToView(from).invert())
      const targetInRotunda = viewCameraPose(to).position.applyMatrix4(rotundaToView(to).invert())
      assert.ok(backInRotunda.distanceTo(targetInRotunda) < 1e-6, `${from} to ${to}`)
    }
  }
  const from = viewCameraPose('infomain')
  const to = viewPoseIn('infoscor', 'infomain')
  const result: CameraPose = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), verticalFov: 0 }
  assert.ok(samePose(interpolatePose(from, to, 0, result), from))
  assert.ok(samePose(interpolatePose(from, to, 1, result), to))
  interpolatePose(from, to, 0.5, result)
  assert.ok(result.quaternion.angleTo(from.quaternion) > 0.1 && result.quaternion.angleTo(to.quaternion) > 0.1)
})
