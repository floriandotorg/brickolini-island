import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { Group, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Vector3, Vector4 } from 'three'
import type { Boundary as PathBoundary } from '../src/lib/assets/boundary.ts'
import type { InputManager } from '../src/lib/input.ts'
import type { PlayerMovement as PlayerMovementType } from '../src/lib/world/player-movement.ts'

const playerUrl = new URL('../src/lib/world/player-movement.ts', import.meta.url).href
const inputUrl = new URL('../src/lib/input.ts', import.meta.url).href
const engineUrl = `data:text/javascript,${encodeURIComponent(`import { InputManager } from '${inputUrl}'; export const engine = { input: new InputManager(), isPresenting: false, isKeyDown: () => false };`)}`
const boundaryUrl = new URL('../src/lib/assets/boundary.ts', import.meta.url).href
const settingsUrl = `data:text/javascript,${encodeURIComponent('export const settings = { freeRoam: false }; export const getSettings = () => settings')}`
const hooks = registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (context.parentURL === playerUrl && specifier === '../engine') {
      return { url: engineUrl, shortCircuit: true }
    }
    if (context.parentURL === playerUrl && specifier === '../settings') {
      return { url: settingsUrl, shortCircuit: true }
    }
    if (context.parentURL === boundaryUrl && specifier === './load') {
      return { url: 'data:text/javascript,export const getAction = null', shortCircuit: true }
    }
    return nextResolve(specifier === './binary-reader' ? './binary-reader.ts' : specifier, context)
  },
})
const { PlayerMovement }: { PlayerMovement: typeof PlayerMovementType } = await import(playerUrl)
const { engine }: { engine: { input: InputManager } } = await import(engineUrl)
const { Boundary, Edge }: typeof import('../src/lib/assets/boundary.ts') = await import(boundaryUrl)
const { settings } = await import(settingsUrl)
hooks.deregister()

const createMovement = (surfaces: Mesh[] = [], obstacles: Mesh[] = []) => {
  engine.input.clear()
  engine.input.mouseWasd = false
  const camera = new PerspectiveCamera()
  camera.rotation.order = 'YXZ'
  camera.position.y = 1.25
  const ground = new Mesh(new PlaneGeometry(100, 100), new MeshBasicMaterial())
  ground.rotateX(-Math.PI / 2)
  const movement = new PlayerMovement(
    camera,
    [ground, ...surfaces],
    () => new Group(),
    () => obstacles,
  )
  return { camera, movement, input: engine.input }
}

const surfaceAhead = (height: number, name: string) => {
  const surface = new Mesh(new PlaneGeometry(20, 20), new MeshBasicMaterial({ name }))
  surface.rotateX(-Math.PI / 2)
  surface.position.set(0, height, -10.25)
  return surface
}

test('walking stops at exposed water but a jetski can cross it', () => {
  const { camera, movement, input } = createMovement([surfaceAhead(0.1, 'Ocean flat')])
  input.keyDown('ArrowUp')
  for (let n = 0; n < 60; ++n) {
    movement.update(1 / 60, null)
  }
  assert.ok(camera.position.z < 0 && camera.position.z >= -0.25)
  movement.update(0.2, 'jetski')
  assert.ok(camera.position.z < -0.25)
})

test('a bridge above water remains walkable', () => {
  const { camera, movement, input } = createMovement([surfaceAhead(0.1, 'Ocean flat'), surfaceAhead(0.2, 'bridge')])
  input.keyDown('ArrowUp')
  for (let n = 0; n < 60; ++n) {
    movement.update(1 / 60, null)
  }
  assert.ok(camera.position.z < -0.25)
  assert.ok(Math.abs(camera.position.y - 1.45) < 1e-6)
})

