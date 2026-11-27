import * as THREE from 'three'
import { brickGeometry, group, mesh } from '../../kit/bricks.ts'
import { canvasTexture, circle, drawInfoGlyph, imageTexture, roundedRectPath } from '../../kit/decals.ts'
import { box, cylinder, extrude, merge, polygon, roundedBox, roundedRect, transform } from '../../kit/geometry.ts'
import { islandMap } from '../../kit/island-map.ts'
import { decal, emissive, paint, plastic, printed } from '../../kit/materials.ts'
import { spot, windowGobo } from '../../kit/room.ts'
import { arcPoints, BLUE, domeLamp, floorEmblem, holePath, RED, railing, signPost, smoothPath, wallPaint, wallStrip, YELLOW } from './parts.ts'
import { pixelOnPlane, pixelRectOnPlane } from './view-camera.ts'

const FLOOR = -2.9
const CEILING = 5.21
const WALL = 3.7
const AXIS = 1.6
const SIDE_WALL = 2.46
const PILLAR_FRONT = 2.46
const PILLAR_INNER = 5.63
const PILLAR_EDGE = 5.45
const PILLAR_OUTER = 7.3
const PILLAR_TOP = 4.85
const STAGE_TOP = -1.6
const STAGE_FRONT = 0.75
const STAGE_HALF_WIDTH = 5.33
const SIDE_CEILING_SLOPE = 0.273
const MAP_FRONT = 3.6

export const REG_BOOK_BODY = 'registration book body'
export const BIG_INFO_BLINK = 'big info blink'

export interface InfoMainParts {
  room: THREE.Group
  controls: Map<string, THREE.Object3D>
  pressed: Map<string, THREE.Object3D>
  images: Map<string, THREE.Object3D>
  surfaces: { map: THREE.Mesh; portraits: THREE.Mesh; name: THREE.Mesh }
  book: THREE.Object3D
  normalLights: THREE.Group
  redLights: THREE.Group
}

const mirror = (x: number): number => AXIS * 2 - x

const stageFrontZ = (x: number): number => STAGE_FRONT + 0.064 * (x - AXIS) ** 2

const WING_CEILING = 7.6
export const WING_EDGE = -14

const sideCeiling = (x: number): number => Math.min(WING_CEILING, PILLAR_TOP + SIDE_CEILING_SLOPE * (Math.abs(x - AXIS) - (7.12 - AXIS)))

const sideCeilingGeometry = (sign: number): THREE.BufferGeometry => {
  const knee = AXIS + sign * (7.12 - AXIS + (WING_CEILING - PILLAR_TOP) / SIDE_CEILING_SLOPE)
  const xs = [AXIS + sign * (PILLAR_OUTER - AXIS), knee, AXIS + sign * 24]
  const front = -26
  const back = sign > 0 ? SIDE_WALL + 0.2 : 12
  const positions: number[] = []
  for (const x of xs) {
    positions.push(x, sideCeiling(x), back, x, sideCeiling(x), front)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4])
  geometry.computeVertexNormals()
  return geometry
}

const shell = (room: THREE.Group): void => {
  room.add(mesh(transform(new THREE.PlaneGeometry(64, 66), { rx: -Math.PI / 2 }), paint('#5a5a5b', 0.55), { x: AXIS, y: FLOOR, z: 6.5 }, 'floor'))
  const centerWidth = (PILLAR_OUTER - AXIS) * 2
  room.add(mesh(transform(new THREE.PlaneGeometry(centerWidth, 30), { rx: Math.PI / 2 }), paint('#242424', 0.9), { x: AXIS, y: CEILING, z: WALL - 15 }, 'ceiling'))
  const sideCeilingMaterial = new THREE.MeshStandardMaterial({ color: '#3e3e3e', roughness: 0.9, side: THREE.DoubleSide })
  for (const sign of [1, -1]) {
    room.add(mesh(sideCeilingGeometry(sign), sideCeilingMaterial, {}, 'side ceiling'))
    const step = CEILING - sideCeiling(PILLAR_OUTER)
    room.add(mesh(box(0.06, step, 30), paint('#2c2c2c', 0.9), { x: AXIS + sign * (PILLAR_OUTER - AXIS), y: CEILING - step / 2, z: WALL - 15 }, 'ceiling step'))
  }
  const height = CEILING - FLOOR
  room.add(mesh(box(PILLAR_INNER - mirror(PILLAR_INNER), height, 0.2), wallPaint('#d9d8d2'), { x: AXIS, y: FLOOR + height / 2, z: WALL + 0.1 }, 'map wall'))
  const sideWall = new THREE.MeshStandardMaterial({ color: '#b4b4b4', roughness: 0.85, side: THREE.DoubleSide })
  const skirtingMaterial = plastic(BLUE, { side: THREE.DoubleSide })
  const left: [number, number][] = [[PILLAR_OUTER - 0.05, SIDE_WALL + 0.1], [10.6, SIDE_WALL + 0.1], ...arcPoints(10.6, -3.6, 6.16, Math.PI / 2, 0, 40).slice(1), [16.76, -20]]
  room.add(wallStrip(left, FLOOR, x => sideCeiling(x) + 0.05, sideWall))
  room.add(
    wallStrip(
      left.map(([x, z]): [number, number] => [x - 0.12, z - 0.12]),
      FLOOR,
      FLOOR + 0.16,
      skirtingMaterial,
    ),
  )
  const right: [number, number][] = [
    [mirror(PILLAR_OUTER - 0.05), SIDE_WALL + 0.1],
    [WING_EDGE, SIDE_WALL + 0.1],
    [WING_EDGE, 9.8],
  ]
  room.add(wallStrip(right, FLOOR, x => sideCeiling(x) + 0.05, sideWall))
  room.add(
    wallStrip(
      [
        [mirror(PILLAR_OUTER - 0.05), SIDE_WALL - 0.02],
        [WING_EDGE + 0.12, SIDE_WALL - 0.02],
      ],
      FLOOR,
      FLOOR + 0.16,
      skirtingMaterial,
    ),
  )
  room.add(
    wallStrip(
      [
        [-12.44, -18.4],
        [-12.44, -26],
      ],
      FLOOR,
      WING_CEILING + 0.05,
      sideWall,
    ),
  )
  room.add(mesh(box(44, 12, 0.2), sideWall, { x: AXIS, y: FLOOR + 6, z: -26 }, 'back wall'))
}

