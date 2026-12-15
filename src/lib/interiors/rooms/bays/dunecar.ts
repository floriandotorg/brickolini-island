import * as THREE from 'three'
import { brickGeometry, group, mesh, STUD } from '../../kit/bricks.ts'
import { canvasTexture } from '../../kit/decals.ts'
import { box, cylinder, extrude, lathe, merge, roundedBox, roundedRect, sweep, transform, tube } from '../../kit/geometry.ts'
import { paint, plastic, rubber } from '../../kit/materials.ts'
import { spot } from '../../kit/room.ts'
import { inSteps } from '../../kit/steps.ts'
import { tagControl, tagImage } from '../../tags.ts'
import { alignBayFloor, BRICK_COLORS, baseplate, brickWallTexture, decalTiles, facingCamera, infoSign, lidGeometry, potGeometry, tileTexture, tireStack, tuneEnvironment, visibleWithControl, wallMaterial, warningTriangle } from './common.ts'

const FLOOR = -2.31
const WALL = 4.45
const OPEN_LEFT = 3.9
const OPEN_RIGHT = -1.2
const OPEN_TOP = 0.08
const RECESS_BACK = 8.6
const WEDGE_PROUD = 0.02
const CURB_TOP = -2.11
const CURB_INNER_LEFT = 3.265
const CURB_INNER_RIGHT = -0.505
const CURB_WIDTH = 0.26
const SILL_FRONT = 3.27
const COLOR_BOOK = 'dunecar.66'

const shell = (room: THREE.Group): void => {
  const bricks = wallMaterial(brickWallTexture('#e3cb9f', '#c6ae84', { columns: 4, rows: 8, variation: 0.06 }), 0.75)
  const wallHeight = 12
  const addWall = (x0: number, x1: number, y0: number, y1: number): void => {
    const geometry = new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.3)
    const uv = geometry.getAttribute('uv')
    const position = geometry.getAttribute('position')
    for (let n = 0; n < position.count; ++n) {
      uv.setXY(n, (-(position.getX(n) + (x0 + x1) / 2) / 2.8) * 1, (position.getY(n) + (y0 + y1) / 2 - FLOOR) / 1.24)
    }
    room.add(mesh(geometry, bricks, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: WALL + 0.15 }, 'brick wall'))
  }
  addWall(OPEN_LEFT, 16, FLOOR - 0.05, FLOOR + wallHeight)
  addWall(-16, OPEN_RIGHT, FLOOR - 0.05, FLOOR + wallHeight)
  addWall(OPEN_RIGHT, OPEN_LEFT, OPEN_TOP, FLOOR + wallHeight)

  const recess = new THREE.MeshBasicMaterial({ color: '#4a070c' })
  room.add(mesh(box(OPEN_LEFT - OPEN_RIGHT + 0.4, OPEN_TOP - FLOOR + 3, 0.2), recess, { x: (OPEN_LEFT + OPEN_RIGHT) / 2, y: (OPEN_TOP + FLOOR - 3) / 2, z: RECESS_BACK + 0.1 }, 'recess back'))
  room.add(mesh(box(0.2, OPEN_TOP - FLOOR + 3, RECESS_BACK - WALL), recess, { x: OPEN_LEFT + 0.1, y: (OPEN_TOP + FLOOR - 3) / 2, z: (WALL + RECESS_BACK) / 2 }))
  room.add(mesh(box(0.2, OPEN_TOP - FLOOR + 3, RECESS_BACK - WALL), recess, { x: OPEN_RIGHT - 0.1, y: (OPEN_TOP + FLOOR - 3) / 2, z: (WALL + RECESS_BACK) / 2 }))
  room.add(mesh(box(OPEN_LEFT - OPEN_RIGHT, 0.2, RECESS_BACK - WALL), recess, { x: (OPEN_LEFT + OPEN_RIGHT) / 2, y: OPEN_TOP + 0.1, z: (WALL + RECESS_BACK) / 2 }))
  room.add(mesh(box(OPEN_LEFT - OPEN_RIGHT, 0.2, RECESS_BACK - WALL), paint('#1a0204', 0.9), { x: (OPEN_LEFT + OPEN_RIGHT) / 2, y: FLOOR - 3, z: (WALL + RECESS_BACK) / 2 }))

  const frameRed = plastic('#c3121c', { roughness: 0.35 })
  room.add(mesh(roundedBox(0.16, OPEN_TOP - FLOOR, 0.3, 0.02), frameRed, { x: OPEN_LEFT - 0.06, y: (OPEN_TOP + FLOOR) / 2, z: WALL - 0.05 }, 'door post'))
  const wedge = new THREE.Shape()
  wedge.moveTo(WALL - 0.1, OPEN_TOP)
  wedge.lineTo(5.6, OPEN_TOP)
  wedge.lineTo(8.3, FLOOR)
  wedge.lineTo(WALL - 0.1, FLOOR)
  wedge.closePath()
  const wedgeGeometry = extrude(wedge, 0.24, 0.02)
  wedgeGeometry.rotateY(-Math.PI / 2)
  const wedgeMesh = mesh(wedgeGeometry, frameRed, { x: OPEN_RIGHT + WEDGE_PROUD }, 'door wedge')
  wedgeMesh.receiveShadow = false
  room.add(wedgeMesh)
}

