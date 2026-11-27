import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { BuildingInterior } from '../src/lib/interiors/building-interior.ts'
import { COCKPIT_FOV, configureInteriorCamera, type InteriorAction, VehicleInterior } from '../src/lib/interiors/vehicle-interior.ts'
import type { VehicleType } from '../src/lib/vehicle-types.ts'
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
  observe: { position: [-93.375, 19.4375, -10.375], quaternion: [0.09073, 0.70126, 0.09073, -0.70126], verticalFov: 90 },
  seaview: { position: [-93.375, 19.4375, -10.375], quaternion: [-0.09073, 0.70126, 0.09073, 0.70126], verticalFov: 90 },
  elevopen: { position: [-93.3728, 19.4375, -10.3823], quaternion: [0.12856, 0, 0, -0.9917], verticalFov: 90 },
  elevdown: { position: [-93.3728, 19.4375, -10.3823], quaternion: [0, 0.99177, 0.12806, 0], verticalFov: 90 },
  elevride: { position: [-93.3728, 10.1875, -10.3823], quaternion: [0, 1, 0, 0], verticalFov: 90 },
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
  elevopen: ['ElevOpen_LeftArrow_Ctl', 'ElevOpen_RightArrow_Ctl'],
  observe: ['Observe_LeftArrow_Ctl', 'Observe_RightArrow_Ctl', 'Observe_Plane_Ctl', 'Observe_Sun_Ctl', 'Observe_Moon_Ctl', 'Observe_SkyColor_Ctl', 'Observe_LCab_Ctl', 'Observe_RCab_Ctl', 'Observe_Draw1_Ctl', 'Observe_Draw2_Ctl', 'Radio_Ctl'],
  seaview: ['SeaView_LeftArrow_Ctl', 'SeaView_RightArrow_Ctl'],
  elevdown: ['ElevDown_LeftArrow_Ctl', 'ElevDown_RightArrow_Ctl', 'ElevDown_Elevator_Ctl'],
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

const cockpitActions: Record<VehicleType, InteriorAction[]> = {
  bike: ['exit', 'horn', 'info'],
  moto: ['exit', 'info'],
  skate: ['exit'],
  ambul: ['exit', 'horn', 'info'],
  towtk: ['exit', 'horn', 'info'],
  helicopter: ['exit', 'takeoff', 'land', 'info'],
  dunecar: ['exit', 'horn', 'info'],
  jetski: ['exit', 'info'],
  racecar: ['exit'],
}

const cockpitMeters: Partial<Record<VehicleType, ('speed' | 'fuel')[]>> = {
  moto: ['speed', 'fuel'],
  ambul: ['speed', 'fuel'],
  towtk: ['speed', 'fuel'],
  dunecar: ['speed', 'fuel'],
  jetski: ['speed', 'fuel'],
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
