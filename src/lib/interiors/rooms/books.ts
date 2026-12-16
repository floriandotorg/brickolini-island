import * as THREE from 'three'
import { group } from '../kit/bricks.ts'
import { canvasTexture } from '../kit/decals.ts'
import { plastic } from '../kit/materials.ts'
import { spot } from '../kit/room.ts'
import { tagControl, tagImage } from '../tags.ts'
import { BASEPLATE_TOP, openBook, pageBaseplate } from './books/book.ts'
import { assembleFlight, findBookFlight, poseBookFlight } from './books/flight.ts'
import { type CameraPose, lookAtPose, type PixelFrame, pixelFrame, roomCameraFrom, verticalFovFromHorizontal } from './books/frame.ts'
import { GLYPH_BACK, GLYPH_CHECK, GLYPH_CHECK_GREEN, GLYPH_INFO, glyphOf, letterTile, STUD_HEIGHT, scoreBox, setGlyph, type TileKit, tileFace, tileKit } from './books/tiles.ts'
import type { RoomContext } from './index.ts'
import { BOOK_REST } from './rotunda/infomain.ts'
import { buildRotundaView, prepareInfoCenter } from './rotunda.ts'

const REGBOOK_CAMERA: CameraPose = { position: [1.5946, 0.8307, -11.5418], quaternion: [0.00001, 0.99908, 0.04298, -0.00016], verticalFov: verticalFovFromHorizontal(63) }
const HISTBOOK_CAMERA = roomCameraFrom({ position: [2.479, -0.492, -10.937], quaternion: [-0.00031, 0.99935, 0.00874, 0.03508], verticalFov: verticalFovFromHorizontal(40) })
const BOOK_OPEN_SECONDS = 1.5
const BOOK_CLOSE_SECONDS = 1.2
const REGBOOK_DEPTH = 4.62
const HISTBOOK_DEPTH = 3.06
const ALPHABET_COLUMNS = [155, 181, 208, 234]
const ALPHABET_ROWS = [113, 142, 171, 200, 229, 257, 286]
const NAME_LEFT = 343
const NAME_TOP = 121
const CHAR_WIDTH = 23
const ROW_HEIGHT = 27
const NAME_LENGTH = 7
const CHECK_LEFT = 509
const CHECK_TOP = 122
const TILE_PRESS: { offset: [number, number, number] } = { offset: [0.9, -0.9, -2.6] }
const ORIGIN = new THREE.Vector3()
const BASEPLATE_GREEN = '#0b6a16'

export interface HistoryEntry {
  name: string
  scores: readonly (readonly number[])[]
}

interface BookRuntime {
  frame: PixelFrame
  kit: TileKit
  entries: THREE.Group
}

const runtimes = new WeakMap<THREE.Object3D, BookRuntime>()

const plateTop = BASEPLATE_TOP + STUD_HEIGHT

const placeTile = (frame: PixelFrame, tile: THREE.Object3D, left: number, top: number, z: number): THREE.Object3D => {
  tile.position.copy(frame.at(left + 12, top + 13.5, z))
  return tile
}

const bookLights = (frame: PixelFrame, hotspots: readonly [number, number][]): THREE.Group => {
  const lights = group('book lights')
  const light = (color: string, illuminance: number, from: [number, number, number], to: [number, number, number], options: Parameters<typeof spot>[4] = {}): void => {
    const source = frame.at(...from)
    const target = frame.at(...to)
    const distance = source.distanceTo(target) * frame.unit
    lights.add(spot(color, illuminance * distance * distance, source, target, options))
  }
  light('#fff4e2', 3.2, [300, -120, 420], [330, 250, 0], { angle: 58, penumbra: 0.45, shadow: true, mapSize: 2048, radius: 5 })
  light('#ffd88a', 2.6, [-640, 640, 220], [190, 380, 0], { angle: 30, penumbra: 1 })
  light('#b9dcff', 1.0, [1300, -320, 200], [500, 130, 0], { angle: 22, penumbra: 1 })
  for (const [px, py] of hotspots) {
    light('#dcf6ff', 1.1, [px, py - 90, 400], [px, py - 30, 0], { angle: 24, penumbra: 1 })
  }
  return lights
}