const pillarStuds = (x: number, facing: number): THREE.BufferGeometry => {
  const parts: THREE.BufferGeometry[] = []
  for (let y = FLOOR + 0.2; y < PILLAR_TOP - 0.1; y += 0.24) {
    parts.push(transform(cylinder(0.075, 0.06, 0.012, 20), { x, y, z: PILLAR_FRONT + 0.11, rz: (-facing * Math.PI) / 2 }))
  }
  return merge(parts)
}

const pillars = (room: THREE.Group): void => {
  const blue = plastic(BLUE, { roughness: 0.35 })
  const depth = WALL - PILLAR_FRONT
  const width = PILLAR_OUTER - PILLAR_EDGE
  const height = PILLAR_TOP - FLOOR
  for (const sign of [1, -1]) {
    const center = AXIS + sign * (PILLAR_EDGE + width / 2 - AXIS)
    const result = group('pillar')
    result.add(mesh(roundedBox(width, height, depth, 0.03), blue, { x: center, y: FLOOR + height / 2, z: PILLAR_FRONT + depth / 2 }))
    result.add(mesh(box(width + 0.04, CEILING - PILLAR_TOP, depth + 0.04), paint('#2c2c2c', 0.9), { x: center, y: (CEILING + PILLAR_TOP) / 2, z: PILLAR_FRONT + depth / 2 }, 'pillar fascia'))
    result.add(mesh(pillarStuds(AXIS + sign * (PILLAR_EDGE - AXIS), sign), blue))
    const inner = STAGE_HALF_WIDTH
    const wedgeShape = polygon([
      [inner - 0.02, 0],
      [inner + 0.43, 0],
      [inner + 0.11, STAGE_TOP - FLOOR],
      [inner - 0.02, STAGE_TOP - FLOOR],
    ])
    const wedge = extrude(wedgeShape, 0.5, 0.02)
    result.add(mesh(wedge, blue, { x: AXIS, y: FLOOR, z: 2.38, sx: sign }, 'pillar foot'))
    const fixture = group('pillar spotlight', { x: AXIS + sign * (6.27 - AXIS), y: 2.0, z: PILLAR_FRONT - 0.18 })
    const yellow = plastic(YELLOW, { roughness: 0.3 })
    fixture.add(mesh(transform(cylinder(0.13, 0.5, 0.02, 24), { rz: Math.PI / 2, x: 0.25 }), yellow))
    fixture.add(mesh(transform(cylinder(0.15, 0.08, 0.02, 24), { rz: Math.PI / 2, x: -0.33 * sign }), yellow))
    fixture.add(mesh(roundedBox(0.2, 0.24, 0.2, 0.03), yellow, { y: -0.04 }))
    fixture.add(mesh(roundedBox(0.08, 0.22, 0.08, 0.02), yellow, { y: -0.2, z: 0.1 }))
    fixture.add(mesh(transform(cylinder(0.1, 0.02, 0.005, 24), { rz: Math.PI / 2, x: -0.38 * sign }), emissive('#fff6d8', 3)))
    fixture.add(mesh(transform(cylinder(0.06, 0.03, 0.005, 16), { rz: Math.PI / 2, x: 0.3 * sign }), plastic('#1c1c1c')))
    result.add(fixture)
    room.add(result)
  }
}

const tileRow = (): THREE.Group => {
  const result = group('name tiles')
  result.add(mesh(box(PILLAR_INNER - mirror(PILLAR_INNER), CEILING - 4.16, 0.12), paint('#3b3b3b', 0.7), { x: AXIS, y: (CEILING + 4.16) / 2, z: WALL - 0.06 }))
  const gold = plastic('#d4ad12', { roughness: 0.35, emissive: '#5a4600', emissiveIntensity: 0.4 })
  for (let n = 0; n < 7; ++n) {
    const topLeft = pixelOnPlane('infomain', 223 + n * 28.7, 45, 'z', WALL - 0.14)
    const bottomRight = pixelOnPlane('infomain', 247.5 + n * 28.7, 70, 'z', WALL - 0.14)
    const width = topLeft.x - bottomRight.x
    const height = topLeft.y - bottomRight.y
    result.add(mesh(roundedBox(width, height, 0.12, 0.03), gold, { x: (topLeft.x + bottomRight.x) / 2, y: (topLeft.y + bottomRight.y) / 2, z: WALL - 0.12 }))
  }
  return result
}

