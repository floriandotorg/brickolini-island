import * as THREE from 'three'
import { group, mesh } from '../kit/bricks.ts'
import { canvasTexture, imageTexture } from '../kit/decals.ts'
import { box, cylinder, extrude, polygon, roundedBox } from '../kit/geometry.ts'
import { paint, plastic } from '../kit/materials.ts'
import { spot } from '../kit/room.ts'
import { inSteps } from '../kit/steps.ts'
import { tagControl, tagPressed, tagSurface } from '../tags.ts'
import { lookAtPose, type PixelFrame, pixelFrame, type RoomCamera, verticalFovFromHorizontal } from './books/frame.ts'

const CAMERA: RoomCamera = { position: [0, 1.4, 0], target: [0, 1.4, -1], fov: verticalFovFromHorizontal(60) }
const DEPTH = 3
const COVER: [number, number, number, number] = [145, 20, 498, 352]
const CABINET_FRONT = -8
const CONSOLE_FRONT = 46
const CONSOLE_TOP = 362
const BAR_Y = 381
const BAR_RADIUS = 14
const BAR_Z = 64
const CONSOLE_LEFT = -190
const CONSOLE_RIGHT = 830
const BACK_WALL = -420
const MAROON = '#43070c'
const BUTTON_BLUE = '#0b3fa6'
const BUTTON_GREEN = '#0e9a2c'
const BUTTON_RIM = '#c9c2c6'

type Point = [number, number]

const shapeAt = (frame: PixelFrame, points: readonly Point[], z: number, offset: Point = [0, 0]): THREE.Shape =>
  polygon(
    points.map(([x, y]): [number, number] => {
      const local = frame.at(x + offset[0], y + offset[1], z)
      return [local.x, local.y]
    }),
  )

const insetPolygon = (points: readonly Point[], amount: number): Point[] => {
  const center = points.reduce<Point>((sum, [x, y]) => [sum[0] + x / points.length, sum[1] + y / points.length], [0, 0])
  return points.map(([x, y]): Point => {
    const dx = x - center[0]
    const dy = y - center[1]
    const length = Math.hypot(dx, dy)
    return [x - (dx / length) * amount, y - (dy / length) * amount]
  })
}

const patternTexture = (): THREE.Texture => {
  const texture = canvasTexture(
    256,
    256,
    (context, size) => {
      context.fillStyle = '#9a0c0a'
      context.fillRect(0, 0, size, size)
      const cell = size / 4
      for (let row = -1; row <= 4; ++row) {
        for (let column = -1; column <= 4; ++column) {
          const cx = (column + 0.5) * cell
          const cy = (row + 0.5) * cell
          context.strokeStyle = '#4a0405'
          context.lineWidth = cell * 0.11
          context.beginPath()
          context.arc(cx, cy, cell * 0.42, 0, Math.PI * 2)
          context.stroke()
          context.strokeStyle = 'rgba(255, 90, 70, 0.35)'
          context.lineWidth = cell * 0.05
          context.beginPath()
          context.arc(cx - cell * 0.03, cy - cell * 0.03, cell * 0.36, Math.PI * 0.9, Math.PI * 1.6)
          context.stroke()
          context.fillStyle = '#5a0506'
          context.beginPath()
          for (let n = 0; n < 8; ++n) {
            const radius = n % 2 === 0 ? cell * 0.2 : cell * 0.06
            const angle = (n * Math.PI) / 4 + Math.PI / 4
            context.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius)
          }
          context.closePath()
          context.fill()
        }
      }
    },
    { repeat: true },
  )
  texture.repeat.set(1 / 64, 1 / 64)
  return texture
}

const stripeTexture = (): THREE.Texture =>
  canvasTexture(
    512,
    64,
    (context, width, height) => {
      const colors = ['#4aa8ff', '#d9f1ff', '#ffffff', '#2c63e0', '#8a2b5c', '#e8f6ff']
      const stripe = width / 12
      context.fillStyle = '#2b64d8'
      context.fillRect(0, 0, width, height)
      for (let n = -2; n < 14; ++n) {
        context.fillStyle = colors[(n + 12) % colors.length]
        context.beginPath()
        context.moveTo(n * stripe, height)
        context.lineTo(n * stripe + stripe * 0.6, height)
        context.lineTo(n * stripe + stripe * 1.3, 0)
        context.lineTo(n * stripe + stripe * 0.7, 0)
        context.closePath()
        context.fill()
      }
    },
    { repeat: true },
  )