test('inactive mouse targets cannot resume movement after arrow keys are released', () => {
  const { camera, movement, input } = createMovement()
  movement.navigation.setTargets(100, 100, true)
  input.keyDown('ArrowUp')
  movement.update(0.5, null)
  input.keyUp('ArrowUp')
  movement.update(0.2, null)
  assert.equal(movement.linearVelocity, 0)
  assert.equal(movement.navigation.rotationalVelocity, 0)
  const position = camera.position.clone()
  const rotation = camera.quaternion.clone()
  for (let n = 0; n < 120; ++n) {
    movement.update(1 / 60, null)
  }
  assert.ok(camera.position.distanceTo(position) < 1e-9)
  assert.ok(camera.quaternion.angleTo(rotation) < 1e-7)
})

test('active mouse dragging still moves and stops on release', () => {
  const { camera, movement, input } = createMovement()
  input.onGesture = (kind, point) => {
    if (kind !== 'click') {
      movement.navigation.setTargets(point.x, point.y, kind !== 'dragEnd')
    }
  }
  input.pointerDown({ x: 320, y: 240 }, 0)
  input.pointerMove({ x: 100, y: 100 })
  movement.update(0.5, null)
  assert.ok(movement.linearVelocity > 0)
  assert.ok(movement.navigation.rotationalVelocity > 0)
  input.pointerUp()
  movement.update(0.2, null)
  assert.equal(movement.linearVelocity, 0)
  assert.equal(movement.navigation.rotationalVelocity, 0)
  const position = camera.position.clone()
  const rotation = camera.quaternion.clone()
  for (let n = 0; n < 120; ++n) {
    movement.update(1 / 60, null)
  }
  assert.ok(camera.position.distanceTo(position) < 1e-9)
  assert.ok(camera.quaternion.angleTo(rotation) < 1e-7)
})

test('releasing WASD clears sub-threshold strafe speed', () => {
  const { movement, input } = createMovement()
  input.mouseWasd = true
  input.keyDown('KeyD')
  assert.ok(movement.update(0.00001, null).normalizedSpeed > 0)
  input.keyUp('KeyD')
  assert.equal(movement.update(1 / 60, null).normalizedSpeed, 0)
})

const corridor = (surfaces: Mesh[] = []) => {
  const player = createMovement(surfaces)
  const boundaries: PathBoundary[] = []
  for (let n = 0; n < 3; ++n) {
    const z = 0.5 - n
    const points = [new Vector3(-1, 0, z), new Vector3(1, 0, z), new Vector3(1, 0, z - 1), new Vector3(-1, 0, z - 1)]
    const edges = points.map((point, index) => new Edge(4, point, points[(index + 1) % 4], undefined, undefined, new Vector3(), 0))
    const planes = [new Vector4(0, 0, -1, z), new Vector4(1, 0, 0, 1), new Vector4(0, 0, 1, 1 - z), new Vector4(-1, 0, 0, 1)]
    const face = new Boundary(String(n), edges, 3, 0, new Vector4(0, 1, 0, 0), planes, new Vector3(), 0, [])
    for (const edge of edges) {
      edge.faceA = face
    }
    if (n > 0) {
      edges[0] = boundaries[n - 1].edges[2]
      edges[0].flags = 15
      edges[0].faceB = face
    }
    boundaries.push(face)
  }
  player.movement.boundaryManager = { boundaries }
  player.input.keyDown('ArrowUp')
  player.movement.linearVelocity = 6
  return { ...player, boundaries }
}

test('walking slides along a diagonal shoreline with and without free roam', () => {
  for (const freeRoam of [false, true]) {
    const water = surfaceAhead(0.1, 'Ocean flat')
    water.rotateOnWorldAxis(new Vector3(0, 1, 0), Math.PI / 4)
    water.position.applyAxisAngle(new Vector3(0, 1, 0), Math.PI / 4)
    const { camera, movement } = corridor([water])
    try {
      settings.freeRoam = freeRoam
      for (let n = 0; n < 15; ++n) {
        movement.update(1 / 60, null)
        assert.ok(camera.position.x + camera.position.z >= -0.25 * Math.SQRT2)
      }
      assert.ok(Math.abs(camera.position.x - camera.position.z - 1.5) < 0.01)
      assert.ok(camera.position.z < -0.9)
    } finally {
      settings.freeRoam = false
    }
  }
})

