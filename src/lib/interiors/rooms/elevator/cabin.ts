import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { canvasTexture, circle } from '../../kit/decals.ts'
import { cylinder, extrude, planarUv, polygon, roundedBox, roundedRect, sweep, transform, wallArc } from '../../kit/geometry.ts'
import { captureOwnWalls, keepIndoors } from '../../kit/indoor.ts'
import { decal, emissive, paint, plastic, resetMaterialCache } from '../../kit/materials.ts'
import { spot } from '../../kit/room.ts'
import { tagControl } from '../../tags.ts'
import { FLOOR_MARKER, NEEDLE_NAME } from '../elevator-sync.ts'
import { cabinView } from './view.ts'

export const CABIN_EYE = 1.5
export const CABIN_FOV = 90
export const CABIN_RADIUS = 1.5
export const CABIN_HEIGHT = 2.7
export const CABIN_DOOR_HEIGHT = 2.3
export const CABIN_SHELL = 0.07
export const CABIN_DOOR = 'cabin door'
export const CABIN_NAME = 'elevator cabin'
export const CABIN_HOLDOUT = 'cabin holdout'
export const CABIN_WINDOW = 'cabin window'
export const CABIN_LAYER = 5
export const CABIN_WINDOW_LAYER = 6

const WALL = 1.6
const PANEL_HALF = 1.0
const DOOR_HALF_WIDTH = 0.75
const BLUE = '#1336c8'
const LILAC = '#c4c5f2'
const LIGHT_BOUNCE = 0.6
const WINDOW_RECESS = 0.06

export const CABIN_CENTER = WALL - Math.sqrt(CABIN_RADIUS ** 2 - PANEL_HALF ** 2)
export const CABIN_DOOR_ANGLE = Math.asin(DOOR_HALF_WIDTH / CABIN_RADIUS)

const PANEL_ANGLE = Math.asin(PANEL_HALF / CABIN_RADIUS)
const DOOR_TRAVEL = CABIN_DOOR_ANGLE * 1.04

const at = (px: number, py: number, depth = WALL): THREE.Vector3 => new THREE.Vector3(((320 - px) / 240) * depth, CABIN_EYE + ((240 - py) / 240) * depth, depth)

const glyphTexture = (glyph: string): THREE.Texture =>
  canvasTexture(256, 256, (context, size) => {
    const r = size / 2
    circle(context, r, r, r * 0.98, '#8c8f99')
    circle(context, r, r, r * 0.88, '#f4f4f6')
    context.fillStyle = '#b4141c'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    if (glyph === 'i') {
      circle(context, r, r * 0.55, r * 0.15, '#b4141c')
      context.fillRect(r - r * 0.32, r * 0.8, r * 0.48, r * 0.14)
      context.fillRect(r - r * 0.16, r * 0.8, r * 0.32, r * 0.75)
      context.fillRect(r - r * 0.36, r * 1.42, r * 0.72, r * 0.16)
      return
    }
    context.font = `900 ${size * 0.6}px Arial, Helvetica, sans-serif`
    context.lineWidth = size * 0.02
    context.strokeStyle = '#6a0a10'
    context.fillText(glyph, r, r * 1.06)
    context.strokeText(glyph, r, r * 1.06)
  })

const gaugeFace = (): THREE.Texture =>
  canvasTexture(1024, 512, (context, width, height) => {
    context.clearRect(0, 0, width, height)
    const cx = width / 2
    const cy = height
    const face = context.createRadialGradient(cx, cy, 0, cx, cy, width / 2)
    face.addColorStop(0, '#e9c21a')
    face.addColorStop(1, '#d2a812')
    context.fillStyle = face
    context.beginPath()
    context.ellipse(cx, cy, width / 2, height, 0, Math.PI, 0)
    context.fill()
    context.fillStyle = 'rgba(70,60,10,0.12)'
    for (let n = 0; n < 7; ++n) {
      const angle = Math.PI + ((n + 0.5) * Math.PI) / 7
      context.beginPath()
      context.moveTo(cx, cy)
      context.ellipse(cx, cy, width * 0.48, height * 0.95, 0, angle - 0.1, angle + 0.1)
      context.closePath()
      context.fill()
    }
    context.fillStyle = '#111114'
    context.beginPath()
    context.ellipse(cx, cy, width * 0.11, height * 0.2, 0, Math.PI, 0)
    context.fill()
  })