const frameShape = (width: number, height: number, innerWidth: number, innerHeight: number, radius: number): THREE.Shape => {
  const shape = roundedRect(width, height, radius)
  shape.holes.push(holePath(roundedRect(innerWidth, innerHeight, radius * 0.5)))
  return shape
}

const PORTRAITS = [
  { name: 'Mama_Ctl', texture: 'mamamap', left: 204, width: 40 },
  { name: 'Papa_Ctl', texture: 'papamap', left: 253, width: 39 },
  { name: 'Pepper_Ctl', texture: 'peppmap', left: 302, width: 39 },
  { name: 'Nick_Ctl', texture: 'nickmap', left: 353, width: 39 },
  { name: 'Laura_Ctl', texture: 'noramap', left: 399, width: 40 },
] as const

const portraitTexture = (name: string): THREE.Texture => {
  const texture = new THREE.Texture()
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  if (typeof document === 'undefined') {
    return texture
  }
  void imageTexture(`/org/world/model_textures/${name}.gif.png`).then(loaded => {
    texture.image = loaded.image
    texture.flipY = false
    texture.needsUpdate = true
  })
  return texture
}

const portraits = (controls: Map<string, THREE.Object3D>): THREE.Group => {
  const result = group('portraits')
  result.add(mesh(box(PILLAR_INNER - mirror(PILLAR_INNER), 4.16 - 2.64, 0.1), paint('#cfcbb8', 0.7), { x: AXIS, y: (4.16 + 2.64) / 2, z: WALL - 0.05 }))
  const frameMaterial = plastic('#e0b51c', { roughness: 0.28 })
  for (const portrait of PORTRAITS) {
    const topLeft = pixelOnPlane('infomain', portrait.left, 81, 'z', 3.56)
    const bottomRight = pixelOnPlane('infomain', portrait.left + portrait.width, 127, 'z', 3.56)
    const width = topLeft.x - bottomRight.x
    const height = topLeft.y - bottomRight.y
    const frame = group(portrait.name, { x: (topLeft.x + bottomRight.x) / 2, y: (topLeft.y + bottomRight.y) / 2, z: 3.6 })
    const shape = frameShape(width, height, width - 0.14, height - 0.14, 0.02)
    frame.add(mesh(transform(extrude(shape, 0.08, 0), { ry: Math.PI, z: 0.04 }), frameMaterial))
    frame.add(mesh(new THREE.PlaneGeometry(width - 0.13, height - 0.13), printed(portraitTexture(portrait.texture), { roughness: 0.5, clearcoat: 0.3 }), { z: -0.012, ry: Math.PI }))
    controls.set(portrait.name, frame)
    result.add(frame)
  }
  return result
}

type IconDraw = (context: CanvasRenderingContext2D, size: number) => void

const iconTexture = (draw: IconDraw): THREE.Texture =>
  canvasTexture(256, 296, (context, width, height) => {
    context.fillStyle = '#d9b02a'
    context.fillRect(0, 0, width, height)
    context.fillStyle = '#f7f5ee'
    context.fillRect(14, 14, width - 28, height - 28)
    context.save()
    context.translate(width / 2, height / 2)
    draw(context, width - 40)
    context.restore()
  })

const drawRace: IconDraw = (context, size) => {
  const cell = size / 8
  for (let row = 0; row < 3; ++row) {
    for (let column = 0; column < 8; ++column) {
      if ((row + column) % 2 === 0) {
        context.fillStyle = '#111111'
        context.fillRect(-size / 2 + column * cell, size * 0.18 + row * cell, cell, cell)
      }
    }
  }
  for (let row = 0; row < 3; ++row) {
    for (let column = 0; column < 8; ++column) {
      if ((row + column) % 2 === 1) {
        context.fillStyle = '#111111'
        context.fillRect(-size / 2 + column * cell, -size * 0.56 + row * cell, cell, cell)
      }
    }
  }
  context.font = `italic 900 ${size * 0.95}px Arial Black, sans-serif`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.lineWidth = size * 0.05
  context.strokeStyle = '#111111'
  context.strokeText('1', 0, size * 0.04)
  context.fillStyle = '#d0141c'
  context.fillText('1', 0, size * 0.04)
}

const drawBoat: IconDraw = (context, size) => {
  context.fillStyle = '#0d3f97'
  context.beginPath()
  context.moveTo(-size * 0.42, -size * 0.42)
  context.lineTo(size * 0.42, -size * 0.42)
  context.lineTo(size * 0.42, size * 0.1)
  context.quadraticCurveTo(size * 0.42, size * 0.42, 0, size * 0.52)
  context.quadraticCurveTo(-size * 0.42, size * 0.42, -size * 0.42, size * 0.1)
  context.closePath()
  context.fill()
  circle(context, 0, 0, size * 0.32, '#ffffff')
  context.save()
  context.beginPath()
  context.arc(0, 0, size * 0.32, 0, Math.PI * 2)
  context.arc(0, 0, size * 0.17, 0, Math.PI * 2, true)
  context.clip()
  context.fillStyle = '#e0141c'
  for (let n = 0; n < 4; ++n) {
    context.beginPath()
    context.moveTo(0, 0)
    context.arc(0, 0, size * 0.4, (n * Math.PI) / 2 - 0.35, (n * Math.PI) / 2 + 0.35)
    context.closePath()
    context.fill()
  }
  context.restore()
  circle(context, 0, 0, size * 0.17, '#0d3f97')
}