const chromeStreaks = (): THREE.Texture => {
  const texture = canvasTexture(
    512,
    8,
    (context, width, height) => {
      const stops: [number, string][] = [
        [0, '#0d2f8c'],
        [0.22, '#1f4fd8'],
        [0.3, '#2f6af0'],
        [0.36, '#9fd0ff'],
        [0.44, '#d8efff'],
        [0.52, '#f4fbff'],
        [0.55, '#ffffff'],
        [0.57, '#c4dcff'],
        [0.6, '#8a3d70'],
        [0.64, '#a04a7c'],
        [0.67, '#1c5a8c'],
        [0.72, '#0d4d79'],
        [0.76, '#62c4f0'],
        [0.78, '#0d3f7a'],
        [1, '#0b2a78'],
      ]
      const gradient = context.createLinearGradient(width * 0.25, 0, width * 0.75, 0)
      for (const [offset, color] of stops) {
        gradient.addColorStop(offset, color)
      }
      context.fillStyle = '#0b2a78'
      context.fillRect(0, 0, width, height)
      context.fillStyle = gradient
      context.fillRect(width * 0.25, 0, width * 0.5, height)
    },
    { repeat: true },
  )
  texture.offset.x = 0.5
  return texture
}

const wallTexture = (): THREE.Texture =>
  canvasTexture(
    512,
    512,
    (context, size) => {
      context.fillStyle = '#7b6a2a'
      context.fillRect(0, 0, size, size)
      for (let n = 0; n < 9000; ++n) {
        const shade = Math.floor(Math.random() * 60)
        context.fillStyle = `rgba(${40 + shade}, ${30 + shade}, ${shade / 3}, 0.35)`
        context.fillRect(Math.random() * size, Math.random() * size, 2, 2)
      }
    },
    { repeat: true },
  )

const room = (frame: PixelFrame): THREE.Group => {
  const result = group('jukebox room')
  const unit = frame.unit
  const floorY = -1.4 / unit
  const ceilingY = (3.08 - 1.4) / unit
  const width = 2600
  const backZ = BACK_WALL
  const wallHeight = ceilingY - floorY
  const wall = paint('#9b9aa3', 0.85)
  result.add(mesh(box(width, wallHeight, 20), wall, { x: 0, y: (ceilingY + floorY) / 2, z: backZ - 10 }, 'back wall'))
  const crown = wallTexture()
  crown.repeat.set(8, 1)
  result.add(mesh(box(width, 20, 900), new THREE.MeshStandardMaterial({ color: '#8a7630', map: crown, roughness: 0.9 }), { x: 0, y: ceilingY + 10, z: backZ + 440 }, 'ceiling'))
  result.add(mesh(box(width, 20, 1200), paint('#3a0a10', 0.8), { x: 0, y: floorY - 10, z: backZ + 600 }, 'floor'))
  for (const side of [-1, 1]) {
    result.add(mesh(box(20, wallHeight, 900), wall, { x: side * 1150, y: (ceilingY + floorY) / 2, z: backZ + 440 }, 'side wall'))
  }
  return result
}

const cabinet = (frame: PixelFrame): THREE.Group => {
  const result = group('cabinet')
  const body = frame.rect(68, -200, 575, 356, CABINET_FRONT)
  result.add(mesh(roundedBox(body.width, body.height, 160, 6, 3), plastic(MAROON, { roughness: 0.5, clearcoat: 0.2 }), { x: body.x, y: body.y, z: CABINET_FRONT - 80 }, 'cabinet body'))
  const crown = wallTexture()
  crown.repeat.set(3, 1)
  const top = frame.rect(40, -200, 603, 20, CABINET_FRONT + 4)
  result.add(mesh(roundedBox(top.width, top.height, 40, 4, 3), new THREE.MeshStandardMaterial({ color: '#7d6a26', map: crown, roughness: 0.75 }), { x: top.x, y: top.y, z: CABINET_FRONT - 16 }, 'crown'))
  const [left, coverTop, right, bottom] = COVER
  const bezelMaterial = plastic('#141c5c', { roughness: 0.35 })
  const bar = (l: number, t: number, r: number, btm: number): void => {
    const rect = frame.rect(l, t, r, btm, 2)
    result.add(mesh(roundedBox(rect.width, rect.height, 10, 1.2, 2), bezelMaterial, { x: rect.x, y: rect.y, z: -3 }, 'bezel'))
  }
  bar(left - 6, coverTop - 4, right + 6, coverTop)
  bar(left - 6, bottom, right + 6, bottom + 3)
  bar(left - 6, coverTop, left, bottom)
  bar(right, coverTop, right + 6, bottom)
  return result
}

