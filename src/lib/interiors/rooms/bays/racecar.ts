import * as THREE from 'three'
import { brickGeometry, group, mesh, STUD, slopeGeometry } from '../../kit/bricks.ts'
import { canvasTexture } from '../../kit/decals.ts'
import { box, cylinder, extrude, merge, planarUv, roundedBox, roundedRect, sweep, transform, tube } from '../../kit/geometry.ts'
import { paint, plastic, printed, rubber } from '../../kit/materials.ts'
import { spot } from '../../kit/room.ts'
import { inSteps } from '../../kit/steps.ts'
import { tagControl, tagImage } from '../../tags.ts'
import { wrenchJaw } from '../garage/tools.ts'
import { BRICK_COLORS, baseplate, brickWallTexture, decalTiles, facingCamera, infoSign, tileTexture, tireStack, tuneEnvironment, visibleWithControl, wallMaterial, warningTriangle } from './common.ts'

const FLOOR = 0
const PLATE_TOP = 0.1
const WALL = 5.35
const GATE_FRONT = 4.95
const GATE_BACK = 8.2
const POST_LEFT = [2.62, 3.32] as const
const POST_RIGHT = [-3.66, -2.92] as const
const SIGN_BOTTOM = 3.0
const SIGN_TOP = 3.97
const CURB_LEFT = [2.0, 2.32] as const
const CURB_RIGHT = [-2.7, -2.38] as const
const CURB_TOP = 0.34
const THRESHOLD_FRONT = 4.3
const COLOR_BOOK = 'racecar.65'

const octanLogo = (context: CanvasRenderingContext2D, cx: number, cy: number, radius: number): void => {
  context.save()
  context.translate(cx, cy)
  context.scale(1.5, 1)
  context.fillStyle = '#141414'
  context.beginPath()
  context.arc(0, 0, radius * 1.07, 0, Math.PI * 2)
  context.fill()
  context.beginPath()
  context.arc(0, 0, radius, 0, Math.PI * 2)
  context.clip()
  context.fillStyle = '#0a7a1e'
  context.fillRect(-radius, -radius, radius * 2, radius * 2)
  const wave = (offset: number): void => {
    context.moveTo(-radius * 1.1, offset)
    context.bezierCurveTo(-radius * 0.4, -radius * 0.9 + offset, radius * 0.3, radius * 0.9 + offset, radius * 1.1, offset - radius * 0.1)
  }
  context.fillStyle = '#c4000e'
  context.beginPath()
  wave(-radius * 0.05)
  context.lineTo(radius * 1.1, -radius * 1.1)
  context.lineTo(-radius * 1.1, -radius * 1.1)
  context.closePath()
  context.fill()
  context.lineCap = 'round'
  context.strokeStyle = '#141414'
  context.lineWidth = radius * 0.42
  context.beginPath()
  wave(radius * 0.02)
  context.stroke()
  context.restore()
}

const signTexture = (): THREE.Texture =>
  canvasTexture(2048, 288, (context, width, height) => {
    const gradient = context.createLinearGradient(0, 0, 0, height)
    gradient.addColorStop(0, '#26272a')
    gradient.addColorStop(1, '#121214')
    context.fillStyle = gradient
    context.fillRect(0, 0, width, height)
    context.fillStyle = 'rgba(255,255,255,0.12)'
    for (let n = 0; n < 34; ++n) {
      context.beginPath()
      context.arc(width * (0.03 + n * 0.0285), height * 0.07, height * 0.018, 0, Math.PI * 2)
      context.fill()
    }
    octanLogo(context, width * 0.15, height * 0.5, height * 0.4)
    context.save()
    context.translate(width * 0.29, height * 0.56)
    context.scale(1.32, 1)
    context.font = `bold ${height * 1.12}px "Arial Rounded MT Bold", "Helvetica Neue", Arial, sans-serif`
    context.textBaseline = 'middle'
    context.lineJoin = 'round'
    context.lineWidth = height * 0.07
    context.strokeStyle = '#141414'
    context.fillStyle = '#c4000e'
    context.strokeText('O', 0, 0)
    context.fillText('O', 0, 0)
    const oWidth = context.measureText('O').width
    context.fillStyle = '#007a1a'
    context.strokeText('ctan', oWidth, 0)
    context.fillText('ctan', oWidth, 0)
    context.restore()
    context.save()
    context.translate(width * 0.955, height * 0.55)
    context.rotate(-Math.PI / 2)
    context.font = `${height * 0.07}px Arial, sans-serif`
    context.fillStyle = '#5a5a5e'
    context.textAlign = 'center'
    context.fillText('RACING', 0, 0)
    context.restore()
  })

