import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { BuildingInterior } from '../src/lib/interiors/building-interior.ts'
import { chamferedProfile, profileSweep } from '../src/lib/interiors/kit/geometry.ts'
import { DecalBook } from '../src/lib/interiors/rooms/bays/decal-book.ts'
import { ARRIVAL_Z, CABINET_FRONT_X, CABINET_X, DECK_CAMERA_HEIGHT, DECK_HALF_X, DECK_HALF_Z, DECK_ORIGIN, DOORSTEP_Z, ELEVATOR_AXIS_Z, isWalkable, RIDE_X, RIDE_Z, TELESCOPE_X, TELESCOPE_Z } from '../src/lib/interiors/rooms/deck/layout.ts'
import { monkeyStage } from '../src/lib/interiors/rooms/deck/monkey.ts'
import { monkeyRoute } from '../src/lib/interiors/rooms/deck/monkey-route.ts'
import { roomWorld } from '../src/lib/interiors/rooms/index.ts'
import { COCKPIT_FOV, configureInteriorCamera, type InteriorAction, VehicleInterior } from '../src/lib/interiors/vehicle-interior.ts'
import { type VehicleType, VehicleTypes } from '../src/lib/vehicle-types.ts'
import type { WorldName } from '../src/lib/world/world.ts'

interface Camera {
  position: [number, number, number]
  quaternion: [number, number, number, number]
  verticalFov: number
}

const fromHorizontal = (horizontalFov: number): number => (2 * Math.atan(Math.tan((horizontalFov * Math.PI) / 360) / (4 / 3)) * 180) / Math.PI

const cameras: Partial<Record<WorldName, Camera>> = {
  hospital: { position: [1.8125, 0.7812, -8.5], quaternion: [-0.01504, 0.96773, 0.05954, 0.24439], verticalFov: fromHorizontal(47) },
  police: { position: [-5.6094, 0.7397, -7.8326], quaternion: [0.01764, 0.948, 0.05338, -0.31326], verticalFov: fromHorizontal(41) },
  garage: { position: [2, -0.125, -8.0625], quaternion: [-0.00133, 0.99867, 0.03787, 0.03504], verticalFov: fromHorizontal(46) },
  infomain: { position: [1.5946, 0.8307, -11.5418], quaternion: [0.00001, 0.99908, 0.04298, -0.00016], verticalFov: fromHorizontal(63) },
  infodoor: { position: [0.054, 0.4629, -16.0743], quaternion: [0.00013, 0.99752, 0.07029, -0.00192], verticalFov: fromHorizontal(62) },
  infoscor: { position: [2.47, -0.5354, -10.9373], quaternion: [-0.00023, 0.99938, 0.00674, 0.03467], verticalFov: fromHorizontal(40) },
  elevbott: { position: [0.0958, 0.5639, -14.9837], quaternion: [-0.00021, 0.99289, 0.119, 0.00176], verticalFov: fromHorizontal(62) },
  regbook: { position: [1.5946, 0.8307, -11.5418], quaternion: [0.00001, 0.99908, 0.04298, -0.00016], verticalFov: fromHorizontal(63) },
  histbook: { position: [2.479, -0.492, -10.937], quaternion: [-0.00031, 0.99935, 0.00874, 0.03508], verticalFov: fromHorizontal(40) },
  copter: { position: [1.1054, 4.3264, -11.144], quaternion: [0.00357, 0.98317, 0.18163, -0.01934], verticalFov: fromHorizontal(41) },
  dunecar: { position: [1.1054, -0.1774, -9.3294], quaternion: [0.00178, 0.99706, 0.07258, -0.02441], verticalFov: fromHorizontal(41) },
  jetski: { position: [1.3762, -0.1366, -9.33], quaternion: [-0.00005, 0.99726, 0.07392, 0.00072], verticalFov: fromHorizontal(43) },
  racecar: { position: [-0.4216, 2.5624, -9.6933], quaternion: [0.00181, 0.99696, 0.07391, -0.02442], verticalFov: fromHorizontal(41) },
  polidoor: { position: [-73.7014, 2.25, -88.9132], quaternion: [0, 0.8401, 0, -0.54244], verticalFov: 90 },
  garadoor: { position: [-31.6944, 1.25, -2.814], quaternion: [0, 0.93796, 0, -0.34673], verticalFov: 90 },
  observe: { position: [DECK_ORIGIN.x + CABINET_X, DECK_CAMERA_HEIGHT, DECK_ORIGIN.z], quaternion: [0.09073, 0.70126, 0.09073, -0.70126], verticalFov: 90 },
  elevride: { position: [RIDE_X, 10.1875, RIDE_Z], quaternion: [0, 1, 0, 0], verticalFov: 90 },
}