const cover = async (frame: PixelFrame): Promise<THREE.Group> => {
  const result = group('album window')
  const [left, top, right, bottom] = COVER
  const rect = frame.rect(left, top, right, bottom, 0)
  const art = await imageTexture('/org/jukeboxw/6.png')
  art.repeat.set((right - left) / 640, (bottom - top) / 480)
  art.offset.set(left / 640, 1 - bottom / 480)
  result.add(mesh(new THREE.PlaneGeometry(rect.width, rect.height), new THREE.MeshBasicMaterial({ map: art, toneMapped: false }), { x: rect.x, y: rect.y, z: 0 }, 'pasquell cover'))
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(rect.width, rect.height))
  surface.position.set(rect.x, rect.y, 0.3)
  surface.name = 'disc surface'
  result.add(tagSurface(surface, COVER))
  return result
}

const column = (frame: PixelFrame, centerX: number): THREE.Group => {
  const z = 40
  const scale = (frame.focal - z) / frame.focal
  const radius = 25 * scale
  const base = frame.at(centerX, 0, z)
  const result = group('column', { x: base.x, z })
  const yAt = (py: number): number => frame.at(centerX, py, z).y
  const streaks = chromeStreaks()
  const metal = new THREE.MeshPhysicalMaterial({ color: '#ffffff', map: streaks, emissiveMap: streaks, emissive: '#ffffff', emissiveIntensity: 0.55, metalness: 0.2, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 })
  const top = yAt(-900)
  const bottom = yAt(360)
  result.add(mesh(cylinder(radius, top - bottom, 0.5, 64), metal, { y: bottom }, 'chrome column'))
  const capMaterial = plastic('#1a2d9e', { roughness: 0.3, clearcoat: 0.6 })
  result.add(mesh(cylinder(56 * scale, 12 * scale, 2, 64), capMaterial, { y: yAt(12) }, 'cap'))
  result.add(mesh(cylinder(58 * scale, 8 * scale, 2, 64), capMaterial, { y: yAt(360) }, 'foot'))
  const stripes = stripeTexture()
  stripes.repeat.set(2, 1)
  const ringMaterial = new THREE.MeshStandardMaterial({ map: stripes, emissiveMap: stripes, emissive: '#ffffff', emissiveIntensity: 0.45, metalness: 0.3, roughness: 0.2, color: '#ffffff' })
  for (const ringTop of [76, 266]) {
    result.add(mesh(cylinder(44 * scale, 18 * scale, 2.5, 64), ringMaterial, { y: yAt(ringTop + 18) }, 'ring'))
    result.add(mesh(cylinder(40 * scale, 4 * scale, 1, 64), capMaterial, { y: yAt(ringTop + 22) }, 'ring shadow'))
  }
  return result
}

