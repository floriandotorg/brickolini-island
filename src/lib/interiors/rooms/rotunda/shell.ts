import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { canvasTexture } from '../../kit/decals.ts'
import { box, cylinder, transform } from '../../kit/geometry.ts'
import { emissive, paint, plastic } from '../../kit/materials.ts'
import { HALL_FLOOR, hallToView, STANDPOINT, viewScale, viewToHall } from './layout.ts'
import { BLUE, wallStrip } from './parts.ts'
import { RING_RADIUS, type RingView, ringToView } from './ring.ts'

const AXIS = 1.6
const CEILING = 5.21
const PILLAR_OUTER = 7.3
const PILLAR_TOP = 4.85
const SIDE_WALL = 2.46
const SIDE_CEILING_SLOPE = 0.273
const SIDE_CEILING_TOP = 9.2
const BACK = 12
const FRONT = -34
const DOOR_GAP = THREE.MathUtils.radToDeg(0.36)
const ELEVATOR_GAP = THREE.MathUtils.radToDeg(0.27)

const sideCeiling = (x: number): number => Math.min(SIDE_CEILING_TOP, PILLAR_TOP + SIDE_CEILING_SLOPE * (Math.abs(x - AXIS) - (7.12 - AXIS)))

export const ceilingAt = (x: number): number => (Math.abs(x - AXIS) <= PILLAR_OUTER - AXIS ? CEILING : Math.max(CEILING, sideCeiling(x)))

const Z_ROWS = 48

