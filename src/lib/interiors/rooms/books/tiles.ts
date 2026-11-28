import * as THREE from 'three'
import { mesh } from '../../kit/bricks.ts'
import { canvasTexture } from '../../kit/decals.ts'
import { lathe, merge, reusedGeometry, roundedBox, transform } from '../../kit/geometry.ts'
import { decal, plastic } from '../../kit/materials.ts'

export const TILE_WIDTH = 22.8
export const TILE_HEIGHT = 25.8
export const TILE_DEPTH = 4.2
export const GLYPH_BACK = 26
export const GLYPH_INFO = 27
export const GLYPH_CHECK = 28
export const GLYPH_CHECK_GREEN = 29

const ATLAS_COLUMNS = 8
const ATLAS_ROWS = 4
const CELL_WIDTH = 160
const CELL_HEIGHT = 180
const INK = '#1d1508'

const drawLetter = (context: CanvasRenderingContext2D, letter: string, width: number, height: number): void => {
  context.fillStyle = INK
  context.font = `400 ${height * 0.64}px Arial, Helvetica, sans-serif`
  context.textAlign = 'center'
  context.textBaseline = 'alphabetic'
  const metrics = context.measureText(letter)
  const capHeight = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent
  context.fillText(letter, width / 2, height / 2 + capHeight / 2 - metrics.actualBoundingBoxDescent)
}

const drawBack = (context: CanvasRenderingContext2D, width: number, height: number): void => {
  context.fillStyle = '#0c0a08'
  context.beginPath()
  context.moveTo(width * 0.16, height * 0.52)
  context.lineTo(width * 0.84, height * 0.14)
  context.lineTo(width * 0.84, height * 0.88)
  context.closePath()
  context.fill()
}

const drawInfo = (context: CanvasRenderingContext2D, width: number, height: number): void => {
  const outline = '#2c0806'
  context.fillStyle = '#c8121a'
  context.strokeStyle = outline
  context.lineWidth = width * 0.035
  context.beginPath()
  context.ellipse(width / 2, height / 2, width * 0.4, height * 0.42, 0, 0, Math.PI * 2)
  context.fill()
  context.stroke()
  context.fillStyle = '#fbf7ee'
  context.lineWidth = width * 0.03
  context.beginPath()
  context.ellipse(width / 2, height * 0.27, width * 0.085, height * 0.075, 0, 0, Math.PI * 2)
  context.fill()
  context.stroke()
  const stem = width * 0.09
  const top = height * 0.4
  const bottom = height * 0.77
  const foot = width * 0.17
  context.beginPath()
  context.moveTo(width / 2 - stem - width * 0.05, top)
  context.lineTo(width / 2 + stem, top)
  context.lineTo(width / 2 + stem, bottom - height * 0.07)
  context.lineTo(width / 2 + foot, bottom - height * 0.07)
  context.lineTo(width / 2 + foot, bottom)
  context.lineTo(width / 2 - foot, bottom)
  context.lineTo(width / 2 - foot, bottom - height * 0.07)
  context.lineTo(width / 2 - stem, bottom - height * 0.07)
  context.lineTo(width / 2 - stem, top + height * 0.06)
  context.lineTo(width / 2 - stem - width * 0.05, top + height * 0.06)
  context.closePath()
  context.fill()
  context.stroke()
}

const drawCheck = (context: CanvasRenderingContext2D, width: number, height: number, color: string): void => {
  context.fillStyle = color
  context.beginPath()
  context.moveTo(width * 0.18, height * 0.6)
  context.quadraticCurveTo(width * 0.26, height * 0.52, width * 0.34, height * 0.58)
  context.lineTo(width * 0.42, height * 0.68)
  context.quadraticCurveTo(width * 0.58, height * 0.36, width * 0.8, height * 0.14)
  context.quadraticCurveTo(width * 0.86, height * 0.12, width * 0.84, height * 0.2)
  context.quadraticCurveTo(width * 0.6, height * 0.5, width * 0.46, height * 0.86)
  context.quadraticCurveTo(width * 0.4, height * 0.9, width * 0.36, height * 0.84)
  context.closePath()
  context.fill()
}

const glyphAtlas = (): THREE.Texture =>
  canvasTexture(ATLAS_COLUMNS * CELL_WIDTH, ATLAS_ROWS * CELL_HEIGHT, context => {
    for (let n = 0; n <= GLYPH_CHECK_GREEN; ++n) {
      context.save()
      context.translate((n % ATLAS_COLUMNS) * CELL_WIDTH, Math.floor(n / ATLAS_COLUMNS) * CELL_HEIGHT)
      if (n < 26) {
        drawLetter(context, String.fromCharCode(65 + n), CELL_WIDTH, CELL_HEIGHT)
      } else if (n === GLYPH_BACK) {
        drawBack(context, CELL_WIDTH, CELL_HEIGHT)
      } else if (n === GLYPH_INFO) {
        drawInfo(context, CELL_WIDTH, CELL_HEIGHT)
      } else {
        drawCheck(context, CELL_WIDTH, CELL_HEIGHT, n === GLYPH_CHECK ? '#120d06' : '#24b02c')
      }
      context.restore()
    }
  })