const shell = (room: THREE.Group): void => {
  const material = wallMaterial(brickWallTexture('#cfcbb8', '#bdb8a6', { columns: 2, rows: 6, variation: 0.02 }), 0.7)
  const piece = (x0: number, x1: number, y0: number, y1: number): THREE.Mesh => {
    const geometry = new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.3)
    const uv = geometry.getAttribute('uv')
    const position = geometry.getAttribute('position')
    for (let n = 0; n < position.count; ++n) {
      uv.setXY(n, -(position.getX(n) + (x0 + x1) / 2) / 3, (position.getY(n) + (y0 + y1) / 2) / 3)
    }
    return mesh(geometry, material, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: WALL + 0.15 }, 'wall')
  }
  room.add(piece(POST_LEFT[1], 18, -0.2, 9))
  room.add(piece(-18, POST_RIGHT[0], -0.2, 9))
  room.add(piece(POST_RIGHT[0], POST_LEFT[1], SIGN_TOP, 9))
  const yellow = plastic('#f2c200', { roughness: 0.3 })
  const blue = plastic('#1d3fb8', { roughness: 0.35 })
  for (const [x0, x1] of [
    [POST_LEFT[1], 18],
    [-18, POST_RIGHT[0]],
  ]) {
    const width = x1 - x0
    room.add(mesh(roundedBox(width, 0.2, 0.08, 0.02), yellow, { x: (x0 + x1) / 2, y: 2.0, z: WALL - 0.04 }, 'stud band'))
    const bumps: THREE.BufferGeometry[] = []
    for (let x = x0 + 0.2; x < x1 - 0.1; x += 0.32) {
      bumps.push(transform(cylinder(0.08, 0.05, 0.012, 20), { rx: -Math.PI / 2, x, y: 2.0, z: WALL - 0.08 }))
    }
    room.add(mesh(merge(bumps), yellow))
    room.add(mesh(box(width, 0.04, 0.03), blue, { x: (x0 + x1) / 2, y: 1.72, z: WALL - 0.015 }))
  }
}

const gate = (room: THREE.Group): void => {
  const sign = group('octan sign')
  const signWidth = POST_LEFT[1] - POST_RIGHT[0] + 0.05
  const signCenter = (POST_LEFT[1] + POST_RIGHT[0]) / 2
  sign.add(mesh(roundedBox(signWidth, SIGN_TOP - SIGN_BOTTOM, WALL - GATE_FRONT + 0.3, 0.04), plastic('#1c1c1f', { roughness: 0.4 }), { x: signCenter, y: (SIGN_TOP + SIGN_BOTTOM) / 2, z: (GATE_FRONT + WALL + 0.3) / 2 }))
  sign.add(mesh(new THREE.PlaneGeometry(signWidth - 0.08, SIGN_TOP - SIGN_BOTTOM - 0.06), printed(signTexture(), { roughness: 0.42, clearcoat: 0.1 }), { x: signCenter, y: (SIGN_TOP + SIGN_BOTTOM) / 2, z: GATE_FRONT - 0.002, ry: facingCamera }))
  room.add(sign)
  const frame = plastic('#a9ada3', { roughness: 0.35 })
  for (const [x0, x1] of [POST_LEFT, POST_RIGHT]) {
    const post = group('gate post', { x: (x0 + x1) / 2, z: GATE_FRONT + 0.2 })
    const width = x1 - x0
    const height = SIGN_BOTTOM - FLOOR
    const bars: THREE.BufferGeometry[] = [transform(roundedBox(0.12, height, 0.36, 0.02), { x: -width / 2 + 0.06, y: height / 2 }), transform(roundedBox(0.12, height, 0.36, 0.02), { x: width / 2 - 0.06, y: height / 2 })]
    for (const y of [0.35, 1.15, 1.95, 2.75]) {
      bars.push(transform(roundedBox(width, 0.08, 0.3, 0.02), { y }))
    }
    for (const [y0, y1] of [
      [0.35, 1.15],
      [1.15, 1.95],
      [1.95, 2.75],
    ]) {
      const length = Math.hypot(width - 0.12, y1 - y0)
      bars.push(transform(roundedBox(0.06, length, 0.2, 0.015), { y: (y0 + y1) / 2, rz: Math.atan2(width - 0.12, y1 - y0) }))
    }
    post.add(mesh(merge(bars), frame))
    post.add(mesh(box(width - 0.2, height, 0.05), plastic('#d9dccf', { roughness: 0.5 }), { y: height / 2, z: 0.16 }))
    room.add(post)
    const outward = x0 > 0 ? 1 : -1
    room.add(mesh(transform(roundedBox(0.12, 2.95, 0.14, 0.03), { rz: outward * 0.08 }), frame, { x: (outward > 0 ? x1 : x0) + outward * 0.14, y: 1.55, z: GATE_FRONT + 0.3 }, 'strut'))
  }
  const back = canvasTexture(64, 512, (context, width, height) => {
    context.fillStyle = '#2e2e33'
    context.fillRect(0, 0, width, height)
    const gradient = context.createLinearGradient(0, height * 0.52, 0, height)
    gradient.addColorStop(0, '#3c4c78')
    gradient.addColorStop(1, '#52659a')
    context.fillStyle = gradient
    context.fillRect(0, height * 0.52, width, height * 0.48)
  })
  room.add(mesh(new THREE.PlaneGeometry(POST_LEFT[0] - POST_RIGHT[1] + 2, 4.4), new THREE.MeshStandardMaterial({ map: back, roughness: 0.9 }), { x: (POST_LEFT[0] + POST_RIGHT[1]) / 2, y: 1.4, z: GATE_BACK, ry: facingCamera }, 'gate back'))
  const dark = paint('#202024', 0.9)
  for (const x of [POST_LEFT[0] + 0.6, POST_RIGHT[1] - 0.6]) {
    room.add(mesh(box(0.2, 5, GATE_BACK - GATE_FRONT), dark, { x, y: 1.5, z: (GATE_FRONT + GATE_BACK) / 2 }))
  }
  room.add(mesh(box(POST_LEFT[0] - POST_RIGHT[1] + 1.4, 0.2, GATE_BACK - GATE_FRONT), dark, { x: (POST_LEFT[0] + POST_RIGHT[1]) / 2, y: SIGN_TOP + 0.1, z: (GATE_FRONT + GATE_BACK) / 2 }))
  room.add(mesh(box(POST_LEFT[0] - POST_RIGHT[1] + 1.4, 0.2, GATE_BACK - GATE_FRONT), paint('#141418', 0.9), { x: (POST_LEFT[0] + POST_RIGHT[1]) / 2, y: -1.6, z: (GATE_FRONT + GATE_BACK) / 2 }))
}

