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
  house.add(part('lego red', 0, 1, 0), part('windo blue', 0, 1, 0.6))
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

const lampLights = (scene: THREE.Scene): THREE.PointLight[] => scene.children.filter(object => object instanceof THREE.PointLight)

test('city lights stay off by day and come on with the night', () => {
  assert.equal(cityGlow(0), 0)
  assert.equal(cityGlow(1), 1)
  assert.ok(cityGlow(0.5) > 0 && cityGlow(0.5) < 1)
  const { scene, world, lights } = town()
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(18, 2, 6)
  lights.update(1, 0, camera)
  assert.equal(overlays(world).length, 0)
  assert.ok(lampLights(scene).every(light => light.intensity === 0))
  lights.update(1, 1, camera)
  assert.equal(overlays(world).length, 2, 'the window and the lamp head glow, the wall and the pole do not')
  assert.ok(overlays(world).every(overlay => overlay.material instanceof THREE.MeshBasicMaterial && overlay.material.visible))
  const lit = lampLights(scene).filter(light => light.intensity > 0)
  assert.equal(lit.length, 1)
  assert.ok(lit[0].position.distanceTo(new THREE.Vector3(21.5, 4, 0)) < 0.6, 'the light hangs under the lamp head')
  lights.update(1, 0, camera)
  assert.ok(lampLights(scene).every(light => light.intensity === 0))
  assert.ok(overlays(world).every(overlay => overlay.material instanceof THREE.MeshBasicMaterial && !overlay.material.visible))
  lights.dispose()
  assert.equal(overlays(scene).length, 0)
  assert.equal(lampLights(scene).length, 0)
})

test('lamps and lit houses throw light on the ground around them', () => {
  const { scene, lights } = town()
  const camera = new THREE.PerspectiveCamera()
  lights.update(1, 1, camera)
  lights.update(1, 1, camera)
  const pools = scene.children.filter(object => object instanceof THREE.Mesh && object.userData.cityLight === true)
  assert.equal(pools.length, 2)
  assert.ok(
    pools.some(pool => Math.hypot(pool.position.x - 21.5, pool.position.z) < 0.01 && Math.abs(pool.position.y - 1.5) < 0.2),
    'under the lamp head, at the foot of the pole',
  )
  assert.ok(
    pools.some(pool => Math.hypot(pool.position.x, pool.position.z - 0.3) < 0.01),
    'around the house',
  )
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
  lights.update(1, 1, camera)
  assert.equal(overlays(world).length, 1)
  assert.equal(scene.children.filter(object => object instanceof THREE.Mesh && object.userData.cityLight === true).length, 0)
  assert.ok(lampLights(scene).every(light => light.intensity === 0))
  lights.dispose()
})

test('light probes are captured without the city lights', () => {
  const { scene, world, lights } = town()
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(20, 2, 4)
  lights.update(1, 1, camera)
  const resume = suspendCityLights()
  assert.ok(lampLights(scene).every(light => light.intensity === 0))
  assert.ok(overlays(world).every(overlay => overlay.material instanceof THREE.MeshBasicMaterial && !overlay.material.visible))
  resume()
  assert.ok(lampLights(scene).some(light => light.intensity > 0))
  assert.ok(overlays(world).every(overlay => overlay.material instanceof THREE.MeshBasicMaterial && overlay.material.visible))
  lights.dispose()
})