const drawPizza: IconDraw = (context, size) => {
  circle(context, 0, 0, size * 0.44, '#e7a33a')
  circle(context, 0, 0, size * 0.38, '#d23a1c')
  context.strokeStyle = '#f5d27a'
  context.lineWidth = size * 0.025
  for (let n = 0; n < 4; ++n) {
    context.beginPath()
    context.moveTo(Math.cos((n * Math.PI) / 4) * size * 0.38, Math.sin((n * Math.PI) / 4) * size * 0.38)
    context.lineTo(-Math.cos((n * Math.PI) / 4) * size * 0.38, -Math.sin((n * Math.PI) / 4) * size * 0.38)
    context.stroke()
  }
  for (let n = 0; n < 14; ++n) {
    const angle = n * 2.4
    const radius = size * (0.1 + (n % 4) * 0.07)
    circle(context, Math.cos(angle) * radius, Math.sin(angle) * radius, size * 0.035, n % 2 === 0 ? '#2b6b24' : '#f0e2a8')
  }
}

const drawGas: IconDraw = (context, size) => {
  context.fillStyle = '#d0141c'
  context.font = `bold ${size * 0.26}px sans-serif`
  context.textAlign = 'center'
  context.fillText('Octan', 0, size * 0.42)
  context.save()
  context.beginPath()
  context.arc(0, -size * 0.08, size * 0.34, 0, Math.PI * 2)
  context.clip()
  context.fillStyle = '#d0141c'
  context.fillRect(-size, -size, size * 2, size * 2)
  context.fillStyle = '#108a3a'
  context.beginPath()
  context.moveTo(-size * 0.4, -size * 0.42)
  context.bezierCurveTo(size * 0.2, -size * 0.3, -size * 0.3, size * 0.1, size * 0.4, size * 0.25)
  context.lineTo(-size * 0.4, size * 0.3)
  context.closePath()
  context.fill()
  context.restore()
}

const drawMed: IconDraw = (context, size) => {
  context.save()
  context.fillStyle = '#1a62c4'
  for (let n = 0; n < 3; ++n) {
    context.save()
    context.rotate((n * Math.PI) / 3)
    context.fillRect(-size * 0.11, -size * 0.42, size * 0.22, size * 0.84)
    context.restore()
  }
  context.strokeStyle = '#ffffff'
  context.lineWidth = size * 0.04
  context.beginPath()
  context.moveTo(0, -size * 0.3)
  context.lineTo(0, size * 0.32)
  context.stroke()
  context.restore()
}

const drawCop: IconDraw = (context, size) => {
  context.fillStyle = '#111111'
  context.beginPath()
  context.moveTo(-size * 0.4, -size * 0.36)
  context.quadraticCurveTo(0, -size * 0.5, size * 0.4, -size * 0.36)
  context.lineTo(size * 0.36, size * 0.12)
  context.quadraticCurveTo(size * 0.2, size * 0.42, 0, size * 0.5)
  context.quadraticCurveTo(-size * 0.2, size * 0.42, -size * 0.36, size * 0.12)
  context.closePath()
  context.fill()
  context.fillStyle = '#f2f2f2'
  context.fillRect(-size * 0.28, -size * 0.28, size * 0.56, size * 0.48)
  context.fillStyle = '#e0b51c'
  context.beginPath()
  for (let n = 0; n < 10; ++n) {
    const radius = n % 2 === 0 ? size * 0.2 : size * 0.085
    const angle = -Math.PI / 2 + (n * Math.PI) / 5
    context.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius - size * 0.03)
  }
  context.closePath()
  context.fill()
}

const drawInfo: IconDraw = (context, size) => {
  circle(context, 0, 0, size * 0.44, '#d0141c')
  circle(context, 0, 0, size * 0.36, '#f7f5ee')
  drawInfoGlyph(context, 0, size * 0.02, size * 0.72, '#d0141c')
}

const ICONS = [
  { name: 'Info', control: 'Info_Ctl', highlight: 'infomain.26', rect: [395, 192, 421, 217], draw: drawInfo },
  { name: 'Boat', control: 'Boat_Ctl', highlight: 'infomain.27', rect: [313, 228, 338, 254], draw: drawBoat },
  { name: 'Race', control: 'Race_Ctl', highlight: 'infomain.28', rect: [313, 144, 335, 170], draw: drawRace },
  { name: 'Pizza', control: 'Pizza_Ctl', highlight: 'infomain.29', rect: [301, 194, 324, 220], draw: drawPizza },
  { name: 'Gas', control: 'Gas_Ctl', highlight: 'infomain.35', rect: [360, 171, 384, 197], draw: drawGas },
  { name: 'Med', control: 'Med_Ctl', highlight: 'infomain.36', rect: [400, 141, 425, 167], draw: drawMed },
  { name: 'Cop', control: 'Cop_Ctl', highlight: 'infomain.37', rect: [401, 233, 425, 259], draw: drawCop },
] as const