const archShape = (left: number, right: number, base: number, top: number): THREE.Shape => {
  const cx = (left + right) / 2
  const rx = (right - left) / 2
  const ry = top - base
  const shape = new THREE.Shape()
  shape.moveTo(right, base)
  shape.absellipse(cx, base, rx, ry, 0, Math.PI, false, 0)
  shape.lineTo(right, base)
  return shape
}

const gauge = (): THREE.Group => {
  const result = group('gauge')
  const blue = plastic(BLUE, { roughness: 0.3 })
  const front = WALL - 0.12
  const outerLeft = at(452, 0, front).x
  const outerRight = at(190, 0, front).x
  const base = at(320, 128, front).y
  const top = at(320, 30, front).y
  const housing = extrude(archShape(outerLeft, outerRight, base, top), 0.12, 0.03, 48)
  housing.translate(0, 0, -0.12)
  result.add(mesh(housing, blue, { z: WALL }, 'gauge housing'))
  const baseBottom = at(320, 142, front).y
  result.add(mesh(roundedBox(outerRight - outerLeft + 0.02, base - baseBottom, 0.16, 0.02), blue, { y: (base + baseBottom) / 2, z: WALL - 0.08 }, 'gauge base'))
  const faceLeft = at(425, 0, front).x
  const faceRight = at(215, 0, front).x
  const faceTop = at(320, 52, front).y
  const face = new THREE.PlaneGeometry(faceRight - faceLeft, faceTop - base)
  result.add(mesh(face, decal(gaugeFace(), { roughness: 0.4 }), { y: (faceTop + base) / 2, z: WALL - 0.125, ry: Math.PI }, 'gauge face'))
  const hub = at(322, 116)
  const markers: [number, number, number][] = [
    [248, 90, -0.95],
    [320, 62, 0],
    [393, 90, 0.95],
  ]
  for (const [n, [px, py, tilt]] of markers.entries()) {
    const position = at(px, py, WALL - 0.13)
    const marker = group(`${FLOOR_MARKER} ${n + 1}`, { x: position.x, y: position.y, z: position.z, rz: tilt })
    marker.add(mesh(roundedBox(0.035, 0.08, 0.03, 0.008), plastic('#1f7a2a', { roughness: 0.35 })))
    const lit = mesh(roundedBox(0.04, 0.085, 0.032, 0.008), emissive('#56ff4a', 2.2), {}, 'lit')
    lit.visible = n === 0
    marker.add(lit)
    result.add(marker)
  }
  const needle = group(NEEDLE_NAME, { x: hub.x, y: hub.y, z: WALL - 0.14, rz: -1.17 })
  const arrow = polygon([
    [-0.018, 0],
    [0.018, 0],
    [0.018, 0.13],
    [0.045, 0.13],
    [0, 0.2],
    [-0.045, 0.13],
    [-0.018, 0.13],
  ])
  needle.add(mesh(extrude(arrow, 0.02, 0.004), plastic('#c2141a', { roughness: 0.3 }), { z: -0.02 }))
  result.add(needle)
  return result
}

const screenRect = (): { left: number; right: number; top: number; bottom: number } => ({ left: at(428, 0).x, right: at(213, 0).x, top: at(320, 165).y, bottom: at(320, 349).y })

const screenFrame = (): THREE.Group => {
  const result = group('screen')
  const front = WALL - 0.1
  const outer = { left: at(445, 0, front).x, right: at(197, 0, front).x, top: at(320, 150, front).y, bottom: at(320, 365, front).y }
  const inner = screenRect()
  const shape = roundedRect(outer.right - outer.left, outer.top - outer.bottom, 0.04, (outer.left + outer.right) / 2, (outer.top + outer.bottom) / 2)
  shape.holes.push(roundedRect(inner.right - inner.left, inner.top - inner.bottom, 0.015, (inner.left + inner.right) / 2, (inner.top + inner.bottom) / 2))
  const frame = extrude(shape, 0.1, 0.025, 24)
  frame.translate(0, 0, -0.1)
  result.add(mesh(frame, plastic(BLUE, { roughness: 0.3 }), { z: WALL }, 'screen frame'))
  return result
}