const consoleBody = (frame: PixelFrame): THREE.Group => {
  const result = group('console')
  const topLocal = frame.at(0, CONSOLE_TOP, CONSOLE_FRONT).y
  const floorLocal = -1.4 / frame.unit
  const leftX = frame.at(CONSOLE_LEFT, 0, CONSOLE_FRONT).x
  const rightX = frame.at(CONSOLE_RIGHT, 0, CONSOLE_FRONT).x
  const depth = CONSOLE_FRONT - CABINET_FRONT + 60
  const outline = (inset: number): THREE.Shape => {
    const shape = new THREE.Shape()
    const r = depth / 2
    shape.moveTo(leftX + r, CONSOLE_FRONT - inset)
    shape.lineTo(rightX - r, CONSOLE_FRONT - inset)
    shape.absarc(rightX - r, CONSOLE_FRONT - r, r - inset, Math.PI / 2, -Math.PI / 2, true)
    shape.lineTo(leftX + r, CONSOLE_FRONT - depth + inset)
    shape.absarc(leftX + r, CONSOLE_FRONT - r, r - inset, -Math.PI / 2, Math.PI / 2, true)
    return shape
  }
  const slab = (shape: THREE.Shape, bottom: number, height: number, material: THREE.Material, name: string): THREE.Mesh => {
    const geometry = extrude(shape, height, 1.5, 48)
    geometry.rotateX(Math.PI / 2)
    geometry.translate(0, bottom + height, 0)
    return mesh(geometry, material, {}, name)
  }
  const panelTop = frame.at(0, 398, CONSOLE_FRONT).y
  const pattern = patternTexture()
  const panelMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', map: pattern, roughness: 0.55 })
  result.add(slab(outline(0), floorLocal, panelTop - floorLocal, panelMaterial, 'patterned panel'))
  result.add(slab(outline(2), panelTop, topLocal - panelTop - 3, plastic('#5a2a0a', { roughness: 0.5 }), 'bar backing'))
  result.add(slab(outline(0), topLocal - 4, 4, plastic('#d2410a', { roughness: 0.4, clearcoat: 0.3 }), 'red trim'))
  result.add(slab(outline(4), topLocal - 1, 2, plastic('#5a0c12', { roughness: 0.45, clearcoat: 0.3 }), 'console top'))
  const barY = frame.at(0, BAR_Y, BAR_Z).y
  const barRadius = BAR_RADIUS * ((frame.focal - BAR_Z) / frame.focal)
  const path = outline(-(BAR_Z - CONSOLE_FRONT))
    .getSpacedPoints(400)
    .slice(0, -1)
    .map(point => new THREE.Vector3(point.x, barY, point.y))
  const bar = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path, true), 400, barRadius, 32, true)
  result.add(mesh(bar, plastic('#ffb300', { roughness: 0.22, clearcoat: 0.9 }), {}, 'gold bar'))
  return result
}

interface ButtonSpec {
  name: string
  left: number
  top: number
  points: Point[]
  icon?: 'note' | 'speaker-down' | 'speaker-up'
  hidden?: boolean
}

const BUTTONS: ButtonSpec[] = [
  {
    name: 'Dback_Ctl',
    left: 159,
    top: 422,
    points: [
      [1, 21],
      [55, 1],
      [70, 1],
      [77, 7],
      [77, 34],
      [70, 40],
      [55, 40],
    ],
  },
  {
    name: 'Dfwd_Ctl',
    left: 391,
    top: 422,
    points: [
      [76, 21],
      [22, 1],
      [7, 1],
      [0, 7],
      [0, 34],
      [7, 40],
      [22, 40],
    ],
  },
  {
    name: 'Note_Ctl',
    left: 270,
    top: 420,
    icon: 'note',
    points: [
      [7, 0],
      [79, 0],
      [86, 7],
      [86, 39],
      [79, 46],
      [7, 46],
      [0, 39],
      [0, 7],
    ],
  },
  {
    name: 'Voldown_Ctl',
    left: 32,
    top: 413,
    icon: 'speaker-down',
    hidden: true,
    points: [
      [7, 0],
      [37, 0],
      [44, 8],
      [43, 16],
      [22, 53],
      [1, 16],
      [0, 8],
    ],
  },
  {
    name: 'Volup_Ctl',
    left: 558,
    top: 417,
    icon: 'speaker-up',
    hidden: true,
    points: [
      [21, 0],
      [42, 36],
      [44, 46],
      [37, 54],
      [7, 54],
      [0, 46],
      [2, 36],
    ],
  },
]

const iconTexture = (icon: NonNullable<ButtonSpec['icon']>, color: string): THREE.Texture =>
  canvasTexture(256, 256, (context, size) => {
    context.fillStyle = color
    context.strokeStyle = color
    if (icon === 'note') {
      context.save()
      context.translate(size * 0.5, size * 0.5)
      context.rotate(-0.35)
      context.beginPath()
      context.ellipse(-size * 0.18, size * 0.2, size * 0.17, size * 0.11, -0.2, 0, Math.PI * 2)
      context.fill()
      context.fillRect(-size * 0.04, -size * 0.38, size * 0.07, size * 0.6)
      context.beginPath()
      context.moveTo(-size * 0.04, -size * 0.38)
      context.quadraticCurveTo(size * 0.2, -size * 0.4, size * 0.3, -size * 0.28)
      context.lineTo(size * 0.26, -size * 0.2)
      context.quadraticCurveTo(size * 0.16, -size * 0.28, size * 0.03, -size * 0.26)
      context.closePath()
      context.fill()
      context.restore()
      return
    }
    const down = icon === 'speaker-down'
    context.save()
    context.translate(size / 2, size / 2)
    if (!down) {
      context.scale(1, -1)
    }
    context.beginPath()
    context.moveTo(-size * 0.07, -size * 0.42)
    context.lineTo(size * 0.07, -size * 0.42)
    context.lineTo(size * 0.07, -size * 0.28)
    context.lineTo(size * 0.22, -size * 0.12)
    context.lineTo(-size * 0.22, -size * 0.12)
    context.lineTo(-size * 0.07, -size * 0.28)
    context.closePath()
    context.fill()
    context.lineWidth = size * 0.05
    context.lineCap = 'round'
    for (let n = 0; n < 3; ++n) {
      context.beginPath()
      context.arc(0, -size * 0.2, size * (0.12 + n * 0.1), Math.PI * 0.25, Math.PI * 0.75)
      context.stroke()
    }
    context.restore()
  })

