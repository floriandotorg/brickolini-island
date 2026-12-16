import * as THREE from 'three'
import { group, mesh, studs } from '../../kit/bricks.ts'
import { canvasTexture } from '../../kit/decals.ts'
import { box, cylinder, extrude, merge, roundedBox, roundedRect, transform } from '../../kit/geometry.ts'
import { paint, plastic, printed } from '../../kit/materials.ts'
import { BLUE, holePath, RED } from './parts.ts'
import { pixelOnPlane } from './view-camera.ts'

const FLOOR = -2.75
const CEILING = 7.75
const WALL_SLOPE = -0.035
const WALL_OFFSET = 4.45
const CABINET_FRONT = 2.92
const NICHE_FRONT = 4.18

export interface ScoreWingParts {
  wing: THREE.Group
  controls: Map<string, THREE.Object3D>
}

const wallZ = (x: number): number => WALL_OFFSET + WALL_SLOPE * x

const brickWallTexture = (): THREE.Texture =>
  canvasTexture(
    512,
    512,
    (context, width, height) => {
      context.fillStyle = '#e4e4e8'
      context.fillRect(0, 0, width, height)
      context.strokeStyle = 'rgba(120, 124, 140, 0.18)'
      context.lineWidth = 2
      const rows = 8
      for (let row = 0; row < rows; ++row) {
        const y = (row * height) / rows
        context.beginPath()
        context.moveTo(0, y)
        context.lineTo(width, y)
        context.stroke()
        const offset = row % 2 === 0 ? 0 : width / 4
        for (let x = offset; x < width; x += width / 2) {
          context.beginPath()
          context.moveTo(x, y)
          context.lineTo(x, y + height / rows)
          context.stroke()
        }
      }
    },
    { repeat: true },
  )

const PILLARS = [10.0, 6.55, 3.0, -0.36, -3.6, -7.0]

const wall = (room: THREE.Group): void => {
  const texture = brickWallTexture()
  texture.repeat.set(1, 1)
  const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8, color: '#f2f2f6' })
  const height = CEILING - FLOOR
  const panels: [number, number][] = [
    [11.5, wallZ(11.5)],
    [-7.0, wallZ(-7.0)],
  ]
  for (let n = 1; n < panels.length; ++n) {
    const [x0, z0] = panels[n - 1]
    const [x1, z1] = panels[n]
    const length = Math.hypot(x1 - x0, z1 - z0)
    const geometry = new THREE.PlaneGeometry(length, height)
    const uv = geometry.getAttribute('uv')
    for (let m = 0; m < uv.count; ++m) {
      uv.setXY(m, uv.getX(m) * (length / 2.6), uv.getY(m) * (height / 2.6))
    }
    room.add(mesh(geometry, material, { x: (x0 + x1) / 2, y: FLOOR + height / 2, z: (z0 + z1) / 2, ry: Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2 }, 'score wall'))
  }
  const blue = plastic(BLUE, { roughness: 0.35 })
  for (const x of PILLARS) {
    const z = wallZ(x) - 0.12
    const pillar = group('wall pillar', { x, z, ry: Math.atan(WALL_SLOPE) })
    pillar.add(mesh(roundedBox(0.36, height, 0.26, 0.03), blue, { y: FLOOR + height / 2 }))
    const bumps: THREE.BufferGeometry[] = []
    for (let y = FLOOR + 0.2; y < CEILING; y += 0.32) {
      bumps.push(transform(cylinder(0.09, 0.06, 0.012, 16), { x: 0.18, y, rz: -Math.PI / 2 }))
    }
    pillar.add(mesh(merge(bumps), blue))
    room.add(pillar)
  }
  room.add(mesh(roundedBox(17.2, 0.14, 0.12, 0.02), blue, { x: 1.5, y: FLOOR + 0.07, z: wallZ(1.5) - 0.06, ry: Math.atan(WALL_SLOPE) }, 'skirting'))
}