const runway = (room: THREE.Group): void => {
  const asphalt = paint('#7a7a7c', 0.7)
  room.add(mesh(box(CURB_INNER_LEFT - CURB_INNER_RIGHT, 0.3, SILL_FRONT + 14), asphalt, { x: (CURB_INNER_LEFT + CURB_INNER_RIGHT) / 2, y: FLOOR - 0.15, z: SILL_FRONT - (SILL_FRONT + 14) / 2 }, 'runway'))
  const yellow = plastic('#f2b600', { roughness: 0.38 })
  const curbHeight = CURB_TOP - FLOOR
  const curbLength = SILL_FRONT + 14
  for (const inner of [CURB_INNER_LEFT, CURB_INNER_RIGHT]) {
    const side = inner === CURB_INNER_LEFT ? 1 : -1
    room.add(mesh(box(CURB_WIDTH, curbHeight + 0.2, curbLength), plastic('#2e2606', { roughness: 0.7 }), { x: inner + (side * CURB_WIDTH) / 2, y: FLOOR + (curbHeight - 0.2) / 2 - 0.01, z: SILL_FRONT - curbLength / 2 }, 'curb'))
    room.add(mesh(roundedBox(CURB_WIDTH, 0.03, curbLength, 0.01), yellow, { x: inner + (side * CURB_WIDTH) / 2, y: CURB_TOP - 0.015, z: SILL_FRONT - curbLength / 2 }, 'curb top'))
  }
  const black = plastic('#16161a', { roughness: 0.5 })
  room.add(mesh(roundedBox(OPEN_LEFT - OPEN_RIGHT + 0.25, 0.2, 0.6, 0.02), black, { x: (OPEN_LEFT + OPEN_RIGHT) / 2 - 0.12, y: FLOOR + 0.1, z: SILL_FRONT + 0.3 }, 'sill'))
  room.add(mesh(roundedBox(OPEN_LEFT - OPEN_RIGHT, 0.03, 0.58, 0.01), yellow, { x: (OPEN_LEFT + OPEN_RIGHT) / 2, y: FLOOR + 0.195, z: SILL_FRONT + 0.29 }, 'sill top'))
  room.add(mesh(box(OPEN_LEFT - OPEN_RIGHT + 0.25, 0.22, 0.9), black, { x: (OPEN_LEFT + OPEN_RIGHT) / 2, y: FLOOR + 0.09, z: SILL_FRONT + 0.85 }))

  const plateColor = '#3b3a3b'
  room.add(baseplate({ x0: CURB_INNER_LEFT + CURB_WIDTH, x1: 16, z0: -10, z1: WALL }, FLOOR, plateColor, { name: 'left baseplate', pitch: STUD * 0.84 }))
  room.add(baseplate({ x0: -16, x1: CURB_INNER_RIGHT - CURB_WIDTH, z0: -10, z1: WALL }, FLOOR, plateColor, { name: 'right baseplate', pitch: STUD * 0.84 }))
}