const button = (frame: PixelFrame, spec: ButtonSpec): THREE.Group => {
  const z = CONSOLE_FRONT
  const result = group(spec.name)
  const outer = spec.points
  const inner = insetPolygon(outer, 3)
  const offset: Point = [spec.left, spec.top]
  const rimColor = spec.hidden === true ? '#b21410' : BUTTON_RIM
  const faceColor = spec.hidden === true ? '#a40e0c' : BUTTON_BLUE
  result.add(mesh(extrude(shapeAt(frame, outer, z + 3, offset), 3.5, 1), plastic(rimColor, { roughness: 0.35, clearcoat: 0.3 }), { z }, 'rim'))
  const faceShape = shapeAt(frame, inner, z + 6, offset)
  const released = mesh(extrude(faceShape, 3, 0.8), plastic(faceColor, { roughness: 0.3, clearcoat: 0.5 }), { z: z + 3 }, 'face')
  const pressed = mesh(extrude(faceShape, 3, 0.8), plastic(BUTTON_GREEN, { roughness: 0.3, clearcoat: 0.5, emissive: '#16c43c', emissiveIntensity: 0.35 }), { z: z + 3 }, 'face pressed')
  result.add(tagPressed(released, false))
  result.add(tagPressed(pressed, true))
  if (spec.icon != null) {
    const xs = inner.map(([x]) => x)
    const ys = inner.map(([, y]) => y)
    const size = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * (spec.icon === 'note' ? 0.95 : 0.85)
    const centerX = spec.left + (Math.max(...xs) + Math.min(...xs)) / 2
    const centerY = spec.top + (Math.max(...ys) + Math.min(...ys)) / 2
    const iconZ = z + 6.6
    const center = frame.at(centerX, centerY, iconZ)
    const scale = (frame.focal - iconZ) / frame.focal
    const color = spec.icon === 'note' ? '#ffc80a' : spec.hidden === true ? '#5e0505' : '#c8c2c4'
    const material = new THREE.MeshStandardMaterial({ map: iconTexture(spec.icon, color), transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false })
    const iconMesh = mesh(new THREE.PlaneGeometry(size * scale, size * scale), material, { x: center.x, y: center.y, z: iconZ }, 'icon')
    iconMesh.castShadow = false
    result.add(iconMesh)
  }
  return tagControl(result, spec.name, undefined, { offset: [0, 0, -2.5] })
}

const grilleTexture = (): THREE.Texture =>
  canvasTexture(512, 512, (context, size) => {
    const gradient = context.createRadialGradient(size / 2, size / 2, size * 0.05, size / 2, size / 2, size / 2)
    gradient.addColorStop(0, '#3a1214')
    gradient.addColorStop(1, '#140405')
    context.fillStyle = gradient
    context.fillRect(0, 0, size, size)
    context.fillStyle = 'rgba(255, 190, 120, 0.22)'
    const pitch = size / 40
    for (let row = 0; row < 40; ++row) {
      for (let column = 0; column < 40; ++column) {
        context.beginPath()
        context.arc((column + 0.5 + (row % 2) * 0.5) * pitch, (row + 0.5) * pitch, pitch * 0.22, 0, Math.PI * 2)
        context.fill()
      }
    }
  })