const BUTTONS: readonly [control: string, glyph: string, left: number, right: number, center: number][] = [
  ['ElevRide_Info_Ctl', 'i', 197, 273, 230],
  ['ElevRide_Two_Ctl', '2', 285, 357, 321],
  ['ElevRide_Three_Ctl', '3', 369, 447, 411],
]

const buttons = (interactive: boolean): THREE.Group => {
  const result = group('buttons')
  const red = plastic('#a50c14', { roughness: 0.32 })
  const front = WALL - 0.18
  const top = at(320, 370, front).y
  const bottom = at(320, 455, front).y
  for (const [control, glyph, left, right, center] of BUTTONS) {
    const x0 = at(right, 0, front).x
    const x1 = at(left, 0, front).x
    const button = group(control, { x: (x0 + x1) / 2, y: (top + bottom) / 2, z: WALL - 0.09 })
    button.add(mesh(roundedBox(x1 - x0, top - bottom, 0.18, 0.03), red))
    const face = at(center, 428, front)
    button.add(mesh(transform(cylinder(0.135, 0.03, 0.01, 48), { rx: -Math.PI / 2 }), plastic('#9da1ab', { roughness: 0.3 }), { x: face.x - (x0 + x1) / 2, y: face.y - (top + bottom) / 2, z: -0.09 }))
    button.add(mesh(new THREE.CircleGeometry(0.128, 48).rotateY(Math.PI), decal(glyphTexture(glyph), { roughness: 0.35 }), { x: face.x - (x0 + x1) / 2, y: face.y - (top + bottom) / 2, z: -0.122 }))
    result.add(interactive ? tagControl(button, control, undefined, { offset: [0, 0, 0.04] }) : button)
  }
  return result
}

const WALL_ARCS: readonly [from: number, to: number][] = [
  [PANEL_ANGLE, Math.PI - CABIN_DOOR_ANGLE],
  [Math.PI + CABIN_DOOR_ANGLE, Math.PI * 2 - PANEL_ANGLE],
]

const inCabin = <T extends THREE.Object3D>(object: T): T => {
  object.traverse(child => child.layers.set(CABIN_LAYER))
  return object
}

const HOLDOUT = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide })

const holdout = (geometry: THREE.BufferGeometry, t: { z?: number } = {}): THREE.Mesh => {
  const result = mesh(geometry, HOLDOUT, t, CABIN_HOLDOUT)
  result.layers.set(CABIN_LAYER)
  result.layers.enable(CABIN_WINDOW_LAYER)
  result.renderOrder = -1
  result.userData.pickThrough = true
  return result
}

const panelShape = (margin = 0): THREE.Shape => {
  const inner = screenRect()
  const shape = polygon([
    [-PANEL_HALF - 0.02, 0],
    [PANEL_HALF + 0.02, 0],
    [PANEL_HALF + 0.02, CABIN_HEIGHT],
    [-PANEL_HALF - 0.02, CABIN_HEIGHT],
  ])
  shape.holes.push(roundedRect(inner.right - inner.left + margin * 2, inner.top - inner.bottom + margin * 2, 0.015, (inner.left + inner.right) / 2, (inner.top + inner.bottom) / 2))
  return shape
}

const floorTexture = (): THREE.Texture =>
  canvasTexture(512, 512, (context, size) => {
    const r = size / 2
    circle(context, r, r, r, '#202636')
    circle(context, r, r, r * 0.9, '#39425a')
    circle(context, r, r, r * 0.86, '#2a3146')
    context.fillStyle = 'rgba(255,255,255,0.05)'
    for (let x = 0; x < size; x += size / 16) {
      for (let y = 0; y < size; y += size / 16) {
        circle(context, x + size / 32, y + size / 32, size / 90, 'rgba(255,255,255,0.07)')
      }
    }
  })

const OUTER = CABIN_RADIUS + CABIN_SHELL
const LEAF_RADIUS = CABIN_RADIUS + CABIN_SHELL / 2
const DOOR_FROM = Math.PI - CABIN_DOOR_ANGLE
const DOOR_TO = Math.PI + CABIN_DOOR_ANGLE

