import * as THREE from 'three'
import { group, mesh } from '../kit/bricks.ts'
import { chamferedProfile, cylinder, extrude, merge, profileSweep, roundedBox, sphere, transform } from '../kit/geometry.ts'
import { chrome, decal, glass, paint, plastic } from '../kit/materials.ts'
import { inSteps } from '../kit/steps.ts'
import { cabinet } from './deck/cabinet.ts'
import { CEILING, deckLighting, LAMP_GLASS, LAMPS } from './deck/daylight.ts'
import { deckElevator } from './deck/housing.ts'
import { BENCH_HALF_WIDTH, BENCH_Z, CABINET_SCALE, CABINET_X, DECK_CORNER, DECK_HALF_X, DECK_HALF_Z, DECK_ORIGIN, DECK_ROOF, ELEVATOR_AXIS_Z, HOUSING_RADIUS, TELESCOPE_X, TELESCOPE_Z } from './deck/layout.ts'
import { DECK_STRUCTURE, monkey } from './deck/monkey.ts'
import { infoLogo } from './deck/textures.ts'
import type { DeckView } from './deck/view.ts'

const RAIL = '#4cb2f2'
const POST = '#93a8cc'
const FLOOR = '#2a3748'
const FRAME = '#0d3556'
const RAIL_HEIGHT = 0.82
const RAIL_INSET = 0.28
const ROOF = DECK_ROOF
const DOOR_GAP = HOUSING_RADIUS + 0.35

const CABINET_VIEW: DeckView = { position: [0, 0, 0], quaternion: [0, 0, 0, 1], zoom: 1.008, tilt: 0.0209, shift: 0, scale: 1, eye: 1.8 }

const perimeter = (inset: number, gap: number, step = 0.12): THREE.Vector2[] => {
  const halfX = DECK_HALF_X - inset
  const halfZ = DECK_HALF_Z - inset
  const radius = DECK_CORNER - inset
  const points = gap > 0 ? [new THREE.Vector2(gap, halfZ)] : []
  const corners: readonly [number, number][] = [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ]
  for (const [n, [signX, signZ]] of corners.entries()) {
    const steps = Math.max(6, Math.ceil(((Math.PI / 2) * radius) / step))
    for (let m = 0; m <= steps; ++m) {
      const angle = ((n + m / steps) * Math.PI) / 2
      points.push(new THREE.Vector2(signX * (halfX - radius) + Math.sin(angle) * radius, signZ * (halfZ - radius) + Math.cos(angle) * radius))
    }
  }
  if (gap > 0) {
    points.push(new THREE.Vector2(-gap, halfZ))
  }
  return points
}

const along = (path: readonly THREE.Vector2[], spacing: number): THREE.Vector2[] => {
  let length = 0
  for (let n = 1; n < path.length; ++n) {
    length += path[n].distanceTo(path[n - 1])
  }
  const count = Math.max(1, Math.round(length / spacing))
  const result: THREE.Vector2[] = []
  let segment = 1
  let passed = 0
  for (let n = 0; n <= count; ++n) {
    const target = (n / count) * length
    while (segment < path.length - 1 && passed + path[segment].distanceTo(path[segment - 1]) < target) {
      passed += path[segment].distanceTo(path[segment - 1])
      ++segment
    }
    const span = path[segment].distanceTo(path[segment - 1])
    result.push(path[segment - 1].clone().lerp(path[segment], span > 0 ? Math.min(1, (target - passed) / span) : 0))
  }
  return result
}

const slab = (outline: readonly THREE.Vector2[], thickness: number, bevel: number): THREE.BufferGeometry => {
  const geometry = extrude(new THREE.Shape(outline.map(point => point.clone())), thickness, bevel, 24)
  geometry.rotateX(Math.PI / 2)
  return geometry
}

