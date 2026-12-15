import * as THREE from 'three'
import { brickGeometry, group, mesh, PLATE, STUD } from '../../kit/bricks.ts'
import { type Color, plastic } from '../../kit/materials.ts'

const miniature = (state: number): THREE.Group => {
  const model = group(`miniature ${state}`)
  const add = (color: Color, x: number, y: number, width: number, height: number, z = 0, depth = 1): void => {
    model.add(mesh(brickGeometry(width, depth, height), plastic(color), { x: x * STUD, y: y * PLATE, z: z * STUD }))
  }
  if (state === 3) {
    add('blue', 0, 0, 11, 1, 0, 5)
    add('white', 0, 1, 8, 1, 0, 3)
    for (const x of [-3.5, 0.5, 3.5]) {
      add('white', x, 2, 1, 4, 0, 3)
    }
    add('lightBlue', -1.5, 2, 3, 4)
    add('blue', 2, 2, 2, 4)
    add('white', -1.5, 2, 3, 2, -1)
    add('red', 0, 6, 9, 1, 0, 4)
    add('red', 0, 7, 7, 1, 0, 2)
    add('white', 2, 8, 1, 1)
    return model
  }
  if (state === 2) {
    add('red', 0, 0, 6, 1, 0, 6)
    for (const x of [-1.5, 1.5]) {
      add('white', x, 1, 1, 8, 0, 4)
      add('blue', x, 1, 1, 7, -2.5)
    }
    add('lightBlue', 0, 1, 2, 8)
    add('yellow', 0.5, 3, 1, 1, -1)
    add('white', 0, 9, 6, 1, 0, 5)
    add('white', 0, 10, 4, 1, 0, 5)
    add('white', 0, 11, 2, 1, 0, 5)
    return model
  }
  add('blue', 0, 0, 16, 1, 0, 6)
  for (let n = 0; n < 4; ++n) {
    const x = n * 4 - 6
    add('white', x, 1, 1, 7, 0, 3)
    if (n < 3) {
      add(n === 0 ? 'lightBlue' : 'red', x + 2, 1, 3, 4)
      add('lightBlue', x + 2, 5, 3, 2)
      add('white', x + 2, 7, 3, 1)
      add('red', x + 2, 8, 4, 1, 0, 4)
    }
  }
  add('white', 0, 9, 14, 1, 0, 4)
  add('blue', -3, 10, 3, 3, 0, 2)
  add('white', -3, 13, 4, 1, 0, 3)
  add('yellow', -3, 14, 1, 3)
  add('red', -2.5, 17, 2, 2)
  for (const x of [-6, 0, 6]) {
    add('yellow', x, 10, 1, 2)
  }
  return model
}

const smooth = THREE.MathUtils.smoothstep

export const scoreShow = (wing: THREE.Object3D) => {
  const prop = (name: string): THREE.Object3D => {
    const object = wing.getObjectByName(name)
    if (object == null) {
      throw new Error(`Missing score prop ${name}`)
    }
    return object
  }
  const book = prop('history volume')
  const covers = [prop('front cover'), prop('back cover')]
  const cartons = [1, 2, 3].map(n => prop(`carton ${n}`))
  const shelves = cartons.map(carton => {
    if (carton.parent == null) {
      throw new Error('Missing carton control')
    }
    return carton.parent.position.clone()
  })
  const sets = [1, 2, 3].map(n => {
    const model = miniature(n)
    model.visible = false
    model.traverse(object => {
      object.userData.pickThrough = true
    })
    wing.add(model)
    const parts = model.children.map((part, index) => {
      const target = part.position.clone()
      const angle = index * 2.4
      const scattered = index === 0 ? new THREE.Vector3() : new THREE.Vector3(Math.cos(angle) * 1.8, PLATE, Math.sin(angle) * 0.75)
      return { part, target, scattered, delay: index / model.children.length }
    })
    return { model, parts }
  })
  let state = -1
  let elapsed = 0
  let duration = 0
  const stop = (): void => {
    state = -1
    for (const object of [book, ...cartons]) {
      object.position.setScalar(0)
      object.rotation.set(0, 0, 0)
      const flap = object.getObjectByName('flap')
      if (flap != null) {
        flap.rotation.x = 0
      }
    }
    for (const cover of covers) {
      cover.rotation.y = 0
    }
    for (const { model } of sets) {
      model.visible = false
    }
  }
  const start = (selection: number, seconds: number): void => {
    stop()
    state = selection
    duration = seconds
    elapsed = 0
  }
  const update = (delta: number): boolean => {
    if (state < 0) {
      return false
    }
    elapsed += delta
    const t = Math.min(1, elapsed / duration)
    if (state === 0) {
      const fly = smooth(t, 0, 1)
      book.position.set(-2.57 * fly, 1.5 * Math.sin(t * Math.PI) - 1.68 * fly, -12.28 * fly)
      book.rotation.set(0.55 * Math.sin(t * Math.PI), Math.PI * fly, -0.2 * Math.sin(t * Math.PI))
      for (const [n, cover] of covers.entries()) {
        cover.rotation.y = (n === 0 ? 1 : -1) * 1.52 * smooth(t, 0.36, 1)
      }
      if (t === 1) {
        state = -1
        return true
      }
      return false
    }
    const carton = cartons[state - 1]
    const { model, parts } = sets[state - 1]
    const out = smooth(t, 0, 0.16) - smooth(t, 0.91, 1)
    const tip = smooth(t, 0.1, 0.24) - smooth(t, 0.9, 0.965)
    const shelf = shelves[state - 1]
    for (let n = 0; n < state - 1; ++n) {
      cartons[n].position.y = -0.53 * (smooth(t, 0.1, 0.16) - smooth(t, 0.89, 0.94))
    }
    const shake = Math.sin(elapsed * 12) * tip
    carton.position.set(-0.48 * out, ((state === 2 ? 0.7 : 0.24) - shelf.y) * tip + shake * 0.07, -2.38 * out)
    carton.rotation.set(-0.42 * tip, Math.sin(t * Math.PI * 2) * out * 0.32, shake * 0.08)
    const flap = carton.getObjectByName('flap')
    if (flap != null) {
      flap.rotation.x = 1.84 * tip
    }
    const scale = state === 1 ? 0.39 : state === 2 ? 0.5 : 0.36
    model.position.set(shelf.x - 0.48, -2.646, 0.84)
    model.scale.setScalar(scale)
    model.visible = t > 0.2 && t < 0.92
    for (const { part, target, scattered, delay } of parts) {
      const fall = THREE.MathUtils.clamp((t - 0.21 - delay * 0.14) / 0.095, 0, 1)
      const build = smooth(t - delay * 0.24, 0.43, 0.5)
      const pack = smooth(t + delay * 0.05, 0.84, 0.92)
      part.visible = fall > 0 && pack < 1
      part.position
        .copy(scattered)
        .multiplyScalar(fall)
        .lerp(target, build)
        .multiplyScalar(1 - pack)
      const origin = 1 - fall ** 2 + pack
      part.position.x += ((shelf.x + carton.position.x - model.position.x) * origin) / scale
      part.position.z += ((shelf.z + carton.position.z - model.position.z) * origin) / scale
      const height = (shelf.y + carton.position.y - model.position.y - 0.26) / scale
      part.position.y += height * origin + Math.sin(build * Math.PI) * (delay === 0 ? 0 : 1.6)
      part.rotation.set((1 - fall) * 5 + pack * 4, delay * 9 * (1 - build), (1 - fall) * 3)
    }
    if (t === 1) {
      stop()
    }
    return false
  }
  return { start, stop, update }
}
