import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { canvasTexture, circle, drawInfoGlyph } from '../../kit/decals.ts'
import { roundedBox } from '../../kit/geometry.ts'
import { decal, paint, plastic } from '../../kit/materials.ts'
import type { PixelFrame } from './frame.ts'
import { baseplate } from './tiles.ts'

export const PAGE_TOP = 85
export const PAGE_BOTTOM = 418
export const SPINE = 338
const LEFT_EDGE = 121
const RIGHT_EDGE = 553
const COVER_LEFT = 102
export const COVER_RIGHT = 573
const COVER_BOTTOM = 430
const BLOCK_DEPTH = 13
const COVER_DEPTH = 5
const FALLOFF = 17
const GUTTER = 7
const GUTTER_DEPTH = 10
export const BASEPLATE_PITCH = 9.45

const EDGE_TONE = new THREE.Color('#cdb99a')
const GUTTER_TONE = new THREE.Color('#8f897c')
const PAPER_TONE = new THREE.Color('#ffffff')

const pageProfile = (edge: number): [number, number, THREE.Color][] => {
  const direction = Math.sign(SPINE - edge)
  const points: [number, number, THREE.Color][] = []
  const steps = 14
  for (let n = 0; n <= steps; ++n) {
    const t = n / steps
    const angle = Math.PI - t * (Math.PI / 2)
    points.push([edge + direction * FALLOFF * (1 + Math.cos(angle)), -BLOCK_DEPTH * (1 - Math.sin(angle)), EDGE_TONE.clone().lerp(PAPER_TONE, t ** 1.6)])
  }
  for (let n = 0; n <= steps; ++n) {
    const t = n / steps
    points.push([SPINE - direction * GUTTER * (1 - t), -GUTTER_DEPTH * t ** 2.6, PAPER_TONE.clone().lerp(GUTTER_TONE, t ** 3)])
  }
  return direction > 0 ? points : points.reverse()
}

const pageSurface = (frame: PixelFrame, edge: number): THREE.BufferGeometry => {
  const profile = pageProfile(edge)
  const positions: number[] = []
  const normals: number[] = []
  const colors: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const rows = [PAGE_BOTTOM, PAGE_TOP]
  for (const [n, [px, z, tone]] of profile.entries()) {
    const previous = profile[Math.max(0, n - 1)]
    const next = profile[Math.min(profile.length - 1, n + 1)]
    const dx = next[0] - previous[0]
    const dz = next[1] - previous[1]
    const length = Math.hypot(dx, dz)
    for (const [row, py] of rows.entries()) {
      const point = frame.at(px, py, z)
      positions.push(point.x, point.y, point.z)
      normals.push(-dz / length, 0, dx / length)
      colors.push(tone.r, tone.g, tone.b)
      uvs.push((px - LEFT_EDGE) / (RIGHT_EDGE - LEFT_EDGE), row)
    }
  }
  for (let n = 0; n < profile.length - 1; ++n) {
    const a = n * 2
    indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return geometry
}

const board = (frame: PixelFrame, left: number, right: number, material: THREE.Material): THREE.Mesh => {
  const front = -BLOCK_DEPTH + 0.5
  const rect = frame.rect(left, PAGE_TOP + 3, right, COVER_BOTTOM, front)
  return mesh(roundedBox(rect.width, rect.height, COVER_DEPTH, 1.6, 3), material, { x: rect.x, y: rect.y, z: front - COVER_DEPTH / 2 }, 'cover')
}

const coverTexture = (): THREE.Texture =>
  canvasTexture(512, 512, (context, size) => {
    const r = size / 2
    circle(context, r, r, r * 0.96, '#f4f4f0', '#0e2f86', size * 0.05)
    circle(context, r, r, r * 0.7, undefined, '#9aa3b5', size * 0.03)
    drawInfoGlyph(context, r, r + size * 0.02, size * 0.82, '#c8141c')
  })

const coverEmblem = (frame: PixelFrame): THREE.Mesh => {
  const rect = frame.rect(COVER_LEFT, PAGE_TOP + 3, SPINE, COVER_BOTTOM, -BLOCK_DEPTH - COVER_DEPTH)
  const size = rect.width * 0.5
  return mesh(new THREE.CircleGeometry(size / 2, 64), decal(coverTexture(), { roughness: 0.35, clearcoat: 0.4 }), { x: rect.x, y: rect.y + rect.height * 0.08, z: -BLOCK_DEPTH - COVER_DEPTH - 0.3, ry: Math.PI }, 'cover emblem')
}

export const openBook = (frame: PixelFrame): THREE.Group => {
  const book = group('open book')
  const paper = paint('#fffdf6', 0.78)
  const pageMaterial = new THREE.MeshStandardMaterial({ color: '#fff6df', roughness: 0.8, vertexColors: true })
  const cover = plastic('#1747b4', { roughness: 0.38, clearcoat: 0.3 })
  book.add(mesh(pageSurface(frame, LEFT_EDGE), pageMaterial, {}, 'left page'))
  book.add(mesh(pageSurface(frame, RIGHT_EDGE), pageMaterial, {}, 'right page'))
  for (const [left, right] of [
    [LEFT_EDGE + 2, SPINE - 1],
    [SPINE + 1, RIGHT_EDGE - 2],
  ]) {
    const block = frame.rect(left, PAGE_TOP + 1, right, PAGE_BOTTOM - 1, -BLOCK_DEPTH + 1)
    book.add(mesh(new THREE.BoxGeometry(block.width, block.height, BLOCK_DEPTH - 2), paper, { x: block.x, y: block.y, z: -BLOCK_DEPTH / 2 }, 'page block'))
  }
  book.add(board(frame, COVER_LEFT, SPINE + 2, cover), coverEmblem(frame))
  book.add(board(frame, SPINE - 2, COVER_RIGHT, cover))
  const spine = frame.rect(SPINE - 10, PAGE_TOP + 4, SPINE + 10, COVER_BOTTOM - 1, -BLOCK_DEPTH - COVER_DEPTH)
  book.add(mesh(new THREE.CylinderGeometry(10, 10, spine.height, 24, 1, false, Math.PI / 2, Math.PI), cover, { x: spine.x, y: spine.y, z: -BLOCK_DEPTH - COVER_DEPTH + 1 }, 'spine'))
  return book
}

export const pageBaseplate = (frame: PixelFrame, left: number, top: number, right: number, bottom: number, material: THREE.Material): THREE.Mesh => {
  const columns = Math.round((right - left) / BASEPLATE_PITCH)
  const rows = Math.round((bottom - top) / BASEPLATE_PITCH)
  const center = frame.at((left + right) / 2, (top + bottom) / 2, 0)
  const plate = baseplate(columns, rows, BASEPLATE_PITCH, material, 1.6)
  plate.position.copy(center)
  plate.name = 'page baseplate'
  return plate
}

export const BASEPLATE_TOP = 1.6