const runway = (room: THREE.Group): void => {
  const near = -14
  room.add(mesh(box(CURB_LEFT[0] - CURB_RIGHT[1], 0.3, THRESHOLD_FRONT - near), paint('#333336', 0.78), { x: (CURB_LEFT[0] + CURB_RIGHT[1]) / 2, y: FLOOR - 0.15, z: (THRESHOLD_FRONT + near) / 2 }, 'runway'))
  const yellow = plastic('#f4c400', { roughness: 0.32 })
  const red = plastic('#a8101a', { roughness: 0.35 })
  for (const [x0, x1] of [CURB_LEFT, CURB_RIGHT]) {
    const length = THRESHOLD_FRONT - near
    room.add(mesh(roundedBox(x1 - x0, CURB_TOP - FLOOR, length, 0.025), yellow, { x: (x0 + x1) / 2, y: (CURB_TOP + FLOOR) / 2, z: (THRESHOLD_FRONT + near) / 2 }, 'curb'))
    const outer = x0 > 0 ? x1 : x0
    room.add(mesh(box(0.04, CURB_TOP - PLATE_TOP + 0.04, length), red, { x: outer + (x0 > 0 ? 0.02 : -0.02), y: (CURB_TOP + PLATE_TOP) / 2, z: (THRESHOLD_FRONT + near) / 2 }))
  }
  const width = POST_LEFT[1] - POST_RIGHT[0]
  const center = (POST_LEFT[1] + POST_RIGHT[0]) / 2
  room.add(mesh(roundedBox(width - 0.7, 0.32, GATE_FRONT + 0.3 - THRESHOLD_FRONT, 0.025), red, { x: center, y: 0.16, z: (THRESHOLD_FRONT + GATE_FRONT + 0.3) / 2 }, 'threshold'))
  room.add(mesh(roundedBox(width - 0.7, 0.06, GATE_FRONT + 0.3 - THRESHOLD_FRONT, 0.02), yellow, { x: center, y: 0.35, z: (THRESHOLD_FRONT + GATE_FRONT + 0.3) / 2 }))
  const pitch = STUD * 1.1
  room.add(baseplate({ x0: CURB_LEFT[1], x1: 18, z0: -14, z1: WALL }, PLATE_TOP, '#127a2a', { pitch, thickness: 0.1, roughness: 0.4 }))
  room.add(baseplate({ x0: -18, x1: CURB_RIGHT[0], z0: -14, z1: WALL }, PLATE_TOP, '#127a2a', { pitch, thickness: 0.1, roughness: 0.4 }))
}

const monitorGrid = (): THREE.Texture =>
  canvasTexture(720, 504, (context, width, height) => {
    context.fillStyle = '#010705'
    context.fillRect(0, 0, width, height)
    context.translate(width / 2, height / 2)
    context.strokeStyle = '#064321'
    context.lineWidth = 2
    const back = 0.64
    for (const scale of [back, 0.7, 0.78, 0.88, 1]) {
      context.strokeRect((-width * scale) / 2, (-height * scale) / 2, width * scale, height * scale)
    }
    context.beginPath()
    for (const [edge, count] of [
      [width / 2, 14],
      [height / 2, 20],
    ]) {
      for (let n = 0; n <= count; ++n) {
        const offset = (n - count / 2) * 36
        context.moveTo(-edge, offset)
        context.lineTo(-edge * back, offset * back)
        context.lineTo(edge * back, offset * back)
        context.lineTo(edge, offset)
      }
      context.rotate(Math.PI / 2)
    }
    context.stroke()
  })

