import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { cloneTree } from '../src/lib/interiors/kit/clone.ts'
import { buildInfoCenter } from '../src/lib/interiors/rooms/rotunda/hall.ts'

test('cloneTree shares geometry, copies materials once and keeps tags', () => {
  const geometry = new THREE.BoxGeometry(1, 1, 1)
  const material = new THREE.MeshStandardMaterial({ color: '#ff0000' })
  const root = new THREE.Group()
  const first = new THREE.Mesh(geometry, material)
  first.name = 'first'
  first.userData.control = { name: 'Door_Ctl', state: 2 }
  first.castShadow = true
  const second = new THREE.Mesh(geometry, material)
  second.position.set(1, 2, 3)
  second.visible = false
  root.add(first, second)

  const copy = cloneTree(root)
  const firstCopy = copy.meshCopyOf(first)
  const secondCopy = copy.meshCopyOf(second)

  assert.notEqual(copy.root, root)
  assert.equal(copy.root.children.length, 2)
  assert.equal(firstCopy.geometry, geometry)
  assert.notEqual(firstCopy.material, material)
  assert.equal(firstCopy.material, secondCopy.material)
  assert.deepEqual(firstCopy.userData.control, { name: 'Door_Ctl', state: 2 })
  assert.notEqual(firstCopy.userData.control, first.userData.control)
  assert.equal(firstCopy.castShadow, true)
  assert.equal(secondCopy.visible, false)
  assert.deepEqual(secondCopy.position.toArray(), [1, 2, 3])
  secondCopy.position.x = 9
  assert.equal(second.position.x, 1)
  assert.equal(root.parent, null)
  assert.equal(first.parent, root)
})

test('cloneTree points copied spot lights at the copied target', () => {
  const root = new THREE.Group()
  const light = new THREE.SpotLight('#ffffff', 5)
  light.castShadow = true
  light.shadow.mapSize.set(2048, 2048)
  light.target.position.set(0, -4, 0)
  root.add(light, light.target)

  const copy = cloneTree(root)
  const lightCopy = copy.copyOf(light)

  assert.ok(lightCopy instanceof THREE.SpotLight)
  assert.equal(lightCopy.target, copy.copyOf(light.target))
  assert.equal(lightCopy.target.parent, copy.root)
  assert.notEqual(lightCopy.shadow, light.shadow)
  assert.equal(lightCopy.shadow.mapSize.x, 2048)
})

test('info center builds share geometry but not objects, materials or lights', () => {
  const first = buildInfoCenter(1, 'both')
  const second = buildInfoCenter(1, 'act')
  const meshes = (root: THREE.Object3D): THREE.Mesh[] => {
    const found: THREE.Mesh[] = []
    root.traverse(object => {
      if (object instanceof THREE.Mesh) {
        found.push(object)
      }
    })
    return found
  }
  const firstMeshes = meshes(first.hall)
  const secondMeshes = meshes(second.hall)
  assert.equal(firstMeshes.length, secondMeshes.length)
  assert.ok(firstMeshes.length > 100)
  for (let n = 0; n < firstMeshes.length; ++n) {
    assert.notEqual(firstMeshes[n], secondMeshes[n])
    assert.equal(firstMeshes[n].geometry, secondMeshes[n].geometry)
    assert.notEqual(firstMeshes[n].material, secondMeshes[n].material)
  }
  for (const view of ['infomain', 'infoscor', 'infodoor', 'elevbott'] as const) {
    assert.ok(first.controls[view].size > 0)
    for (const [name, object] of first.controls[view]) {
      const other = second.controls[view].get(name)
      assert.ok(other != null)
      assert.notEqual(other, object)
      let root: THREE.Object3D = object
      while (root.parent != null) {
        root = root.parent
      }
      assert.equal(root, first.hall)
      assert.deepEqual(other.userData.rotundaControl, object.userData.rotundaControl)
    }
  }
  let firstRoot = first.hall.getObjectByName('carton 1')
  assert.ok(firstRoot)
  while (firstRoot.parent != null) {
    firstRoot = firstRoot.parent
  }
  assert.equal(firstRoot, first.hall)
  assert.notEqual(first.infomain.surfaces.map, second.infomain.surfaces.map)
  assert.notEqual(first.normalLights, second.normalLights)
})
