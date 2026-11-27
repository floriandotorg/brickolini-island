import * as THREE from 'three'
import { group, mesh } from '../kit/bricks.ts'
import { roundedBox, transform } from '../kit/geometry.ts'
import { decal, paint, plastic } from '../kit/materials.ts'
import { spot } from '../kit/room.ts'
import { CABINET_FRONT, cabinet } from './deck/cabinet.ts'
import { elevatorShaft, type ShaftLayout } from './deck/elevator-shaft.ts'
import { type DeckPlan, deckFloor, FLOOR, FRAME, signPost } from './deck/parts.ts'
import { morphRailing, type RailVariant } from './deck/railing-morph.ts'
import { infoLogo } from './deck/textures.ts'
import { atDepth, type DeckView, onHeight, placeView, toPixel, viewCamera, viewMatrix } from './deck/view.ts'
import { sunThroughWindows } from './deck/window-shadow.ts'

type DeckWorld = 'observe' | 'seaview' | 'elevopen' | 'elevdown'

const CENTER_X = -93.375
const CENTER_Z = -10.375
const FLOOR_Y = 19.4375 - 1.8

interface CameraSpec {
  x: number
  z: number
  height: number
  scale: number
  zoom: number
  tilt: number
  shift: number
  quaternion: readonly [number, number, number, number]
}

const view = (spec: CameraSpec): DeckView => ({
  position: [CENTER_X + spec.x, FLOOR_Y + spec.height, CENTER_Z + spec.z],
  quaternion: spec.quaternion,
  zoom: spec.zoom,
  tilt: spec.tilt,
  shift: spec.shift,
  scale: spec.scale,
  eye: spec.height / spec.scale,
})

const VIEWS: Record<DeckWorld, DeckView> = {
  observe: view({ x: 0, z: 0, height: 1.8, scale: 1, zoom: 1.008, tilt: 0.0209, shift: 0, quaternion: [0.09073, 0.70126, 0.09073, -0.70126] }),
  seaview: view({ x: 0.085, z: 0.324, height: 1.8 * 0.879, scale: 0.879, zoom: 1, tilt: 0.02, shift: 0, quaternion: [-0.09073, 0.70126, 0.09073, 0.70126] }),
  elevopen: view({ x: 0.559, z: 0.329, height: 1.143, scale: 1, zoom: 1.35, tilt: 0, shift: 0.6, quaternion: [0.12856, 0, 0, -0.9917] }),
  elevdown: view({ x: 0.805, z: -2.07, height: 1.629, scale: 1.629 / 1.8, zoom: 1, tilt: 0, shift: 0.25, quaternion: [0, 0.99177, 0.12806, 0] }),
}

const PLAN: DeckPlan = { x: 0.003, z: -0.006, halfX: 2.847, halfZ: 2.545, radii: { pp: 1.752, mp: 2.185, mm: 3.242, pm: 1.825 } }

type FramePoint = readonly [number, number, number]
type FrameSegment = readonly [FramePoint, FramePoint]

const sideFrames = (left: number, right: number, top: number, sill: number, depth: number, ends: readonly (readonly [number, number])[]): FrameSegment[] => [
  [
    [left, top, depth],
    [right, top, depth],
  ],
  [
    [left, sill, depth],
    [right, sill, depth],
  ],
  [
    [left, top, depth],
    [left, sill, depth],
  ],
  [
    [right, top, depth],
    [right, sill, depth],
  ],
  [
    [left, top, depth],
    [ends[0][0], ends[0][1], depth],
  ],
  [
    [right, top, depth],
    [ends[1][0], ends[1][1], depth],
  ],
  [
    [left, top, depth],
    [ends[2][0], ends[2][1], depth * 0.72],
  ],
  [
    [right, top, depth],
    [ends[3][0], ends[3][1], depth * 0.72],
  ],
  [
    [left, sill, depth],
    [ends[4][0], ends[4][1], depth * 0.8],
  ],
  [
    [right, sill, depth],
    [ends[5][0], ends[5][1], depth * 0.8],
  ],
  [
    [left, sill, depth],
    [ends[6][0], ends[6][1], depth * 0.66],
  ],
  [
    [right, sill, depth],
    [ends[7][0], ends[7][1], depth * 0.66],
  ],
]