const booth = (room: THREE.Group): void => {
  const result = group('monitor', { x: 3.92, y: 3.43, z: 4.36, ry: 0.5 })
  const width = 1.68
  const depth = 0.64
  result.add(mesh(roundedBox(width, 1.5, depth, 0.035), plastic('#65676b', { roughness: 0.45 }), { z: depth / 2 }))
  result.add(mesh(roundedBox(0.035, 1.48, depth - 0.035, 0.012), plastic('#e9e8e2'), { x: width / 2, z: depth / 2 }))
  result.add(mesh(roundedBox(width + 0.05, 0.085, depth + 0.02, 0.015), plastic('#a8121a'), { y: 0.76, z: depth / 2 }))
  result.add(mesh(roundedBox(width + 0.05, 0.07, depth + 0.02, 0.015), plastic('#0f5a24'), { y: -0.76, z: depth / 2 }))
  const screen = group('screen', { y: 0.125, z: -0.035 })
  screen.add(mesh(extrude(roundedRect(1.4, 1, 0.055), 0.05, 0.015), rubber('#111315')))
  const glass = new THREE.ShapeGeometry(roundedRect(1.36, 0.96, 0.04))
  screen.add(mesh(planarUv(glass, 'x', 'y', 1 / 1.36, 1 / 0.96, 0.5, 0.5), new THREE.MeshBasicMaterial({ map: monitorGrid() }), { z: -0.001, ry: facingCamera }))
  const preview = group('vehicle preview', { x: 0.1, y: -0.04, z: -0.52, s: 0.98 })
  preview.userData.assembledColor = 0x68696a
  screen.add(preview)
  result.add(screen)
  room.add(result)
  room.add(mesh(box(1.74, 3.5, 0.75), plastic('#5b5c5e', { roughness: 0.5 }), { x: 4.23, y: 5.96, z: 5.1 }))
  room.add(mesh(roundedBox(1.6, 0.44, 0.72, 0.03), plastic('#56585a', { roughness: 0.45 }), { x: 4.18, y: 2.43, z: 4.96 }))
  for (const x of [3.65, 4.15, 4.62]) {
    room.add(mesh(box(0.015, 0.4, 0.01), plastic('#3e3f41'), { x, y: 2.43, z: 4.6 }))
  }
}

const crane = (room: THREE.Group): void => {
  const result = group('crane hook', { z: 4.4 })
  const red = plastic('#b8101a', { roughness: 0.3 })
  const gray = plastic('#9a9da1', { roughness: 0.3 })
  const darkGray = plastic('#6f7276', { roughness: 0.35 })
  const joint = new THREE.Vector3(5.05, 3.28, 0)
  const armStart = new THREE.Vector3(7.6, 2.25, 0)
  const armLength = joint.distanceTo(armStart) + 0.2
  const armAngle = Math.atan2(joint.y - armStart.y, joint.x - armStart.x)
  result.add(mesh(transform(roundedBox(armLength, 0.32, 0.26, 0.08), { rz: armAngle }), red, { x: (joint.x + armStart.x) / 2, y: (joint.y + armStart.y) / 2, z: -0.05 }, 'crane arm'))
  result.add(mesh(transform(cylinder(0.17, 0.36, 0.02, 32), { rx: Math.PI / 2 }), red, { x: joint.x, y: joint.y, z: 0.13 }))
  result.add(mesh(transform(cylinder(0.08, 0.5, 0.01, 20), { rx: Math.PI / 2 }), gray, { x: joint.x, y: joint.y, z: 0.2 }))
  const plate = new THREE.Shape()
  plate.absarc(0, 0, 0.27, 0, Math.PI, false)
  plate.lineTo(-0.27, -0.72)
  plate.absarc(0, -0.72, 0.27, Math.PI, Math.PI * 2, false)
  plate.closePath()
  for (const y of [0, -0.72]) {
    const hole = new THREE.Path()
    hole.absarc(0, y, 0.12, 0, Math.PI * 2, true)
    plate.holes.push(hole)
  }
  const plateGeometry = extrude(plate, 0.2, 0.04, 32)
  for (const z of [-0.14, 0.08]) {
    result.add(mesh(plateGeometry, gray, { x: 5.08, y: 3.0, z }))
  }
  result.add(mesh(transform(cylinder(0.12, 0.42, 0.02, 24), { rx: Math.PI / 2 }), darkGray, { x: 5.08, y: 3.0, z: 0.25 }))
  result.add(mesh(transform(cylinder(0.12, 0.42, 0.02, 24), { rx: Math.PI / 2 }), darkGray, { x: 5.08, y: 2.28, z: 0.25 }))
  const hook = sweep([new THREE.Vector3(5.08, 2.05, 0), new THREE.Vector3(5.08, 1.85, 0), new THREE.Vector3(4.96, 1.68, 0), new THREE.Vector3(4.76, 1.68, 0), new THREE.Vector3(4.62, 1.82, 0), new THREE.Vector3(4.6, 1.96, 0)], 0.075, 48, 16)
  result.add(mesh(hook, gray))
  result.add(mesh(new THREE.SphereGeometry(0.075, 16, 12), gray, { x: 4.6, y: 1.96 }))
  result.add(mesh(roundedBox(0.3, 0.32, 0.36, 0.06), gray, { x: 5.08, y: 2.1 }))
  result.add(mesh(transform(cylinder(0.2, 0.34, 0.02, 32), { rx: Math.PI / 2 }), red, { x: armStart.x, y: armStart.y, z: 0.1 }))
  result.add(mesh(roundedBox(0.36, armStart.y - PLATE_TOP, 0.36, 0.05), plastic('#d8d8d4', { roughness: 0.35 }), { x: armStart.x + 0.05, y: (armStart.y + PLATE_TOP) / 2, z: 0.1 }, 'crane mast'))
  result.add(mesh(roundedBox(0.9, 0.2, 0.9, 0.04), plastic('#4c4e52'), { x: armStart.x + 0.05, y: PLATE_TOP + 0.1, z: 0.1 }))
  room.add(result)
}

