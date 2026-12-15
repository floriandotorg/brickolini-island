import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { CityLights, cityGlow, suspendCityLights } from '../src/lib/world/city-lights.ts'

const part = (materialName: string, x: number, y: number, z: number): THREE.Mesh => {
  const material = new THREE.MeshStandardMaterial()
  material.name = materialName
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material)
  mesh.position.set(x, y, z)
  return mesh
}

const town = (): { scene: THREE.Scene; world: THREE.Group; house: THREE.Group; lamp: THREE.Group; lights: CityLights } => {
  const scene = new THREE.Scene()
  const world = new THREE.Group()
  const house = new THREE.Group()
  const window = part('windo blue', 0, 1, 0.6)
  window.geometry = new THREE.PlaneGeometry()
  house.add(part('lego red', 0, 1, 0), window)
  const lamp = new THREE.Group()
  lamp.position.set(20, 0, 0)
  lamp.add(part('lego green', 0, 2, 0), part('lego yelo fl cl', 1.5, 4, 0))
  world.add(house, lamp)
  scene.add(world)
  scene.updateMatrixWorld(true)
  return { scene, world, house, lamp, lights: new CityLights(scene, () => [world]) }
}

const overlays = (root: THREE.Object3D): THREE.Mesh[] => {
  const found: THREE.Mesh[] = []
  root.traverse(object => {
    if (object instanceof THREE.Mesh && object.userData.cityLight === true) {
      found.push(object)
    }
  })
  return found
}

const cityLights = (scene: THREE.Scene): THREE.PointLight[] => scene.children.filter(object => object instanceof THREE.PointLight)

test('city lights stay off by day and come on with the night', () => {
  assert.equal(cityGlow(0), 0)
  assert.equal(cityGlow(1), 1)
  assert.ok(cityGlow(0.5) > 0 && cityGlow(0.5) < 1)
  const { scene, world, lights } = town()
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(18, 2, 6)
  lights.update(1, 0, camera)
  assert.equal(overlays(world).length, 0)
  assert.ok(cityLights(scene).every(light => light.intensity === 0))
  lights.update(1, 1, camera)
  assert.equal(overlays(world).length, 2, 'the window and the lamp head glow, the wall and the pole do not')
  assert.ok(overlays(world).every(overlay => overlay.material instanceof THREE.MeshBasicMaterial && overlay.material.visible))
  const lit = cityLights(scene).filter(light => light.intensity > 0)
  assert.equal(lit.length, 2)
  lights.update(1, 0, camera)
  assert.ok(cityLights(scene).every(light => light.intensity === 0))
  assert.ok(overlays(world).every(overlay => overlay.material instanceof THREE.MeshBasicMaterial && !overlay.material.visible))
  lights.dispose()
  assert.equal(overlays(scene).length, 0)
  assert.equal(cityLights(scene).length, 0)
})

test('lamps and windows illuminate geometry with finite inverse-square lights, not ground meshes', () => {
  const { scene, lights } = town()
  const camera = new THREE.PerspectiveCamera()
  lights.update(1, 1, camera)
  assert.ok(!scene.children.some(object => object instanceof THREE.Mesh))
  const lit = cityLights(scene).filter(light => light.intensity > 0)
  assert.equal(lit.length, 2)
  assert.ok(lit.every(light => light.decay === 2 && light.distance > 0 && Number.isFinite(light.distance)))
  const lamp = lit.find(light => light.position.x > 20)
  const window = lit.find(light => light.position.x === 0)
  assert.ok(lamp && window)
  assert.ok(lamp.position.distanceTo(new THREE.Vector3(21.5, 4, 0)) < 0.6)
  assert.equal(window.position.y, 1)
  assert.ok(window.position.z > 0.6 && window.position.z < 2)
  assert.ok(window.intensity < lamp.intensity)
  const full = lamp.intensity
  camera.position.set(21.5, 4, 55)
  lights.update(0.016, 1, camera)
  const fading = cityLights(scene).find(light => light.intensity > 0 && light.position.x > 20)
  assert.ok(fading && fading.intensity < full)
  camera.position.z = 100
  lights.update(0.016, 1, camera)
  assert.ok(cityLights(scene).every(light => light.intensity === 0))
  lights.dispose()
})

test('a shared window mesh emits outside each facade and follows its building between scans', () => {
  const { scene, house, lamp, lights } = town()
  lamp.visible = false
  const windows = part('windo blue', 0, 2, 0)
  windows.geometry = new THREE.BoxGeometry(8, 2, 4)
  house.clear().add(windows)
  const camera = new THREE.PerspectiveCamera()
  lights.update(1, 1, camera)
  const lit = cityLights(scene).filter(light => light.intensity > 0)
  assert.equal(lit.length, 4)
  for (const sign of [-1, 1]) {
    assert.ok(lit.some(light => sign * light.position.x > 4))
    assert.ok(lit.some(light => sign * light.position.z > 2))
  }
  house.position.x = 10
  house.rotation.y = Math.PI / 2
  lights.update(0.016, 1, camera)
  assert.ok(lit.every(light => light.position.x > 6 && light.position.y === 2))
  assert.ok(lit.some(light => light.position.z > 4))
  lights.dispose()
})

test('city lights follow plants and houses that change or disappear', () => {
  const { scene, world, house, lamp, lights } = town()
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(20, 2, 4)
  lights.update(1, 1, camera)
  lights.update(1, 1, camera)
  world.remove(lamp)
  house.visible = false
  lights.update(0.016, 1, camera)
  assert.ok(cityLights(scene).every(light => light.intensity === 0))
  lights.update(1, 1, camera)
  assert.equal(overlays(world).length, 1)
  assert.equal(scene.children.filter(object => object instanceof THREE.Mesh && object.userData.cityLight === true).length, 0)
  assert.ok(cityLights(scene).every(light => light.intensity === 0))
  lights.dispose()
})

test('crowded streets fade the last light out before reusing its slot', () => {
  const { scene, world, lights } = town()
  world.clear()
  const camera = new THREE.PerspectiveCamera()
  const count = cityLights(scene).length
  for (let n = 0; n <= count; ++n) {
    world.add(part('lego yelo fl cl', n, 4, 0))
  }
  lights.update(1, 1, camera)
  const lit = cityLights(scene).filter(light => light.intensity > 0)
  assert.equal(lit.length, count)
  const nearest = lit.find(light => light.position.x === 0)
  const farthest = lit.find(light => light.position.x === count - 1)
  assert.ok(nearest && farthest && nearest.intensity > farthest.intensity)
  camera.position.x = count / 2
  lights.update(0.016, 1, camera)
  assert.ok(cityLights(scene).every(light => light.intensity === 0 || (light.position.x > 0 && light.position.x < count)))
  lights.dispose()
})

test('light probes are captured without the city lights', () => {
  const { scene, world, lights } = town()
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(20, 2, 4)
  lights.update(1, 1, camera)
  const resume = suspendCityLights()
  assert.ok(cityLights(scene).every(light => light.intensity === 0))
  assert.ok(overlays(world).every(overlay => overlay.material instanceof THREE.MeshBasicMaterial && !overlay.material.visible))
  resume()
  assert.ok(cityLights(scene).some(light => light.intensity > 0))
  assert.ok(overlays(world).every(overlay => overlay.material instanceof THREE.MeshBasicMaterial && overlay.material.visible))
  lights.dispose()
})