const FRAMES: Record<DeckWorld, readonly FrameSegment[]> = {
  observe: sideFrames(64, 585, 77, 218, 3.4, [
    [0, 75],
    [640, 73],
    [28, 0],
    [622, 0],
    [0, 232],
    [640, 228],
    [43, 300],
    [603, 300],
  ]),
  seaview: sideFrames(56, 570, 31, 180, 3.6, [
    [0, 27],
    [640, 27],
    [35, 0],
    [597, 0],
    [0, 192],
    [640, 195],
    [15, 300],
    [625, 320],
  ]),
  elevopen: [
    [
      [28, 65, 5],
      [598, 65, 5],
    ],
    [
      [28, 65, 5],
      [0, 66, 5],
    ],
    [
      [598, 65, 5],
      [640, 63, 5],
    ],
    [
      [28, 0, 5],
      [18, 150, 5],
    ],
    [
      [588, 0, 5],
      [596, 150, 5],
    ],
  ],
  elevdown: [
    [
      [182, 129, 1.3],
      [140, 129, 1.3],
    ],
    [
      [140, 128, 3.2],
      [0, 128, 3.2],
    ],
    [
      [182, 222, 1.5],
      [140, 223, 1.5],
    ],
    [
      [140, 223, 3.2],
      [0, 230, 3.2],
    ],
    [
      [500, 131, 4.5],
      [640, 131, 4.5],
    ],
    [
      [497, 210, 4.5],
      [640, 210, 4.5],
    ],
    [
      [500, 130, 2],
      [495, 207, 2],
    ],
    [
      [500, 130, 2],
      [544, 69, 2],
    ],
    [
      [495, 207, 2],
      [515, 244, 2],
    ],
    [
      [612, 63, 4.5],
      [640, 84, 4.5],
    ],
    [
      [622, 254, 3],
      [640, 244, 3],
    ],
    [
      [521, 258, 2],
      [538, 283, 2],
    ],
    [
      [570, 290, 2],
      [592, 275, 2],
    ],
  ],
}

const DECK_WORLDS: readonly DeckWorld[] = ['observe', 'seaview', 'elevopen', 'elevdown']

const SHAFT: ShaftLayout = { x: -0.33, z: 2.95, radius: 1.0, height: 2.55, band: 0.5, bandRadius: 1.07, ring: 1.35, canopy: 3.3, canopyRadius: 3.7, opening: 1.3, shaftRadius: 1.65, shaftOpening: [1.2, 1.6] }

interface SignSpec {
  base: readonly [number, number]
  disc: readonly [number, number]
  radius: number
  depth?: number
  height?: number
}

const SIGNS: Record<DeckWorld, readonly [SignSpec, SignSpec]> = {
  observe: [
    { base: [42, 338], disc: [30, 245], depth: 1.94, radius: 26 },
    { base: [606, 338], disc: [610, 245], depth: 1.94, radius: 26 },
  ],
  seaview: [
    { base: [65, 328], disc: [45, 215], depth: 2.2, radius: 32 },
    { base: [575, 328], disc: [598, 215], depth: 2.2, radius: 32 },
  ],
  elevopen: [
    { base: [115, 138], disc: [110, 35], height: 0.9, radius: 25 },
    { base: [535, 138], disc: [537, 35], height: 0.9, radius: 25 },
  ],
  elevdown: [
    { base: [60, 250], disc: [48, 130], depth: 2.91, radius: 36 },
    { base: [548, 232], disc: [565, 137], depth: 3.92, radius: 21 },
  ],
}

const OLD_ELEVOPEN: DeckView = { position: [0, 0, 0], quaternion: [0, 0, 0, 1], zoom: 2, tilt: 0, shift: 0.5, eye: 0.95 }

const viewWorld =
  (world: DeckWorld) =>
  (point: THREE.Vector3): THREE.Vector3 =>
    point.applyMatrix4(viewMatrix(VIEWS[world]))

const elevOpenWorld = (point: THREE.Vector3): THREE.Vector3 => {
  const depth = Math.max(0.2, point.z)
  const [px, py] = toPixel(OLD_ELEVOPEN, new THREE.Vector3(point.x, point.y, depth))
  return atDepth(VIEWS.elevopen, px, py, depth * 0.667).applyMatrix4(viewMatrix(VIEWS.elevopen))
}