const historyNiche = (room: THREE.Group, controls: Map<string, THREE.Object3D>): void => {
  const topLeft = pixelOnPlane('infoscor', 60, 50, 'z', NICHE_FRONT)
  const bottomRight = pixelOnPlane('infoscor', 185, 215, 'z', NICHE_FRONT)
  const width = topLeft.x - bottomRight.x
  const height = topLeft.y - bottomRight.y
  const center = { x: (topLeft.x + bottomRight.x) / 2, y: (topLeft.y + bottomRight.y) / 2 }
  const innerWidth = width * 0.72
  const innerHeight = height * 0.83
  const shape = roundedRect(width, height, 0.03)
  const arch = new THREE.Path()
  const innerBottom = -height / 2 + height * 0.1
  const archTop = innerBottom + innerHeight
  arch.moveTo(-innerWidth / 2, innerBottom)
  arch.lineTo(innerWidth / 2, innerBottom)
  arch.lineTo(innerWidth / 2, archTop - innerWidth * 0.25)
  arch.quadraticCurveTo(0, archTop + innerWidth * 0.05, -innerWidth / 2, archTop - innerWidth * 0.25)
  arch.closePath()
  shape.holes.push(holePath(arch))
  const niche = group('history niche', { x: center.x, y: center.y, z: NICHE_FRONT })
  niche.add(mesh(transform(extrude(shape, 0.22, 0), { ry: Math.PI, z: 0.22 }), plastic('#d01414', { roughness: 0.43, clearcoat: 0.12 })))
  const backZ = 0.5
  niche.add(mesh(new THREE.CylinderGeometry(innerWidth / 2, innerWidth / 2, innerHeight, 40, 1, true, -Math.PI / 2, Math.PI), paint('#e9ecf6', 0.35), { y: innerBottom + innerHeight / 2, z: 0.22 }))
  niche.children.at(-1)?.traverse(object => {
    if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshStandardMaterial) {
      object.material.side = THREE.BackSide
    }
  })
  niche.add(mesh(box(innerWidth, 0.04, backZ), paint('#f1f1f4', 0.4), { y: innerBottom, z: 0.25 }))
  const shelfHeight = height * 0.16
  niche.add(mesh(roundedBox(innerWidth, shelfHeight, 0.08, 0.01), paint('#e8e8ee', 0.4), { y: innerBottom + shelfHeight / 2, z: 0.06 }))
  const plaque = group('plaque', { y: innerBottom + shelfHeight * 0.62, z: 0.02 })
  plaque.add(mesh(roundedBox(0.4, 0.3, 0.08, 0.02), plastic('#f0f0f0'), {}))
  plaque.add(mesh(roundedBox(0.32, 0.08, 0.09, 0.01), plastic('#d01414'), { y: 0.06 }))
  plaque.add(mesh(roundedBox(0.32, 0.05, 0.09, 0.01), plastic('#f2c21a'), { y: -0.03 }))
  plaque.add(mesh(roundedBox(0.32, 0.04, 0.09, 0.01), plastic('#1c1c1c'), { y: -0.09 }))
  niche.add(plaque)
  const bookTop = pixelOnPlane('infoscor', 108, 103, 'z', NICHE_FRONT + 0.25)
  const bookBottom = pixelOnPlane('infoscor', 140, 168, 'z', NICHE_FRONT + 0.25)
  const book = group('Book_Ctl', { x: (bookTop.x + bookBottom.x) / 2 - center.x, y: bookBottom.y - center.y, z: 0.025 })
  const bookWidth = bookTop.x - bookBottom.x
  const bookHeight = bookTop.y - bookBottom.y
  const volume = group('history volume')
  const cover = plastic(BLUE)
  const page = plastic('#fff8dc')
  const leaf = (side: number): THREE.Group => {
    const half = group(side === 1 ? 'front cover' : 'back cover', { x: side * 0.065 })
    half.add(mesh(roundedBox(0.055, bookHeight, bookWidth, 0.02), cover, { x: side * 0.053, y: bookHeight / 2, z: bookWidth / 2 }))
    half.add(mesh(roundedBox(0.084, bookHeight - 0.055, bookWidth - 0.035, 0.01), page, { x: -side * 0.019, y: bookHeight / 2, z: bookWidth / 2 }))
    half.add(mesh(box(0.005, bookHeight - 0.14, bookWidth - 0.105), plastic('#107444'), { x: -side * 0.063, y: bookHeight / 2, z: bookWidth / 2 }))
    return half
  }
  volume.add(leaf(-1), leaf(1), mesh(roundedBox(0.3, bookHeight, 0.09, 0.025), plastic('#48495e'), { y: bookHeight / 2 }))
  for (let n = 0; n < 4; ++n) {
    volume.children[0].add(mesh(cylinder(0.08, 0.045, 0.01, 20), cover, { x: -0.079, y: bookHeight * (0.15 + n * 0.23), z: bookWidth * 0.67, rz: Math.PI / 2 }))
  }
  book.add(volume)
  controls.set('Book_Ctl', book)
  niche.add(book)
  room.add(niche)
}