const states = (name: string, count: number): string[] => Array.from({ length: count }, (_, n) => `${name}#${n + 1}`)

const controls: Partial<Record<WorldName, string[]>> = {
  hospital: ['Info_Ctl', 'Door_Ctl'],
  police: ['LeftArrow_Ctl', 'RightArrow_Ctl', 'Info_Ctl', 'Door_Ctl', 'Donut_Ctl', 'Radio_Ctl'],
  polidoor: ['PoliDoor_LeftArrow_Ctl', 'PoliDoor_RightArrow_Ctl', 'PoliDoor_Door_Ctl'],
  garage: ['LeftArrow_Ctl', 'RightArrow_Ctl', 'Info_Ctl', 'Buggy_Ctl', 'Radio_Ctl'],
  garadoor: ['GaraDoor_LeftArrow_Ctl', 'GaraDoor_RightArrow_Ctl', 'GaraDoor_Door_Ctl'],
  infomain: ['LeftArrow_Ctl', 'RightArrow_Ctl', 'BigInfo_Ctl', 'Radio_Ctl', 'Book_Ctl', 'Door_Ctl', 'Info_Ctl', 'Boat_Ctl', 'Race_Ctl', 'Pizza_Ctl', 'Gas_Ctl', 'Med_Ctl', 'Cop_Ctl', 'Mama_Ctl', 'Papa_Ctl', 'Pepper_Ctl', 'Nick_Ctl', 'Laura_Ctl'],
  infodoor: ['LeftArrow_Ctl', 'RightArrow_Ctl', 'Info_Ctl', 'Door_Ctl'],
  infoscor: ['LeftArrow_Ctl', 'RightArrow_Ctl', 'Book_Ctl', ...states('LegoBox_Ctl', 3)],
  elevbott: ['LeftArrow_Ctl', 'RightArrow_Ctl', 'ElevBott_Elevator_Ctl'],
  regbook: [...states('Alphabet_Ctl', 28), 'Check0_Ctl', 'Check1_Ctl', 'Check2_Ctl', 'Check3_Ctl', 'Check4_Ctl', 'Check5_Ctl', 'Check6_Ctl', 'Check7_Ctl', 'Check8_Ctl', 'Check9_Ctl'],
  observe: ['Observe_Plane_Ctl', 'Observe_Sun_Ctl', 'Observe_Moon_Ctl', 'Observe_SkyColor_Ctl', 'Observe_LCab_Ctl', 'Observe_RCab_Ctl', 'Observe_Draw1_Ctl', 'Observe_Draw2_Ctl', 'Radio_Ctl'],
  elevride: ['ElevRide_Info_Ctl', 'ElevRide_Two_Ctl', 'ElevRide_Three_Ctl'],
  copter: ['ShelfUp_Ctl', 'Platform_Ctl', 'Info_Ctl', 'Exit_Ctl'],
  dunecar: ['ShelfUp_Ctl', 'Platform_Ctl', 'Info_Ctl', 'Exit_Ctl'],
  jetski: ['ShelfUp_Ctl', 'Platform_Ctl', 'Info_Ctl', 'Exit_Ctl'],
  racecar: ['ShelfUp_Ctl', 'Platform_Ctl', 'Info_Ctl', 'Exit_Ctl'],
}

const aspects = [4 / 3, 16 / 9, 21 / 9, 9 / 16]