const RAILS: Record<DeckWorld, RailVariant> = {
  observe: {
    plan: { x: 0.02, z: 0.05, halfX: 2.6, halfZ: 2.7, radius: 1.75, phase: 0 },
    profile: { width: 0.3, lowerOuter: 0.05, lowerInner: 0.42, postInset: 0.22, spacing: 0.36, post: 0.045, stud: 0.09 },
    studs: [-2.1, 2.1],
    exclude: point => Math.abs(point.x) < 1.5 && point.y > CABINET_FRONT + 0.05,
    toWorld: viewWorld('observe'),
    view: VIEWS.observe,
    posts: [
      [2.142, 1.851],
      [1.987, 2.046],
      [1.768, 2.239],
      [-1.744, 2.227],
      [-1.958, 2.033],
      [-2.112, 1.835],
    ],
  },
  seaview: {
    plan: { x: -0.06, z: 0.47, halfX: 2.67, halfZ: 2.67, radius: 1.3, phase: 0.24 },
    profile: { width: 0.64, lowerOuter: 0.41, lowerInner: 0.8, postInset: 0.6, spacing: 0.62, post: 0.075, stud: 0.135 },
    studs: [-1.9, -1.26, 1.13, 1.74],
    exclude: () => false,
    toWorld: viewWorld('seaview'),
    view: VIEWS.seaview,
    posts: [
      [2.01, 1.624],
      [1.988, 2.013],
      [1.851, 2.284],
      [1.507, 2.512],
      [1.011, 2.54],
      [0.355, 2.54],
      [-0.312, 2.54],
      [-0.968, 2.54],
      [-1.54, 2.531],
      [-1.912, 2.347],
      [-2.081, 2.098],
      [-2.13, 1.745],
    ],
  },
  elevopen: {
    plan: { x: 0, z: 2.6, halfX: 1.42, halfZ: 1.72, radius: 0.8, phase: 0 },
    profile: { width: 0.12, lowerOuter: 0, lowerInner: 0.2, postInset: 0.09, spacing: 0.36, post: 0.04, stud: 0.06 },
    studs: [0.7, 0.95, -0.7, -0.95],
    exclude: point => point.y < 1.25 || (point.x < -1.1 && point.y < 2.75),
    toWorld: elevOpenWorld,
    view: OLD_ELEVOPEN,
    posts: [
      [1.33, 2.437],
      [1.33, 2.746],
      [1.33, 3.257],
      [1.262, 3.823],
      [1.018, 4.108],
      [0.696, 4.226],
      [0.238, 4.23],
      [-0.225, 4.23],
      [-0.678, 4.228],
      [-1.051, 4.084],
      [-1.28, 3.781],
      [-1.33, 3.184],
      [-1.33, 2.688],
    ],
  },
  elevdown: {
    plan: { x: -0.8, z: 1.7, halfX: 3.3, halfZ: 3.5, radius: 1.5, phase: 0 },
    profile: { width: 0.64, lowerOuter: 0.41, lowerInner: 0.8, postInset: 0.6, spacing: 0.62, post: 0.075, stud: 0.135 },
    studs: [],
    exclude: point => Math.hypot(point.x + 0.33, point.y - 2.95) < 1.65,
    toWorld: viewWorld('elevdown'),
    view: VIEWS.elevdown,
    posts: [
      [1.9, 1.771],
      [1.9, 2.214],
      [1.9, 2.961],
      [-3.321, 4.239],
      [-3.5, 3.629],
      [-3.5, 2.984],
    ],
  },
}

const PREFIX: Record<DeckWorld, string> = { observe: 'Observe', seaview: 'SeaView', elevopen: 'ElevOpen', elevdown: 'ElevDown' }

const deckPoint = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(CENTER_X + x, FLOOR_Y + y, CENTER_Z + z)

const signFrom = (deckView: DeckView, spec: SignSpec, direction: 'left' | 'right', control: string): THREE.Group => {
  const depth = spec.height == null ? (spec.depth ?? 2) : onHeight(deckView, spec.base[0], spec.base[1], spec.height).z
  const base = atDepth(deckView, spec.base[0], spec.base[1], depth)
  const disc = atDepth(deckView, spec.disc[0], spec.disc[1], depth)
  const radius = (spec.radius / 240 / deckView.zoom) * depth
  return signPost({ base, disc, radius, direction, control })
}