const leafSpan = (side: number): [from: number, to: number, edge: number] => {
  const from = side < 0 ? DOOR_FROM : Math.PI
  const to = side < 0 ? Math.PI : DOOR_TO
  return [from, to, side < 0 ? to - 0.012 : from]
}

const leaves = (): THREE.Group[] =>
  [-1, 1].map(side => {
    const leaf = group(`${CABIN_DOOR} ${side}`, { z: CABIN_CENTER })
    leaf.userData.travel = side * DOOR_TRAVEL
    return leaf
  })

const interior = (interactive: boolean, doors: readonly THREE.Group[]): THREE.Group => {
  const result = group('cabin interior')
  const inside = paint(LILAC, 0.55)
  inside.side = THREE.DoubleSide
  const panel = group('panel wall')
  panel.add(mesh(extrude(panelShape(), 0.02, 0, 4), inside, { z: WALL }, 'panel wall inside'))
  const seam = paint('#9a9cc4', 0.6)
  for (const side of [1, -1]) {
    panel.add(mesh(roundedBox(0.03, CABIN_HEIGHT, 0.02, 0.008), seam, { x: side * (PANEL_HALF - 0.01), y: CABIN_HEIGHT / 2, z: WALL - 0.005 }, 'seam'))
  }
  const walls = group('cabin walls', { z: CABIN_CENTER })
  const pocket = paint('#4a4f78', 0.7)
  pocket.side = THREE.DoubleSide
  for (const [from, to] of WALL_ARCS) {
    walls.add(mesh(wallArc(CABIN_RADIUS, 0, CABIN_HEIGHT, from, to), inside, {}, 'cabin wall'))
    walls.add(mesh(wallArc(OUTER - 0.004, 0, CABIN_HEIGHT, from, to), pocket, {}, 'door pocket'))
    const rail = Array.from({ length: 13 }, (_, n) => {
      const angle = from + 0.12 + ((to - from - 0.24) * n) / 12
      return new THREE.Vector3(Math.sin(angle) * (CABIN_RADIUS - 0.09), 1.02, Math.cos(angle) * (CABIN_RADIUS - 0.09))
    })
    walls.add(mesh(sweep(rail, 0.028, 48, 10), plastic(BLUE, { roughness: 0.3 }), {}, 'handrail'))
    walls.add(mesh(wallArc(CABIN_RADIUS - 0.012, 0, 0.14, from, to), plastic('#3d4466', { roughness: 0.5, side: THREE.DoubleSide }), {}, 'skirting'))
  }
  walls.add(mesh(wallArc(CABIN_RADIUS, CABIN_DOOR_HEIGHT, CABIN_HEIGHT, DOOR_FROM, DOOR_TO), inside, {}, 'door header'))
  const floor = new THREE.CircleGeometry(OUTER - 0.004, 72).rotateX(-Math.PI / 2)
  walls.add(mesh(planarUv(floor, 'x', 'z', 0.5 / OUTER, 0.5 / OUTER, 0.5, 0.5), new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.55, metalness: 0 }), { y: 0.002 }, 'cabin floor'))
  walls.add(mesh(new THREE.CircleGeometry(OUTER - 0.004, 72).rotateX(Math.PI / 2), paint('#e9ebf7', 0.7), { y: CABIN_HEIGHT - 0.002 }, 'cabin ceiling'))
  walls.add(mesh(cylinder(0.62, 0.03, 0.008, 48), plastic('#8f93b8', { roughness: 0.4 }), { y: CABIN_HEIGHT - 0.03 }, 'lamp rim'))
  walls.add(mesh(transform(new THREE.CircleGeometry(0.54, 48), { rx: Math.PI / 2 }), emissive('#fff6e4', 2.4), { y: CABIN_HEIGHT - 0.032 }, 'lamp'))
  walls.add(mesh(wallArc(CABIN_RADIUS + 0.002, -0.001, 0.012, DOOR_FROM, DOOR_TO), plastic('#e2b81c', { roughness: 0.4, side: THREE.DoubleSide }), {}, 'threshold'))
  const leafMaterial = new THREE.MeshStandardMaterial({ color: '#d5dde8', metalness: 0.5, roughness: 0.34, side: THREE.DoubleSide })
  const band = plastic(BLUE, { roughness: 0.3, side: THREE.DoubleSide })
  const rubber = paint('#22252e', 0.7)
  rubber.side = THREE.DoubleSide
  for (const [n, side] of [-1, 1].entries()) {
    const [from, to, edge] = leafSpan(side)
    const inner = group('leaf inside')
    inner.add(mesh(wallArc(LEAF_RADIUS - 0.003, 0, CABIN_DOOR_HEIGHT, from, to), leafMaterial, {}, 'leaf'))
    inner.add(mesh(wallArc(LEAF_RADIUS - 0.006, 1.18, 1.42, from, to), band, {}, 'leaf band'))
    inner.add(mesh(wallArc(LEAF_RADIUS - 0.008, 0, CABIN_DOOR_HEIGHT, edge, edge + 0.012), rubber, {}, 'leaf seal'))
    doors[n].add(inCabin(inner))
  }
  result.add(panel, walls, gauge(), screenFrame(), buttons(interactive))
  const fill = new THREE.HemisphereLight('#f4f2ff', '#8e90b8', 1.15)
  fill.matrixWorldAutoUpdate = false
  fill.matrixWorld.makeTranslation(0, 1, 0)
  result.add(fill)
  const lamp = spot('#fff4e2', 16, { x: 0, y: CABIN_HEIGHT - 0.06, z: CABIN_CENTER }, { x: 0, y: 0, z: CABIN_CENTER }, { angle: 76, penumbra: 1, shadow: true, mapSize: 1024, bias: -0.002, far: 6 })
  lamp.traverse(object => {
    if (object instanceof THREE.SpotLight) {
      object.shadow.normalBias = 0.06
    }
  })
  result.add(lamp)
  result.add(spot('#f2f0ff', 5, { x: 0, y: 2.3, z: CABIN_CENTER - 1.1 }, { x: 0, y: 1.2, z: WALL }, { angle: 62, penumbra: 1 }))
  return inCabin(result)
}