let artwork: HTMLImageElement | undefined

export const loadPackaging = async (): Promise<void> => {
  if (typeof Image === 'undefined') {
    return
  }
  const image = new Image()
  image.src = '/org/infoscor/11.png'
  try {
    await image.decode()
    artwork = image
  } catch {
    artwork = undefined
  }
}

const boxArt = (state: number, lid: boolean): THREE.Texture =>
  canvasTexture(768, lid ? 384 : 160, (context, width, height) => {
    context.fillStyle = '#103bb5'
    context.fillRect(0, 0, width, height)
    if (artwork == null) {
      context.fillStyle = '#d32418'
      context.fillRect(12, 12, 128, 128)
      context.fillStyle = '#fff'
      context.font = 'italic 900 34px sans-serif'
      context.fillText('BRICK', 17, 86)
      context.font = 'bold 68px sans-serif'
      context.fillText(`SYSTEM 0${state}`, 164, 94)
      return
    }
    const picture = state === 1 ? [71, 231, 45, 31] : state === 2 ? [140, 265, 63, 26] : [102, 299, 51, 26]
    const [x, y, w, h] = picture
    context.drawImage(artwork, x, y, w, h, lid ? 0 : 306, 0, lid ? width : width - 306, height)
    context.drawImage(artwork, 68, 267, 41, 18, 14, 12, 268, 118)
    context.fillStyle = '#ffffff'
    context.font = 'bold 22px sans-serif'
    context.fillText(['', '01', '02', '03'][state], 22, 154)
  })

const BOXES = [
  { state: 1, rect: [45, 228, 190, 262], depth: 1.06 },
  { state: 2, rect: [63, 262, 205, 297], depth: 1.06 },
  { state: 3, rect: [48, 297, 206, 330], depth: 1.06 },
] as const