const podium = (room: THREE.Group): void => {
  const result = group('podium', { x: 4.48, y: PLATE_TOP, z: 4.75 })
  const white = plastic('#ecece6', { roughness: 0.35 })
  const dark = plastic('#4c4e52', { roughness: 0.35 })
  const label = (place: string): THREE.Texture =>
    canvasTexture(256, 128, (context, width, height) => {
      context.fillStyle = '#ecece6'
      context.fillRect(0, 0, width, height)
      context.strokeStyle = '#3c6a26'
      context.lineWidth = 6
      for (const side of [-1, 1]) {
        context.beginPath()
        context.arc(width / 2, height / 2, height * 0.32, side > 0 ? -1.2 : Math.PI - 1.9, side > 0 ? 1.9 : Math.PI + 1.2)
        context.stroke()
      }
      if (place === '1') {
        context.fillStyle = '#c99a12'
        context.beginPath()
        context.moveTo(width * 0.4, height * 0.25)
        context.lineTo(width * 0.6, height * 0.25)
        context.quadraticCurveTo(width * 0.6, height * 0.58, width * 0.52, height * 0.6)
        context.lineTo(width * 0.52, height * 0.7)
        context.lineTo(width * 0.58, height * 0.76)
        context.lineTo(width * 0.42, height * 0.76)
        context.lineTo(width * 0.48, height * 0.7)
        context.lineTo(width * 0.48, height * 0.6)
        context.quadraticCurveTo(width * 0.4, height * 0.58, width * 0.4, height * 0.25)
        context.fill()
        context.lineWidth = 5
        context.strokeStyle = '#c99a12'
        for (const side of [-1, 1]) {
          context.beginPath()
          context.arc(width * (0.5 + side * 0.1), height * 0.36, height * 0.08, 0, Math.PI * 2)
          context.stroke()
        }
        context.fillStyle = '#5a4300'
        context.font = `bold ${height * 0.2}px Georgia, serif`
        context.textAlign = 'center'
        context.textBaseline = 'middle'
        context.fillText('1', width / 2, height * 0.38)
      } else {
        context.fillStyle = '#3a3a3a'
        context.font = `bold ${height * 0.5}px Georgia, serif`
        context.textAlign = 'center'
        context.textBaseline = 'middle'
        context.fillText(place, width / 2, height * 0.54)
      }
    })
  for (const [place, x, height] of [
    ['2', 0.68, 0.47],
    ['1', 0.0, 0.8],
    ['3', -0.68, 0.47],
  ] as const) {
    result.add(mesh(roundedBox(0.66, height, 0.66, 0.02), white, { x, y: height / 2 }))
    result.add(mesh(brickGeometry(2, 2, 2, { scale: 1.0 }), dark, { x, y: height }))
    result.add(mesh(new THREE.PlaneGeometry(0.56, 0.28), printed(label(place)), { x, y: height * 0.55, z: -0.332, ry: facingCamera }))
  }
  room.add(result)
}

const brickPile = (room: THREE.Group): void => {
  const blue = plastic('#1b46c8', { roughness: 0.3 })
  const red = plastic('#c4141c', { roughness: 0.3 })
  room.add(mesh(slopeGeometry(3, 3, 3, { flat: 1 }), blue, { x: 4.02, y: PLATE_TOP, z: 1.75, ry: 0.12 }, 'slope'))
  room.add(mesh(slopeGeometry(3, 3, 3, { flat: 1 }), blue, { x: 2.72, y: PLATE_TOP, z: 1.8, ry: -0.1 }, 'slope'))
  room.add(mesh(brickGeometry(2, 3, 3), red, { x: 3.36, y: PLATE_TOP, z: 1.65, ry: 0.05 }))
  room.add(mesh(brickGeometry(2, 2, 3), red, { x: 3.3, y: PLATE_TOP + 0.384, z: 1.95, ry: 0.3 }))
  const wrench = group('wrench', { x: 3.0, y: PLATE_TOP, z: -0.35, ry: -0.5 })
  wrench.add(mesh(roundedBox(1.5, 0.12, 0.22, 0.04), blue, { y: 0.06 }))
  for (const side of [-1, 1]) {
    const jaw = wrenchJaw()
      .scale(2, 2, 2)
      .rotateZ((-side * Math.PI) / 2)
      .rotateX(-Math.PI / 2)
    wrench.add(mesh(jaw, blue, { x: side * 0.98, y: 0.06 }))
  }
  room.add(wrench)
}