const mapPanel = (controls: Map<string, THREE.Object3D>, images: Map<string, THREE.Object3D>): THREE.Group => {
  const result = group('map panel')
  const top = 2.64
  const width = PILLAR_INNER - mirror(PILLAR_INNER)
  result.add(mesh(roundedBox(width, top - STAGE_TOP, 0.1, 0.02), paint('#f1f0ea', 0.6), { x: AXIS, y: (top + STAGE_TOP) / 2, z: WALL - 0.05 }, 'map board'))
  const left = pixelOnPlane('infomain', 196, 140, 'z', MAP_FRONT)
  const right = pixelOnPlane('infomain', 442, 278, 'z', MAP_FRONT)
  const mapWidth = (left.x - right.x) / 0.95
  const mapHeight = (left.y - right.y) / 0.95
  const map = mesh(new THREE.PlaneGeometry(mapWidth, mapHeight), printed(islandMap(), { roughness: 0.55, clearcoat: 0.1 }), { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2, z: MAP_FRONT - 0.004, ry: Math.PI }, 'island map')
  result.add(map)
  const compass = canvasTexture(256, 256, (context, size) => {
    context.translate(size / 2, size / 2)
    context.strokeStyle = '#8f8f8f'
    context.fillStyle = '#9a9a9a'
    context.lineWidth = size * 0.02
    for (let n = 0; n < 4; ++n) {
      context.save()
      context.rotate((n * Math.PI) / 2)
      context.beginPath()
      context.moveTo(0, -size * 0.46)
      context.lineTo(size * 0.07, -size * 0.1)
      context.lineTo(-size * 0.07, -size * 0.1)
      context.closePath()
      context.fill()
      context.restore()
    }
    circle(context, 0, 0, size * 0.16, undefined, '#8f8f8f', size * 0.03)
    circle(context, 0, 0, size * 0.06, '#9a9a9a')
  })
  const compassCenter = pixelOnPlane('infomain', 213, 262, 'z', MAP_FRONT)
  result.add(mesh(new THREE.PlaneGeometry(0.75, 0.75), decal(compass, { roughness: 0.5 }), { x: compassCenter.x, y: compassCenter.y, z: MAP_FRONT - 0.01, ry: Math.PI }, 'compass'))
  for (const icon of ICONS) {
    const [x0, y0, x1, y1] = icon.rect
    const topLeft = pixelOnPlane('infomain', x0, y0, 'z', MAP_FRONT - 0.12)
    const bottomRight = pixelOnPlane('infomain', x1, y1, 'z', MAP_FRONT - 0.12)
    const iconWidth = topLeft.x - bottomRight.x
    const iconHeight = topLeft.y - bottomRight.y
    const center = { x: (topLeft.x + bottomRight.x) / 2, y: (topLeft.y + bottomRight.y) / 2, z: MAP_FRONT - 0.1 }
    const tile = group(icon.control, center)
    tile.add(mesh(roundedBox(iconWidth, iconHeight, 0.08, 0.015), plastic('#d6ae2c', { roughness: 0.3 })))
    tile.add(mesh(new THREE.PlaneGeometry(iconWidth * 0.98, iconHeight * 0.98), printed(iconTexture(icon.draw), { roughness: 0.35 }), { z: -0.041, ry: Math.PI }))
    controls.set(icon.control, tile)
    result.add(tile)
    const highlight = group(`${icon.name} highlight`, center)
    const ring = frameShape(iconWidth + 0.14, iconHeight + 0.14, iconWidth + 0.01, iconHeight + 0.01, 0.03)
    highlight.add(mesh(transform(extrude(ring, 0.04, 0), { ry: Math.PI, z: -0.02 }), emissive('#ff2a1c', 2.2)))
    images.set(icon.highlight, highlight)
    result.add(highlight)
  }
  return result
}

const stage = (room: THREE.Group): void => {
  const left = AXIS + STAGE_HALF_WIDTH
  const right = AXIS - STAGE_HALF_WIDTH
  const points: [number, number][] = []
  for (let n = 0; n <= 40; ++n) {
    const x = left + ((right - left) * n) / 40
    points.push([x, stageFrontZ(x)])
  }
  points.push([right, WALL], [left, WALL])
  const shape = polygon(points.map(([x, z]) => [x, -z]))
  const geometry = extrude(shape, STAGE_TOP - FLOOR, 0.04, 8)
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, FLOOR, 0)
  room.add(mesh(geometry, paint('#e4e2db', 0.45), {}, 'stage'))
  room.add(mesh(box(PILLAR_OUTER - AXIS - STAGE_HALF_WIDTH + 0.2, STAGE_TOP - FLOOR, WALL - stageFrontZ(left) - 0.3), paint('#d4d2cb', 0.5), { x: AXIS + (PILLAR_OUTER + STAGE_HALF_WIDTH - AXIS) / 2, y: (STAGE_TOP + FLOOR) / 2, z: (WALL + stageFrontZ(left)) / 2 + 0.15 }))
  room.add(mesh(box(PILLAR_OUTER - AXIS - STAGE_HALF_WIDTH + 0.2, STAGE_TOP - FLOOR, WALL - stageFrontZ(left) - 0.3), paint('#d4d2cb', 0.5), { x: AXIS - (PILLAR_OUTER + STAGE_HALF_WIDTH - AXIS) / 2, y: (STAGE_TOP + FLOOR) / 2, z: (WALL + stageFrontZ(left)) / 2 + 0.15 }))
  room.add(mesh(roundedBox(PILLAR_INNER - mirror(PILLAR_INNER), 0.12, 0.25, 0.03), plastic('#d8d6d0', { roughness: 0.35 }), { x: AXIS, y: STAGE_TOP + 0.06, z: WALL - 0.15 }, 'map ledge'))
}

const bigInfoTexture = (glyph: string): THREE.Texture =>
  canvasTexture(512, 512, (context, size) => {
    const r = size / 2
    circle(context, r, r, r * 0.97, '#f2f2f0', '#3a3a3a', size * 0.035)
    drawInfoGlyph(context, r, r + size * 0.02, size * 0.86, glyph)
  })