const floor = (): THREE.Group => {
  const result = group('deck floor')
  result.add(mesh(slab(perimeter(-0.35, 0), 0.3, 0.02), paint(FLOOR, 0.62), {}, 'deck slab'))
  result.add(mesh(slab(perimeter(-0.55, 0), 0.14, 0.03), plastic('#1c3f8f', { roughness: 0.4 }), { y: -0.3 }, 'deck rim'))
  const logo = new THREE.CircleGeometry(2.05, 96)
  logo.rotateX(-Math.PI / 2)
  result.add(mesh(logo, decal(infoLogo(), { roughness: 0.75, clearcoat: 0 }), { y: 0.006, z: -0.55 }, 'floor logo'))
  return result
}

const railing = (): THREE.Group => {
  const result = group('deck railing')
  const path = perimeter(RAIL_INSET, DOOR_GAP)
  const rail = plastic(RAIL, { roughness: 0.35 })
  result.add(mesh(merge([profileSweep(path, chamferedProfile(0.26, 0.11), RAIL_HEIGHT), profileSweep(path, chamferedProfile(0.2, 0.09), 0.09)]), rail, {}, 'rails'))
  const posts: THREE.BufferGeometry[] = []
  for (const point of along(path, 0.56)) {
    posts.push(transform(cylinder(0.05, RAIL_HEIGHT - 0.18, 0.008, 16), { x: point.x, y: 0.13, z: point.y }))
    posts.push(transform(cylinder(0.075, 0.05, 0.012, 16), { x: point.x, y: 0.13, z: point.y }))
    posts.push(transform(cylinder(0.075, 0.05, 0.012, 16), { x: point.x, y: RAIL_HEIGHT - 0.1, z: point.y }))
  }
  result.add(mesh(merge(posts), plastic(POST, { roughness: 0.4 }), {}, 'posts'))
  for (const side of [1, -1]) {
    const end = path[side > 0 ? 0 : path.length - 1]
    result.add(mesh(cylinder(0.11, RAIL_HEIGHT + 0.06, 0.02, 24), plastic('#1f4a86', { roughness: 0.4 }), { x: end.x, z: end.y }, 'end post'))
    result.add(mesh(sphere(0.12), plastic(RAIL, { roughness: 0.3 }), { x: end.x, y: RAIL_HEIGHT + 0.1, z: end.y }, 'end cap'))
  }
  return result
}

const canopy = (): THREE.Group => {
  const result = group('deck canopy')
  const path = perimeter(RAIL_INSET, DOOR_GAP)
  const frame = plastic(FRAME, { roughness: 0.4 })
  const pillars: THREE.BufferGeometry[] = []
  for (const point of along(path, 2.35)) {
    pillars.push(transform(cylinder(0.055, ROOF - RAIL_HEIGHT, 0.006, 12), { x: point.x, y: RAIL_HEIGHT, z: point.y }))
  }
  result.add(mesh(merge([...pillars, profileSweep(path, chamferedProfile(0.14, 0.14), ROOF - 0.05), profileSweep(path, chamferedProfile(0.07, 0.06), ROOF - 0.62)]), frame, {}, 'window frames'))
  const pane = glass('#cfe9ff', 0.07)
  const panes: THREE.BufferGeometry[] = []
  for (let n = 1; n < path.length; ++n) {
    const from = path[n - 1]
    const to = path[n]
    const middle = from.clone().add(to).multiplyScalar(0.5)
    panes.push(transform(new THREE.PlaneGeometry(from.distanceTo(to), ROOF - RAIL_HEIGHT - 0.1), { x: middle.x, y: (ROOF + RAIL_HEIGHT) / 2, z: middle.y, ry: Math.atan2(to.x - from.x, to.y - from.y) + Math.PI / 2 }))
  }
  const windows = mesh(merge(panes), pane, {}, 'window glass')
  windows.userData.pickThrough = true
  windows.castShadow = false
  windows.receiveShadow = false
  result.add(windows)
  result.add(mesh(slab(perimeter(-0.75, 0), 0.2, 0.04), paint('#123a66', 0.6), { y: ROOF + 0.26 }, 'roof'))
  result.add(mesh(slab(perimeter(0.1, 0), 0.05, 0), new THREE.MeshStandardMaterial({ color: '#dfe9f4', roughness: 0.85, emissive: '#9db4cc', emissiveIntensity: 0.5 }), { y: ROOF + 0.07 }, CEILING))
  for (const [x, z] of LAMPS) {
    result.add(mesh(cylinder(0.34, 0.05, 0.01, 32), plastic('#1c3f8f', { roughness: 0.4 }), { x, y: ROOF - 0.03, z }, 'lamp rim'))
    result.add(mesh(transform(new THREE.CircleGeometry(0.28, 32), { rx: Math.PI / 2 }), new THREE.MeshStandardMaterial({ color: '#fff6e0', emissive: '#ffe9c4', emissiveIntensity: 0.25 }), { x, y: ROOF - 0.032, z }, LAMP_GLASS))
  }
  return result
}

