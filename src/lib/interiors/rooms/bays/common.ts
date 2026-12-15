import * as THREE from 'three'
import { group, mesh, STUD, studs } from '../../kit/bricks.ts'
import { canvasTexture, circle, drawInfoGlyph } from '../../kit/decals.ts'
import { cylinder, extrude, lathe, merge, planarUv, roundedBox, roundedRect, transform, tube } from '../../kit/geometry.ts'
import { type Color, colorOf, plastic, printed } from '../../kit/materials.ts'
import { compensateLightScale } from '../../kit/room.ts'
import { tagControl, tagImage } from '../../tags.ts'

export const facingCamera = Math.PI

export const alignBayFloor = (room: THREE.Group, camera: readonly [number, number, number], floor: number, ground: number): void => {
  const scale = (camera[1] - ground) / (camera[1] - floor)
  room.scale.setScalar(scale)
  room.position.set(...camera).multiplyScalar(1 - scale)
  compensateLightScale(room, scale)
}

export interface Area {
  x0: number
  x1: number
  z0: number
  z1: number
}

export const studField = (cells: readonly (readonly [number, number])[], top: number, material: THREE.Material, pitch = STUD, name = 'studs', size = 1): THREE.InstancedMesh => {
  const geometry = studs(1, 1, 0, { scale: (pitch / STUD) * size })[0]
  const field = new THREE.InstancedMesh(geometry, material, cells.length)
  const matrix = new THREE.Matrix4()
  for (const [n, [x, z]] of cells.entries()) {
    field.setMatrixAt(n, matrix.makeTranslation(x, top, z))
  }
  field.instanceMatrix.needsUpdate = true
  field.computeBoundingSphere()
  field.name = name
  field.castShadow = true
  field.receiveShadow = true
  return field
}

export const gridCells = (area: Area, pitch: number, skip: (x: number, z: number) => boolean = () => false, origin?: readonly [number, number]): [number, number][] => {
  const cells: [number, number][] = []
  const firstX = origin == null ? area.x0 + pitch / 2 : origin[0] + Math.ceil((area.x0 + pitch / 2 - origin[0]) / pitch) * pitch
  const firstZ = origin == null ? area.z0 + pitch / 2 : origin[1] + Math.ceil((area.z0 + pitch / 2 - origin[1]) / pitch) * pitch
  for (let x = firstX; x <= area.x1 - pitch / 2 + 1e-6; x += pitch) {
    for (let z = firstZ; z <= area.z1 - pitch / 2 + 1e-6; z += pitch) {
      if (!skip(x, z)) {
        cells.push([x, z])
      }
    }
  }
  return cells
}

export const baseplate = (area: Area, top: number, color: Color, options: { pitch?: number; thickness?: number; skip?: (x: number, z: number) => boolean; name?: string; roughness?: number; origin?: readonly [number, number]; studColor?: Color; studSize?: number } = {}): THREE.Group => {
  const pitch = options.pitch ?? STUD
  const thickness = options.thickness ?? 0.06
  const material = plastic(color, { roughness: options.roughness ?? 0.42, clearcoat: 0.1 })
  const result = group(options.name ?? 'baseplate')
  const width = area.x1 - area.x0
  const depth = area.z1 - area.z0
  result.add(mesh(roundedBox(width, thickness, depth, Math.min(0.012, thickness / 3), 2), material, { x: (area.x0 + area.x1) / 2, y: top - thickness / 2, z: (area.z0 + area.z1) / 2 }))
  result.add(studField(gridCells(area, pitch, options.skip, options.origin), top, options.studColor == null ? material : plastic(options.studColor, { roughness: options.roughness ?? 0.42, clearcoat: 0.1 }), pitch, 'studs', options.studSize ?? 1))
  return result
}

export const plankTexture = (draw: (context: CanvasRenderingContext2D, width: number, height: number) => void, width = 1024, height = 1024, repeat = false): THREE.Texture => canvasTexture(width, height, draw, { repeat })