const bookTexture = (): THREE.Texture =>
  canvasTexture(256, 128, (context, width, height) => {
    context.fillStyle = '#f2f1ec'
    context.fillRect(0, 0, width, height)
    context.strokeStyle = '#c9c6bd'
    context.lineWidth = 2
    for (let y = 8; y < height; y += 7) {
      context.beginPath()
      context.moveTo(0, y)
      context.lineTo(width, y)
      context.stroke()
    }
  })

const desk = (room: THREE.Group, controls: Map<string, THREE.Object3D>, pressed: Map<string, THREE.Object3D>): THREE.Object3D => {
  const result = group('desk', { x: AXIS })
  const blue = plastic(BLUE, { roughness: 0.3 })
  const plateFront = -1.8
  const plateTop = FLOOR + 0.26
  result.add(mesh(brickGeometry(7, 3, 1, { scale: 0.95 }), blue, { y: FLOOR, z: plateFront + 0.45, sy: 0.26 / 0.12 }, 'desk plate'))
  result.add(mesh(roundedBox(1.3, 0.1, 0.32, 0.02), plastic(RED, { roughness: 0.3 }), { y: plateTop + 0.05, z: plateFront + 0.2 }, 'desk tile'))
  const bodyFront = -1.6
  const bodyWidth = 1.78
  const bodyTop = -1.84
  const white = paint('#ecebe7', 0.4)
  result.add(mesh(roundedBox(bodyWidth, bodyTop - plateTop, 1.2, 0.03), white, { y: (bodyTop + plateTop) / 2, z: bodyFront + 0.6 }, 'desk body'))
  const lip = extrude(
    polygon([
      [-bodyWidth / 2, 0],
      [bodyWidth / 2, 0],
      [bodyWidth / 2 + 0.17, 0.17],
      [-bodyWidth / 2 - 0.17, 0.17],
    ]),
    1.3,
    0.02,
  )
  result.add(mesh(lip, white, { y: bodyTop - 0.02, z: bodyFront - 0.08 }, 'desk lip'))
  const bigInfo = group('BigInfo_Ctl', { y: (bodyTop + plateTop) / 2 - 0.02, z: bodyFront - 0.005 })
  bigInfo.add(mesh(new THREE.CircleGeometry(0.42, 64), decal(bigInfoTexture('#cc1016'), { roughness: 0.35 }), { ry: Math.PI }, 'big info'))
  const lit = mesh(new THREE.CircleGeometry(0.42, 64), decal(bigInfoTexture('#22b13a'), { roughness: 0.35, emissive: 0.25 }), { ry: Math.PI, z: -0.002 }, 'big info lit')
  bigInfo.add(lit)
  pressed.set('BigInfo_Ctl', lit)
  const blink = mesh(new THREE.CircleGeometry(0.42, 64), decal(bigInfoTexture('#22b13a'), { roughness: 0.35, emissive: 0.25 }), { ry: Math.PI, z: -0.003 }, BIG_INFO_BLINK)
  blink.visible = false
  bigInfo.add(blink)
  controls.set('BigInfo_Ctl', bigInfo)
  result.add(bigInfo)

  const book = group('Book_Ctl', { y: bodyTop + 0.15, z: bodyFront + 0.42 })
  const body = group(REG_BOOK_BODY, { x: -0.37 })
  const bookWidth = 0.74
  const coverHeight = 0.11
  body.add(mesh(roundedBox(bookWidth, coverHeight, 0.62, 0.02), blue, { x: 0.37, y: coverHeight / 2 }))
  body.add(mesh(roundedBox(bookWidth - 0.04, 0.2, 0.58, 0.01), printed(bookTexture(), { roughness: 0.6 }), { x: 0.37, y: coverHeight + 0.1, z: 0.01 }))
  body.add(mesh(brickGeometry(2, 2, 2, { scale: bookWidth / 0.64 }), blue, { x: 0.37, y: coverHeight + 0.2, sz: 0.62 / bookWidth }))
  book.add(body)
  controls.set('Book_Ctl', book)
  result.add(book)
  room.add(result)
  return body
}

const RAILING_LEFT: [number, number][] = [
  [4.16, -1.53],
  [5.91, -1.55],
  [6.5, -1.6],
  [6.8, -1.75],
  [7.0, -2.0],
  [7.1, -2.4],
  [7.15, -2.85],
  [7.2, -3.6],
  [7.1, -4.6],
  [6.8, -5.6],
  [6.2, -6.6],
]

const railings = (room: THREE.Group, controls: Map<string, THREE.Object3D>): void => {
  for (const side of ['left', 'right'] as const) {
    const points = RAILING_LEFT.map(([x, z]): [number, number] => [side === 'left' ? x : mirror(x), z])
    const path = smoothPath(points, 80)
    room.add(railing(path, FLOOR, { height: 0.72, spacing: 0.3, postEvery: 4, topWidth: 0.14 }))
    const anchor = side === 'left' ? { x: 7.03, z: -2.05 } : { x: mirror(6.92), z: -1.85 }
    const post = signPost(side, { radius: 0.19, pole: 0.55 })
    post.root.position.set(anchor.x, FLOOR + 0.72, anchor.z)
    room.add(post.root)
    controls.set(side === 'left' ? 'LeftArrow_Ctl' : 'RightArrow_Ctl', post.sign)
  }
}