const configure = (camera: THREE.PerspectiveCamera, view: Camera, aspect: number): void => {
  camera.position.set(...view.position)
  camera.quaternion.set(...view.quaternion)
  camera.aspect = aspect
  const tangent = Math.tan((view.verticalFov * Math.PI) / 360)
  camera.fov = aspect >= 4 / 3 ? view.verticalFov : (2 * Math.atan((tangent * 4) / 3 / aspect) * 180) / Math.PI
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
}

const isTriple = (value: unknown): value is [number, number, number] => Array.isArray(value) && value.length === 3 && value.every(entry => typeof entry === 'number')

const roomCamera = (value: unknown): { position: [number, number, number]; target: [number, number, number]; fov: number; shift: number; roll: number } | null => {
  if (value == null || typeof value !== 'object' || !('position' in value) || !('target' in value) || !('fov' in value) || !isTriple(value.position) || !isTriple(value.target) || typeof value.fov !== 'number') {
    return null
  }
  const shift = 'shift' in value && typeof value.shift === 'number' ? value.shift : 0
  const roll = 'roll' in value && typeof value.roll === 'number' ? value.roll : 0
  return { position: value.position, target: value.target, fov: value.fov, shift, roll }
}

const configureRoomCamera = (camera: THREE.PerspectiveCamera, model: THREE.Object3D, aspect: number): boolean => {
  const view = roomCamera(model.userData.camera)
  if (view == null) {
    return false
  }
  camera.position.set(...view.position)
  camera.up.set(0, 1, 0)
  camera.lookAt(...view.target)
  camera.rotateZ(view.roll)
  camera.aspect = aspect
  const tangent = Math.tan((view.fov * Math.PI) / 360)
  camera.fov = aspect >= 4 / 3 ? view.fov : (2 * Math.atan((tangent * 4) / 3 / aspect) * 180) / Math.PI
  if (view.shift !== 0) {
    const scale = tangent / Math.tan((camera.fov * Math.PI) / 360)
    camera.setViewOffset(1000 * aspect, 1000, 0, view.shift * scale * 500, 1000 * aspect, 1000)
  } else {
    camera.clearViewOffset()
  }
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
  return true
}

const samplePoints = (object: THREE.Object3D): THREE.Vector3[] => {
  const points: THREE.Vector3[] = []
  object.updateWorldMatrix(true, true)
  points.push(new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3()))
  object.traverse(child => {
    if (child instanceof THREE.Mesh && child.visible) {
      const positions = child.geometry.getAttribute('position')
      const step = Math.max(1, Math.floor(positions.count / 24))
      for (let n = 0; n < positions.count; n += step) {
        points.push(new THREE.Vector3().fromBufferAttribute(positions, n).applyMatrix4(child.matrixWorld))
      }
      child.geometry.computeBoundingBox()
      const box = child.geometry.boundingBox
      if (box != null) {
        points.push(box.getCenter(new THREE.Vector3()).applyMatrix4(child.matrixWorld))
      }
    }
  })
  return points
}

const controlKey = (value: unknown): string | null => {
  if (value == null || typeof value !== 'object' || !('name' in value) || typeof value.name !== 'string') {
    return null
  }
  return 'state' in value && typeof value.state === 'number' ? `${value.name}#${value.state}` : value.name
}

const isPickable = (interior: BuildingInterior, camera: THREE.PerspectiveCamera, key: string): boolean => {
  const model = interior.model
  if (model == null) {
    return false
  }
  const targets: THREE.Object3D[] = []
  model.traverse(object => {
    if (controlKey(object.userData.control) === key) {
      targets.push(object)
    }
  })
  const [name, state] = key.split('#')
  for (const target of targets) {
    for (const point of samplePoints(target)) {
      const ndc = point.clone().project(camera)
      if (Math.abs(ndc.x) > 0.995 || Math.abs(ndc.y) > 0.995 || ndc.z > 1) {
        continue
      }
      const picked = interior.pick(camera, ndc.x, ndc.y, () => true)
      if (picked?.name === name && (state == null || picked.state === Number(state))) {
        return true
      }
    }
  }
  return false
}