const flag = (room: THREE.Group): void => {
  const result = group('checkered flag', { x: 4.22, y: PLATE_TOP, z: 3.5 })
  result.add(tagControl(mesh(cylinder(0.14, 0.08, 0.02, 24), plastic('#9a9da2'), {}), 'ShelfUp_Ctl', undefined, {}))
  const pole = group('flag pole', { y: 0.05, rz: 0.04 })
  pole.add(mesh(cylinder(0.035, 1.55, 0.01, 16), plastic('#c8ccd0', { roughness: 0.25 })))
  const checks = canvasTexture(256, 192, (context, width, height) => {
    for (let n = 0; n < 6; ++n) {
      for (let m = 0; m < 5; ++m) {
        context.fillStyle = (n + m) % 2 === 0 ? '#111111' : '#f4f4f2'
        context.fillRect((n * width) / 6, (m * height) / 5, width / 6 + 1, height / 5 + 1)
      }
    }
  })
  const cloth = new THREE.PlaneGeometry(1.0, 0.75, 16, 4)
  const position = cloth.getAttribute('position')
  for (let n = 0; n < position.count; ++n) {
    position.setZ(n, Math.sin((position.getX(n) + 0.5) * 4) * 0.06)
  }
  cloth.computeVertexNormals()
  pole.add(mesh(cloth, new THREE.MeshPhysicalMaterial({ map: checks, roughness: 0.6, side: THREE.DoubleSide }), { x: 0.53, y: 1.15, ry: facingCamera }))
  result.add(tagControl(pole, 'ShelfUp_Ctl', undefined, { rotation: [0, 0, -0.35] }))
  room.add(result)
}

const paintBox = (room: THREE.Group): void => {
  const result = group('paint box', { x: -4.31, y: 2.37, z: WALL - STUD * 2 })
  result.add(mesh(brickGeometry(3, 2, 5, { studs: false }), plastic('#555b66'), { z: STUD }))
  result.add(mesh(brickGeometry(3, 2, 3), plastic('#e4e4e0'), { y: 0.9, z: STUD }))
  const bar = brickGeometry(3, 2, 2, { studs: false })
  result.add(tagImage(mesh(bar, plastic('#77787a'), { y: 0.64, z: STUD }), COLOR_BOOK, false))
  result.add(tagImage(mesh(bar, plastic('#f2c200'), { y: 0.64, z: STUD }), COLOR_BOOK))
  const pots = [
    ['Yellow_Ctl', '#66676a'],
    ['Red_Ctl', '#48494d'],
    ['Blue_Ctl', '#505155'],
    ['Green_Ctl', '#313235'],
    ['Gray_Ctl', '#999b9e'],
    ['Black_Ctl', '#121214'],
  ] as const
  const stud = merge([cylinder(0.12, 0.065, 0.009), tube(0.146, 0.105, 0.1, 0.009)]).rotateX(-Math.PI / 2)
  for (const [n, [control, neutral]] of pots.entries()) {
    const pot = group(`pot ${control}`, { x: (1 - (n % 3)) * STUD, y: (n < 3 ? 1.5 : 0.5) * STUD })
    pot.add(tagImage(mesh(stud, plastic(neutral)), COLOR_BOOK, false))
    pot.add(tagImage(mesh(stud, plastic(BRICK_COLORS[control], { roughness: 0.2, clearcoat: 0.8 })), COLOR_BOOK))
    result.add(tagControl(pot, control, undefined, { offset: [0, 0, 0.05] }))
  }
  room.add(result)
}

const starter = (room: THREE.Group): void => {
  const stand = group('display stand', { x: -3.7, y: PLATE_TOP, z: 3.55 })
  const white = plastic('#e8e8e4', { roughness: 0.35 })
  stand.add(mesh(roundedBox(1.5, 0.45, 1.7, 0.04), white, { y: 0.225 }))
  stand.add(mesh(roundedBox(1.45, 0.08, 1.6, 0.02), plastic('#1838b0'), { y: 0.49 }))
  stand.add(mesh(roundedBox(0.98, 0.39, 0.62, 0.04), white, { x: 0.18, y: 0.72, z: 0.18 }))
  const elbow = sweep([new THREE.Vector3(-0.54, 0.5, 0.12), new THREE.Vector3(-0.54, 0.79, 0.12), new THREE.Vector3(-0.49, 0.92, 0.12), new THREE.Vector3(-0.36, 0.97, 0.12), new THREE.Vector3(-0.22, 0.92, 0.12), new THREE.Vector3(-0.17, 0.78, 0.12)], 0.14, 32, 24)
  stand.add(mesh(elbow, plastic('#f2c200', { roughness: 0.3 })))
  decalBook(stand)
  room.add(stand)
}