export const brickWallTexture = (base: string, mortar: string, options: { columns?: number; rows?: number; variation?: number; size?: number } = {}): THREE.Texture => {
  const columns = options.columns ?? 4
  const rows = options.rows ?? 8
  const size = options.size ?? 1024
  const variation = options.variation ?? 0.05
  return canvasTexture(
    size,
    size,
    (context, width, height) => {
      context.fillStyle = mortar
      context.fillRect(0, 0, width, height)
      const brickWidth = width / columns
      const brickHeight = height / rows
      const gap = Math.max(2, brickHeight * 0.07)
      const color = new THREE.Color(base)
      let seed = 7
      const random = (): number => {
        seed = (seed * 16807) % 2147483647
        return seed / 2147483647
      }
      for (let r = 0; r < rows; ++r) {
        const offset = r % 2 === 0 ? 0 : brickWidth / 2
        for (let c = -1; c < columns; ++c) {
          const shade = color.clone().offsetHSL(0, 0, (random() - 0.5) * variation)
          const x = c * brickWidth + offset + gap / 2
          const y = r * brickHeight + gap / 2
          const gradient = context.createLinearGradient(0, y, 0, y + brickHeight - gap)
          gradient.addColorStop(0, `#${shade.clone().offsetHSL(0, 0, 0.03).getHexString()}`)
          gradient.addColorStop(1, `#${shade.clone().offsetHSL(0, 0, -0.03).getHexString()}`)
          context.fillStyle = gradient
          context.beginPath()
          context.roundRect(x, y, brickWidth - gap, brickHeight - gap, gap * 0.6)
          context.fill()
        }
      }
    },
    { repeat: true },
  )
}

export const wallMaterial = (texture: THREE.Texture, roughness = 0.7): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ map: texture, bumpMap: texture, bumpScale: 1.5, roughness, metalness: 0 })

export const texturedWall = (width: number, height: number, depth: number, material: THREE.Material, unit: { u: number; v: number; offsetU?: number; offsetV?: number }, transformTo: { x: number; y: number; z: number; ry?: number }): THREE.Mesh => {
  const geometry = new THREE.BoxGeometry(width, height, depth)
  planarUv(geometry, 'x', 'y', 1 / unit.u, 1 / unit.v, unit.offsetU ?? 0, unit.offsetV ?? 0)
  return mesh(geometry, material, transformTo)
}

export const infoTexture = (ring = '#3a3434', background = '#f4f2ec', glyph = '#c0141c'): THREE.Texture =>
  canvasTexture(512, 512, (context, width) => {
    const r = width / 2
    circle(context, r, r, r * 0.99, ring)
    circle(context, r, r, r * 0.86, background)
    drawInfoGlyph(context, r, r, width * 0.9, glyph)
  })

export const infoSign = (radius: number, options: { ring?: string; background?: string; glyph?: string; thickness?: number } = {}): THREE.Group => {
  const result = group('info sign')
  const thickness = options.thickness ?? 0.06
  result.add(mesh(transform(cylinder(radius, thickness, thickness * 0.4, 64), { rx: -Math.PI / 2 }), plastic(options.ring ?? '#3a3434'), { z: thickness }))
  result.add(mesh(new THREE.CircleGeometry(radius * 0.985, 64), printed(infoTexture(options.ring, options.background, options.glyph), { roughness: 0.3 }), { z: -0.002, ry: facingCamera }))
  return tagControl(result, 'Info_Ctl', undefined, { offset: [0, 0, 0.03] })
}

export const triangleShape = (size: number, radius: number): THREE.Shape => {
  const height = (size * Math.sqrt(3)) / 2
  const points = [new THREE.Vector2(0, (height * 2) / 3), new THREE.Vector2(-size / 2, -height / 3), new THREE.Vector2(size / 2, -height / 3)]
  const shape = new THREE.Shape()
  for (let n = 0; n < 3; ++n) {
    const current = points[n]
    const previous = points[(n + 2) % 3]
    const next = points[(n + 1) % 3]
    const toPrevious = previous.clone().sub(current).normalize().multiplyScalar(radius)
    const toNext = next.clone().sub(current).normalize().multiplyScalar(radius)
    const start = current.clone().add(toPrevious)
    const end = current.clone().add(toNext)
    if (n === 0) {
      shape.moveTo(start.x, start.y)
    } else {
      shape.lineTo(start.x, start.y)
    }
    shape.quadraticCurveTo(current.x, current.y, end.x, end.y)
  }
  shape.closePath()
  return shape
}