const BOOK_CLEARANCE = 0.25

const keepRoomLightsBehindBook = (rotunda: THREE.Object3D, frame: PixelFrame): void => {
  rotunda.updateMatrixWorld(true)
  frame.group.updateMatrixWorld(true)
  const plane = frame.group.position
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(frame.group.quaternion)
  const source = new THREE.Vector3()
  const target = new THREE.Vector3()
  rotunda.traverse(object => {
    if (!(object instanceof THREE.SpotLight) || object.parent == null) {
      return
    }
    object.getWorldPosition(source)
    object.target.getWorldPosition(target)
    const before = source.clone().sub(plane).dot(forward)
    const direction = target.clone().sub(source)
    const distance = direction.length()
    direction.normalize()
    const along = direction.dot(forward)
    if (before >= BOOK_CLEARANCE || along <= 0.05) {
      return
    }
    const shift = Math.min((BOOK_CLEARANCE - before) / along, distance * 0.9)
    const remaining = distance - shift
    object.angle = Math.min(Math.PI / 2.2, Math.atan((Math.tan(object.angle) * distance) / remaining))
    object.intensity *= (remaining / distance) ** 2
    object.position.copy(object.parent.worldToLocal(source.addScaledVector(direction, shift)))
  })
}

const bookRoom = (name: string, pose: CameraPose, depth: number, view: 'infomain' | 'infoscor', act: number, book = true): { room: THREE.Group; frame: PixelFrame; kit: TileKit } => {
  const room = group(name)
  room.userData.fixedExposure = true
  const rotunda = buildRotundaView(view, act)
  room.add(rotunda)
  const frame = pixelFrame(pose, depth)
  keepRoomLightsBehindBook(rotunda, frame)
  if (book) {
    frame.group.add(openBook(frame))
  }
  room.add(frame.group)
  return { room, frame, kit: tileKit() }
}

const regBookContent = (frame: PixelFrame, kit: TileKit): void => {
  assembleFlight(frame, [...openBook(frame).children, alphabet(frame, kit), pageBaseplate(frame, 342, 116, 532, 397, plastic(BASEPLATE_GREEN, { roughness: 0.78, clearcoat: 0 })), nameRows(frame, kit)])
  frame.group.add(bookLights(frame, [[437, 256]]))
}

export const REGBOOK_FLIGHT = 'registration book flight'
export const BOOK_CURTAIN = 'book curtain'

const curtain = (opacity = 0): THREE.Mesh => {
  const shade = canvasTexture(256, 256, (context, size) => {
    const fade = context.createRadialGradient(size / 2, size / 2, size * 0.12, size / 2, size / 2, size * 0.5)
    fade.addColorStop(0, 'rgba(14,28,72,0.74)')
    fade.addColorStop(1, 'rgba(4,8,26,0.93)')
    context.fillStyle = fade
    context.fillRect(0, 0, size, size)
  })
  const result = new THREE.Mesh(new THREE.PlaneGeometry(3600, 2700), new THREE.MeshBasicMaterial({ map: shade, transparent: true, opacity, depthWrite: false, toneMapped: false }))
  result.name = BOOK_CURTAIN
  result.position.z = -70
  result.userData.pickThrough = true
  return result
}

export const buildRegBookFlight = (rest: THREE.Object3D): THREE.Group => {
  const frame = pixelFrame(REGBOOK_CAMERA, REGBOOK_DEPTH)
  const kit = tileKit()
  regBookContent(frame, kit)
  frame.group.traverse(object => {
    delete object.userData.control
    delete object.userData.image
  })
  const root = group(REGBOOK_FLIGHT, {}, [frame.group])
  const book = findBookFlight(root)
  if (book == null) {
    throw new Error('Missing registration book')
  }
  poseBookFlight(book, rest, 0)
  runtimes.set(root, { frame, kit, entries: group('entries') })
  return root
}