const radioTexture = (on: boolean): THREE.Texture =>
  canvasTexture(256, 320, (context, width, height) => {
    const gradient = context.createLinearGradient(0, 0, width, 0)
    gradient.addColorStop(0, '#5a2a12')
    gradient.addColorStop(0.5, '#8a4520')
    gradient.addColorStop(1, '#4a200c')
    context.fillStyle = gradient
    context.fillRect(0, 0, width, height)
    context.fillStyle = '#1c0d06'
    for (let n = 0; n < 4; ++n) {
      roundedRectPath(context, width * (0.3 + n * 0.12), height * 0.12, width * 0.06, height * 0.42, width * 0.03)
      context.fill()
    }
    circle(context, width * 0.5, height * 0.7, width * 0.17, on ? '#ffe680' : '#c9b36a', '#7a5a14', width * 0.03)
    context.strokeStyle = on ? '#8a5a00' : '#5d4a20'
    context.lineWidth = width * 0.012
    for (let n = 0; n < 12; ++n) {
      const angle = (n / 12) * Math.PI * 2
      context.beginPath()
      context.moveTo(width * 0.5 + Math.cos(angle) * width * 0.1, height * 0.7 + Math.sin(angle) * width * 0.1)
      context.lineTo(width * 0.5 + Math.cos(angle) * width * 0.14, height * 0.7 + Math.sin(angle) * width * 0.14)
      context.stroke()
    }
  })

const radio = (room: THREE.Group, controls: Map<string, THREE.Object3D>, pressed: Map<string, THREE.Object3D>): void => {
  const center = 8.42
  const pedestalHeight = 1.3
  const pedestal = extrude(
    polygon([
      [-0.95, 0],
      [0.95, 0],
      [0.62, pedestalHeight],
      [-0.62, pedestalHeight],
    ]),
    1.1,
    0.03,
  )
  room.add(mesh(pedestal, paint('#4a4a4a', 0.6), { x: center, y: FLOOR, z: 1.45 }, 'radio pedestal'))
  const body = group('Radio_Ctl', { x: center, y: FLOOR + pedestalHeight, z: 2.0 })
  const width = 1.22
  const height = 1.5
  const cabinet = roundedRect(width, height, 0.3, 0, height / 2)
  const wood = plastic('#7a3a17', { roughness: 0.38, clearcoat: 0.5 })
  body.add(mesh(extrude(cabinet, 0.6, 0.06), wood, { z: -0.3 }))
  const faceOff = printed(radioTexture(false), { roughness: 0.4 })
  const faceOn = printed(radioTexture(true), { roughness: 0.4, emissive: 0.35 })
  const off = mesh(new THREE.PlaneGeometry(width * 0.86, height * 0.86), faceOff, { y: height / 2, z: -0.305, ry: Math.PI })
  const on = mesh(new THREE.PlaneGeometry(width * 0.86, height * 0.86), faceOn, { y: height / 2, z: -0.306, ry: Math.PI })
  body.add(off, on)
  pressed.set('Radio_Ctl', on)
  pressed.set('Radio_Ctl:off', off)
  const knob = plastic(YELLOW, { roughness: 0.25 })
  body.add(mesh(transform(cylinder(0.13, 0.1, 0.03, 24), { rx: -Math.PI / 2 }), knob, { x: 0.38, y: 0.14, z: -0.3 }))
  body.add(mesh(transform(cylinder(0.13, 0.1, 0.03, 24), { rx: -Math.PI / 2 }), knob, { x: -0.38, y: 0.14, z: -0.3 }))
  controls.set('Radio_Ctl', body)
  room.add(body)
}

const door = (room: THREE.Group, controls: Map<string, THREE.Object3D>): void => {
  const outerLeft = pixelOnPlane('infomain', 542, 335, 'z', SIDE_WALL)
  const outerRight = pixelOnPlane('infomain', 640, 335, 'z', SIDE_WALL)
  const top = pixelOnPlane('infomain', 590, 198, 'z', SIDE_WALL)
  const width = outerLeft.x - outerRight.x
  const centerX = (outerLeft.x + outerRight.x) / 2
  const arcRadius = width / 2
  const straight = top.y - arcRadius - FLOOR
  const inner = width * 0.68
  const frameShape = new THREE.Shape()
  frameShape.moveTo(-width / 2, 0)
  frameShape.lineTo(-width / 2, straight)
  frameShape.absarc(0, straight, arcRadius, Math.PI, 0, true)
  frameShape.lineTo(width / 2, 0)
  frameShape.lineTo(inner / 2, 0)
  frameShape.lineTo(inner / 2, straight)
  frameShape.absarc(0, straight, inner / 2, 0, Math.PI, false)
  frameShape.lineTo(-inner / 2, 0)
  frameShape.closePath()
  const result = group('Door_Ctl', { x: centerX, y: FLOOR, z: SIDE_WALL })
  result.add(mesh(transform(extrude(frameShape, 0.22, 0.04), { ry: Math.PI, z: 0.02 }), plastic(BLUE, { roughness: 0.3 })))
  const panelShape = new THREE.Shape()
  panelShape.moveTo(-inner / 2, 0)
  panelShape.lineTo(inner / 2, 0)
  panelShape.lineTo(inner / 2, straight)
  panelShape.absarc(0, straight, inner / 2, 0, Math.PI, false)
  panelShape.closePath()
  result.add(mesh(transform(extrude(panelShape, 0.08, 0.015), { ry: Math.PI, z: 0.06 }), plastic('#626a7c', { roughness: 0.4 })))
  const windowShape = roundedRect(inner * 0.5, inner * 0.62, inner * 0.18, 0, straight + inner * 0.05)
  result.add(mesh(transform(extrude(windowShape, 0.03, 0.01), { ry: Math.PI, z: -0.005 }), plastic(BLUE)))
  result.add(mesh(transform(new THREE.ShapeGeometry(roundedRect(inner * 0.4, inner * 0.52, inner * 0.14, 0, straight + inner * 0.05), 12), { ry: Math.PI, z: -0.04 }), plastic('#4fb6e6', { roughness: 0.1, emissive: '#2a7fb0', emissiveIntensity: 0.35 })))
  result.add(mesh(roundedBox(inner * 0.42, 0.04, 0.02, 0.01), plastic(BLUE), { y: straight + inner * 0.05, z: -0.05 }))
  result.add(mesh(roundedBox(0.2, 0.2, 0.06, 0.02), plastic(BLUE), { x: inner * 0.28, y: 1.35, z: -0.04, rz: Math.PI / 4 }))
  controls.set('Door_Ctl', result)
  room.add(result)
}