const signs = (world: DeckWorld): THREE.Group => {
  const deckView = VIEWS[world]
  const result = group(`${world} signs`)
  result.add(signFrom(deckView, SIGNS[world][0], 'left', `${PREFIX[world]}_LeftArrow_Ctl`))
  result.add(signFrom(deckView, SIGNS[world][1], 'right', `${PREFIX[world]}_RightArrow_Ctl`))
  return placeView(result, deckView)
}

const doorway = (): THREE.Group => {
  const result = group('elevator doorway')
  const red = paint('#7a0c12', 0.5)
  const blue = plastic('#1747d8', { roughness: 0.32 })
  for (const side of [1, -1]) {
    const parts: [THREE.BufferGeometry, THREE.Material][] = [
      [transform(roundedBox(0.3, 3.4, 1.0, 0.02), { x: side * 1.2, y: 1.7, z: 0.85 }), red],
      [transform(roundedBox(0.16, 3.4, 0.24, 0.02), { x: side * 1.13, y: 1.7, z: 1.4 }), blue],
    ]
    for (let y = 0.1; y < 3.2; y += 0.3) {
      parts.push([transform(roundedBox(0.1, 0.2, 0.2, 0.02), { x: side * 1.03, y: y + 0.1, z: 1.4 }), blue])
    }
    for (const [geometry, material] of parts) {
      const positions = geometry.getAttribute('position')
      const point = new THREE.Vector3()
      for (let n = 0; n < positions.count; ++n) {
        const world = elevOpenWorld(point.fromBufferAttribute(positions, n))
        positions.setXYZ(n, world.x, world.y, world.z)
      }
      geometry.computeVertexNormals()
      result.add(mesh(geometry, material))
    }
  }
  return result
}

const floorLogo = (): THREE.Group => {
  const deckView = VIEWS.elevopen
  const far = onHeight(deckView, 310, 258, 0)
  const near = onHeight(deckView, 310, 453, 0)
  const left = onHeight(deckView, 95, 340, 0)
  const right = onHeight(deckView, 528, 340, 0)
  const centerZ = (far.z + near.z) / 2
  const radiusZ = Math.abs(far.z - near.z) / 2
  const across = (left.z - centerZ) / radiusZ
  const radiusX = Math.abs(left.x - right.x) / 2 / Math.sqrt(Math.max(0.2, 1 - across * across))
  const geometry = new THREE.CircleGeometry(1, 96)
  geometry.rotateX(-Math.PI / 2)
  const result = group('floor logo')
  result.add(mesh(geometry, decal(infoLogo(), { roughness: 0.85, clearcoat: 0 }), { x: (left.x + right.x) / 2, y: 0.006, z: centerZ, ry: Math.PI, sx: radiusX, sz: radiusZ }, 'floor logo'))
  return placeView(result, deckView)
}

const BAR_RADIUS = 0.035

const barRadius = (world: DeckWorld, [from]: FrameSegment): number => (BAR_RADIUS * from[2] * (VIEWS[world].scale ?? 1)) / (world === 'elevdown' ? 2.8 : 3.6)

const barEnds = (world: DeckWorld, [from, to]: FrameSegment): [THREE.Vector3, THREE.Vector3] => {
  const deckView = VIEWS[world]
  const start = atDepth(deckView, from[0], from[1], from[2])
  const end = atDepth(deckView, to[0], to[1], to[2])
  const atBorder = to[0] <= 2 || to[0] >= 638 || to[1] <= 2 || to[1] >= 478
  const direction = end.clone().sub(start).normalize()
  let reach = atBorder ? 8 : 0
  if (direction.z < 0) {
    reach = Math.min(reach, (end.z - 0.4) / -direction.z)
  }
  if (direction.y < 0) {
    reach = Math.min(reach, end.y / -direction.y)
  }
  const tip = end.clone().addScaledVector(direction, Math.max(0, reach))
  const matrix = viewMatrix(deckView)
  return [start.applyMatrix4(matrix), tip.applyMatrix4(matrix)]
}