const drum = (room: THREE.Group): void => {
  const result = group('roll-up door', { y: 0.725, z: WALL - 0.5 })
  const length = 4.92
  const radius = 0.55
  const slats = canvasTexture(512, 64, (context, width, height) => {
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
    context.fillStyle = 'rgba(0,0,0,0.35)'
    for (let n = 0; n < 12; ++n) {
      context.fillRect((n / 12) * width, 0, 5, height)
    }
  })
  const body = new THREE.CylinderGeometry(radius, radius, length, 12, 1, true)
  body.rotateY(Math.PI / 12)
  body.rotateZ(Math.PI / 2)
  result.add(mesh(body, new THREE.MeshStandardMaterial({ map: slats, color: '#4a6876', roughness: 0.45, metalness: 0.1, flatShading: true }), { x: 1.36 }, 'drum'))
  const red = plastic('#c4141e', { roughness: 0.3 })
  for (const x of [1.36 + length / 2, 1.36 - length / 2]) {
    const cap = group('drum cap', { x })
    cap.add(mesh(transform(cylinder(radius + 0.05, 0.16, 0.03, 64), { rz: Math.PI / 2, x: x > 1.36 ? 0.16 : 0 }), red))
    const teeth: THREE.BufferGeometry[] = []
    for (let n = 0; n < 20; ++n) {
      const angle = (n / 20) * Math.PI * 2
      teeth.push(transform(roundedBox(0.16, 0.08, 0.1, 0.02), { x: x > 1.36 ? 0.08 : -0.08, y: Math.cos(angle) * (radius + 0.06), z: Math.sin(angle) * (radius + 0.06), rx: -angle }))
    }
    cap.add(mesh(merge(teeth), red))
    result.add(cap)
  }
  room.add(result)
  room.add(mesh(box(length + 0.4, 0.12, 0.6), paint('#5a0a10', 0.7), { x: 1.36, y: OPEN_TOP + 0.02, z: WALL - 0.15 }))
}

const monitor = (room: THREE.Group): void => {
  const result = group('monitor', { x: 5.65, y: 0.59, z: 4.0 })
  const yellow = plastic('#f0b800', { roughness: 0.32 })
  const frame = new THREE.Shape()
  const width = 1.62
  const height = 1.08
  frame.moveTo(-width / 2, -height / 2)
  frame.lineTo(width / 2, -height / 2)
  frame.lineTo(width / 2, height / 2)
  frame.lineTo(-width / 2, height / 2)
  frame.closePath()
  frame.holes.push(roundedRect(width - 0.24, height - 0.24, 0.02))
  result.add(mesh(extrude(frame, 0.34, 0.03), yellow, { ry: facingCamera, z: 0.34 }))
  const studTops: THREE.BufferGeometry[] = []
  for (let n = 0; n < 5; ++n) {
    studTops.push(transform(cylinder(0.1, 0.07, 0.015, 24), { x: -width / 2 + 0.16 + n * 0.32, y: height / 2, z: 0.17 }))
  }
  result.add(mesh(merge(studTops), yellow))
  result.add(group('vehicle preview', { z: -0.23, s: 0.77 }))
  result.add(mesh(box(width - 0.24, height - 0.24, 0.05), new THREE.MeshPhysicalMaterial({ color: '#4f5b60', roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 }), { z: 0.2 }, 'screen'))
  const bracket = group('bracket', { y: -height / 2 - 0.12, x: 0.0 })
  bracket.add(mesh(roundedBox(0.7, 0.1, 0.4, 0.02), plastic('#8c96a3', { roughness: 0.35 }), { x: 0.05, z: 0.18 }))
  bracket.add(mesh(roundedBox(0.36, 0.13, 0.3, 0.02), plastic('#2a59b8'), { x: -0.16, y: -0.08, z: 0.12 }))
  bracket.add(mesh(roundedBox(0.34, 0.12, 0.3, 0.02), plastic('#141416'), { x: 0.34, y: -0.08, z: 0.12 }))
  result.add(bracket)
  room.add(result)
}

