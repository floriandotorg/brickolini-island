import * as THREE from 'three'
import { group, mesh, studs } from '../../kit/bricks.ts'
import { box, cone, cylinder, extrude, lathe, merge, polygon, reusedGeometry, roundedBox, sweep, transform, tube } from '../../kit/geometry.ts'
import { chrome, emissive, paint, plastic, printed, rubber } from '../../kit/materials.ts'
import { radioPanelTexture } from './textures.ts'

const TOOL_GRAY = '#3c3f43'

const tireCasing = (radius: number, width: number): THREE.BufferGeometry =>
  reusedGeometry(`tire-casing:${radius}:${width}`, () => {
    const inner = radius * 0.38
    const profile: [number, number][] = []
    const steps = 10
    for (let n = 0; n <= steps; ++n) {
      const angle = -Math.PI / 2 + (Math.PI * n) / steps
      profile.push([radius - width * 0.18 + Math.cos(angle) * width * 0.18, (Math.sin(angle) * width) / 2])
    }
    return transform(lathe([[inner, -width * 0.42], [inner + width * 0.08, -width * 0.48], ...profile, [inner + width * 0.08, width * 0.48], [inner, width * 0.42]], 64), { rx: Math.PI / 2 })
  })

const tireKnobs = (radius: number, width: number): THREE.BufferGeometry =>
  reusedGeometry(`tire-knobs:${radius}:${width}`, () => {
    const knobs: THREE.BufferGeometry[] = []
    const count = 22
    for (let n = 0; n < count; ++n) {
      const angle = (n / count) * Math.PI * 2
      for (const side of [-1, 1]) {
        const offset = side * width * 0.22
        const shift = side > 0 ? 0 : Math.PI / count
        knobs.push(transform(roundedBox(radius * 0.17, radius * 0.11, width * 0.4, radius * 0.03, 1), { rz: angle + shift, z: offset }).translate(Math.cos(angle + shift + Math.PI / 2) * radius * 1.0, Math.sin(angle + shift + Math.PI / 2) * radius * 1.0, 0))
      }
    }
    return merge(knobs)
  })

export const knobbyTire = (radius: number, width: number, options: { hub?: boolean } = {}): THREE.Group => {
  const result = group('tire')
  const rubberMaterial = rubber('#1b1b1d', 0.72)
  result.add(mesh(tireCasing(radius, width), rubberMaterial))
  result.add(mesh(tireKnobs(radius, width), rubberMaterial))
  if (options.hub !== false) {
    const hub = plastic('#a9adb0', { roughness: 0.35 })
    result.add(mesh(transform(cylinder(radius * 0.4, width * 0.7, 0.02, 48), { rx: Math.PI / 2, z: width * 0.35 }), hub))
    result.add(mesh(transform(cylinder(radius * 0.16, width * 0.82, 0.02, 32), { rx: Math.PI / 2, z: width * 0.41 }), plastic('#8f9396', { roughness: 0.35 })))
  }
  return result
}