const roundSign = (room: THREE.Group): void => {
  const result = group('round sign', { x: -2.96, y: PLATE_TOP, z: 0.1 })
  result.add(tagControl(mesh(cylinder(0.16, 0.18, 0.02, 32), plastic('#e2e2de'), {}), 'Platform_Ctl', undefined, {}))
  const post = group('post', { y: 0.16, rz: 0.08 })
  post.add(mesh(cylinder(0.035, 0.42, 0.01, 12), plastic('#b8bbbf', { roughness: 0.3 })))
  post.add(mesh(transform(cylinder(0.27, 0.06, 0.02, 48), { rx: -Math.PI / 2 }), plastic('#e8e8e8'), { y: 0.62, z: 0.03 }))
  post.add(mesh(transform(cylinder(0.22, 0.05, 0.03, 48), { rx: -Math.PI / 2 }), plastic('#1d48d4', { roughness: 0.2, clearcoat: 0.8 }), { y: 0.62, z: -0.02 }))
  result.add(tagControl(post, 'Platform_Ctl', undefined, { rotation: [0, 0, 0.45] }))
  room.add(result)
}

const decalBook = (stand: THREE.Group): void => {
  const cover = plastic('#c4141c', { roughness: 0.3 })
  const paper = plastic('#f5f5f2', { roughness: 0.5 })
  const closed = group('closed decal book', { y: 0.95, z: -0.12, rx: 0.91 })
  closed.add(mesh(roundedBox(0.74, 1.1, 0.06, 0.018), cover, { z: 0.08 }))
  closed.add(mesh(roundedBox(0.69, 1.04, 0.1, 0.015), paper))
  closed.add(mesh(brickGeometry(2, 3, 0.5, { scale: 1.15 }), cover, { z: -0.05, rx: -Math.PI / 2 }))
  for (const y of [-0.36, 0, 0.36]) {
    closed.add(mesh(cylinder(0.125, 0.14, 0.015), rubber('#303034'), { x: 0.335, y: y - 0.07 }))
  }
  const book = group('open decal book', { x: 0.36, y: 1.15, z: -0.25, rx: 0.65 })
  book.add(mesh(roundedBox(1.6, 1.29, 0.06, 0.02), cover, { z: 0.075 }))
  for (const side of [-1, 1]) {
    book.add(mesh(roundedBox(0.73, 1.18, 0.1, 0.02), paper, { x: side * 0.375, ry: side * 0.05 }))
  }
  for (const y of [-0.42, 0, 0.42]) {
    book.add(mesh(cylinder(0.032, 0.14, 0.008), rubber('#303034'), { x: 0.07, y, z: -0.045, rz: Math.PI / 2 }))
  }
  const sets: [string, number[], number][] = [
    ['Decals_Ctl', [95, 98, 101, 104], 1],
    ['Decals_Ctl1', [110, 113, 116, 119], 1],
    ['Decals_Ctl2', [125, 128, 131, 134], 2],
  ]
  for (const [control, ids, aspect] of sets) {
    const textures = ids.map(id => tileTexture(`/org/racecar/${id}.png`, { aspect, pad: 0.05, flipY: true }))
    const width = aspect === 1 ? 0.52 : 0.68
    const tiles = decalTiles({ control, states: [1, 2, 3, 4], textures, tileWidth: width, tileHeight: width / aspect, columns: 2, gap: 0.06 })
    for (const tile of tiles.children) {
      tile.position.x = Math.sign(tile.position.x) * 0.375
    }
    tiles.position.z = -0.095
    book.add(visibleWithControl(tiles, control))
  }
  const controls = sets.map(([control]) => control).join('|')
  stand.add(visibleWithControl(closed, `!${controls}`))
  stand.add(visibleWithControl(book, controls))
}

const bunting = (room: THREE.Group, x0: number, x1: number, y: number): void => {
  const points: THREE.Vector3[] = []
  const count = 24
  for (let n = 0; n <= count; ++n) {
    const t = n / count
    points.push(new THREE.Vector3(x0 + (x1 - x0) * t, y - Math.sin(t * Math.PI) * 0.35, WALL - 0.12))
  }
  room.add(mesh(sweep(points, 0.012, 64, 6), plastic('#2a2a2c')))
  const colors = ['#c4141c', '#f2c200', '#1d48d4', '#f4f4f2']
  const flag = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.13, 0, 0), new THREE.Vector3(0.13, 0, 0), new THREE.Vector3(0, -0.3, 0)])
  flag.computeVertexNormals()
  for (let n = 1; n < count; ++n) {
    const point = points[n]
    room.add(mesh(flag, plastic(colors[n % colors.length], { roughness: 0.5, side: THREE.DoubleSide }), { x: point.x, y: point.y, z: point.z - 0.01, rx: -0.15 }))
  }
}