const surfaces = (): InfoMainParts['surfaces'] => {
  const map = mesh(pixelRectOnPlane('infomain', [183, 72, 463, 288], 'z', 3.45), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 }), {}, 'map screen surface')
  const portraits = mesh(pixelRectOnPlane('infomain', [198, 76, 446, 132], 'z', 3.5), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 }), {}, 'portrait surface')
  const name = mesh(pixelRectOnPlane('infomain', [218, 40, 426, 75], 'z', WALL - 0.19), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 }), {}, 'name surface')
  for (const surface of [map, portraits, name]) {
    surface.castShadow = false
    surface.receiveShadow = false
    surface.userData.pickThrough = true
  }
  return { map, portraits, name }
}

const lights = (red: boolean): THREE.Group => {
  const result = group(red ? 'red lights' : 'normal lights')
  const tint = (color: string): string => (red ? '#ff3434' : color)
  result.add(new THREE.HemisphereLight('#f4f1ea', '#6a655c', red ? 0.45 : 0.62))
  for (const sign of [1, -1]) {
    const lamp = AXIS + sign * (6.51 - AXIS)
    result.add(spot(tint('#dbe8ff'), 300, { x: lamp, y: CEILING - 0.25, z: 1.9 }, { x: AXIS + sign * (8.7 - AXIS), y: 0.9, z: SIDE_WALL }, { angle: 26, penumbra: 0.55, shadow: true, mapSize: 1024 }))
    result.add(spot(red ? '#ffa3a0' : '#fff6e6', 190, { x: AXIS + sign * 3.6, y: 2.4, z: PILLAR_FRONT - 0.5 }, { x: AXIS - sign * 1.2, y: 0.8, z: WALL }, { angle: 42, penumbra: 0.9, shadow: sign < 0, mapSize: 1024 }))
  }
  result.add(spot(tint('#fbfbff'), red ? 680 : 520, { x: -0.6, y: 4.7, z: -4.5 }, { x: -6.4, y: -0.2, z: SIDE_WALL }, { angle: 30, penumbra: 0.7, shadow: false }))
  result.add(spot(tint('#fff4e4'), red ? 600 : 460, { x: AXIS + 1.2, y: CEILING - 0.4, z: -9 }, { x: AXIS, y: FLOOR, z: 0.5 }, { angle: 38, penumbra: 0.8, shadow: true, mapSize: 2048 }))
  result.add(spot('#e8f2ff', 320, { x: -9, y: 4.5, z: -10.5 }, { x: -2.6, y: FLOOR, z: -4.6 }, { angle: 20, penumbra: 0.2, shadow: true, map: windowGobo(5, 1, 0.14), mapSize: 1024 }))
  return result
}

export type InfoMainLights = 'both' | 'act' | 'none'

export const buildInfoMainParts = (act: number, lightMode: InfoMainLights): InfoMainParts => {
  const room = group('infomain rotunda')
  const controls = new Map<string, THREE.Object3D>()
  const pressed = new Map<string, THREE.Object3D>()
  const images = new Map<string, THREE.Object3D>()
  shell(room)
  pillars(room)
  room.add(tileRow())
  room.add(portraits(controls))
  room.add(mapPanel(controls, images))
  stage(room)
  const book = desk(room, controls, pressed)
  railings(room, controls)
  radio(room, controls, pressed)
  door(room, controls)
  const emblem = floorEmblem(1.5, Math.PI)
  emblem.position.set(AXIS, FLOOR + 0.004, -4.64)
  room.add(emblem)
  for (const sign of [1, -1]) {
    const lamp = domeLamp('#3f74ff', 0.28)
    lamp.position.set(AXIS + sign * (6.5 - AXIS), CEILING, 2.05)
    room.add(lamp)
  }
  const surfaceMeshes = surfaces()
  room.add(surfaceMeshes.map, surfaceMeshes.portraits, surfaceMeshes.name)
  const normalLights = lights(false)
  const redLights = lights(true)
  if (lightMode === 'both') {
    room.add(normalLights, redLights)
  } else if (lightMode === 'act') {
    room.add(act === 1 ? normalLights : redLights)
  }
  return { room, controls, pressed, images, surfaces: surfaceMeshes, book, normalLights, redLights }
}