const exterior = (doors: readonly THREE.Group[]): THREE.Group => {
  const result = group('cabin exterior')
  const outside = new THREE.MeshStandardMaterial({ color: '#b9c6d6', metalness: 0.55, roughness: 0.3, side: THREE.DoubleSide })
  const panel = extrude(panelShape(WINDOW_RECESS), 0.02, 0, 4)
  result.add(mesh(panel, outside, { z: WALL + CABIN_SHELL - 0.02 }, 'panel wall outside'), holdout(panel, { z: WALL + CABIN_SHELL - 0.02 }))
  const shell = group('cabin shell', { z: CABIN_CENTER })
  for (const [from, to] of [...WALL_ARCS, [DOOR_FROM, DOOR_TO]]) {
    const bottom = from === DOOR_FROM ? CABIN_DOOR_HEIGHT : 0
    const arc = wallArc(OUTER, bottom, CABIN_HEIGHT, from, to)
    shell.add(mesh(arc, outside, {}, 'cabin outside'), holdout(arc))
  }
  shell.add(mesh(planarUv(cylinder(OUTER, 0.05, 0.01, 72), 'x', 'z', 0.5 / OUTER, 0.5 / OUTER, 0.5, 0.5), new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.55, metalness: 0 }), { y: -0.05 }, 'cabin base'))
  shell.add(mesh(cylinder(OUTER, 0.06, 0.01, 72), paint('#e9ebf7', 0.7), { y: CABIN_HEIGHT }, 'cabin roof'))
  const leafMaterial = new THREE.MeshStandardMaterial({ color: '#d5dde8', metalness: 0.5, roughness: 0.34, side: THREE.DoubleSide })
  const band = plastic(BLUE, { roughness: 0.3, side: THREE.DoubleSide })
  const rubber = paint('#22252e', 0.7)
  rubber.side = THREE.DoubleSide
  for (const [n, side] of [-1, 1].entries()) {
    const [from, to, edge] = leafSpan(side)
    const outer = group('leaf outside')
    const leaf = wallArc(LEAF_RADIUS, 0, CABIN_DOOR_HEIGHT, from, to)
    outer.add(mesh(leaf, leafMaterial, {}, 'leaf'), holdout(leaf))
    outer.add(mesh(wallArc(LEAF_RADIUS + 0.006, 1.18, 1.42, from, to), band, {}, 'leaf band'))
    outer.add(mesh(wallArc(LEAF_RADIUS + 0.008, 0, CABIN_DOOR_HEIGHT, edge, edge + 0.012), rubber, {}, 'leaf seal'))
    doors[n].add(outer)
  }
  result.add(shell)
  return result
}