const toolRack = (room: THREE.Group): void => {
  const result = group('tool rack', { x: 4.93, y: -1.18, z: WALL - 0.1 })
  const stripes = canvasTexture(512, 64, (context, width, height) => {
    context.fillStyle = '#1d1d1f'
    context.fillRect(0, 0, width, height)
    context.fillStyle = '#e8b400'
    for (let n = 0; n < 6; ++n) {
      context.fillRect(n * (width / 6) + width / 24, 0, width / 12, height)
    }
  })
  result.add(mesh(roundedBox(1.18, 0.16, 0.12, 0.02), new THREE.MeshPhysicalMaterial({ map: stripes, roughness: 0.4, clearcoat: 0.3 }), {}, 'rack'))
  const steel = plastic('#4a4e52', { roughness: 0.3 })
  const handle = plastic('#2a2b2e', { roughness: 0.5 })
  const xs = [0.45, 0.17, -0.12, -0.39]
  for (const [n, x] of xs.entries()) {
    const tool = group('tool', { x, z: -0.1 })
    tool.add(mesh(roundedBox(0.07, 0.32, 0.06, 0.02), handle, { y: -0.2 }))
    tool.add(mesh(roundedBox(0.04, 0.32, 0.04, 0.015), steel, { y: 0.12 }))
    if (n === 1) {
      tool.add(mesh(roundedBox(0.26, 0.05, 0.04, 0.015), steel, { y: 0.28 }))
    }
    if (n === 2) {
      tool.add(mesh(transform(tube(0.1, 0.06, 0.04, 0.01, 32), { rx: Math.PI / 2 }), steel, { y: 0.34, z: 0.02 }))
    }
    if (n === 3) {
      const jaw = new THREE.Shape()
      jaw.absarc(0, 0, 0.11, 0, Math.PI, false)
      jaw.absarc(0, 0, 0.06, Math.PI, 0, true)
      tool.add(mesh(extrude(jaw, 0.04, 0.01), steel, { y: 0.3, z: 0.02, ry: facingCamera }))
    }
    if (n === 0) {
      tool.add(mesh(cylinder(0.02, 0.1, 0.005, 12), steel, { y: 0.28 }))
    }
    result.add(tool)
  }
  room.add(result)
}

const barrels = (room: THREE.Group): void => {
  const blue = plastic('#0d39a8', { roughness: 0.3 })
  const yellow = plastic('#f0b800', { roughness: 0.32 })
  for (const [x, z] of [
    [6.62, 3.86],
    [6.08, 3.86],
    [7.16, 3.86],
    [6.35, 3.36],
  ]) {
    const barrel = group('barrel', { x, y: FLOOR, z })
    barrel.add(mesh(cylinder(0.28, 0.06, 0.015, 40), yellow))
    barrel.add(mesh(cylinder(0.25, 0.86, 0.02, 40), blue, { y: 0.05 }))
    barrel.add(mesh(cylinder(0.28, 0.08, 0.02, 40), yellow, { y: 0.88 }))
    barrel.add(mesh(cylinder(0.1, 0.05, 0.01, 24), yellow, { y: 0.96 }))
    room.add(barrel)
  }
}

const oilCan = (room: THREE.Group): void => {
  const result = group('oil can', { x: 4.4, y: FLOOR, z: 3.9, ry: 0.2 })
  const metal = plastic('#6d8796', { roughness: 0.3 })
  result.add(
    mesh(
      lathe(
        [
          [0, 0],
          [0.16, 0],
          [0.17, 0.02],
          [0.17, 0.12],
          [0.08, 0.26],
          [0.04, 0.3],
          [0, 0.3],
        ],
        32,
      ),
      metal,
    ),
  )
  result.add(mesh(sweep([new THREE.Vector3(0, 0.28, 0), new THREE.Vector3(-0.15, 0.36, 0), new THREE.Vector3(-0.45, 0.42, 0)], 0.018, 24, 8), metal))
  result.add(mesh(sweep([new THREE.Vector3(0.1, 0.2, 0), new THREE.Vector3(0.22, 0.3, 0), new THREE.Vector3(0.12, 0.38, 0)], 0.02, 16, 8), metal))
  room.add(result)
}