test('walking follows the waterline where the sea intersects a gentle beach', () => {
  const beach = surfaceAhead(1.125, 'beach')
  beach.position.z = 0
  beach.rotateX(-Math.atan(0.25))
  const ocean = surfaceAhead(1, 'Ocean flat')
  ocean.position.z = 0
  const { camera, movement, input } = createMovement([beach, ocean])
  camera.position.y += 1.125
  camera.rotateY(-Math.PI / 4)
  input.keyDown('ArrowUp')
  movement.linearVelocity = 6
  for (let n = 0; n < 30; ++n) {
    movement.update(1 / 60, null)
  }
  assert.ok(camera.position.z >= -0.5 && camera.position.z < -0.49)
  assert.ok(camera.position.x > 2)
  assert.ok(Math.abs(camera.position.y - 2.25) < 0.001)
})

test('free roam slides along the bridge instead of dropping onto flat ground below', () => {
  const bridge = surfaceAhead(4, 'bridge')
  bridge.position.z = 9.75
  const { camera, movement, input } = createMovement([bridge])
  camera.position.y += 4
  camera.rotateY(-Math.PI / 4)
  input.keyDown('ArrowUp')
  movement.linearVelocity = 6
  try {
    settings.freeRoam = true
    for (let n = 0; n < 30; ++n) {
      movement.update(1 / 60, null)
    }
    assert.ok(camera.position.z >= -0.25 && camera.position.z < -0.24)
    assert.ok(camera.position.x > 2)
    assert.ok(Math.abs(camera.position.y - 5.25) < 1e-6)
  } finally {
    settings.freeRoam = false
  }
})

test('long steps and shoves cannot skip exposed water between dry surfaces', () => {
  const water = surfaceAhead(0.1, 'Ocean flat')
  water.scale.y = 0.025
  water.position.z = -0.5
  const { camera, movement } = corridor([water])
  const pushed = movement.constrainDisplacement(camera.position, new Vector3(0.5, 0, -1.5))
  assert.ok(pushed.z >= -0.25 && pushed.z < -0.24)
  assert.ok(Math.abs(pushed.x - 0.5) < 1e-6)
  movement.update(0.25, null)
  assert.ok(camera.position.z >= -0.25 && camera.position.z < -0.24)
})

test('walking allows small steps down but not a steep downhill face', () => {
  const step = surfaceAhead(0.15, 'step')
  step.position.z = 9.75
  const { camera, movement, input } = createMovement([step])
  camera.position.y += 0.15
  input.keyDown('ArrowUp')
  movement.linearVelocity = 6
  movement.update(0.1, null)
  assert.ok(camera.position.z < -0.25)
  assert.ok(Math.abs(camera.position.y - 1.25) < 1e-6)

  const slope = new Mesh(new PlaneGeometry(10, 10), new MeshBasicMaterial())
  slope.rotateX((-5 * Math.PI) / 6)
  slope.position.y = 4
  const walker = createMovement([slope])
  walker.camera.position.y += 4
  walker.input.keyDown('ArrowUp')
  walker.movement.linearVelocity = 6
  walker.movement.update(1 / 60, null)
  assert.ok(Math.abs(walker.camera.position.z) < 1e-6)
})

test('walking slides at the seam before a steep downhill path', () => {
  const { boundaries, movement, camera } = corridor()
  const slope = boundaries[1]
  slope.up.set(0, 1, -2, -1)
  slope.edges[2].pointA.y = -2
  slope.edges[2].pointB.y = -2
  camera.rotateY(-Math.PI / 4)
  movement.update(0.2, null)
  assert.ok(Math.abs(camera.position.z + 0.5) < 1e-6)
  assert.ok(Math.abs(camera.position.x - 1.2 / Math.sqrt(2)) < 1e-6)
  assert.equal(camera.position.y, 1.25)
})