const alphabet = (frame: PixelFrame, kit: TileKit): THREE.Group => {
  const keys = group('alphabet')
  for (let n = 0; n < 28; ++n) {
    const glyph = n < 26 ? n : n === 26 ? GLYPH_BACK : GLYPH_INFO
    const key = group(`alphabet ${n + 1}`, {}, [letterTile(kit, glyph, 'key cap')])
    placeTile(frame, key, ALPHABET_COLUMNS[n % 4], ALPHABET_ROWS[Math.floor(n / 4)], 0)
    keys.add(tagControl(key, 'Alphabet_Ctl', n + 1, {}))
  }
  return keys
}

const nameRows = (frame: PixelFrame, kit: TileKit): THREE.Group => {
  const rows = group('names')
  for (let row = 0; row < 10; ++row) {
    for (let n = 0; n < NAME_LENGTH; ++n) {
      const tile = letterTile(kit, -1, `name ${row} ${n}`)
      tile.visible = false
      rows.add(placeTile(frame, tile, NAME_LEFT + CHAR_WIDTH * n, NAME_TOP + ROW_HEIGHT * row, plateTop))
    }
    const check = letterTile(kit, GLYPH_CHECK, `check ${row}`)
    if (row === 0) {
      const face = tileFace(check)
      if (face != null) {
        tagImage(face, 'regbook.37', false)
        const highlight = face.clone()
        highlight.geometry = face.geometry.clone()
        setGlyph(highlight, GLYPH_CHECK_GREEN)
        check.add(tagImage(highlight, 'regbook.37'))
      }
    }
    rows.add(tagControl(placeTile(frame, check, CHECK_LEFT, CHECK_TOP + ROW_HEIGHT * row, plateTop), `Check${row}_Ctl`, undefined, TILE_PRESS))
  }
  return rows
}

export const buildRegBook = async (context: RoomContext): Promise<THREE.Group> => {
  await prepareInfoCenter()
  const { room, frame, kit } = bookRoom('registration book', REGBOOK_CAMERA, REGBOOK_DEPTH, 'infomain', context.act, false)
  regBookContent(frame, kit)
  frame.group.add(curtain())
  runtimes.set(room, { frame, kit, entries: group('entries') })
  return room
}

export const buildHistBook = async (context: RoomContext): Promise<THREE.Group> => {
  await prepareInfoCenter()
  const { room, frame, kit } = bookRoom('history book', lookAtPose(HISTBOOK_CAMERA), HISTBOOK_DEPTH, 'infoscor', context.act)
  room.userData.camera = HISTBOOK_CAMERA
  const green = plastic(BASEPLATE_GREEN, { roughness: 0.78, clearcoat: 0 })
  frame.group.add(pageBaseplate(frame, 142, 116, 333, 397, green))
  frame.group.add(pageBaseplate(frame, 342, 116, 532, 397, green))
  const entries = group('entries')
  frame.group.add(entries)
  frame.group.add(curtain(1))
  frame.group.add(
    bookLights(frame, [
      [237, 256],
      [437, 256],
    ]),
  )
  room.add(new THREE.HemisphereLight('#fff6e8', '#9a9286', 0.25))
  runtimes.set(room, { frame, kit, entries })
  return room
}

export const regBookNameDisplay = (model: THREE.Object3D | null): ((row: number, name: string) => void) | null => {
  if (model == null || !runtimes.has(model)) {
    return null
  }
  return (row, name) => {
    for (let n = 0; n < NAME_LENGTH; ++n) {
      const tile = model.getObjectByName(`name ${row} ${n}`)
      const face = tile == null ? null : tileFace(tile)
      if (tile == null || face == null) {
        continue
      }
      const glyph = n < name.length ? glyphOf(name[n]) : -1
      setGlyph(face, glyph)
      tile.visible = glyph >= 0
    }
    const check = model.getObjectByName(`check ${row}`)
    if (check != null) {
      check.visible = name.length > 0
    }
  }
}