const pump = (room: THREE.Group): void => {
  const result = group('air pump', { x: 4.67, y: FLOOR, z: 1.25 })
  const white = plastic('#f4f3ee', { roughness: 0.3 })
  const blue = plastic('#1c48b0')
  const base = new THREE.Shape()
  base.moveTo(-0.7, 0)
  base.lineTo(0.7, 0)
  base.lineTo(0.7, 0.3)
  base.quadraticCurveTo(0.7, 0.5, 0.48, 0.5)
  base.lineTo(-0.48, 0.5)
  base.quadraticCurveTo(-0.7, 0.5, -0.7, 0.3)
  base.closePath()
  const body = extrude(base, 0.8, 0.05)
  body.translate(0, 0.08, -0.4)
  const baseGroup = group('pump base')
  baseGroup.add(mesh(body, white, {}, 'pump body'))
  baseGroup.add(mesh(roundedBox(1.42, 0.09, 0.82, 0.02), blue, { y: 0.045 }))
  baseGroup.add(mesh(roundedBox(0.05, 0.36, 0.5, 0.01), plastic('#9a1018'), { x: -0.69, y: 0.3 }))
  const studTops: THREE.BufferGeometry[] = []
  for (const x of [-0.32, 0, 0.32]) {
    for (const z of [-0.16, 0.16]) {
      studTops.push(transform(cylinder(0.095, 0.06, 0.015, 24), { x, y: 0.58, z }))
    }
  }
  baseGroup.add(mesh(merge(studTops), white))
  result.add(tagControl(baseGroup, 'ShelfUp_Ctl', undefined, {}))
  const hose = group('hose', { x: -0.12, y: 0.56, z: 0 })
  const black = rubber('#121214')
  const blackPath = [new THREE.Vector3(0.0, 0, 0), new THREE.Vector3(-0.03, 0.22, 0), new THREE.Vector3(0.03, 0.42, 0), new THREE.Vector3(0.0, 0.62, 0)]
  hose.add(mesh(sweep(blackPath, 0.05, 32, 12), black))
  hose.add(mesh(sweep([new THREE.Vector3(-0.14, 0, 0.02), new THREE.Vector3(-0.15, 0.2, 0.02), new THREE.Vector3(-0.1, 0.4, 0.02), new THREE.Vector3(-0.06, 0.6, 0.02)], 0.032, 32, 10), black))
  const nozzle = group('nozzle', { x: -0.02, y: 0.6, rz: 0.24 })
  const red = plastic('#c8141c', { roughness: 0.3 })
  nozzle.add(mesh(roundedBox(0.2, 0.36, 0.24, 0.05), red, { y: 0.2 }))
  nozzle.add(mesh(roundedBox(0.3, 0.24, 0.3, 0.06), red, { y: 0.48, x: 0.02 }))
  nozzle.add(mesh(roundedBox(0.26, 0.08, 0.28, 0.03), red, { y: 0.04 }))
  const guard = sweep([new THREE.Vector3(-0.1, 0.05, 0), new THREE.Vector3(-0.2, 0.2, 0), new THREE.Vector3(-0.17, 0.4, 0)], 0.022, 16, 8)
  nozzle.add(mesh(guard, plastic('#8fa8c4', { roughness: 0.2 })))
  nozzle.add(mesh(sweep([new THREE.Vector3(-0.03, 0.58, 0), new THREE.Vector3(-0.05, 0.78, 0), new THREE.Vector3(-0.12, 0.96, 0), new THREE.Vector3(-0.25, 1.05, 0)], 0.036, 32, 12), plastic('#7d9bc4', { roughness: 0.2 })))
  hose.add(nozzle)
  result.add(tagControl(hose, 'ShelfUp_Ctl', undefined, { rotation: [0, 0, -0.6] }))
  room.add(result)
}

const jack = (room: THREE.Group): void => {
  const result = group('floor jack', { x: 4.45, y: FLOOR, z: -1.05, ry: -0.35 })
  const red = plastic('#c4141c', { roughness: 0.34 })
  result.add(mesh(roundedBox(0.36, 0.2, 1.1, 0.03), red, { y: 0.1, z: -0.45 }))
  result.add(mesh(roundedBox(0.42, 0.34, 0.36, 0.04), red, { y: 0.17, z: 0.1 }))
  result.add(mesh(roundedBox(0.3, 0.1, 0.3, 0.02), red, { y: 0.39, z: 0.1 }))
  const handle = transform(cylinder(0.045, 0.75, 0.01, 16), { rx: Math.PI / 2 - 0.3 })
  result.add(mesh(handle, red, { x: 0.0, y: 0.22, z: 0.2, ry: -0.9 }))
  for (const x of [-0.2, 0.2]) {
    result.add(mesh(transform(cylinder(0.08, 0.06, 0.01, 20), { rz: Math.PI / 2 }), red, { x: x * 1.05, y: 0.08, z: -0.85 }))
  }
  room.add(result)
}