const telescope = (): THREE.Group => {
  const result = group('telescope', { x: TELESCOPE_X, z: TELESCOPE_Z, ry: Math.PI / 2 })
  const blue = plastic('#1747d8', { roughness: 0.3 })
  const metal = chrome('#cfd6de', 0.25)
  result.add(mesh(cylinder(0.26, 0.06, 0.015, 32), blue, {}))
  result.add(mesh(cylinder(0.07, 1.05, 0.01, 20), metal, { y: 0.06 }))
  result.add(mesh(sphere(0.12), blue, { y: 1.15 }))
  const head = group('telescope head', { y: 1.22, rx: 0.12 })
  head.add(mesh(transform(cylinder(0.13, 0.62, 0.02, 32), { rx: Math.PI / 2, z: -0.22 }), plastic('#c4141c', { roughness: 0.3 })))
  head.add(mesh(transform(cylinder(0.145, 0.07, 0.015, 32), { rx: Math.PI / 2, z: 0.36 }), metal))
  head.add(mesh(transform(cylinder(0.06, 0.12, 0.01, 20), { rx: Math.PI / 2, z: -0.33 }), plastic('#1c1d20', { roughness: 0.5 })))
  head.add(mesh(roundedBox(0.1, 0.09, 0.16, 0.02), plastic('#f2c21a', { roughness: 0.3 }), { x: 0.17, y: -0.02, z: -0.05 }))
  result.add(head)
  return result
}

const bench = (): THREE.Group => {
  const result = group('bench', { z: BENCH_Z })
  const red = plastic('#c4141c', { roughness: 0.3 })
  result.add(mesh(roundedBox(BENCH_HALF_WIDTH * 2, 0.09, 0.5, 0.03), red, { y: 0.46 }))
  for (const x of [-BENCH_HALF_WIDTH + 0.25, BENCH_HALF_WIDTH - 0.25]) {
    result.add(mesh(roundedBox(0.14, 0.42, 0.42, 0.02), plastic('#1747d8', { roughness: 0.32 }), { x, y: 0.21 }))
  }
  return result
}

export const buildObserve = async (): Promise<THREE.Group> => {
  const root = group('deck')
  const deck = group(DECK_STRUCTURE, { x: DECK_ORIGIN.x, y: DECK_ORIGIN.y, z: DECK_ORIGIN.z })
  await inSteps(deck, [
    target => target.add(floor()),
    target => target.add(railing()),
    target => target.add(canopy()),
    target => target.add(telescope()),
    target => target.add(bench()),
    target => target.add(group('cabinet station', { x: CABINET_X, ry: Math.PI / 2, s: CABINET_SCALE }, [cabinet(CABINET_VIEW)])),
    target => target.add(deckElevator(ELEVATOR_AXIS_Z)),
    target => target.add(monkey()),
  ])
  deck.traverse(object => {
    if (object instanceof THREE.Mesh && object.name !== 'window glass') {
      const transparent = !Array.isArray(object.material) && object.material.transparent
      object.castShadow = !transparent && object.name !== CEILING && object.name !== LAMP_GLASS
      object.receiveShadow = true
    }
  })
  root.add(deck, deckLighting())
  root.userData.island = true
  root.userData.isolateMaterials = 'probes'
  return root
}
