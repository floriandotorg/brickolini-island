import * as THREE from 'three'
import { brickGeometry, group, mesh, STUD, studs } from '../../kit/bricks.ts'
import { arrowSign } from '../../kit/decals.ts'
import { cylinder, extrude, lathe, merge, polygon, reusedGeometry, roundedBox, transform } from '../../kit/geometry.ts'
import { chrome, decal, emissive, paint, plastic, printed, translucent } from '../../kit/materials.ts'
import { tagControl, tagPressed } from '../../tags.ts'
import { floorBadgeTexture, wantedPosterTexture } from './textures.ts'

export const RED = '#b10f16'
export const BLUE = '#1c2fa0'
export const YELLOW = '#e9a51c'
export const WHITE = '#f1f2f4'
export const WALL = '#a9b8ee'

export interface ArrowPostOptions {
  direction: 'left' | 'right'
  control: string
  length?: number
  height?: number
  railYaw?: number
  postHeight?: number
  railShift?: number
}

export const arrowPost = (options: ArrowPostOptions): THREE.Group => {
  const length = options.length ?? 1.05
  const height = options.height ?? 0.58
  const result = group(`${options.direction} arrow post`)
  const red = plastic(RED, { roughness: 0.3 })
  const rail = 0.11
  const railDepth = 0.13
  const parts: THREE.BufferGeometry[] = [transform(roundedBox(length, 0.09, railDepth + 0.04, 0.015), { y: 0.045 }), transform(roundedBox(length, rail, railDepth, 0.02), { y: height - rail / 2 })]
  const balusters = 5
  for (let n = 0; n < balusters; ++n) {
    const x = -length / 2 + 0.07 + (n * (length - 0.14)) / (balusters - 1)
    parts.push(transform(roundedBox(0.075, height - rail - 0.09, 0.075, 0.012), { x, y: 0.09 + (height - rail - 0.09) / 2 }))
  }
  const studCount = Math.round(length / STUD)
  for (let n = 0; n < studCount; ++n) {
    for (const stud of studs(1, 1, height, { scale: 0.42 })) {
      parts.push(transform(stud, { x: -length / 2 + (length / studCount) * (n + 0.5) }))
    }
  }
  result.add(mesh(merge(parts), red, { x: Math.cos(options.railYaw ?? 0) * (options.railShift ?? 0), z: -Math.sin(options.railYaw ?? 0) * (options.railShift ?? 0), ry: options.railYaw ?? 0 }, 'railing'))

  const base = group('post base', { y: height + 0.03 })
  base.add(mesh(cylinder(0.12, 0.2, 0.02, 40), plastic('#3c5f8c', { roughness: 0.35 })))
  base.add(mesh(cylinder(0.075, 0.04, 0.008, 32), plastic('#3c5f8c', { roughness: 0.35 }), { y: 0.2 }))
  result.add(base)

  const postBottom = height + 0.27
  const postHeight = options.postHeight ?? 0.36
  const postMaterial = translucent('#d8ecff', 0.85, 0.15)
  result.add(mesh(cylinder(0.042, postHeight, 0.01, 24), postMaterial, { y: postBottom }, 'post'))

  const sign = group('arrow sign', { y: postBottom + postHeight + 0.13 })
  const radius = 0.155
  sign.add(mesh(transform(cylinder(radius, 0.035, 0.01, 48), { rx: Math.PI / 2, z: -0.0175 }), plastic('#c6dcef', { roughness: 0.3 })))
  const face = (arrow: string, pressed: boolean): THREE.Mesh => tagPressed(mesh(new THREE.CircleGeometry(radius * 0.97, 48), decal(arrowSign(options.direction, 512, { arrow, background: '#f7fbff', ring: '#dbe9f6' }), { roughness: 0.35, emissive: 0.3 }), { z: 0.019 }), pressed)
  sign.add(face('#d0141c', false))
  sign.add(face('#2fe01a', true))
  const back = mesh(new THREE.CircleGeometry(radius * 0.97, 48), plastic('#e9f1f8'), { z: -0.019, ry: Math.PI })
  sign.add(back)
  tagControl(sign, options.control, undefined, { offset: [0, -0.01, -0.01] })
  result.add(sign)
  return result
}