const lever = (room: THREE.Group): void => {
  const result = group('platform lever', { x: -1.07, y: FLOOR, z: -0.62 })
  const white = plastic('#f1f0eb', { roughness: 0.32 })
  const yellow = plastic('#f0b800')
  const base = group('lever base')
  base.add(mesh(roundedBox(0.66, 0.1, 0.5, 0.03), plastic('#1c48b0'), { y: 0.05 }))
  base.add(mesh(roundedBox(0.6, 0.18, 0.46, 0.04), white, { y: 0.19 }))
  base.add(mesh(roundedBox(0.36, 0.28, 0.32, 0.04), white, { y: 0.42 }))
  base.add(mesh(transform(cylinder(0.12, 0.5, 0.02, 32), { rz: Math.PI / 2 }), white, { x: 0.25, y: 0.42 }))
  result.add(tagControl(base, 'Platform_Ctl', undefined, {}))
  const arm = group('arm', { y: 0.42, z: -0.2, rz: 0.24 })
  arm.add(mesh(roundedBox(0.1, 0.92, 0.1, 0.03), yellow, { y: 0.4 }))
  arm.add(mesh(roundedBox(0.15, 0.16, 0.15, 0.03), plastic('#1a1a1c'), { y: 0.06 }))
  arm.add(mesh(roundedBox(0.12, 0.06, 0.12, 0.02), plastic('#c8141c'), { y: 0.08, z: -0.05 }))
  arm.add(mesh(transform(tube(0.07, 0.03, 0.1, 0.01, 24), { rx: Math.PI / 2 }), yellow, { y: 0.86, z: 0.05 }))
  result.add(tagControl(arm, 'Platform_Ctl', undefined, { rotation: [0, 0, -0.5] }))
  room.add(result)
}

const toolShelf = (room: THREE.Group): void => {
  const result = group('jar shelf', { x: -2.45, y: FLOOR, z: 3.98 })
  const frame = plastic('#dcd7c8', { roughness: 0.4 })
  const height = 3.62
  const width = 1.72
  const lattice: THREE.BufferGeometry[] = []
  for (const x of [width / 2, -width / 2]) {
    lattice.push(transform(roundedBox(0.1, height, 0.1, 0.02), { x, y: height / 2, z: -0.2 }))
    lattice.push(transform(roundedBox(0.1, height, 0.1, 0.02), { x, y: height / 2, z: 0.2 }))
    for (let n = 0; n < 14; ++n) {
      const y = 1.2 + n * 0.17
      lattice.push(transform(box(0.03, 0.03, 0.42), { x, y, z: 0, rx: n % 2 === 0 ? 0.55 : -0.55 }))
    }
  }
  result.add(mesh(merge(lattice), frame))
  result.add(mesh(box(width, height - 1.0, 0.04), plastic('#c2bcab', { roughness: 0.6 }), { y: 1.0 + (height - 1.0) / 2, z: 0.24 }))
  for (const y of [1.95, 2.72, 3.4]) {
    result.add(mesh(roundedBox(width + 0.1, 0.08, 0.5, 0.02), frame, { y: y - 0.04 }))
  }
  const studTops: THREE.BufferGeometry[] = []
  for (let n = 0; n < 5; ++n) {
    studTops.push(transform(cylinder(0.09, 0.06, 0.015, 24), { x: -0.64 + n * 0.32, y: height, z: 0 }))
  }
  result.add(mesh(roundedBox(width + 0.1, 0.16, 0.5, 0.02), frame, { y: height - 0.08 }))
  result.add(mesh(merge(studTops), frame))
  const jarRows: [number, string[]][] = [
    [2.72, ['Yellow_Ctl', 'Red_Ctl', 'Blue_Ctl']],
    [1.95, ['Green_Ctl', 'Gray_Ctl', 'Black_Ctl']],
  ]
  const lid = lidGeometry(0.15, 0.1)
  const jar = potGeometry(0.15, 0.4)
  const lidMaterial = plastic('#f0efeb', { roughness: 0.3 })
  const neutral = new THREE.MeshPhysicalMaterial({ color: '#b9bcc0', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 })
  const dark = new THREE.MeshPhysicalMaterial({ color: '#36373a', roughness: 0.12, clearcoat: 1 })
  for (const [y, controls] of jarRows) {
    for (const [n, control] of controls.entries()) {
      const holder = group(`jar ${control}`, { x: 0.43 - n * 0.49, y, z: -0.05 })
      holder.add(tagImage(mesh(jar, control === 'Black_Ctl' && y < 2 ? dark : neutral), COLOR_BOOK, false))
      holder.add(tagImage(mesh(jar, plastic(BRICK_COLORS[control] ?? '#ffffff', { roughness: 0.2, clearcoat: 0.8 })), COLOR_BOOK))
      holder.add(mesh(lid, lidMaterial, { y: 0.4 }))
      tagControl(holder, control, undefined, { offset: [0, 0.05, -0.04] })
      result.add(holder)
    }
  }
  const hose = sweep([new THREE.Vector3(0.6, height + 0.6, -0.1), new THREE.Vector3(0.88, height - 0.2, -0.3), new THREE.Vector3(1.0, 2.9, -0.35), new THREE.Vector3(0.98, 2.35, -0.4)], 0.03, 48, 10)
  result.add(mesh(hose, plastic('#17702e')))
  const gun = group('hose gun', { x: 0.98, y: 2.3, z: -0.4, rz: 0.5 })
  gun.add(mesh(cylinder(0.1, 0.28, 0.02, 24), plastic('#2f4f7c'), { y: -0.2 }))
  gun.add(mesh(cylinder(0.05, 0.32, 0.01, 16), plastic('#3f6c8f'), { y: -0.5 }))
  result.add(gun)
  result.add(
    mesh(
      lathe(
        [
          [0, 0],
          [0.15, 0],
          [0.17, 0.3],
          [0.15, 0.32],
          [0, 0.32],
        ],
        32,
      ),
      plastic('#ece2c4'),
      { x: 1.03, y: 1.66, z: -0.35 },
    ),
  )
  room.add(result)
}