for (const [world, expected] of Object.entries(controls)) {
  test(`${world}: every original control is a clickable 3D object at every aspect ratio`, async context => {
    const view = cameras[world as WorldName]
    const interior = new BuildingInterior()
    const model = await interior.show(world as WorldName, { act: 1 })
    if (model == null || view == null) {
      context.skip('no 3D room yet')
      return
    }
    model.updateMatrixWorld(true)
    const camera = new THREE.PerspectiveCamera()
    for (const aspect of aspects) {
      if (!configureRoomCamera(camera, model, aspect)) {
        configure(camera, view, aspect)
      }
      for (const key of expected ?? []) {
        assert.ok(isPickable(interior, camera, key), `${key} not clickable at aspect ${aspect.toFixed(2)}`)
      }
    }
    interior.clear()
  })
}

test('copter: the book opens to four clickable decals for each part and closes on deselection', async context => {
  const interior = new BuildingInterior()
  context.after(() => interior.clear())
  const room = await interior.show('copter', { act: 1 })
  const view = cameras.copter
  assert.ok(room && view)
  const book = room.getObjectByName('decal book')
  const cover = room.getObjectByName('decal cover')
  assert.ok(book instanceof DecalBook && cover)
  const closed = cover.rotation.y
  const camera = new THREE.PerspectiveCamera()
  const select = (control: string | null): void => {
    book.traverse(object => {
      if (typeof object.userData.visibleWithControl === 'string') {
        object.visible = object.userData.visibleWithControl === control
      }
    })
  }
  for (const control of ['Decals_Ctl', 'Decals_Ctl1', 'Decals_Ctl2']) {
    select(control)
    book.update(0.1)
    assert.notEqual(cover.rotation.y, closed)
    book.update(0.4)
    room.updateMatrixWorld(true)
    for (const aspect of aspects) {
      configure(camera, view, aspect)
      for (const key of states(control, 4)) {
        assert.ok(isPickable(interior, camera, key), `${key} not clickable at aspect ${aspect}`)
      }
    }
    select(null)
    book.update(0.5)
    assert.equal(cover.rotation.y, closed)
  }
})

test('the deck views share the one walkable deck', () => {
  for (const world of ['elevopen', 'seaview', 'elevdown', 'observe'] as const) {
    assert.equal(roomWorld(world), 'observe')
  }
  assert.equal(roomWorld('hospital'), 'hospital')
})

test('the deck walk area keeps the visitor on the floor and out of the furniture', () => {
  assert.ok(isWalkable(0, 0))
  assert.ok(isWalkable(0, ARRIVAL_Z), 'arriving from the elevator')
  assert.ok(isWalkable(0, DOORSTEP_Z), 'in front of the elevator')
  assert.ok(isWalkable(CABINET_FRONT_X - 0.6, 0), 'in front of the cabinet')
  assert.ok(!isWalkable(CABINET_FRONT_X + 0.2, 0), 'inside the cabinet')
  assert.ok(!isWalkable(0, ELEVATOR_AXIS_Z), 'inside the elevator housing')
  assert.ok(!isWalkable(TELESCOPE_X, TELESCOPE_Z), 'inside the telescope')
  assert.ok(!isWalkable(DECK_HALF_X, 0), 'on the railing')
  assert.ok(!isWalkable(0, -DECK_HALF_Z), 'on the railing')
  assert.ok(!isWalkable(DECK_HALF_X - 0.6, -DECK_HALF_Z + 0.6), 'beyond the rounded corner')
})

