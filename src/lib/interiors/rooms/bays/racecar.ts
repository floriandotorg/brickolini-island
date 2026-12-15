import * as THREE from 'three'
import { brickGeometry, group, mesh, STUD, slopeGeometry } from '../../kit/bricks.ts'
import { canvasTexture } from '../../kit/decals.ts'
import { box, cylinder, extrude, merge, roundedBox, sweep, transform } from '../../kit/geometry.ts'
import { paint, plastic, printed, rubber } from '../../kit/materials.ts'
import { spot } from '../../kit/room.ts'
import { inSteps } from '../../kit/steps.ts'
import { tagControl, tagImage } from '../../tags.ts'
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

const booth = (room: THREE.Group): void => {
  const front = 4.5
  const depth = WALL - front
  const left = 4.95
  const right = 3.0
  const bottom = 2.63
  const top = 4.22
  const width = left - right
  const center = (left + right) / 2
  const result = group('monitor', { x: center, z: front + depth / 2 })
  result.add(mesh(roundedBox(width, top - bottom, depth, 0.04), plastic('#8f9192', { roughness: 0.45 }), { y: (top + bottom) / 2 }))
  result.add(mesh(roundedBox(left - 4.5, top - bottom - 0.04, 0.04, 0.012), plastic('#e9e8e2', { roughness: 0.4 }), { x: (left + 4.5) / 2 - center, y: (top + bottom) / 2, z: -depth / 2 - 0.01 }))
  result.add(mesh(roundedBox(width + 0.02, 0.1, depth + 0.02, 0.02), plastic('#a8121a', { roughness: 0.35 }), { y: top - 0.05 }))
  result.add(mesh(roundedBox(width + 0.02, 0.07, depth + 0.02, 0.02), plastic('#0f5a24', { roughness: 0.35 }), { y: bottom + 0.035 }))
  result.add(group('vehicle preview', { x: 3.91 - center, y: 3.575, z: -depth / 2 - 0.45, s: 0.86 }))
  result.add(mesh(roundedBox(4.49 - 3.33, 4.06 - 3.09, 0.05, 0.05), new THREE.MeshPhysicalMaterial({ color: '#2a2b2d', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }), { x: (4.49 + 3.33) / 2 - center, y: (4.06 + 3.09) / 2, z: -depth / 2 - 0.005 }, 'screen'))
  result.add(mesh(roundedBox(0.16, 4.06 - 3.09, 0.05, 0.03), plastic('#9c9372', { roughness: 0.5 }), { x: 3.25 - center, y: (4.06 + 3.09) / 2, z: -depth / 2 - 0.004 }))
  result.add(mesh(box(1.74, 3.5, depth * 0.9), plastic('#5b5c5e', { roughness: 0.5 }), { x: 4.23 - center, y: top + 1.75 }))
  result.add(mesh(roundedBox(1.6, 0.44, depth * 0.85, 0.03), plastic('#56585a', { roughness: 0.45 }), { x: 4.18 - center, y: 2.4, z: 0.04 }))
  for (const x of [3.65, 4.15, 4.62]) {
    result.add(mesh(box(0.015, 0.4, 0.01), plastic('#3e3f41'), { x: x - center, y: 2.4, z: -depth * 0.43 }))
  }
  room.add(result)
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
  wrench.add(mesh(roundedBox(0.45, 0.12, 0.5, 0.06), blue, { x: 0.8, y: 0.06 }))
  wrench.add(mesh(roundedBox(0.35, 0.12, 0.4, 0.06), blue, { x: -0.8, y: 0.06 }))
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
  const result = group('paint box', { x: -4.28, y: 3.2, z: WALL - 0.45 })
  result.add(mesh(roundedBox(1.18, 1.5, 0.8, 0.05), plastic('#e4e4e0', { roughness: 0.35 })))
  result.add(mesh(box(1.08, 0.66, 0.04), plastic('#55575c', { roughness: 0.4 }), { y: -0.47, z: -0.4 }))
  const studTops: THREE.BufferGeometry[] = []
  for (let n = 0; n < 3; ++n) {
    studTops.push(transform(cylinder(0.09, 0.06, 0.015, 20), { x: -0.32 + n * 0.32, y: 0.75 }))
  }
  result.add(mesh(merge(studTops), plastic('#e4e4e0')))
  const pots: [string, number, number][] = [
    ['Yellow_Ctl', -3.9, 2.83],
    ['Red_Ctl', -4.19, 2.83],
    ['Blue_Ctl', -4.52, 2.83],
    ['Green_Ctl', -3.88, 2.54],
    ['Gray_Ctl', -4.21, 2.54],
    ['Black_Ctl', -4.52, 2.54],
  ]
  const potGeometry = transform(cylinder(0.13, 0.1, 0.02, 32), { rx: -Math.PI / 2 })
  const neutral: Record<string, string> = { Yellow_Ctl: '#9a9ca0', Red_Ctl: '#6e7074', Blue_Ctl: '#55575b', Green_Ctl: '#3e4044', Gray_Ctl: '#b4b6b8', Black_Ctl: '#121214' }
  for (const [control, x, y] of pots) {
    const pot = group(`pot ${control}`, { x: x + 4.28, y: y - 3.2, z: -0.42 })
    pot.add(mesh(transform(cylinder(0.15, 0.03, 0.01, 32), { rx: -Math.PI / 2 }), plastic('#d8d8d8')))
    pot.add(tagImage(mesh(potGeometry, plastic(neutral[control] ?? '#888888', { roughness: 0.2 })), COLOR_BOOK, false))
    pot.add(tagImage(mesh(potGeometry, plastic(BRICK_COLORS[control] ?? '#ffffff', { roughness: 0.18, clearcoat: 0.9 })), COLOR_BOOK))
    result.add(tagControl(pot, control, undefined, { offset: [0, 0, 0.05] }))
  }
  room.add(result)
}