const cart = (room: THREE.Group): THREE.Group => {
  const result = group('tool cart', { x: -1.78, y: FLOOR, z: 2.45 })
  const red = plastic('#c4121a', { roughness: 0.32 })
  const cream = plastic('#e8dcc0', { roughness: 0.4 })
  result.add(mesh(roundedBox(1.0, 1.18, 0.9, 0.03), red, { y: 0.3 + 0.59 }))
  for (const y of [0.97, 0.6]) {
    result.add(mesh(roundedBox(0.74, 0.33, 0.05, 0.015), cream, { y, z: -0.46 }))
    result.add(mesh(roundedBox(0.2, 0.05, 0.05, 0.015), plastic('#5f7389'), { y: y + 0.02, z: -0.5 }))
  }
  const studTops: THREE.BufferGeometry[] = []
  for (let n = 0; n < 3; ++n) {
    for (let m = 0; m < 3; ++m) {
      studTops.push(transform(cylinder(0.09, 0.06, 0.015, 24), { x: -0.32 + n * 0.32, y: 1.48, z: -0.3 + m * 0.3 }))
    }
  }
  result.add(mesh(merge(studTops), red))
  for (const x of [-0.34, 0.34]) {
    for (const z of [-0.28, 0.28]) {
      result.add(mesh(roundedBox(0.14, 0.14, 0.14, 0.03), plastic('#d9d8d2'), { x, y: 0.27, z }))
      result.add(mesh(transform(cylinder(0.15, 0.12, 0.03, 32), { rz: Math.PI / 2 }), rubber('#0e0e10'), { x: x + 0.06, y: 0.15, z }))
    }
  }
  room.add(result)
  return result
}

const decalBook = (cartGroup: THREE.Group): void => {
  const closed = group('closed decal book', { x: -0.1, y: 1.5, z: 0.0, ry: 0.15, rx: -0.2 })
  closed.add(mesh(roundedBox(0.72, 0.14, 0.72, 0.02), plastic('#f4f3ee'), { y: 0.08 }))
  closed.add(mesh(brickGeometry(2, 2, 0.6, { scale: 1.16 }), plastic('#1b57d6', { roughness: 0.3 }), { y: 0.14 }))
  cartGroup.add(visibleWithControl(closed, '!Decals_Ctl'))

  const open = group('open decal book', { x: 0.04, y: 1.86, z: -0.02, rx: 0.87 })
  const cover = plastic('#1b4fc8', { roughness: 0.35 })
  const page = plastic('#f6f5f0', { roughness: 0.55 })
  open.add(mesh(roundedBox(1.78, 0.92, 0.04, 0.015), cover, { z: 0.04 }))
  open.add(mesh(roundedBox(0.84, 0.82, 0.03, 0.01), page, { x: 0.43, z: 0.005, ry: 0.06 }))
  open.add(mesh(roundedBox(0.84, 0.82, 0.03, 0.01), page, { x: -0.43, z: 0.005, ry: -0.06 }))
  const states = [1, 2, 3, 4]
  const textures = [96, 99, 102, 105].map(id => `/org/dunecar/${id}.png`).map(url => tileTexture(url, { background: '#f6f5f0', pad: 0.08 }))
  const tiles = decalTiles({ control: 'Decals_Ctl', states, textures, tileWidth: 0.34, tileHeight: 0.34, columns: 2, gap: 0.08 })
  for (const tile of tiles.children) {
    tile.position.x += tile.position.x > 0 ? 0.2 : -0.2
  }
  tiles.position.z = -0.02
  open.add(tiles)
  cartGroup.add(visibleWithControl(open, 'Decals_Ctl'))
}