const racingPoster = (): THREE.Texture =>
  canvasTexture(512, 384, (context, width, height) => {
    context.fillStyle = '#f2f0e8'
    context.fillRect(0, 0, width, height)
    for (let n = 0; n < 8; ++n) {
      for (let m = 0; m < 2; ++m) {
        context.fillStyle = (n + m) % 2 === 0 ? '#151515' : '#f2f0e8'
        context.fillRect((n * width) / 8, m * 24, width / 8, 24)
      }
    }
    octanLogo(context, width * 0.22, height * 0.5, height * 0.17)
    context.font = `bold ${height * 0.22}px "Arial Rounded MT Bold", Arial, sans-serif`
    context.fillStyle = '#c4000e'
    context.textBaseline = 'middle'
    context.fillText('RACE', width * 0.42, height * 0.44)
    context.fillStyle = '#007a1a'
    context.fillText('DAY', width * 0.42, height * 0.68)
    context.fillStyle = '#151515'
    context.fillRect(0, height - 30, width, 30)
  })

const wideFill = (room: THREE.Group): void => {
  bunting(room, POST_LEFT[1] + 0.2, 10.5, 4.6)
  bunting(room, POST_RIGHT[0] - 0.2, -11.5, 4.6)
  for (const [x, z, count] of [
    [8.8, 4.6, 5],
    [9.7, 4.3, 3],
    [-6.6, 4.6, 4],
    [-7.5, 4.5, 6],
  ]) {
    const stack = tireStack(count, 0.4)
    stack.position.set(x, PLATE_TOP, z)
    room.add(stack)
  }
  const poster = printed(racingPoster(), { roughness: 0.5 })
  room.add(mesh(new THREE.PlaneGeometry(1.4, 1.05), poster, { x: 9.4, y: 3.05, z: WALL - 0.01, ry: facingCamera }, 'poster'))
  room.add(mesh(new THREE.PlaneGeometry(1.4, 1.05), poster, { x: -8.6, y: 3.05, z: WALL - 0.01, ry: facingCamera }, 'poster'))
  const can = group('fuel can', { x: 6.2, y: PLATE_TOP, z: 4.5, ry: 0.3 })
  can.add(mesh(roundedBox(0.5, 0.62, 0.28, 0.06), plastic('#c4141c', { roughness: 0.3 }), { y: 0.31 }))
  can.add(mesh(roundedBox(0.3, 0.08, 0.1, 0.03), plastic('#c4141c'), { y: 0.66 }))
  can.add(mesh(cylinder(0.05, 0.12, 0.01, 16), plastic('#f2c200'), { x: 0.16, y: 0.62 }))
  room.add(can)
  const chest = group('tool chest', { x: -9.2, y: PLATE_TOP, z: 4.75 })
  chest.add(mesh(roundedBox(1.3, 1.1, 0.8, 0.04), plastic('#1d48d4', { roughness: 0.3 }), { y: 0.55 }))
  for (const y of [0.3, 0.6, 0.9]) {
    chest.add(mesh(roundedBox(1.16, 0.22, 0.03, 0.01), plastic('#e8e8e4'), { y, z: -0.41 }))
  }
  room.add(chest)
}

export const buildRaceCarBay = (): Promise<THREE.Group> =>
  inSteps(group('race car bay'), [
    room => {
      room.userData.hide = ['bldrace_rctcovr0', 'bldrace_rcbcovr0']
    },
    shell,
    gate,
    runway,
    booth,
    crane,
    podium,
    brickPile,
    flag,
    paintBox,
    starter,
    roundSign,
    wideFill,
    room => {
      const info = infoSign(0.38, { ring: '#3a3a3e' })
      info.position.set(3.94, 1.19, WALL - 0.06)
      room.add(info)
      const exit = warningTriangle(
        0.66,
        (context, cx, cy, radius) => {
          const check = 0.21
          for (const side of [-1, 1]) {
            context.save()
            context.translate(cx, cy + radius * 0.52)
            context.scale(side * radius, radius)
            context.rotate(0.5)
            context.fillStyle = '#333333'
            context.fillRect(-0.025, -1, 0.05, 1.4)
            for (let n = 0; n < 9; ++n) {
              context.fillStyle = n % 2 === 0 ? '#111111' : '#f4f4f2'
              context.fillRect(0.025 + (n % 3) * check, -1 + Math.floor(n / 3) * check, check, check)
            }
            context.restore()
          }
        },
        { background: '#f4d000', border: '#d0141c' },
      )
      exit.position.set(-4.86, 1.38, WALL - 0.05)
      room.add(tagControl(exit, 'Exit_Ctl', undefined, { offset: [0, 0, 0.03] }))
    },
    room => {
      room.add(new THREE.HemisphereLight('#eef2ff', '#5a5a50', 0.45))
      room.add(spot('#fff6e6', 640, { x: 9, y: 9, z: -5 }, { x: 0, y: 0.5, z: 4 }, { angle: 50, penumbra: 0.9, shadow: true, mapSize: 2048, radius: 5 }))
      room.add(spot('#e4ecff', 100, { x: -7, y: 6, z: -7 }, { x: -1, y: 0.5, z: 4 }, { angle: 45, penumbra: 1 }))
      room.add(spot('#ffffff', 7, { x: -0.3, y: 2.8, z: 4.4 }, { x: -0.3, y: 0.3, z: 7.8 }, { angle: 70, penumbra: 1 }))
      tuneEnvironment(room, 0.22)
    },
  ])
