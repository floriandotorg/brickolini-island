import * as THREE from 'three'
import { group, mesh, studs } from '../../kit/bricks.ts'
import { box, cylinder, extrude, lathe, merge, polygon, reusedGeometry, roundedBox, sweep, transform, tube } from '../../kit/geometry.ts'
import { chrome, emissive, paint, plastic, printed, rubber } from '../../kit/materials.ts'
import { radioPanelTexture } from './textures.ts'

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
  const red = plastic('#d71217')
  const white = plastic('#f4f4ef')
  const black = plastic('#222328')
  const silver = plastic('#b7c1c9')
  const amber = plastic('#ffb700')
  result.add(mesh(roundedBox(0.86, 0.13, 1.94, 0.024), red, { y: 0.43 }))
  result.add(mesh(roundedBox(0.78, 0.16, 1.86, 0.018), white, { y: 0.57 }))
  for (const z of [-0.69, 0.69]) {
    result.add(mesh(cylinder(0.09, 1.28, 0.01, 16), black, { x: 0.64, y: 0.39, z, rz: Math.PI / 2 }))
    for (const side of [-1, 1]) {
      const wheel = knobbyTire(0.37, 0.34, { hub: false })
      wheel.rotation.y = (side * Math.PI) / 2
      wheel.position.set(side * 0.6, 0.39, z)
      wheel.add(mesh(tube(0.148, 0.105, 0.31, 0.012, 32), white, { z: -0.155, rx: Math.PI / 2 }))
      wheel.add(mesh(cylinder(0.109, 0.21, 0.01, 24), silver, { z: -0.105, rx: Math.PI / 2 }))
      wheel.add(mesh(cylinder(0.054, 0.05, 0.01, 16), white, { z: 0.1, rx: Math.PI / 2 }))
      result.add(wheel)
    }
    const arch = new THREE.Shape()
    arch.absarc(0, 0, 0.48, 0.61, Math.PI - 0.61, false)
    arch.absarc(0, 0, 0.416, Math.PI - 0.61, 0.61, true)
    const fender = extrude(arch, 0.405, 0.012, 12).rotateY(Math.PI / 2)
    result.add(mesh(merge([fender.clone().translate(-0.79, 0, 0), fender.translate(0.385, 0, 0)]), red, { y: 0.39, z }))
    result.add(mesh(roundedBox(0.8, 0.18, 0.57, 0.03), white, { y: 0.73, z }))
    result.add(mesh(merge(studs(2, 1, 0.82, { offsetZ: z })), white))
  }
  result.add(mesh(roundedBox(0.53, 0.1, 0.6, 0.03), black, { y: 0.68, z: -0.06 }))
  result.add(mesh(roundedBox(0.53, 0.4, 0.09, 0.04), black, { y: 0.85, z: -0.32, rx: -0.18 }))
  const bar = sweep([new THREE.Vector3(0.35, 0.72, -0.45), new THREE.Vector3(0.35, 1.23, -0.48), new THREE.Vector3(0.27, 1.31, -0.48), new THREE.Vector3(-0.27, 1.31, -0.48), new THREE.Vector3(-0.35, 1.23, -0.48), new THREE.Vector3(-0.35, 0.72, -0.45)], 0.04, 36, 10)
  result.add(mesh(bar, silver))
  result.add(mesh(cylinder(0.036, 0.32, 0.01, 16), black, { y: 0.68, z: 0.39, rx: -0.48 }))
  result.add(mesh(new THREE.TorusGeometry(0.16, 0.026, 8, 24), black, { y: 0.96, z: 0.24, rx: 1.09 }))
  result.add(mesh(roundedBox(0.32, 0.045, 0.05, 0.015), black, { y: 0.96, z: 0.24 }))
  for (const side of [-1, 1]) {
    result.add(mesh(cylinder(0.091, 0.06, 0.012, 20), amber, { x: side * 0.29, y: 0.715, z: 0.96, rx: Math.PI / 2 }))
    result.add(mesh(roundedBox(0.12, 0.17, 0.74, 0.014), white, { x: side * 0.35, y: 0.716 }))
  }
  result.add(mesh(roundedBox(0.36, 0.14, 0.05, 0.01), black, { y: 0.71, z: 0.97 }))
  for (const y of [0.675, 0.74]) {
    result.add(mesh(box(0.32, 0.018, 0.015), silver, { y, z: 1 }))
  }
  result.add(mesh(roundedBox(0.9, 0.11, 0.16, 0.025), silver, { y: 0.49, z: 0.99 }))
  const flag = group('pennant', { x: 0.1, y: 0.82, z: -0.84 })
  flag.add(mesh(cylinder(0.028, 1.51, 0.005, 12), silver))
  const pennant = polygon([
    [0, 0],
    [0.52, 0],
    [0.37, 0.16],
    [0.52, 0.32],
    [0, 0.32],
  ])
  flag.add(mesh(extrude(pennant, 0.032, 0.005), amber, { y: 1.11, ry: 1.4 }))
  result.add(flag)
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
