import * as THREE from 'three'
import { mesh } from '../../kit/bricks.ts'
import { merge, reusedGeometry, transform } from '../../kit/geometry.ts'

export interface Rect {
  left: number
  right: number
  bottom: number
  top: number
}

const chamferedBlock = (width: number, height: number, depth: number, bevel: number): THREE.BufferGeometry =>
  reusedGeometry(`chamfered-block:${width}:${height}:${depth}:${bevel}`, () => {
    const b = Math.min(bevel, width * 0.3, height * 0.3)
    const shape = new THREE.Shape()
    shape.moveTo(-width / 2, -height / 2)
    shape.lineTo(width / 2, -height / 2)
    shape.lineTo(width / 2, height / 2)
    shape.lineTo(-width / 2, height / 2)
    shape.closePath()
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: Math.max(1e-3, depth - b * 2), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 1 })
    geometry.translate(0, 0, b)
    return geometry
  })

const subtract = (piece: Rect, hole: Rect): Rect[] => {
  if (piece.right <= hole.left || piece.left >= hole.right || piece.top <= hole.bottom || piece.bottom >= hole.top) {
    return [piece]
  }
  const result: Rect[] = []
  if (piece.left < hole.left) {
    result.push({ ...piece, right: hole.left })
  }
  if (piece.right > hole.right) {
    result.push({ ...piece, left: hole.right })
  }
  const left = Math.max(piece.left, hole.left)
  const right = Math.min(piece.right, hole.right)
  if (piece.top > hole.top) {
    result.push({ left, right, bottom: hole.top, top: piece.top })
  }
  if (piece.bottom < hole.bottom) {
    result.push({ left, right, bottom: piece.bottom, top: hole.bottom })
  }
  return result
}

export interface BrickWallOptions {
  area: Rect
  plane: number
  brickWidth: number
  brickHeight: number
  jointY: number
  jointX: number
  holes: Rect[]
  material: THREE.Material
  mortar: THREE.Material
}

export const brickWall = (options: BrickWallOptions): THREE.Group => {
  const result = new THREE.Group()
  result.name = 'brick wall'
  const { area, brickWidth, brickHeight } = options
  const gap = 0.012
  const firstRow = Math.floor((area.bottom - options.jointY) / brickHeight)
  const geometries: THREE.BufferGeometry[] = []
  for (let row = firstRow; options.jointY + row * brickHeight < area.top; ++row) {
    const bottom = Math.max(area.bottom, options.jointY + row * brickHeight)
    const top = Math.min(area.top, options.jointY + (row + 1) * brickHeight)
    const shift = (((row % 2) + 2) % 2) * (brickWidth / 2)
    const firstColumn = Math.floor((area.left - options.jointX - shift) / brickWidth)
    for (let column = firstColumn; options.jointX + shift + column * brickWidth < area.right; ++column) {
      const left = Math.max(area.left, options.jointX + shift + column * brickWidth)
      const right = Math.min(area.right, options.jointX + shift + (column + 1) * brickWidth)
      let pieces: Rect[] = [{ left, right, bottom, top }]
      for (const hole of options.holes) {
        pieces = pieces.flatMap(piece => subtract(piece, hole))
      }
      for (const piece of pieces) {
        const width = piece.right - piece.left - gap
        const height = piece.top - piece.bottom - gap
        if (width < 0.03 || height < 0.03) {
          continue
        }
        const variation = ((row * 7 + column * 13) % 5) * 0.002
        geometries.push(transform(chamferedBlock(width, height, 0.12, 0.014), { x: (piece.left + piece.right) / 2, y: (piece.top + piece.bottom) / 2, z: variation }))
      }
    }
  }
  const bricks = mesh(merge(geometries), options.material, { z: options.plane }, 'bricks')
  result.add(bricks)
  const backing = new THREE.Shape()
  backing.moveTo(-area.left, area.bottom)
  backing.lineTo(-area.left, area.top)
  backing.lineTo(-area.right, area.top)
  backing.lineTo(-area.right, area.bottom)
  backing.closePath()
  for (const hole of options.holes) {
    const path = new THREE.Path()
    path.moveTo(-hole.left, hole.bottom)
    path.lineTo(-hole.right, hole.bottom)
    path.lineTo(-hole.right, hole.top)
    path.lineTo(-hole.left, hole.top)
    path.closePath()
    backing.holes.push(path)
  }
  result.add(mesh(new THREE.ShapeGeometry(backing), options.mortar, { z: options.plane + 0.08, ry: Math.PI }, 'mortar'))
  return result
}