test('the monkey runs its lap on the open deck floor and returns to its den', async () => {
  const interior = new BuildingInterior()
  const model = await interior.show('observe', { act: 1 })
  assert.ok(model != null)
  model.updateMatrixWorld(true)
  const stage = monkeyStage(model)
  assert.ok(stage != null)
  assert.ok(!isWalkable(stage.den.x, stage.den.z), 'the den is inside the cabinet')
  assert.ok(stage.sill.x < stage.den.x, 'the door faces the deck')
  let routes = 0
  for (let x = -DECK_HALF_X; x <= DECK_HALF_X; x += 0.4) {
    for (let z = -DECK_HALF_Z; z <= DECK_HALF_Z; z += 0.4) {
      if (!isWalkable(x, z)) {
        continue
      }
      ++routes
      const route = monkeyRoute(stage.den, stage.sill, { x, z })
      assert.ok(route.length > 5 && route.length < 16, `lap of ${route.length.toFixed(1)} m around ${x.toFixed(1)}, ${z.toFixed(1)}`)
      assert.ok(Math.abs(route.heightAt(0) - stage.den.y) < 1e-6)
      assert.ok(Math.abs(route.heightAt(route.length) - stage.den.y) < 1e-6)
      for (let n = 0; n <= 200; ++n) {
        const point = route.curve.getPointAt(n / 200)
        const height = route.heightAt((n / 200) * route.length)
        assert.ok(height >= 0, 'never below the floor')
        if (n === 0 || n === 200) {
          assert.ok(Math.hypot(point.x - stage.den.x, point.z - stage.den.z) < 1e-6, 'starts and ends in the den')
        }
        if (point.x < stage.sill.x - 0.4) {
          assert.ok(isWalkable(point.x, point.z, 0.25), `off the floor at ${point.x.toFixed(2)}, ${point.z.toFixed(2)} around ${x.toFixed(1)}, ${z.toFixed(1)}`)
        } else {
          assert.ok(Math.abs(point.z - stage.den.z) < 0.3, 'passes through the door')
        }
      }
    }
  }
  assert.ok(routes > 100)
  interior.clear()
})

test('a swept profile is a closed solid with outward facing triangles', () => {
  const path = [new THREE.Vector2(0, 0), new THREE.Vector2(1, 0), new THREE.Vector2(2, 0.4), new THREE.Vector2(3, 1.2)]
  const geometry = profileSweep(path, chamferedProfile(0.2, 0.1), 1)
  const positions = geometry.getAttribute('position')
  const index = geometry.getIndex()
  assert.ok(index != null)
  const [a, b, c, normal, middle] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  let volume = 0
  for (let n = 0; n < index.count; n += 3) {
    a.fromBufferAttribute(positions, index.getX(n))
    b.fromBufferAttribute(positions, index.getX(n + 1))
    c.fromBufferAttribute(positions, index.getX(n + 2))
    volume += a.dot(normal.crossVectors(b, c)) / 6
    middle.copy(a).add(b).add(c).divideScalar(3)
    assert.ok(Math.abs(middle.y - 1) <= 0.05 + 1e-6)
  }
  assert.ok(volume > 0.04 && volume < 0.08, `volume ${volume}`)
})

const cockpitActions: Record<VehicleType, InteriorAction[]> = {
  bike: ['exit', 'horn', 'info'],
  moto: ['exit', 'info'],
  skate: ['exit'],
  ambul: ['exit', 'horn', 'info'],
  towtk: ['exit', 'horn', 'info'],
  helicopter: ['exit', 'takeoff', 'land', 'info'],
  dunecar: ['exit', 'horn', 'info'],
  jetski: ['exit', 'info'],
  racecar: ['exit', 'horn', 'info'],
}

const cockpitMeters: Partial<Record<VehicleType, ('speed' | 'fuel')[]>> = {
  moto: ['speed', 'fuel'],
  ambul: ['speed', 'fuel'],
  towtk: ['speed', 'fuel'],
  dunecar: ['speed', 'fuel'],
  jetski: ['speed', 'fuel'],
  racecar: ['speed', 'fuel'],
}

const pickableActions = (interior: VehicleInterior, camera: THREE.PerspectiveCamera): Set<InteriorAction> => {
  const found = new Set<InteriorAction>()
  const model = interior.model
  if (model == null) {
    return found
  }
  model.updateMatrixWorld(true)
  const targets: THREE.Object3D[] = []
  model.traverse(object => {
    if (typeof object.userData.action === 'string') {
      targets.push(object)
    }
  })
  for (const target of targets) {
    for (const point of samplePoints(target)) {
      const ndc = point.clone().project(camera)
      if (Math.abs(ndc.x) > 0.995 || Math.abs(ndc.y) > 0.995 || ndc.z > 1) {
        continue
      }
      const action = interior.pick(camera, ndc.x, ndc.y)
      if (action != null) {
        found.add(action)
      }
    }
  }
  return found
}