export const warningTriangle = (size: number, drawIcon: (context: CanvasRenderingContext2D, cx: number, cy: number, radius: number) => void, options: { border?: string; background?: string; frame?: string; thickness?: number } = {}): THREE.Group => {
  const result = group('warning triangle')
  const thickness = options.thickness ?? 0.05
  const offset = (size * Math.sqrt(3)) / 12
  const inset = size * 0.7
  const body = extrude(triangleShape(size, size * 0.08), thickness, thickness * 0.35)
  result.add(mesh(body, plastic(options.frame ?? '#f2f0ea'), { z: thickness, ry: facingCamera }))
  const texture = canvasTexture(1024, 1024, (context, width) => {
    const scale = width / size
    const cx = width / 2
    const cy = cx + offset * scale
    const path = (shape: THREE.Shape): void => {
      context.beginPath()
      for (const [n, point] of shape.getPoints(8).entries()) {
        if (n === 0) {
          context.moveTo(cx + point.x * scale, cy - point.y * scale)
        } else {
          context.lineTo(cx + point.x * scale, cy - point.y * scale)
        }
      }
      context.closePath()
    }
    path(triangleShape(size * 0.95, size * 0.07))
    context.fillStyle = options.border ?? '#d0141c'
    context.fill()
    path(triangleShape(inset, size * 0.03))
    context.fillStyle = options.background ?? '#f7f6f1'
    context.fill()
    drawIcon(context, cx, cy, (inset * scale) / Math.sqrt(12))
  })
  result.add(mesh(new THREE.PlaneGeometry(size, size), printed(texture, { transparent: true, roughness: 0.3 }), { y: offset, z: -0.002, ry: facingCamera }))
  return result
}

export const potGeometry = (radius: number, height: number): THREE.BufferGeometry =>
  lathe(
    [
      [0, 0],
      [radius * 0.92, 0],
      [radius, radius * 0.08],
      [radius, height * 0.86],
      [radius * 0.94, height * 0.9],
      [radius * 0.94, height],
      [0, height],
    ],
    40,
  )

export const lidGeometry = (radius: number, height: number): THREE.BufferGeometry => merge([cylinder(radius * 0.98, height * 0.55, height * 0.12, 40), transform(cylinder(radius * 0.45, height * 0.45, height * 0.1, 32), { y: height * 0.55 })])

export interface ColorTile {
  control: string
  color: Color
}

export const BRICK_COLORS: Record<string, string> = {
  Yellow_Ctl: '#f2c21a',
  Red_Ctl: '#c4161c',
  Blue_Ctl: '#0b4fb5',
  Green_Ctl: '#167a36',
  Gray_Ctl: '#e8e8e2',
  Black_Ctl: '#1c1d20',
}

export const colorShown = (object: THREE.Object3D, imageKey: string, control: string): THREE.Object3D => tagImage(tagControl(object, control, undefined, { offset: [0, 0.02, 0] }), imageKey)

export const neutralShown = (object: THREE.Object3D, imageKey: string): THREE.Object3D => tagImage(object, imageKey, false)

export const visibleWithControl = <T extends THREE.Object3D>(object: T, control: string): T => {
  object.userData.visibleWithControl = control
  object.visible = control.startsWith('!')
  return object
}

export const tileTexture = (url: string, options: { flipX?: boolean; flipY?: boolean; background?: string; aspect?: number; pad?: number } = {}): THREE.Texture => {
  const aspect = options.aspect ?? 1
  const width = 512
  const height = Math.round(512 / aspect)
  const texture = canvasTexture(width, height, context => {
    context.fillStyle = options.background ?? '#f4f3ee'
    context.fillRect(0, 0, width, height)
  })
  if (typeof document === 'undefined') {
    return texture
  }
  const image = new Image()
  image.onload = () => {
    const canvas = texture.image
    if (!(canvas instanceof HTMLCanvasElement)) {
      return
    }
    const context = canvas.getContext('2d')
    if (context == null) {
      return
    }
    const pad = (options.pad ?? 0.06) * width
    const scale = Math.min((width - pad * 2) / image.width, (height - pad * 2) / image.height)
    const drawWidth = image.width * scale
    const drawHeight = image.height * scale
    context.save()
    context.translate(width / 2, height / 2)
    context.scale(options.flipX === true ? -1 : 1, options.flipY === true ? -1 : 1)
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight)
    context.restore()
    texture.needsUpdate = true
  }
  image.src = url
  return texture
}

