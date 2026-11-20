import * as THREE from 'three'
import type { WorldName } from '../world/world'

interface RoomProfile {
  floor: number
  ceiling: number
  depth: number
  trim: number
  fixtures?: readonly [name: string, left: number, top: number, right: number, bottom: number][]
  furnishing?: 'bench' | 'rail' | 'cabinet'
  open: boolean
}

const workshop = { furnishing: 'bench', floor: 296, ceiling: 8, depth: 12, open: false } as const
const deck = { furnishing: 'rail', floor: 264, ceiling: 0, depth: 5, open: true, trim: 0x689fc5 } as const

export const roomProfiles: Partial<Record<WorldName, RoomProfile>> = {
  regbook: {
    floor: 354,
    ceiling: 45,
    depth: 10,
    trim: 0x263da5,
    open: false,
    fixtures: [
      ['Blue book cover', 101, 84, 570, 431],
      ['Player register', 123, 86, 337, 417],
      ['Alphabet page', 340, 86, 551, 417],
    ],
  },
  histbook: {
    floor: 364,
    ceiling: 12,
    depth: 12,
    trim: 0x233f9c,
    open: false,
    fixtures: [
      ['Blue book cover', 101, 84, 570, 431],
      ['Score page', 123, 86, 337, 417],
      ['Score ledger', 340, 86, 551, 417],
    ],
  },
  copter: {
    ...workshop,
    trim: 0xb72e30,
    fixtures: [
      ['Shutter housing', 199, 0, 480, 23],
      ['Parts bin', 514, 164, 606, 246],
    ],
  },
  dunecar: {
    ...workshop,
    trim: 0xffc52a,
    fixtures: [
      ['Roller housing', 178, 5, 521, 82],
      ['Wall monitor', 18, 24, 123, 103],
    ],
  },
  racecar: {
    ...workshop,
    trim: 0xe9af25,
    fixtures: [
      ['Pit sign', 192, 30, 511, 81],
      ['Display cabinet', 42, 2, 143, 112],
    ],
  },
  jetski: {
    ...workshop,
    trim: 0x2451bf,
    fixtures: [
      ['Left porthole', 10, 0, 147, 144],
      ['Right porthole', 482, 0, 623, 119],
    ],
  },
  garadoor: { ...workshop, floor: 315, ceiling: 55, trim: 0xb22925 },
  polidoor: { ...workshop, floor: 346, ceiling: 32, trim: 0x324ca5 },
  elevride: {
    ...deck,
    open: false,
    floor: 475,
    furnishing: 'cabinet',
    trim: 0x254da4,
    fixtures: [
      ['Floor indicator', 183, 35, 459, 169],
      ['Call button surround', 186, 368, 449, 479],
    ],
  },
  elevopen: deck,
  elevdown: { ...deck, floor: 345 },
  seaview: deck,
  observe: deck,
  jukeboxw: {
    ...workshop,
    floor: 397,
    ceiling: 2,
    furnishing: 'cabinet',
    trim: 0x315bba,
    fixtures: [
      ['Record sleeve frame', 137, 8, 492, 125],
      ['Selection panel', 133, 396, 505, 477],
    ],
  },
}

const tangent = Math.tan(THREE.MathUtils.degToRad(25))