export const toolRack = (): THREE.Group => {
  const result = group('tool rack')
  const yellow = plastic('#f2b90f', { roughness: 0.4 })
  const tool = plastic(TOOL_GRAY, { roughness: 0.5 })
  const clip = plastic('#2b2c2f', { roughness: 0.5 })
  const rack = (y: number, length: number, clips: number[]): void => {
    result.add(mesh(roundedBox(length, 0.13, 0.08, 0.02), yellow, { y, z: 0.04 }))
    for (const x of clips) {
      result.add(mesh(roundedBox(0.09, 0.2, 0.12, 0.025), clip, { x, y, z: 0.08 }))
    }
  }
  rack(0.58, 0.95, [-0.32, -0.12, 0.08, 0.28])
  rack(-0.18, 0.98, [-0.3, -0.08, 0.14, 0.34])
  result.add(mesh(roundedBox(0.88, 0.22, 0.03, 0.01), paint('#c9c9c5', 0.6), { y: 0.56, z: 0.015 }))
  const handle = (x: number, y: number, length: number): THREE.Mesh => mesh(roundedBox(0.075, length, 0.06, 0.025), tool, { x, y, z: 0.12 })
  result.add(handle(-0.36, 0.62, 0.52))
  result.add(mesh(roundedBox(0.05, 0.18, 0.04, 0.015), tool, { x: -0.36, y: 0.95, z: 0.12 }))
  result.add(handle(-0.04, 0.62, 0.52))
  result.add(mesh(roundedBox(0.3, 0.07, 0.07, 0.02), tool, { x: -0.04, y: 0.9, z: 0.12 }))
  result.add(handle(0.22, 0.62, 0.48))
  result.add(mesh(transform(tube(0.13, 0.085, 0.05, 0.01, 40), { rx: Math.PI / 2, z: 0.15 }), tool, { x: 0.22, y: 0.98 }))
  result.add(handle(0.1, -0.24, 0.42))
  result.add(mesh(new THREE.TorusGeometry(0.12, 0.025, 12, 32, Math.PI), tool, { x: 0.1, y: 0.06, z: 0.12 }))
  const drill = group('drill', { x: -0.4, y: -0.02, z: 0.13, rz: -0.22 })
  drill.add(mesh(roundedBox(0.42, 0.17, 0.12, 0.05), tool))
  drill.add(mesh(roundedBox(0.12, 0.3, 0.1, 0.04), tool, { x: 0.12, y: -0.18, rz: 0.15 }))
  drill.add(mesh(transform(cylinder(0.018, 0.34, 0.004, 12), { rz: Math.PI / 2 }), chrome('#8d9195', 0.25), { x: -0.2 }))
  drill.add(mesh(transform(cone(0.05, 0.03, 0.08, 0.005, 20), { rz: Math.PI / 2 }), tool, { x: -0.21 }))
  result.add(drill)
  const nozzle = group('nozzle', { x: 0.58, y: -0.16, z: 0.13 })
  nozzle.add(mesh(roundedBox(0.16, 0.3, 0.11, 0.04), tool, { x: 0, y: -0.06, rz: -0.12 }))
  nozzle.add(mesh(roundedBox(0.34, 0.07, 0.07, 0.025), tool, { x: 0.1, y: 0.1, rz: 0.06 }))
  nozzle.add(mesh(sweep([new THREE.Vector3(0.24, 0.12, 0), new THREE.Vector3(0.4, 0.14, 0), new THREE.Vector3(0.55, 0.1, -0.02), new THREE.Vector3(0.66, 0.08, -0.04)], 0.012, 24, 8), tool))
  result.add(nozzle)
  return result
}

export const deskChair = (): THREE.Group => {
  const result = group('chair')
  const blue = plastic('#0b3fb6', { roughness: 0.3 })
  const black = plastic('#151618', { roughness: 0.4 })
  result.add(mesh(cylinder(0.15, 0.46, 0.02, 40), black))
  result.add(mesh(roundedBox(0.62, 0.13, 0.62, 0.025), blue, { y: 0.52 }))
  result.add(mesh(merge(studs(2, 2, 0.585, { scale: 0.95 })), blue, { x: -0.04 }))
  result.add(mesh(roundedBox(0.11, 0.52, 0.62, 0.025), blue, { x: 0.255, y: 0.84 }))
  return result
}