for (const [type, actions] of Object.entries(cockpitActions)) {
  test(`${type} cockpit: actions are clickable and meters exist at every aspect ratio`, async context => {
    const interior = new VehicleInterior()
    const variants = type === 'helicopter' ? ['act1'] : type === 'skate' ? ['pizza'] : []
    if (!(await interior.show(type as VehicleType, true, { variants }))) {
      context.skip('no 3D cockpit yet')
      return
    }
    const camera = new THREE.PerspectiveCamera(COCKPIT_FOV, 4 / 3, 0.01, 10)
    const model = interior.model
    assert.ok(model != null)
    camera.add(model)
    for (const [width, height] of [
      [640, 480],
      [1920, 1080],
      [2560, 1080],
      [600, 1000],
    ]) {
      camera.aspect = width / height
      configureInteriorCamera(camera, width, height, interior.frameWidth)
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld(true)
      const found = pickableActions(interior, camera)
      for (const action of actions) {
        assert.ok(found.has(action), `${action} not clickable at ${width}x${height}`)
      }
    }
    const meters = new Set<string>()
    model.traverse(object => {
      if (typeof object.userData.meter === 'string') {
        meters.add(object.userData.meter)
      }
    })
    for (const meter of cockpitMeters[type as VehicleType] ?? []) {
      assert.ok(meters.has(meter), `${meter} meter missing`)
    }
    interior.clear()
  })
}

test('helicopter act 3 cockpit offers pizza, donut and info and hides the exit', async context => {
  const interior = new VehicleInterior()
  if (!(await interior.show('helicopter', true, { variants: ['act3'], disabledActions: ['exit'] }))) {
    context.skip('no 3D cockpit yet')
    return
  }
  const camera = new THREE.PerspectiveCamera(COCKPIT_FOV, 4 / 3, 0.01, 10)
  const model = interior.model
  assert.ok(model != null)
  camera.add(model)
  configureInteriorCamera(camera, 640, 480, interior.frameWidth)
  camera.updateMatrixWorld(true)
  const found = pickableActions(interior, camera)
  for (const action of ['pizza', 'donut', 'info'] as const) {
    assert.ok(found.has(action), `${action} not clickable`)
  }
  assert.ok(!found.has('exit'))
  interior.clear()
})

test('only two-wheelers lean into turns', async () => {
  const interior = new VehicleInterior()
  for (const type of VehicleTypes) {
    await interior.show(type, true)
    interior.drive(1, 0.1, 0)
    assert.ok(interior.model)
    assert.equal(Math.abs(interior.model.rotation.z), 0)
    if (type === 'bike' || type === 'moto') {
      const bars = interior.model.getObjectByName('steering')
      assert.ok(bars && bars.rotation.y > 0)
      const parked = bars.rotation.y
      interior.drive(1, 1, 20)
      assert.ok(bars.rotation.y < parked)
    } else {
      interior.drive(1, 1, 20)
    }
    assert.equal(interior.model.rotation.z !== 0, type === 'bike' || type === 'moto', type)
  }
  interior.dispose()
})

for (const type of ['dunecar', 'racecar', 'ambul', 'towtk'] as const) {
  test(`${type} front wheels steer and roll with signed travel`, async () => {
    const interior = new VehicleInterior()
    await interior.show(type, true)
    assert.ok(interior.model)
    const wheels = interior.model.getObjectsByProperty('name', 'rolling wheel')
    assert.equal(wheels.length, 2)
    interior.drive(1, 0.1, 0)
    for (const wheel of wheels) {
      assert.ok(wheel.parent && wheel.parent.rotation.y > 0)
      assert.equal(wheel.rotation.x, 0)
    }
    interior.drive(1, 0.1, 2)
    for (const wheel of wheels) {
      assert.ok(wheel.parent && wheel.parent.rotation.y > 0)
      assert.ok(wheel.rotation.x < 0)
    }
    const angle = wheels[0].rotation.x
    interior.drive(0, 0.1, 0)
    assert.equal(wheels[0].rotation.x, angle)
    interior.drive(0, 0.2, -1)
    for (const wheel of wheels) {
      assert.ok(Math.abs(wheel.rotation.x) < 1e-8)
    }
    interior.dispose()
  })
}