export const createRoomShell = (texture: THREE.Texture, profile: RoomProfile): THREE.Group => {
  const shell = new THREE.Group()
  const surface = new THREE.MeshBasicMaterial({ map: texture, alphaTest: 0.25, side: THREE.DoubleSide })
  const point = (x: number, y: number, depth: number): THREE.Vector3 => new THREE.Vector3(((x - 320) / 240) * tangent * depth, ((240 - y) / 240) * tangent * depth, -depth)
  const floorDepth = (y: number): number => profile.depth * Math.min(1, (profile.floor - 240) / Math.max(1, y - 240))
  const depthAt = (y: number): number => Math.min(floorDepth(y), profile.depth * Math.min(1, (240 - profile.ceiling) / Math.max(1, 240 - y)))
  const rows = [...new Set([0, profile.ceiling, profile.floor, ...Array.from({ length: 31 }, (_, n) => n * 16)])].sort((a, b) => a - b)
  const panel = (name: string, columns: number[], sample: (x: number) => number): void => {
    const positions: number[] = []
    const coords: number[] = []
    const indices: number[] = []
    for (const y of rows) {
      for (const x of columns) {
        const depth = depthAt(y)
        positions.push(...point(x, y, depth).toArray())
        coords.push(sample(x) / 640, 1 - y / 480)
      }
    }
    for (let n = 0; n < positions.length / 3 - columns.length; ++n) {
      if ((n + 1) % columns.length !== 0) {
        const below = n + columns.length
        indices.push(n, below, n + 1, n + 1, below, below + 1)
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(coords, 2))
    geometry.setIndex(indices)
    const mesh = new THREE.Mesh(geometry, surface)
    mesh.name = name
    shell.add(mesh)
  }
  panel('Original room', [0, 640], x => x)
  const trim = new THREE.MeshStandardMaterial({ color: profile.trim, roughness: 0.38 })
  const metal = new THREE.MeshStandardMaterial({ color: 0xb9c1c8, roughness: 0.32, metalness: 0.28 })
  const inset = new THREE.MeshStandardMaterial({ color: 0x454955, roughness: 0.6 })
  const block = (name: string, center: THREE.Vector3, width: number, height: number, depth: number, material: THREE.Material): void => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material)
    mesh.position.copy(center)
    mesh.name = name
    shell.add(mesh)
  }
  for (const [name, left, top, right, bottom] of profile.fixtures ?? []) {
    const depth = Math.min(depthAt(top), depthAt(bottom)) * 0.97
    const a = point(left, top, depth)
    const b = point(right, bottom, depth)
    const center = a.clone().lerp(b, 0.5)
    const thickness = depth * 0.025
    block(name, center.clone().add(new THREE.Vector3(0, 0, -thickness / 2)), b.x - a.x, a.y - b.y, thickness, trim)
    const geometry = new THREE.PlaneGeometry(b.x - a.x, a.y - b.y)
    const uv = geometry.getAttribute('uv')
    for (let n = 0; n < uv.count; ++n) {
      uv.setXY(n, (left + uv.getX(n) * (right - left)) / 640, 1 - (bottom + uv.getY(n) * (top - bottom)) / 480)
    }
    const face = new THREE.Mesh(geometry, surface)
    face.position.copy(center)
    face.position.z += 0.002
    shell.add(face)
  }
  for (const sign of [-1, 1]) {
    const edge = sign < 0 ? 0 : 640
    const columns = Array.from({ length: 33 }, (_, n) => edge + sign * n * 64)
    panel(sign < 0 ? 'Left wing' : 'Right wing', columns, x => edge - sign * (Math.round(Math.abs(x - edge) / 64) % 2) * 32)

    const height = profile.open ? 0.76 : 1
    const top = profile.open ? profile.floor - 105 : profile.ceiling
    const depth = profile.depth * 0.985
    const bottom = point(edge, profile.floor, depth)
    for (let n = 0; n < 10; ++n) {
      const cap = point(edge + sign * (36 + n * 185), top, depth)
      const pier = new THREE.Mesh(new THREE.BoxGeometry(depth * 0.022, (cap.y - bottom.y) * height, depth * 0.044), trim)
      pier.position.set(cap.x, bottom.y + (cap.y - bottom.y) * height * 0.5, cap.z)
      shell.add(pier)
      const bay = point(edge + sign * (128 + n * 185), profile.floor, depth)
      const unit = (depth * tangent) / 240
      const part = (name: string, y: number, z: number, width: number, height: number, length: number, material: THREE.Material): void => {
        block(name, new THREE.Vector3(bay.x, bay.y + y * unit, bay.z + z * unit), width * unit, height * unit, length * unit, material)
      }
      if (profile.furnishing === 'bench') {
        part('Parts cupboard', 40, 14, 135, 80, 32, trim)
        part('Work surface', 84, 16, 144, 8, 40, metal)
        for (const y of [19, 43, 67]) {
          part('Drawer front', y, 31, 127, 21, 3, inset)
          part('Drawer pull', y + 3, 34, 38, 4, 4, metal)
        }
      } else if (profile.furnishing === 'rail') {
        part('Observation rail', 77, 4, 187, 10, 13, metal)
        part('Rail base', 7, 4, 187, 14, 16, trim)
      } else if (profile.furnishing === 'cabinet') {
        for (const y of [74, 184, 294]) {
          part('Chrome band', y, 4, 185, 6, 10, metal)
        }
      }
    }
  }
  shell.add(new THREE.HemisphereLight(0xffffff, 0x777b88, 2))
  return shell
}