const woodTexture = (): THREE.Texture => {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas')
  if (canvas == null) {
    const texture = new THREE.DataTexture(new Uint8Array([150, 80, 45, 255]), 1, 1)
    texture.needsUpdate = true
    return texture
  }
  canvas.width = 512
  canvas.height = 512
  const context = canvas.getContext('2d')
  if (context != null) {
    context.fillStyle = '#9a5530'
    context.fillRect(0, 0, 512, 512)
    for (let n = 0; n < 400; ++n) {
      context.strokeStyle = `rgba(${n % 2 === 0 ? '60,25,10' : '190,120,70'},${0.05 + ((n * 37) % 10) / 100})`
      context.lineWidth = 1 + (n % 3)
      const y = (n * 97) % 512
      context.beginPath()
      context.moveTo(0, y)
      context.bezierCurveTo(170, y + ((n % 7) - 3) * 2, 340, y - ((n % 5) - 2) * 3, 512, y)
      context.stroke()
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

export const crate = (width: number, height: number, depth: number): THREE.Group => {
  const result = group('crate')
  const wood = new THREE.MeshStandardMaterial({ map: woodTexture(), color: '#ffd2b0', roughness: 0.7 })
  const band = paint('#7a3d1c', 0.65)
  const metal = plastic('#c7b8a6', { roughness: 0.35 })
  const lid = 0.14
  result.add(mesh(roundedBox(width, height - lid, depth, 0.025), wood, { y: (height - lid) / 2 }))
  result.add(mesh(roundedBox(width + 0.03, lid, depth + 0.03, 0.025), band, { y: height - lid / 2 }))
  for (const x of [-width * 0.3, 0, width * 0.3]) {
    result.add(mesh(box(0.012, height - lid - 0.04, 0.01), paint('#5e2b12', 0.7), { x, y: (height - lid) / 2, z: -depth / 2 - 0.004 }))
  }
  result.add(mesh(transform(cylinder(0.035, 0.015, 0.004, 20), { rx: -Math.PI / 2 }), paint('#2c1407', 0.6), { y: height - lid / 2, z: -depth / 2 - 0.016 }))
  for (const side of [-1, 1]) {
    result.add(mesh(transform(cylinder(0.025, 0.16, 0.006, 12), { rz: Math.PI / 2 }), metal, { x: side * (width / 2 + 0.09), y: height - lid / 2, z: -0.05 }))
    result.add(mesh(roundedBox(0.05, 0.08, 0.08, 0.015), metal, { x: side * (width / 2 + 0.02), y: height - lid / 2, z: -0.05 }))
  }
  return result
}

export const floorJack = (): THREE.Group => {
  const result = group('floor jack')
  const red = plastic('#c70f0f', { roughness: 0.3 })
  const black = rubber('#141416', 0.6)
  result.add(mesh(roundedBox(0.09, 0.06, 1.15, 0.02), red, { x: 0.18, y: 0.32, z: 0.5 }))
  result.add(mesh(roundedBox(0.09, 0.06, 1.15, 0.02), red, { x: -0.18, y: 0.32, z: 0.5 }))
  result.add(mesh(roundedBox(0.45, 0.06, 0.09, 0.02), red, { y: 0.32, z: 1.05 }))
  result.add(mesh(roundedBox(0.08, 0.32, 0.08, 0.02), red, { x: 0.18, y: 0.16, z: 1.05 }))
  result.add(mesh(roundedBox(0.08, 0.32, 0.08, 0.02), red, { x: -0.18, y: 0.16, z: 1.05 }))
  result.add(mesh(roundedBox(0.5, 0.12, 0.2, 0.03), red, { y: 0.32, z: -0.05 }))
  result.add(mesh(roundedBox(0.08, 0.7, 0.08, 0.02), red, { y: 0.66, z: -0.08, rx: -0.12 }))
  for (const x of [-0.27, 0.27]) {
    result.add(mesh(transform(cylinder(0.15, 0.08, 0.02, 32), { rz: Math.PI / 2, x: x - 0.04 }), black, { y: 0.15, z: -0.05 }))
    result.add(mesh(transform(cylinder(0.05, 0.1, 0.01, 16), { rz: Math.PI / 2, x: x - 0.05 }), plastic('#9da1a4'), { y: 0.15, z: -0.05 }))
  }
  return result
}

export const mug = (): THREE.Group => {
  const result = group('mug')
  const white = plastic('#f1ead6', { roughness: 0.22, clearcoat: 0.6 })
  result.add(
    mesh(
      lathe(
        [
          [0, 0],
          [0.145, 0],
          [0.155, 0.01],
          [0.155, 0.4],
          [0.135, 0.41],
          [0.13, 0.05],
          [0, 0.05],
        ],
        48,
      ),
      white,
    ),
  )
  result.add(mesh(new THREE.CircleGeometry(0.132, 32).rotateX(-Math.PI / 2).translate(0, 0.33, 0), paint('#5a3418', 0.3)))
  result.add(mesh(new THREE.TorusGeometry(0.1, 0.028, 12, 28, Math.PI), white, { x: -0.15, y: 0.21, rz: Math.PI / 2 }))
  return result
}

export interface RadioParts {
  body: THREE.Group
  ringOff: THREE.Object3D
  ringOn: THREE.Object3D
}

export const radio = (width: number, height: number, depth: number): RadioParts => {
  const body = group('radio')
  const red = plastic('#c00b0b', { roughness: 0.3 })
  body.add(mesh(roundedBox(width, height, depth, 0.06, 4), red, { y: height / 2, z: depth / 2 }))
  const face = -0.003
  const u = (value: number): number => -width / 2 + value * width
  const v = (value: number): number => height - value * height
  body.add(mesh(new THREE.PlaneGeometry(width * 0.92, height * 0.86), printed(radioPanelTexture(), { roughness: 0.4 }), { x: 0, y: height / 2, z: face, ry: Math.PI }))
  const wire = chrome('#c9ccd0', 0.22)
  const tubeRadius = 0.014
  const path = (points: [number, number][], depthOffset = 0.02): THREE.BufferGeometry => {
    const vectors: THREE.Vector3[] = []
    for (let n = 0; n < points.length; ++n) {
      const [x, y] = points[n]
      vectors.push(new THREE.Vector3(-u(x), v(y), -depthOffset))
    }
    const curve = new THREE.CurvePath<THREE.Vector3>()
    for (let n = 0; n < vectors.length - 1; ++n) {
      curve.add(new THREE.LineCurve3(vectors[n], vectors[n + 1]))
    }
    return new THREE.TubeGeometry(curve, Math.max(8, points.length * 12), tubeRadius, 8, false)
  }
  const wires: THREE.BufferGeometry[] = []
  const left = 0.125
  const right = 0.485
  const top = 0.13
  const bottom = 0.72
  wires.push(
    path([
      [left + 0.02, top],
      [right - 0.02, top],
      [right, top + 0.04],
      [right, bottom - 0.04],
      [right - 0.02, bottom],
      [left + 0.02, bottom],
      [left, bottom - 0.04],
      [left, top + 0.04],
      [left + 0.02, top],
    ]),
  )
  for (const [n, offset] of [0, 1, 2, 3].entries()) {
    const x = 0.235 + offset * 0.036
    const y = 0.2 + n * 0.08
    if (n < 3) {
      wires.push(
        path([
          [x, 1.0],
          [x, y + 0.04],
          [x + 0.02, y],
          [0.62, y],
        ]),
      )
    } else {
      wires.push(
        path([
          [x, 1.0],
          [x, 0.6],
        ]),
      )
    }
  }
  wires.push(
    path([
      [0.19, 0.02],
      [0.19, 0.5],
      [0.21, 0.54],
      [0.3, 0.54],
      [0.32, 0.58],
      [0.32, 1.0],
    ]),
  )
  for (const y of [0.18, 0.28, 0.38]) {
    wires.push(
      path([
        [0.89, y],
        [0.985, y],
      ]),
    )
  }
  body.add(mesh(merge(wires), wire))
  const gold = plastic('#d9a21a', { roughness: 0.25, clearcoat: 0.8 })
  const triangle = (pointsUp: boolean, centerX: number): THREE.Mesh => {
    const w = 0.22 * width
    const h = 0.15 * height
    const shape = pointsUp
      ? polygon([
          [-w / 2, -h / 2],
          [w / 2, -h / 2],
          [0, h / 2],
        ])
      : polygon([
          [-w / 2, h / 2],
          [w / 2, h / 2],
          [0, -h / 2],
        ])
    return mesh(extrude(shape, 0.06, 0.02, 1), plastic('#f4c20f', { roughness: 0.3 }), { x: -u(centerX), y: v(0.795), z: -0.05 })
  }
  body.add(triangle(true, 0.548))
  body.add(triangle(false, 0.82))
  const ringGeometry = (): THREE.BufferGeometry => transform(new THREE.TorusGeometry(0.14, 0.06, 20, 48), { sy: 1.25 })
  const ringOff = mesh(ringGeometry(), gold, { x: -u(0.77), y: v(0.3), z: -0.03 })
  const ringOn = mesh(ringGeometry(), plastic('#ffd23a', { roughness: 0.2, emissive: '#ffb400', emissiveIntensity: 1.6 }), { x: -u(0.77), y: v(0.3), z: -0.03 })
  body.add(mesh(transform(cylinder(0.1, 0.05, 0.01, 32), { rx: -Math.PI / 2 }), plastic('#2a1a08'), { x: -u(0.77), y: v(0.3), z: 0.0 }))
  body.add(ringOff, ringOn)
  return { body, ringOff, ringOn }
}

export const dunebuggy = (): THREE.Group => {
  const result = group('buggy')
  const red = plastic('#c5121b', { roughness: 0.3 })
  const white = plastic('#eeeeea', { roughness: 0.3 })
  const tire = (x: number, z: number): THREE.Group => {
    const wheel = knobbyTire(0.36, 0.34)
    wheel.position.set(x, 0.36, z)
    wheel.rotation.y = Math.PI / 2
    return wheel
  }
  result.add(tire(0.62, 0.62), tire(-0.62, 0.62), tire(0.62, -0.62), tire(-0.62, -0.62))
  result.add(mesh(roundedBox(1.0, 0.22, 1.7, 0.05), red, { y: 0.5 }))
  result.add(mesh(roundedBox(0.9, 0.2, 0.6, 0.05), white, { y: 0.7, z: 0.2 }))
  result.add(mesh(roundedBox(1.2, 0.1, 0.5, 0.04), red, { y: 0.72, z: -0.75 }))
  result.add(mesh(roundedBox(1.2, 0.1, 0.5, 0.04), red, { y: 0.72, z: 0.75 }))
  const bar = sweep([new THREE.Vector3(0.4, 0.6, 0.45), new THREE.Vector3(0.4, 1.25, 0.3), new THREE.Vector3(-0.4, 1.25, 0.3), new THREE.Vector3(-0.4, 0.6, 0.45)], 0.035, 40, 10)
  result.add(mesh(bar, white))
  result.add(mesh(box(0.5, 0.3, 0.4), plastic('#2b2b2e'), { y: 0.86, z: -0.2 }))
  return result
}

export const spotHousing = (): THREE.Group => {
  const result = group('spot housing')
  result.add(mesh(roundedBox(0.34, 0.06, 0.3, 0.015), plastic('#1c1c1e', { roughness: 0.4 }), { y: -0.03 }))
  result.add(
    mesh(
      lathe(
        [
          [0.06, 0],
          [0.12, 0],
          [0.13, -0.02],
          [0.2, -0.3],
          [0.205, -0.33],
          [0.19, -0.34],
          [0.12, -0.06],
          [0.06, -0.05],
        ],
        48,
      ),
      plastic('#f1c21c', { roughness: 0.28, side: THREE.DoubleSide }),
    ),
  )
  result.add(mesh(new THREE.CircleGeometry(0.185, 40).rotateX(Math.PI / 2).translate(0, -0.31, 0), emissive('#fff3c4', 6)))
  return result
}

export const toolCabinet = (): THREE.Group => {
  const result = group('tool cabinet')
  const red = plastic('#c20f12', { roughness: 0.3 })
  const steel = chrome('#c3c6ca', 0.25)
  const width = 1.3
  const height = 1.45
  const depth = 0.72
  result.add(mesh(roundedBox(width, height, depth, 0.04), red, { y: 0.16 + height / 2 }))
  for (let n = 0; n < 4; ++n) {
    const y = 0.32 + n * 0.32
    result.add(mesh(roundedBox(width - 0.12, 0.26, 0.03, 0.01), plastic('#a80c0f', { roughness: 0.35 }), { y, z: -depth / 2 - 0.01 }))
    result.add(mesh(roundedBox(width * 0.5, 0.04, 0.05, 0.015), steel, { y: y + 0.06, z: -depth / 2 - 0.04 }))
  }
  result.add(mesh(roundedBox(width + 0.04, 0.06, depth + 0.04, 0.02), plastic('#2a2b2e'), { y: 0.16 + height + 0.03 }))
  for (const x of [-width / 2 + 0.12, width / 2 - 0.12]) {
    for (const z of [-depth / 2 + 0.12, depth / 2 - 0.12]) {
      result.add(mesh(transform(cylinder(0.08, 0.06, 0.01, 20), { rz: Math.PI / 2, x: -0.03 }), rubber('#151517'), { x, y: 0.08, z }))
    }
  }
  const box = group('toolbox', { y: 0.16 + height + 0.06, x: 0.1 })
  box.add(mesh(roundedBox(0.8, 0.32, 0.42, 0.03), plastic('#f2b90f', { roughness: 0.35 }), { y: 0.16 }))
  box.add(mesh(new THREE.TorusGeometry(0.16, 0.025, 10, 24, Math.PI), plastic('#2a2b2e'), { y: 0.32 }))
  result.add(box)
  return result
}

export const canShelf = (): THREE.Group => {
  const result = group('can shelf')
  const frame = plastic('#7d8691', { roughness: 0.4 })
  const width = 2.2
  const depth = 0.55
  for (const x of [-width / 2, width / 2]) {
    for (const z of [-depth / 2, depth / 2]) {
      result.add(mesh(roundedBox(0.07, 2.6, 0.07, 0.015), frame, { x, y: 1.3, z }))
    }
  }
  const colors = ['#c5161c', '#1d7b35', '#f1b90f', '#c5161c', '#2a5bc4', '#1d7b35']
  for (const [row, y] of [0.25, 1.05, 1.85].entries()) {
    result.add(mesh(roundedBox(width + 0.1, 0.06, depth + 0.06, 0.015), frame, { y }))
    for (let n = 0; n < 5; ++n) {
      const color = colors[(n + row * 2) % colors.length]
      const can = group('can', { x: -width / 2 + 0.28 + n * 0.41, y: y + 0.03, z: ((n + row) % 2) * 0.08 - 0.04 })
      const tall = (n + row) % 3 === 0
      can.add(mesh(cylinder(0.15, tall ? 0.5 : 0.38, 0.02, 32), plastic(color, { roughness: 0.3 })))
      can.add(mesh(cylinder(0.045, 0.08, 0.01, 16), plastic('#d8d8d4'), { y: tall ? 0.5 : 0.38, x: 0.06 }))
      result.add(can)
    }
  }
  return result
}

export const extinguisher = (): THREE.Group => {
  const result = group('extinguisher')
  const red = plastic('#cf1414', { roughness: 0.25, clearcoat: 0.8 })
  result.add(
    mesh(
      lathe(
        [
          [0, 0],
          [0.17, 0],
          [0.18, 0.02],
          [0.18, 0.72],
          [0.12, 0.84],
          [0.05, 0.88],
          [0, 0.88],
        ],
        40,
      ),
      red,
    ),
  )
  result.add(mesh(roundedBox(0.12, 0.1, 0.1, 0.02), plastic('#2a2b2e'), { y: 0.93 }))
  result.add(mesh(roundedBox(0.26, 0.04, 0.05, 0.015), plastic('#2a2b2e'), { y: 0.99, x: 0.06 }))
  result.add(mesh(sweep([new THREE.Vector3(0.04, 0.9, -0.05), new THREE.Vector3(0.2, 0.8, -0.12), new THREE.Vector3(0.22, 0.4, -0.16), new THREE.Vector3(0.16, 0.2, -0.17)], 0.022, 30, 8), rubber('#18181a')))
  return result
}

export const lyingTires = (count: number, radius: number, width: number): THREE.Group => {
  const result = group('tire stack')
  for (let n = 0; n < count; ++n) {
    const tire = knobbyTire(radius, width)
    tire.rotation.x = Math.PI / 2
    tire.rotation.z = n * 0.4
    tire.position.set((n % 2) * 0.05, width / 2 + n * width * 1.02, 0)
    result.add(tire)
  }
  return result
}