const starter = (room: THREE.Group): THREE.Group => {
  const result = group('display stand', { x: -3.7, y: PLATE_TOP, z: 3.55 })
  const white = plastic('#e8e8e4', { roughness: 0.35 })
  result.add(mesh(roundedBox(1.5, 0.45, 1.7, 0.04), white, { y: 0.225 }))
  result.add(mesh(roundedBox(1.45, 0.08, 1.6, 0.02), plastic('#1838b0'), { y: 0.49 }))
  result.add(mesh(brickGeometry(2, 2, 3, { scale: 1.35 }), plastic('#c4141c', { roughness: 0.3 }), { x: 0.0, y: 0.53, z: 0.1, rx: -0.12 }))
  for (const z of [-0.25, 0.3]) {
    result.add(mesh(transform(cylinder(0.2, 0.16, 0.03, 32), { rz: Math.PI / 2 }), rubber('#151517'), { x: 0.5, y: 0.75, z }))
  }
  result.add(mesh(roundedBox(0.36, 0.45, 0.42, 0.06), white, { x: 0.62, y: 0.72, z: -0.45 }))
  const curve = sweep([new THREE.Vector3(-0.55, 0.55, 0.0), new THREE.Vector3(-0.75, 0.9, -0.1), new THREE.Vector3(-0.62, 1.1, -0.3)], 0.13, 24, 16)
  result.add(mesh(curve, plastic('#f2c200', { roughness: 0.3 })))
  room.add(result)
  return result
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
  const book = group('decal book', { x: 0.14, y: 1.5, z: -0.6, rx: 0.25 })
  book.scale.setScalar(0.86)
  book.add(mesh(roundedBox(1.95, 1.18, 0.05, 0.02), plastic('#b0101a', { roughness: 0.35 }), { z: 0.04 }))
  book.add(mesh(roundedBox(0.92, 1.08, 0.04, 0.01), plastic('#f5f5f2', { roughness: 0.5 }), { x: 0.47, ry: 0.08 }))
  book.add(mesh(roundedBox(0.92, 1.08, 0.04, 0.01), plastic('#f5f5f2', { roughness: 0.5 }), { x: -0.47, ry: -0.08 }))
  const sets: [string, number[], number][] = [
    ['Decals_Ctl', [95, 98, 101, 104], 1],
    ['Decals_Ctl1', [110, 113, 116, 119], 1],
    ['Decals_Ctl2', [125, 128, 131, 134], 2],
  ]
  for (const [control, ids, aspect] of sets) {
    const textures = ids.map(id => tileTexture(`/org/racecar/${id}.png`, { aspect, pad: 0.05, flipY: aspect > 1 }))
    const tiles = visibleWithControl(decalTiles({ control, states: [1, 2, 3, 4], textures, tileWidth: 0.72, tileHeight: 0.72 / aspect, columns: 2, gap: 0.14 }), control)
    tiles.position.z = -0.06
    book.add(tiles)
  }
  stand.add(visibleWithControl(book, 'Decals_Ctl|Decals_Ctl1|Decals_Ctl2'))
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
    room => {
      starter(room)
    },
    room => {
      const stand = room.getObjectByName('display stand')
      if (stand instanceof THREE.Group) {
        decalBook(stand)
      }
    },
    roundSign,
    wideFill,
    room => {
      const info = infoSign(0.38, { ring: '#3a3a3e' })
      info.position.set(3.94, 1.19, WALL - 0.06)
      room.add(info)
      const exit = warningTriangle(
        0.66,
        (context, cx, cy, scale) => {
          const size = 0.07 * scale
          context.save()
          context.translate(cx, cy + size * 0.6)
          for (const side of [-1, 1]) {
            context.save()
            context.rotate(side * 0.5)
            for (let n = 0; n < 3; ++n) {
              for (let m = 0; m < 3; ++m) {
                context.fillStyle = (n + m) % 2 === 0 ? '#111111' : '#f4f4f2'
                context.fillRect(side * size * 0.4 + (n - 1.5) * size * 0.55, -size * 1.4 + m * size * 0.55, size * 0.55, size * 0.55)
              }
            }
            context.fillStyle = '#333333'
            context.fillRect(side * size * 0.4 - size * 0.1, -size * 1.4, size * 0.08, size * 2.4)
            context.restore()
          }
          context.restore()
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