export const trashBin = (width = 0.5, depth = 0.46, height = 0.8): THREE.Group => {
  const result = group('trash bin')
  const white = plastic(WHITE, { roughness: 0.28 })
  result.add(mesh(roundedBox(width, height - 0.1, depth, 0.025), white, { y: (height - 0.1) / 2 }))
  result.add(mesh(roundedBox(width + 0.02, 0.1, depth + 0.02, 0.02), plastic(YELLOW, { roughness: 0.3 }), { y: height - 0.05 }))
  const roofHeight = 0.2
  const roof = extrude(
    polygon([
      [-(depth + 0.06) / 2, 0],
      [(depth + 0.06) / 2, 0],
      [0, roofHeight],
    ]),
    width + 0.06,
    0.015,
  )
  roof.rotateY(Math.PI / 2)
  roof.translate(-(width + 0.06) / 2, height, 0)
  result.add(mesh(roof, plastic(RED, { roughness: 0.3 }), {}, 'roof'))
  result.add(mesh(roundedBox(width * 0.6, 0.012, 0.06, 0.004), plastic('#2a2a2c'), { y: height + roofHeight * 0.55, z: depth * 0.18, rx: -0.72 }))
  return result
}

export interface CorkboardOptions {
  width: number
  height: number
  columns: number
  rows: number
  posters: readonly (readonly [number, number, number])[]
}

export const corkboard = (options: CorkboardOptions): THREE.Group => {
  const result = group('corkboard')
  const frame = 0.12
  const frameMaterial = plastic(YELLOW, { roughness: 0.32 })
  const { width, height } = options
  result.add(
    mesh(
      merge([
        transform(roundedBox(width, frame, 0.09, 0.02), { y: height / 2 - frame / 2 }),
        transform(roundedBox(width, frame, 0.09, 0.02), { y: -height / 2 + frame / 2 }),
        transform(roundedBox(frame, height - frame * 2, 0.09, 0.02), { x: -width / 2 + frame / 2 }),
        transform(roundedBox(frame, height - frame * 2, 0.09, 0.02), { x: width / 2 - frame / 2 }),
      ]),
      frameMaterial,
      { z: 0.045 },
      'frame',
    ),
  )
  const innerWidth = width - frame * 2
  const innerHeight = height - frame * 2
  result.add(mesh(roundedBox(innerWidth + 0.01, innerHeight + 0.01, 0.04, 0.008), plastic('#a9abb0', { roughness: 0.45 }), { z: 0.02 }, 'plate'))
  const pitchX = innerWidth / options.columns
  const pitchY = innerHeight / options.rows
  const pegScale = (Math.min(pitchX, pitchY) * 0.62) / STUD
  const pegs = reusedGeometry(`corkboard-pegs:${width}:${height}:${options.columns}:${options.rows}`, () => {
    const parts: THREE.BufferGeometry[] = []
    for (let column = 0; column < options.columns; ++column) {
      for (let row = 0; row < options.rows; ++row) {
        for (const stud of studs(1, 1, 0, { scale: pegScale })) {
          parts.push(transform(stud, { rx: Math.PI / 2, x: -innerWidth / 2 + pitchX * (column + 0.5), y: -innerHeight / 2 + pitchY * (row + 0.5) }))
        }
      }
    }
    return merge(parts)
  })
  result.add(mesh(pegs, plastic('#a9abb0', { roughness: 0.42 }), { z: 0.04 }, 'pegs'))
  for (const [seed, x, y] of options.posters) {
    result.add(mesh(new THREE.PlaneGeometry(0.42, 0.58), printed(wantedPosterTexture(seed), { roughness: 0.75, clearcoat: 0 }), { x, y, z: 0.075, rz: (seed % 3) * 0.006 - 0.006 }, 'poster'))
  }
  return result
}