export const regBookFlight = (model: THREE.Object3D | null, opening: boolean) => {
  const book = findBookFlight(model)
  if (model == null || book == null) {
    return null
  }
  const rest = model.getObjectByName(BOOK_REST) ?? null
  const curtain = model.getObjectByName(BOOK_CURTAIN)
  const shade = curtain instanceof THREE.Mesh && !Array.isArray(curtain.material) ? curtain.material : null
  if (shade != null) {
    shade.opacity = 0
  }
  let progress = opening ? 0 : 1
  poseBookFlight(book, rest, progress)
  const update = (delta: number, leaving: boolean): boolean => {
    const next = THREE.MathUtils.clamp(progress + delta / (leaving ? -BOOK_CLOSE_SECONDS : BOOK_OPEN_SECONDS), 0, 1)
    if (shade != null) {
      const reading = !leaving && next === 1
      shade.opacity = THREE.MathUtils.damp(shade.opacity, reading ? 1 : 0, reading ? 5 : 9, delta)
    }
    if (progress === next) {
      return false
    }
    progress = next
    poseBookFlight(book, rest, progress)
    return leaving && progress === 0
  }
  return { update, canPick: () => book.leaf.rotation.y < Math.PI / 2 }
}

export const regBookChecks = (model: THREE.Object3D | null) => {
  if (model == null || !runtimes.has(model)) {
    return null
  }
  const tiles = Array.from({ length: 10 }, (_, n) => model.getObjectByName(`check ${n}`))
  const ray = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  const pick = (camera: THREE.Camera, x: number, y: number): number | null => {
    ray.setFromCamera(pointer.set(x, y), camera)
    for (const [row, tile] of tiles.entries()) {
      if (tile?.visible && ray.intersectObject(tile).length > 0) {
        return row
      }
    }
    return null
  }
  let highlighted: THREE.Mesh | null = null
  const highlight = (row: number | null): void => {
    const tile = row == null || row === 0 ? null : tiles[row]
    const face = tile == null ? null : tileFace(tile)
    if (face === highlighted) {
      return
    }
    if (highlighted != null) {
      setGlyph(highlighted, GLYPH_CHECK)
    }
    highlighted = face
    if (face != null) {
      setGlyph(face, GLYPH_CHECK_GREEN)
    }
  }
  return { pick, highlight }
}

export const regBookKeyPress = (model: THREE.Object3D | null): ((state: number | null) => void) | null => {
  const keys = model?.getObjectByName('alphabet')
  if (keys == null) {
    return null
  }
  const offset = new THREE.Vector3(...TILE_PRESS.offset)
  return state => {
    for (const [index, key] of keys.children.entries()) {
      const cap = key.getObjectByName('key cap')
      if (cap != null) {
        cap.position.copy(index + 1 === state ? offset : ORIGIN)
      }
    }
  }
}

const clearEntries = (runtime: BookRuntime): void => {
  for (const child of [...runtime.entries.children]) {
    child.traverse(object => {
      if (object instanceof THREE.Mesh && object.geometry !== runtime.kit.body) {
        object.geometry.dispose()
      }
    })
    child.removeFromParent()
  }
}

export const showHistoryEntries = (model: THREE.Object3D | null, entries: readonly HistoryEntry[], position: (index: number) => { x: number; y: number }): boolean => {
  const runtime = model == null ? undefined : runtimes.get(model)
  if (runtime == null) {
    return false
  }
  clearEntries(runtime)
  for (const [index, entry] of entries.entries()) {
    const { x, y } = position(index)
    for (let n = 0; n < Math.min(NAME_LENGTH, entry.name.length); ++n) {
      const glyph = glyphOf(entry.name[n])
      if (glyph >= 0) {
        runtime.entries.add(placeTile(runtime.frame, letterTile(runtime.kit, glyph), x + n * CHAR_WIDTH, y, plateTop))
      }
    }
    const box = scoreBox(runtime.kit, entry.scores)
    box.position.copy(runtime.frame.at(x + 161 + 13, y + 13, plateTop))
    runtime.entries.add(box)
  }
  return true
}