export const decalTiles = (options: { control: string | ((state: number) => string); states: number[]; textures: THREE.Texture[]; tileWidth: number; tileHeight: number; columns: number; gap: number; frame?: Color; grid?: boolean }): THREE.Group => {
  const result = group('decal tiles')
  const rows = Math.ceil(options.states.length / options.columns)
  const frame = plastic(options.frame ?? '#f2f1ec', { roughness: 0.4 })
  for (const [n, state] of options.states.entries()) {
    const column = n % options.columns
    const row = Math.floor(n / options.columns)
    const x = (column - (options.columns - 1) / 2) * (options.tileWidth + options.gap)
    const y = ((rows - 1) / 2 - row) * (options.tileHeight + options.gap)
    const tile = group(`decal ${state}`, { x: -x, y })
    tile.add(mesh(extrude(roundedRect(options.tileWidth, options.tileHeight, options.tileHeight * 0.08), 0.03, 0.008), frame, { z: 0.03, ry: facingCamera }))
    tile.add(mesh(new THREE.PlaneGeometry(options.tileWidth * 0.92, options.tileHeight * 0.88), printed(options.textures[n], { roughness: 0.9, clearcoat: 0 }), { z: -0.002, ry: facingCamera }))
    const control = typeof options.control === 'string' ? options.control : options.control(state)
    tagControl(tile, control, options.grid === false ? undefined : state, { offset: [0, 0, 0.02] })
    result.add(tile)
  }
  return result
}

export const brickColor = (control: string): THREE.Color => colorOf(BRICK_COLORS[control] ?? '#ffffff')

export const tuneEnvironment = (room: THREE.Object3D, intensity: number): void => {
  room.traverse(object => {
    if (object instanceof THREE.Mesh) {
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (material instanceof THREE.MeshStandardMaterial) {
          material.envMapIntensity = intensity
        }
      }
    }
  })
}

export const tireStack = (count: number, radius = 0.42): THREE.Group => {
  const result = group('tire stack')
  const tire = tube(radius, radius * 0.55, radius * 0.5, radius * 0.18, 48)
  const hub = cylinder(radius * 0.55, radius * 0.4, 0.01, 32)
  const rubberMaterial = new THREE.MeshStandardMaterial({ color: '#18181a', roughness: 0.85 })
  const hubMaterial = plastic('#a8acb0', { roughness: 0.3 })
  for (let n = 0; n < count; ++n) {
    const offset = n % 2 === 0 ? 0 : 0.04
    result.add(mesh(tire, rubberMaterial, { x: offset, y: n * radius * 0.5, ry: n * 0.7 }))
    result.add(mesh(hub, hubMaterial, { x: offset, y: n * radius * 0.5 + radius * 0.05 }))
  }
  return result
}

export interface ReferenceView {
  position: readonly [number, number, number]
  quaternion: readonly [number, number, number, number]
  horizontalFov: number
}

export const referenceCamera = (view: ReferenceView): THREE.PerspectiveCamera => {
  const verticalFov = (2 * Math.atan(Math.tan((view.horizontalFov * Math.PI) / 360) / (4 / 3)) * 180) / Math.PI
  const camera = new THREE.PerspectiveCamera(verticalFov, 4 / 3, 0.01, 1000)
  camera.position.set(...view.position)
  camera.quaternion.set(...view.quaternion)
  camera.updateMatrixWorld(true)
  return camera
}

export type PixelArea = readonly [left: number, top: number, right: number, bottom: number]

export const screenMappedPlane = (width: number, height: number, transformTo: { x: number; y: number; z: number; rx?: number; ry?: number }, view: ReferenceView, area: PixelArea, segments = 24): THREE.BufferGeometry => {
  const geometry = new THREE.PlaneGeometry(width, height, segments, segments)
  const object = new THREE.Object3D()
  object.position.set(transformTo.x, transformTo.y, transformTo.z)
  object.rotation.set(transformTo.rx ?? 0, transformTo.ry ?? 0, 0, 'YXZ')
  object.updateMatrixWorld(true)
  const camera = referenceCamera(view)
  const position = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv')
  const point = new THREE.Vector3()
  const [left, top, right, bottom] = area
  for (let n = 0; n < position.count; ++n) {
    point.fromBufferAttribute(position, n).applyMatrix4(object.matrixWorld).project(camera)
    const px = (point.x + 1) * 320
    const py = (1 - point.y) * 240
    uv.setXY(n, (px - left) / (right - left), 1 - (py - top) / (bottom - top))
  }
  return geometry
}

export const pixelCanvas = (area: PixelArea, scale: number, draw: (context: CanvasRenderingContext2D) => void): THREE.Texture => {
  const [left, top, right, bottom] = area
  const texture = canvasTexture(Math.round((right - left) * scale), Math.round((bottom - top) * scale), context => {
    context.scale(scale, scale)
    context.translate(-left, -top)
    draw(context)
  })
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  return texture
}