export const floorBadge = (width: number, depth = width): THREE.Mesh => {
  const result = mesh(new THREE.PlaneGeometry(width, depth), decal(floorBadgeTexture(), { roughness: 0.4, clearcoat: 0.3 }), {}, 'floor badge')
  result.rotation.set(-Math.PI / 2, 0, 0)
  result.castShadow = false
  return result
}

export const redPlate = (columns: number, rows: number, scale = 0.5): THREE.Mesh => mesh(brickGeometry(columns, rows, 1, { scale }), plastic(RED, { roughness: 0.3 }), {}, 'plate')

export const stripe = (length: number, material: THREE.Material = plastic(YELLOW, { roughness: 0.35 })): THREE.Mesh => mesh(roundedBox(length, 0.05, 0.02, 0.006), material)

export const wallPaint = (color: string): THREE.MeshStandardMaterial => paint(color, 0.6)

export const downlight = (x: number, ceiling: number, z: number): THREE.Group => {
  const result = group('downlight', { x, y: ceiling, z })
  result.add(mesh(transform(cylinder(0.24, 0.04, 0.01, 40), { y: -0.04 }), plastic('#e9ebf2', { roughness: 0.3 })))
  result.add(mesh(new THREE.CircleGeometry(0.17, 40), emissive('#fff6e6', 3), { y: -0.041, rx: Math.PI / 2 }))
  result.traverse(child => {
    child.castShadow = false
  })
  return result
}

export const locker = (): THREE.Group => {
  const result = group('locker')
  const blue = plastic(BLUE, { roughness: 0.3 })
  result.add(mesh(roundedBox(0.52, 1.9, 0.62, 0.03), blue, { y: 0.95 }))
  for (const y of [0.55, 1.05, 1.55]) {
    result.add(mesh(roundedBox(0.02, 0.05, 0.4, 0.01), plastic(YELLOW, { roughness: 0.3 }), { x: -0.27, y }))
  }
  result.add(mesh(roundedBox(0.04, 0.22, 0.05, 0.015), chrome('#c9ced6', 0.25), { x: -0.28, y: 1.05, z: 0.22 }))
  result.add(mesh(roundedBox(0.56, 0.06, 0.66, 0.02), plastic(RED, { roughness: 0.3 }), { y: 1.93 }))
  return result
}

export const bench = (): THREE.Group => {
  const result = group('bench')
  const blue = plastic(BLUE, { roughness: 0.3 })
  result.add(mesh(roundedBox(1.6, 0.12, 0.5, 0.03), blue, { y: 0.46 }))
  result.add(mesh(roundedBox(0.3, 0.4, 0.46, 0.03), blue, { x: -0.6, y: 0.2 }))
  result.add(mesh(roundedBox(0.3, 0.4, 0.46, 0.03), blue, { x: 0.6, y: 0.2 }))
  result.add(mesh(roundedBox(1.6, 0.5, 0.1, 0.03), blue, { y: 0.8, z: 0.22 }))
  return result
}

export const waterCooler = (): THREE.Group => {
  const result = group('water cooler')
  result.add(mesh(roundedBox(0.42, 1.0, 0.4, 0.04), plastic('#eef0f4', { roughness: 0.3 }), { y: 0.5 }))
  result.add(mesh(roundedBox(0.3, 0.16, 0.06, 0.02), plastic('#2a2c33'), { y: 0.72, z: -0.2 }))
  result.add(mesh(transform(cylinder(0.025, 0.06, 0.008, 16), { rx: Math.PI / 2 }), plastic('#1c5fd6'), { x: -0.06, y: 0.76, z: -0.24 }))
  result.add(mesh(transform(cylinder(0.025, 0.06, 0.008, 16), { rx: Math.PI / 2 }), plastic(RED), { x: 0.06, y: 0.76, z: -0.24 }))
  const bottle = lathe(
    [
      [0, 0],
      [0.06, 0],
      [0.06, 0.06],
      [0.17, 0.12],
      [0.17, 0.48],
      [0.14, 0.52],
      [0, 0.52],
    ],
    40,
  )
  result.add(mesh(bottle, translucent('#6fa8ff', 0.55, 0.08), { y: 1.0 }, 'bottle'))
  return result
}