const WINDOW_VERTEX = `varying vec3 vCabin;
void main() {
  vCabin = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const WINDOW_FRAGMENT = `uniform sampler2D tView;
uniform mat4 uViewProjection;
uniform vec3 uEye;
varying vec3 vCabin;
void main() {
  vec3 direction = vCabin - uEye;
  vec4 clip = uViewProjection * vec4(-direction.x, direction.y, -direction.z, 0.0);
  gl_FragColor = vec4(texture2D(tView, clamp(clip.xy / clip.w * 0.5 + 0.5, 0.0, 1.0)).rgb, 1.0);
}`

const cabinWindow = (): THREE.Mesh => {
  const rect = screenRect()
  const margin = WINDOW_RECESS
  const depth = WALL + 0.03
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([rect.left - margin, rect.bottom - margin, depth, rect.right + margin, rect.bottom - margin, depth, rect.right + margin, rect.top + margin, depth, rect.left - margin, rect.top + margin, depth], 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  const material = new THREE.ShaderMaterial({ vertexShader: WINDOW_VERTEX, fragmentShader: WINDOW_FRAGMENT, uniforms: { tView: { value: cabinView.texture }, uViewProjection: { value: cabinView.projection }, uEye: { value: new THREE.Vector3() } }, side: THREE.DoubleSide, toneMapped: false })
  const result = new THREE.Mesh(geometry, material)
  result.name = CABIN_WINDOW
  result.layers.set(CABIN_WINDOW_LAYER)
  result.userData.pickThrough = true
  return result
}

export interface CabinOptions {
  interactive?: boolean
  exterior?: boolean
  window?: boolean
}

export const buildCabin = (options: CabinOptions = {}): THREE.Group => {
  const cabin = group(CABIN_NAME)
  const doors = leaves()
  resetMaterialCache()
  cabin.add(interior(options.interactive ?? false, doors), ...doors)
  keepIndoors(cabin)
  resetMaterialCache()
  if (options.exterior ?? true) {
    cabin.add(exterior(doors))
    resetMaterialCache()
  }
  cabin.traverse(object => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = object.name !== CABIN_HOLDOUT
      object.receiveShadow = object.name !== CABIN_HOLDOUT
    }
  })
  if (options.window === true) {
    cabin.add(cabinWindow())
  }
  return cabin
}

const isInside = (object: THREE.Object3D): object is THREE.Mesh => object instanceof THREE.Mesh && object.layers.mask === 1 << CABIN_LAYER

export const captureCabinLight = (renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget => {
  const cabin = buildCabin({ exterior: false })
  cabin.traverse(object => object.layers.set(0))
  const target = captureOwnWalls(cabin, renderer, new THREE.Vector3(0, CABIN_EYE, CABIN_CENTER))
  cabin.traverse(object => {
    if (object instanceof THREE.Mesh) {
      object.geometry.dispose()
      object.material.dispose()
    }
  })
  return target
}

export const lightCabin = (cabin: THREE.Object3D, light: THREE.Texture): void => {
  cabin.traverse(object => {
    if (isInside(object) && object.material instanceof THREE.MeshStandardMaterial) {
      object.material.envMap = light
      object.material.envMapIntensity = LIGHT_BOUNCE
    }
  })
}

const turned = new THREE.Quaternion()

export const turnCabinLight = (cabin: THREE.Object3D): void => {
  cabin.getWorldQuaternion(turned)
  cabin.traverse(object => {
    if (isInside(object) && object.material instanceof THREE.MeshStandardMaterial) {
      object.material.envMapRotation.setFromQuaternion(turned)
    }
  })
}

export const cabinDoors = (cabin: THREE.Object3D): THREE.Object3D[] => [-1, 1].flatMap(side => cabin.getObjectByName(`${CABIN_DOOR} ${side}`) ?? [])

export const setCabinDoors = (doors: readonly THREE.Object3D[], open: number): void => {
  for (const door of doors) {
    const travel: unknown = door.userData.travel
    door.rotation.y = typeof travel === 'number' ? travel * open : 0
  }
}