const cabinet = (room: THREE.Group, controls: Map<string, THREE.Object3D>): void => {
  const topLeft = pixelOnPlane('infoscor', 30, 215, 'z', CABINET_FRONT)
  const bottomRight = pixelOnPlane('infoscor', 222, 358, 'z', CABINET_FRONT)
  const width = topLeft.x - bottomRight.x
  const height = topLeft.y - FLOOR
  const center = (topLeft.x + bottomRight.x) / 2
  const depth = wallZ(center) - CABINET_FRONT
  const result = group('box cabinet', { x: center, y: FLOOR, z: CABINET_FRONT })
  const yellow = plastic('#e7bd12', { roughness: 0.32 })
  const frame = roundedRect(width, height, 0.03, 0, height / 2)
  frame.holes.push(holePath(roundedRect(width - 0.24, height - 0.2, 0.02, 0, height / 2)))
  result.add(mesh(transform(extrude(frame, 0.12, 0), { ry: Math.PI, z: 0.12 }), yellow))
  result.add(mesh(box(width - 0.2, height - 0.1, 0.05), plastic('#c99f0a', { roughness: 0.5 }), { y: height / 2, z: depth - 0.03 }))
  result.add(mesh(box(0.08, height, depth), yellow, { x: width / 2 - 0.06, y: height / 2, z: depth / 2 }))
  result.add(mesh(box(0.08, height, depth), yellow, { x: -width / 2 + 0.06, y: height / 2, z: depth / 2 }))
  const baseTop = pixelOnPlane('infoscor', 125, 330, 'z', CABINET_FRONT).y - FLOOR
  result.add(mesh(roundedBox(width - 0.24, baseTop, depth - 0.02, 0.03), plastic(RED, { roughness: 0.4 }), { y: baseTop / 2, z: depth / 2 }))
  room.add(result)
  for (const definition of BOXES) {
    const [x0, y0, x1, y1] = definition.rect
    const a = pixelOnPlane('infoscor', x0, y0, 'z', CABINET_FRONT + 0.05)
    const b = pixelOnPlane('infoscor', x1, y1, 'z', CABINET_FRONT + 0.05)
    const boxWidth = a.x - b.x
    const boxHeight = a.y - b.y
    const boxGroup = group('LegoBox_Ctl', { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: CABINET_FRONT + 0.05 + definition.depth / 2, ry: definition.state === 2 ? -0.03 : 0.02 })
    const carton = group(`carton ${definition.state}`)
    const art = printed(boxArt(definition.state, false), { roughness: 0.42, clearcoat: 0.2 })
    const lid = printed(boxArt(definition.state, true), { roughness: 0.42 })
    const side = plastic('#103bb5')
    const height = boxHeight - 0.018
    carton.add(mesh(roundedBox(boxWidth - 0.018, 0.034, definition.depth, 0.012), side, { y: height / 2 - 0.017 }))
    for (const sign of [-1, 1]) {
      carton.add(mesh(roundedBox(boxWidth - 0.018, height, 0.03, 0.01), side, { z: sign * (definition.depth / 2 - 0.015) }))
      carton.add(mesh(roundedBox(0.03, height, definition.depth - 0.06, 0.01), side, { x: sign * (boxWidth / 2 - 0.024) }))
      carton.add(mesh(new THREE.PlaneGeometry(boxWidth - 0.05, height - 0.03), art, { z: sign * (definition.depth / 2 + 0.002), ry: sign === 1 ? 0 : Math.PI }))
      carton.add(mesh(new THREE.PlaneGeometry(definition.depth - 0.03, height - 0.03), art, { x: sign * (boxWidth / 2 - 0.007), ry: (sign * Math.PI) / 2 }))
    }
    carton.add(mesh(new THREE.PlaneGeometry(boxWidth - 0.05, definition.depth - 0.04), lid, { y: height / 2 + 0.002, rx: -Math.PI / 2, rz: Math.PI }))
    const flap = group('flap', { z: -definition.depth / 2, y: -height / 2 })
    flap.add(mesh(roundedBox(boxWidth - 0.02, 0.022, definition.depth, 0.009), plastic('#113293'), { z: definition.depth / 2 }))
    carton.add(flap)
    boxGroup.add(carton)
    controls.set(`LegoBox_Ctl#${definition.state}`, boxGroup)
    room.add(boxGroup)
  }
}

const baseplate = (room: THREE.Group): void => {
  const corners = [pixelOnPlane('infoscor', 25, 362, 'y', FLOOR), pixelOnPlane('infoscor', 330, 362, 'y', FLOOR), pixelOnPlane('infoscor', 25, 420, 'y', FLOOR)]
  const width = corners[0].x - corners[1].x
  const depth = corners[0].z - corners[2].z
  const pitch = 0.32
  const columns = Math.round(width / pitch)
  const rows = Math.round(depth / pitch)
  const plate = group('baseplate', { x: (corners[0].x + corners[1].x) / 2, y: FLOOR, z: (corners[0].z + corners[2].z) / 2 })
  const green = plastic('#0e7a2c', { roughness: 0.35 })
  plate.add(mesh(box(columns * pitch, 0.04, rows * pitch), green, { y: 0.02 }))
  plate.add(mesh(merge(studs(columns, rows, 0.04, { scale: 1 })), green))
  room.add(plate)
}

export const buildScoreWing = (): ScoreWingParts => {
  const wing = group('score wing')
  const controls = new Map<string, THREE.Object3D>()
  wall(wing)
  historyNiche(wing, controls)
  cabinet(wing, controls)
  baseplate(wing)
  return { wing, controls }
}