const sideCeilingGeometry = (sign: number): THREE.BufferGeometry => {
  const knee = AXIS + sign * (7.12 - AXIS + (SIDE_CEILING_TOP - PILLAR_TOP) / SIDE_CEILING_SLOPE)
  const xs = [AXIS + sign * (PILLAR_OUTER - AXIS), knee, AXIS + sign * 34]
  const positions: number[] = []
  const indices: number[] = []
  for (let row = 0; row <= Z_ROWS; ++row) {
    const z = BACK + ((FRONT - BACK) * row) / Z_ROWS
    for (const x of xs) {
      positions.push(x, sideCeiling(x), z)
    }
    if (row > 0) {
      for (let column = 0; column < xs.length - 1; ++column) {
        const a = (row - 1) * xs.length + column
        const b = row * xs.length + column
        indices.push(a, b, a + 1, a + 1, b, b + 1)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const HALL_SIDE = -6
const VESTIBULE_SIDE = -12.5

const tintByZ = (geometry: THREE.BufferGeometry, hall: THREE.ColorRepresentation, vestibule: THREE.ColorRepresentation): THREE.BufferGeometry => {
  const positions = geometry.getAttribute('position')
  const colors: number[] = []
  const north = new THREE.Color(hall)
  const south = new THREE.Color(vestibule)
  const color = new THREE.Color()
  const matrix = new THREE.Vector3()
  for (let n = 0; n < positions.count; ++n) {
    matrix.fromBufferAttribute(positions, n)
    const t = THREE.MathUtils.smoothstep(matrix.z, VESTIBULE_SIDE, HALL_SIDE)
    color.lerpColors(south, north, t)
    colors.push(color.r, color.g, color.b)
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return geometry
}

const tinted = (material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
  material.color.set('#ffffff')
  material.vertexColors = true
  return material
}

const ringArc = (view: RingView, from: number, to: number, steps: number): [number, number][] => {
  const matrix = viewToHall(view).multiply(ringToView(view))
  const points: [number, number][] = []
  for (let n = 0; n <= steps; ++n) {
    const angle = THREE.MathUtils.degToRad(from + ((to - from) * n) / steps)
    const point = new THREE.Vector3(Math.sin(angle) * RING_RADIUS, 0, Math.cos(angle) * RING_RADIUS).applyMatrix4(matrix)
    points.push([point.x, point.z])
  }
  return points
}

const scoreWallX = (z: number): number => {
  const toView = hallToView('infoscor')
  const local = new THREE.Vector3(0, 0, z).applyMatrix4(toView).x
  return new THREE.Vector3(local, 0, 4.45 - 0.035 * local).applyMatrix4(viewToHall('infoscor')).x
}

const perimeter = (): [number, number][][] => [
  [
    [AXIS * 2 - PILLAR_OUTER + 0.05, SIDE_WALL + 0.1],
    [scoreWallX(SIDE_WALL + 0.1) + 0.3, SIDE_WALL + 0.1],
    [scoreWallX(0.6), 0.6],
  ],
  [[scoreWallX(-21.7), -21.7], ...ringArc('infodoor', 240, 180 + DOOR_GAP, 18)],
  [...ringArc('infodoor', 180 - DOOR_GAP, 120, 18), ...ringArc('elevbott', 150, 90 + ELEVATOR_GAP, 18)],
  [...ringArc('elevbott', 90 - ELEVATOR_GAP, 30, 18), [10.75, 0.2], [10.6, SIDE_WALL + 0.1], [PILLAR_OUTER - 0.05, SIDE_WALL + 0.1]],
]

const RING_HEIGHT = 2.28

const lintels = (): { points: [number, number][]; bottom: number }[] =>
  (['infodoor', 'elevbott'] as const).map(view => {
    const center = view === 'infodoor' ? 180 : 90
    const gap = view === 'infodoor' ? DOOR_GAP : ELEVATOR_GAP
    return { points: ringArc(view, center + gap + 1, center - gap - 1, 12), bottom: HALL_FLOOR + RING_HEIGHT * viewScale(view) - 0.3 }
  })

const inset = (points: readonly [number, number][], distance: number): [number, number][] =>
  points.map(([x, z]) => {
    const dx = STANDPOINT.x - x
    const dz = STANDPOINT.z - z
    const length = Math.hypot(dx, dz)
    return [x + (dx / length) * distance, z + (dz / length) * distance]
  })

const TILE = 1.25

const floorTiles = (): THREE.Texture =>
  canvasTexture(
    512,
    512,
    (context, size) => {
      const cell = size / 4
      for (let column = 0; column < 4; ++column) {
        for (let row = 0; row < 4; ++row) {
          const shade = 104 + ((column * 7 + row * 13 + column * row * 5) % 9) - 4
          context.fillStyle = `rgb(${shade},${shade},${shade + 3})`
          context.fillRect(column * cell, row * cell, cell, cell)
        }
      }
      context.strokeStyle = 'rgba(40,42,48,0.55)'
      context.lineWidth = size * 0.006
      for (let n = 0; n <= 4; ++n) {
        context.beginPath()
        context.moveTo(n * cell, 0)
        context.lineTo(n * cell, size)
        context.moveTo(0, n * cell)
        context.lineTo(size, n * cell)
        context.stroke()
      }
    },
    { repeat: true },
  )

const contactShade = (strength: number): THREE.MeshBasicMaterial => {
  const texture = canvasTexture(4, 64, (context, width, height) => {
    context.clearRect(0, 0, width, height)
    const fade = context.createLinearGradient(0, height, 0, 0)
    fade.addColorStop(0, `rgba(0,0,0,${strength})`)
    fade.addColorStop(0.35, `rgba(0,0,0,${strength * 0.4})`)
    fade.addColorStop(1, 'rgba(0,0,0,0)')
    context.fillStyle = fade
    context.fillRect(0, 0, width, height)
  })
  return new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, side: THREE.DoubleSide })
}

const floorShade = (points: readonly [number, number][], reach: number, material: THREE.Material): THREE.Mesh => {
  const inner = inset(points, reach)
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  for (let n = 0; n < points.length; ++n) {
    positions.push(points[n][0], HALL_FLOOR + 0.012, points[n][1], inner[n][0], HALL_FLOOR + 0.012, inner[n][1])
    uvs.push(n, 0, n, 1)
    if (n > 0) {
      const a = (n - 1) * 2
      indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const result = mesh(geometry, material, {}, 'floor shade')
  result.castShadow = false
  result.receiveShadow = false
  result.userData.pickThrough = true
  return result
}

const WALL_SHADE = 1.5
const CROWN_SHADE = 1.8

const downlights = (): THREE.Group => {
  const result = group('downlights')
  const rim = plastic('#16181d', { roughness: 0.5 })
  const glow = emissive('#fff3dc', 2.6)
  for (const sign of [1, -1]) {
    for (let z = -2.5; z > -21; z -= 4.6) {
      const x = AXIS + sign * 3.4
      result.add(mesh(cylinder(0.42, 0.05, 0.01, 28), rim, { x, y: CEILING - 0.05, z }))
      result.add(mesh(transform(new THREE.CircleGeometry(0.33, 28), { rx: Math.PI / 2 }), glow, { x, y: CEILING - 0.052, z }))
    }
  }
  result.traverse(object => {
    object.castShadow = false
  })
  return result
}

export const buildShell = (): THREE.Group => {
  const shell = group('info center shell')
  const tiles = floorTiles()
  tiles.repeat.setScalar(80 / (TILE * 4))
  shell.add(mesh(transform(new THREE.PlaneGeometry(80, 80), { rx: -Math.PI / 2 }), new THREE.MeshPhysicalMaterial({ map: tiles, color: '#c9cad0', roughness: 0.46, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.36 }), { x: -4, y: HALL_FLOOR, z: -10 }, 'floor'))
  shell.add(downlights())
  const centerWidth = (PILLAR_OUTER - AXIS) * 2
  shell.add(mesh(tintByZ(transform(new THREE.PlaneGeometry(centerWidth, BACK - FRONT, 1, Z_ROWS), { rx: Math.PI / 2, x: AXIS, y: CEILING, z: (BACK + FRONT) / 2 }), '#59606d', '#7d99c8'), tinted(paint('#ffffff', 0.9)), {}, 'ceiling'))
  const sideCeilingMaterial = tinted(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }))
  for (const sign of [1, -1]) {
    shell.add(mesh(tintByZ(sideCeilingGeometry(sign), '#3e3e3e', '#6f8fc4'), sideCeilingMaterial, {}, 'side ceiling'))
    const step = CEILING - sideCeiling(PILLAR_OUTER)
    shell.add(mesh(box(0.06, step, BACK - FRONT), paint('#2c2c2c', 0.9), { x: AXIS + sign * (PILLAR_OUTER - AXIS), y: CEILING - step / 2, z: (BACK + FRONT) / 2 }, 'ceiling step'))
  }
  const wallMaterial = tinted(new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }))
  const skirting = plastic(BLUE, { side: THREE.DoubleSide })
  const wallShade = contactShade(0.34)
  if (wallShade.map != null) {
    wallShade.map.repeat.y = 1 / WALL_SHADE
  }
  const floorShadeMaterial = contactShade(0.5)
  const crownShade = contactShade(0.3)
  if (crownShade.map != null) {
    crownShade.map.repeat.y = -1 / CROWN_SHADE
    crownShade.map.offset.y = 1
  }
  for (const points of perimeter()) {
    const wall = wallStrip(points, HALL_FLOOR, x => ceilingAt(x) + 0.05, wallMaterial)
    tintByZ(wall.geometry, '#b9b9b9', '#9ccbf2')
    shell.add(wall)
    shell.add(wallStrip(inset(points, 0.1), HALL_FLOOR, HALL_FLOOR + 0.22, skirting))
    const shade = wallStrip(inset(points, 0.03), HALL_FLOOR + 0.2, HALL_FLOOR + 0.2 + WALL_SHADE, wallShade)
    shade.receiveShadow = false
    shade.userData.pickThrough = true
    const crown = wallStrip(inset(points, 0.03), x => ceilingAt(x) - CROWN_SHADE, ceilingAt, crownShade)
    crown.receiveShadow = false
    crown.userData.pickThrough = true
    shell.add(shade, crown, floorShade(inset(points, 0.12), 1.5, floorShadeMaterial))
  }
  for (const lintel of lintels()) {
    const wall = wallStrip(lintel.points, lintel.bottom, x => ceilingAt(x) + 0.05, wallMaterial)
    tintByZ(wall.geometry, '#b9b9b9', '#9ccbf2')
    shell.add(wall)
  }
  return shell
}