const speakerTower = (frame: PixelFrame, centerX: number): THREE.Group => {
  const z = -220
  const scale = (frame.focal - z) / frame.focal
  const floorLocal = -1.4 / frame.unit
  const topLocal = frame.at(centerX, 60, z).y
  const center = frame.at(centerX, 0, z)
  const width = 150 * scale
  const result = group('speaker tower', { x: center.x, z })
  const height = topLocal - floorLocal
  result.add(mesh(roundedBox(width, height, 120, 10, 3), plastic(MAROON, { roughness: 0.45, clearcoat: 0.3 }), { y: floorLocal + height / 2, z: -60 }, 'tower body'))
  const capMaterial = plastic('#1a2d9e', { roughness: 0.3, clearcoat: 0.6 })
  result.add(mesh(roundedBox(width + 24, 16 * scale, 140, 6, 3), capMaterial, { y: topLocal + 8 * scale, z: -60 }, 'tower cap'))
  const gold = plastic('#ffb300', { roughness: 0.22, clearcoat: 0.9 })
  for (const py of [140, 250]) {
    const y = frame.at(centerX, py, z).y
    const radius = 46 * scale
    result.add(mesh(new THREE.CircleGeometry(radius, 64), new THREE.MeshStandardMaterial({ map: grilleTexture(), roughness: 0.8 }), { y, z: 1 }, 'grille'))
    result.add(mesh(new THREE.TorusGeometry(radius + 3, 4.5, 16, 96), gold, { y, z: 2 }, 'grille ring'))
  }
  const stripes = stripeTexture()
  stripes.repeat.set(3, 1)
  const band = new THREE.MeshStandardMaterial({ map: stripes, emissiveMap: stripes, emissive: '#ffffff', emissiveIntensity: 0.35, metalness: 0.3, roughness: 0.25 })
  result.add(mesh(roundedBox(width + 8, 14 * scale, 8, 3, 2), band, { y: frame.at(centerX, 330, z).y, z: 2 }, 'tower band'))
  return result
}

const lights = (frame: PixelFrame): THREE.Group => {
  const result = group('jukebox lights')
  const add = (color: string, illuminance: number, from: [number, number, number], to: [number, number, number], options: Parameters<typeof spot>[4] = {}): void => {
    const source = frame.at(...from)
    const target = frame.at(...to)
    const distance = source.distanceTo(target) * frame.unit
    result.add(spot(color, illuminance * distance * distance, source, target, options))
  }
  add('#fff2dc', 3, [320, -260, 380], [320, 300, 0], { angle: 46, penumbra: 0.6, shadow: true, mapSize: 2048, radius: 4 })
  add('#ffd77a', 9, [-260, 420, 80], [-60, 300, BACK_WALL], { angle: 34, penumbra: 0.9 })
  add('#e8e6f0', 2.2, [-200, -120, 200], [-80, 60, BACK_WALL], { angle: 40, penumbra: 1 })
  add('#f0e6c0', 1.5, [320, 300, 300], [320, -40, BACK_WALL + 200], { angle: 60, penumbra: 1 })
  add('#ffe2b0', 2.2, [-150, 380, 260], [-150, 190, -220], { angle: 26, penumbra: 0.9 })
  add('#c8c0ff', 2.2, [790, 380, 260], [790, 190, -220], { angle: 26, penumbra: 0.9 })
  add('#ffe8b8', 1.2, [320, 200, 200], [320, -300, -200], { angle: 70, penumbra: 1 })
  add('#7d72ff', 7, [980, 80, 60], [700, 260, BACK_WALL], { angle: 40, penumbra: 0.9 })
  add('#ffe6c8', 2, [320, 700, 300], [320, 440, CONSOLE_FRONT], { angle: 40, penumbra: 0.8 })
  result.add(new THREE.HemisphereLight('#fff4e8', '#4a2020', 0.7))
  return result
}

export const buildJukebox = async (): Promise<THREE.Group> => {
  const root = group('jukebox')
  root.userData.camera = CAMERA
  const frame = pixelFrame(lookAtPose(CAMERA), DEPTH)
  await inSteps(frame.group, [target => target.add(room(frame)), target => target.add(cabinet(frame))])
  frame.group.add(await cover(frame))
  await inSteps(frame.group, [
    target => target.add(column(frame, 100)),
    target => target.add(column(frame, 545)),
    target => target.add(consoleBody(frame)),
    target => target.add(speakerTower(frame, -150)),
    target => target.add(speakerTower(frame, 790)),
    ...BUTTONS.map(spec => (target: THREE.Group) => target.add(button(frame, spec))),
    target => target.add(lights(frame)),
  ])
  root.add(frame.group)
  return root
}