test('one frame crosses connected paths and stops at the far wall', () => {
  const { movement, camera } = corridor()
  movement.update(0.35, null)
  assert.ok(Math.abs(camera.position.z + 2.1) < 1e-6)
  movement.update(0.35, null)
  assert.equal(camera.position.z, -2.5)
})

test('wall sliding preserves tangential travel across seams at different frame rates', () => {
  for (const frames of [1, 30, 72]) {
    const { camera, movement } = corridor()
    camera.position.x = 1
    camera.rotateY(-Math.PI / 4)
    for (let n = 0; n < frames; ++n) {
      movement.update(0.5 / frames, null)
    }
    assert.ok(Math.abs(camera.position.z + 3 / Math.sqrt(2)) < 1e-6)
    assert.equal(camera.position.x, 1)
  }
})

test('off-path starts recover with free roam off, including after toggling it', () => {
  const { camera, movement } = corridor()
  camera.position.x = 2
  movement.update(0.01, null)
  assert.equal(camera.position.x, 1)
  try {
    settings.freeRoam = true
    camera.position.x = 2
    movement.update(0.01, null)
    assert.equal(camera.position.x, 2)
  } finally {
    settings.freeRoam = false
  }
  movement.update(0.01, null)
  assert.equal(camera.position.x, 1)
})

test('a tiny rounding error outside a blocked seam cannot bypass its direction flag', () => {
  const { camera, movement, boundaries } = corridor()
  boundaries[0].edges[2].flags = 14
  movement.update(0, null)
  camera.position.z = -0.500005
  movement.update(0.0005, null)
  assert.ok(camera.position.z >= -0.50001)
})

test('a wall and an opening on the same line only block their own segment', () => {
  for (const wallFirst of [true, false]) {
    for (const x of [-0.5, 0.5]) {
      const { movement, camera, boundaries } = corridor()
      const face = boundaries[0]
      const opening = face.edges[2]
      const wall = new Edge(4, opening.pointA, new Vector3(0, 0, -0.5), undefined, undefined, new Vector3(), 0)
      wall.faceA = face
      opening.pointA = wall.pointB
      face.edges.splice(wallFirst ? 2 : 3, 0, wall)
      face.planes.splice(2, 0, face.planes[2].clone())
      camera.position.x = x
      movement.update(0.2, null)
      assert.ok(Math.abs(camera.position.z - (x > 0 ? -0.5 : -1.2)) < 1e-6)
    }
  }
})

test('vehicle lean does not accumulate sideways drift', () => {
  const { movement, camera, input } = corridor()
  input.keyDown('ArrowLeft')
  movement.update(0.01, 'bike')
  assert.ok(Math.abs(camera.position.x) < 0.002)
})

test('shoves stop at the wall and preserve motion along it', () => {
  const { movement, camera } = corridor()
  const pushed = movement.constrainDisplacement(camera.position, new Vector3(3, 0, -1))
  assert.deepEqual(pushed.toArray(), [1, 1.25, -1])
})

test('uneven paths meet at the height of their shared edge', () => {
  const { boundaries, movement, camera } = corridor()
  boundaries[1].up.w = -0.3
  movement.update(0.1, null)
  assert.ok(Math.abs(camera.position.y - 1.25) < 1e-6)
})

test('free roam respects waist-high walls and slides along them', () => {
  const wall = new Mesh(new PlaneGeometry(10, 1), new MeshBasicMaterial())
  wall.position.set(0, 0.5, -1)
  wall.updateMatrixWorld()
  const { movement, camera, input } = createMovement([], [wall])
  camera.rotateY(-Math.PI / 4)
  input.keyDown('ArrowUp')
  movement.linearVelocity = 6
  try {
    settings.freeRoam = true
    movement.update(0.5, null)
    assert.ok(camera.position.z > -1 && camera.position.z < 0)
    assert.ok(camera.position.x > 2)
  } finally {
    settings.freeRoam = false
  }
})