const barGeometry = (from: THREE.Vector3, to: THREE.Vector3, radius: number): THREE.BufferGeometry => {
  const length = Math.max(1e-4, from.distanceTo(to))
  const geometry = new THREE.CylinderGeometry(radius, radius, length, 12, 1, true).toNonIndexed()
  geometry.translate(0, length / 2, 0)
  const direction = length > 1e-3 ? to.clone().sub(from).normalize() : new THREE.Vector3(0, 1, 0)
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction)
  return geometry.applyMatrix4(new THREE.Matrix4().compose(from, quaternion, new THREE.Vector3(1, 1, 1)))
}

const frameVariant = (world: DeckWorld, count: number): { position: Float32Array; normal: Float32Array } => {
  const segments = FRAMES[world]
  const bars = Array.from({ length: count }, (_, n) => {
    const segment = segments[n]
    if (segment == null) {
      const [anchor] = barEnds(world, segments[0])
      return barGeometry(anchor, anchor, BAR_RADIUS)
    }
    const [from, to] = barEnds(world, segment)
    return barGeometry(from, to, barRadius(world, segment))
  })
  const position = new Float32Array(bars.reduce((sum, bar) => sum + bar.getAttribute('position').array.length, 0))
  const normal = new Float32Array(position.length)
  let offset = 0
  for (const bar of bars) {
    position.set(bar.getAttribute('position').array, offset)
    normal.set(bar.getAttribute('normal').array, offset)
    offset += bar.getAttribute('position').array.length
    bar.dispose()
  }
  return { position, normal }
}

const windowFrames = (world: DeckWorld): THREE.Mesh => {
  const count = Math.max(...DECK_WORLDS.map(name => FRAMES[name].length))
  const variants = DECK_WORLDS.map(name => frameVariant(name, count))
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(variants[0].position, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(variants[0].normal, 3))
  geometry.morphAttributes.position = variants.map(variant => new THREE.Float32BufferAttribute(variant.position, 3))
  geometry.morphAttributes.normal = variants.map(variant => new THREE.Float32BufferAttribute(variant.normal, 3))
  const result = mesh(geometry, new THREE.MeshBasicMaterial({ color: FRAME }), {}, 'window frames')
  result.morphTargetInfluences = DECK_WORLDS.map(name => (name === world ? 1 : 0))
  result.frustumCulled = false
  return result
}

const sharedDeck = (): THREE.Group => {
  const result = group('shared deck', { x: CENTER_X, y: FLOOR_Y, z: CENTER_Z })
  result.add(deckFloor(PLAN, 0.6, paint(FLOOR, 0.7)))
  return result
}

const buildDeck = (world: DeckWorld): THREE.Group => {
  const root = group(`${world} deck`)
  root.add(sharedDeck())
  root.add(
    morphRailing(
      DECK_WORLDS.map(name => RAILS[name]),
      DECK_WORLDS.indexOf(world),
    ),
  )
  root.add(windowFrames(world))
  if (world !== 'elevdown') {
    root.add(placeView(group('cabinet', {}, [cabinet(VIEWS.observe, world === 'observe')]), VIEWS.observe))
  }
  root.add(floorLogo())
  root.add(signs(world))
  if (world === 'elevopen') {
    root.add(doorway())
  }
  if (world === 'elevdown') {
    root.add(placeView(group('elevator', {}, [elevatorShaft(SHAFT, 'ElevDown_Elevator_Ctl')]), VIEWS.elevdown))
  }
  root.traverse(object => {
    if (object instanceof THREE.Mesh) {
      const transparent = !Array.isArray(object.material) && object.material.transparent
      object.castShadow = !transparent
      object.receiveShadow = object.name !== 'arrow'
    }
  })
  root.add(new THREE.HemisphereLight('#e4f0ff', '#2a3448', 0.35))
  root.add(spot('#eef4ff', 4, deckPoint(0, 4, 0), deckPoint(0, 0, 0), { angle: 60, penumbra: 1 }))
  root.add(sunThroughWindows({ center: deckPoint(PLAN.x, 0, PLAN.z), floor: FLOOR_Y, intensity: 600, window: 4.2, sill: 2.2, top: 4.5 }))
  root.userData.island = true
  root.userData.isolateMaterials = true
  root.userData.camera = viewCamera(VIEWS[world])
  return root
}

export const buildElevOpen = (): THREE.Group => buildDeck('elevopen')

export const buildObserve = (): THREE.Group => buildDeck('observe')

export const buildSeaView = (): THREE.Group => buildDeck('seaview')

export const buildElevDown = (): THREE.Group => buildDeck('elevdown')