export const buildDuneCarBay = async (): Promise<THREE.Group> => {
  const room = group('dune car bay')
  room.userData.hide = ['dunebld_dbflor', 'dunebld_dbcover']
  await inSteps(room, [
    () => shell(room),
    () => runway(room),
    () => drum(room),
    () => monitor(room),
    () => toolRack(room),
    () => barrels(room),
    () => oilCan(room),
    () => pump(room),
    () => jack(room),
    () => lever(room),
    () => toolShelf(room),
    () => decalBook(cart(room)),
    () => {
      room.add(place(infoSign(0.42), { x: 6.4, y: -0.74, z: WALL - 0.06 }))
      const exit = warningTriangle(0.86, (context, cx, cy, scale) => {
        const r = 0.17 * scale
        context.save()
        context.translate(cx, cy + r * 0.25)
        context.fillStyle = '#c8141c'
        context.beginPath()
        context.arc(0, 0, r, 0, Math.PI * 2)
        context.fill()
        context.fillStyle = '#0f7a34'
        context.beginPath()
        context.arc(0, 0, r, Math.PI * 0.5, Math.PI * 1.5)
        context.fill()
        context.fillStyle = '#f7f6f1'
        context.beginPath()
        context.moveTo(-r, 0)
        context.bezierCurveTo(-r * 0.4, -r * 0.9, r * 0.2, r * 0.6, r, -r * 0.1)
        context.lineTo(r, r * 0.15)
        context.bezierCurveTo(r * 0.2, r * 0.9, -r * 0.4, -r * 0.5, -r, r * 0.25)
        context.closePath()
        context.fill()
        context.restore()
      })
      room.add(tagControl(place(exit, { x: 4.45, y: -0.4, z: WALL - 0.05 }), 'Exit_Ctl', undefined, { offset: [0, 0, 0.03] }))
    },
    () => {
      room.add(mesh(roundedBox(0.3, 0.2, 0.3, 0.03), plastic('#1c48b0'), { x: -1.13, y: FLOOR + 0.1, z: -1.0, ry: 0.4 }, 'blue brick'))
      room.add(place(tireStack(5), { x: 9.4, y: FLOOR, z: 3.7 }))
      room.add(place(tireStack(3), { x: 10.4, y: FLOOR, z: 3.4 }))
      for (const [x, z] of [
        [-5.2, 3.85],
        [-5.76, 3.85],
        [-5.48, 3.35],
      ]) {
        const drum = group('oil drum', { x, y: FLOOR, z })
        drum.add(mesh(cylinder(0.27, 0.95, 0.02, 40), plastic('#b5121b', { roughness: 0.35 })))
        drum.add(mesh(cylinder(0.29, 0.06, 0.015, 40), plastic('#f0b800'), { y: 0.3 }))
        drum.add(mesh(cylinder(0.29, 0.06, 0.015, 40), plastic('#f0b800'), { y: 0.65 }))
        room.add(drum)
      }
    },
  ])

  room.add(new THREE.HemisphereLight('#d6dcf0', '#4a4440', 0.3))
  room.add(spot('#fff0d6', 1500, { x: 14, y: 6, z: -3 }, { x: 1.5, y: -1, z: 4.2 }, { angle: 50, penumbra: 0.85, shadow: true, mapSize: 2048, radius: 4 }))
  room.add(spot('#dfe6ff', 30, { x: -6, y: 3, z: -9 }, { x: 0, y: -1.5, z: 3 }, { angle: 40, penumbra: 1 }))
  room.add(spot('#ff9c8a', 12, { x: 1.0, y: -0.2, z: 3.6 }, { x: 1.0, y: -1.8, z: 8.5 }, { angle: 55, penumbra: 1 }))
  tuneEnvironment(room, 0.15)
  alignBayFloor(room, [1.1054, -0.1774, -9.3294], FLOOR, -2.66)
  return room
}

const place = <T extends THREE.Object3D>(object: T, at: { x: number; y: number; z: number }): T => {
  object.position.set(at.x, at.y, at.z)
  return object
}