export const glyphOf = (character: string): number => {
  const code = character.toUpperCase().charCodeAt(0) - 65
  return code >= 0 && code < 26 ? code : -1
}

export const setGlyph = (face: THREE.Mesh, glyph: number): void => {
  face.visible = glyph >= 0
  if (glyph < 0) {
    return
  }
  const u0 = (glyph % ATLAS_COLUMNS) / ATLAS_COLUMNS
  const u1 = u0 + 1 / ATLAS_COLUMNS
  const v1 = 1 - Math.floor(glyph / ATLAS_COLUMNS) / ATLAS_ROWS
  const v0 = v1 - 1 / ATLAS_ROWS
  const uv = face.geometry.getAttribute('uv')
  uv.setXY(0, u0, v1)
  uv.setXY(1, u1, v1)
  uv.setXY(2, u0, v0)
  uv.setXY(3, u1, v0)
  uv.needsUpdate = true
}

const SCORE_COLORS = ['#cfd0cc', '#ffb400', '#0a52a0', '#cb1220'] as const

export interface TileKit {
  body: THREE.BufferGeometry
  yellow: THREE.Material
  glyphs: THREE.Material
  plate: THREE.Material
  cell: THREE.BufferGeometry
  scoreColors: THREE.Material[]
}

export const tileKit = (): TileKit => ({
  body: transform(roundedBox(TILE_WIDTH, TILE_HEIGHT, TILE_DEPTH, 1.25, 3), { z: TILE_DEPTH / 2 }),
  yellow: plastic('#ffa900', { roughness: 0.6, clearcoat: 0 }),
  glyphs: decal(glyphAtlas(), { roughness: 0.7, clearcoat: 0 }),
  plate: plastic('#6d7c86', { roughness: 0.38 }),
  cell: transform(roundedBox(4.3, 4.3, 1.5, 0.5, 2), { z: 0.75 }),
  scoreColors: SCORE_COLORS.map(color => plastic(color, { roughness: 0.32 })),
})

export const letterTile = (kit: TileKit, glyph: number, name = 'tile'): THREE.Group => {
  const tile = new THREE.Group()
  tile.name = name
  tile.add(mesh(kit.body, kit.yellow))
  const face = mesh(new THREE.PlaneGeometry(TILE_WIDTH - 0.6, TILE_HEIGHT - 0.6), kit.glyphs, { z: TILE_DEPTH + 0.02 }, 'face')
  face.castShadow = false
  setGlyph(face, glyph)
  tile.add(face)
  return tile
}

export const tileFace = (tile: THREE.Object3D): THREE.Mesh | null => {
  const face = tile.getObjectByName('face')
  return face instanceof THREE.Mesh ? face : null
}

export const scoreBox = (kit: TileKit, scores: readonly (readonly number[])[]): THREE.Group => {
  const box = new THREE.Group()
  box.name = 'score box'
  box.add(mesh(transform(roundedBox(26, 26, 2.2, 0.7, 2), { z: 1.1 }), kit.plate))
  const byColor = new Map<number, THREE.BufferGeometry[]>()
  for (let mission = 0; mission < 5; ++mission) {
    for (let actor = 0; actor < 5; ++actor) {
      const score = scores[mission]?.[actor] ?? 0
      const color = score > 0 && score < SCORE_COLORS.length ? score : 0
      byColor.set(color, [...(byColor.get(color) ?? []), transform(kit.cell.clone(), { x: mission * 5 - 10, y: 10 - actor * 5, z: 2.2 })])
    }
  }
  for (const [color, parts] of byColor) {
    box.add(mesh(merge(parts), kit.scoreColors[color]))
  }
  return box
}

const studGeometry = (radius: number, height: number, segments: number): THREE.BufferGeometry => {
  const bevel = radius * 0.18
  return lathe(
    [
      [0, height],
      [radius - bevel, height],
      [radius, height - bevel],
      [radius, -0.2],
    ],
    segments,
  )
}

export const STUD_HEIGHT = 1.7

export const baseplate = (columns: number, rows: number, pitch: number, material: THREE.Material, thickness = 2): THREE.Mesh => {
  const geometry = reusedGeometry(`baseplate:${columns}:${rows}:${pitch}:${thickness}`, () => {
    const width = columns * pitch
    const height = rows * pitch
    const stud = transform(studGeometry(pitch * 0.3, STUD_HEIGHT, 18), { rx: Math.PI / 2 })
    const parts: THREE.BufferGeometry[] = [transform(roundedBox(width, height, thickness, 0.6, 2), { z: thickness / 2 })]
    for (let column = 0; column < columns; ++column) {
      for (let row = 0; row < rows; ++row) {
        parts.push(transform(stud.clone(), { x: (column - (columns - 1) / 2) * pitch, y: (row - (rows - 1) / 2) * pitch, z: thickness }))
      }
    }
    stud.dispose()
    return merge(parts)
  })
  return mesh(geometry, material, {}, 'baseplate')
}
