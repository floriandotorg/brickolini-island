import * as THREE from 'three'
import { group, mesh } from './bricks.ts'
import { canvasTexture } from './decals.ts'
import { box, cone, cylinder, extrude, lathe, merge, planarUv, roundedBox, roundedRect, type Transform, transform, tube } from './geometry.ts'
import { type Color, emissive, paint, plastic } from './materials.ts'

export const overheadFill = (sky: THREE.ColorRepresentation, ground: THREE.ColorRepresentation, intensity: number): THREE.HemisphereLight => {
  const fill = new THREE.HemisphereLight(sky, ground, intensity)
  fill.matrixWorldAutoUpdate = false
  fill.matrixWorld.makeTranslation(0, 1, 0)
  return fill
}

export const spot = (
  color: THREE.ColorRepresentation,
  intensity: number,
  from: THREE.Vector3Like,
  to: THREE.Vector3Like,
  options: { angle?: number; penumbra?: number; distance?: number; decay?: number; shadow?: boolean; map?: THREE.Texture; mapSize?: number; bias?: number; radius?: number; far?: number } = {},
): THREE.Group => {
  const light = new THREE.SpotLight(color, intensity, options.distance ?? 0, THREE.MathUtils.degToRad(options.angle ?? 35), options.penumbra ?? 0.6, options.decay ?? 2)
  light.position.set(from.x, from.y, from.z)
  light.target.position.set(to.x, to.y, to.z)
  light.castShadow = options.shadow ?? false
  light.shadow.mapSize.setScalar(options.mapSize ?? 1024)
  light.shadow.bias = options.bias ?? -0.0002
  light.shadow.normalBias = 0.01
  light.shadow.radius = options.radius ?? 3
  light.shadow.camera.near = 0.3
  light.shadow.camera.far = options.far ?? 40
  if (options.map != null) {
    light.map = options.map
  }
  const result = new THREE.Group()
  result.name = 'spot'
  result.add(light, light.target)
  return result
}

export const point = (color: THREE.ColorRepresentation, intensity: number, at: THREE.Vector3Like, options: { distance?: number; decay?: number; shadow?: boolean; mapSize?: number; radius?: number } = {}): THREE.PointLight => {
  const light = new THREE.PointLight(color, intensity, options.distance ?? 0, options.decay ?? 2)
  light.position.set(at.x, at.y, at.z)
  light.castShadow = options.shadow ?? false
  light.shadow.mapSize.setScalar(options.mapSize ?? 512)
  light.shadow.bias = -0.0004
  light.shadow.normalBias = 0.01
  light.shadow.radius = options.radius ?? 4
  light.shadow.camera.near = 0.1
  light.shadow.camera.far = 30
  return light
}

export const compensateLightScale = (root: THREE.Object3D, scale: number): void => {
  root.traverse(object => {
    if (object instanceof THREE.SpotLight || object instanceof THREE.PointLight) {
      object.intensity *= scale ** object.decay
      object.distance *= scale
      object.shadow.camera.near *= scale
      object.shadow.camera.far *= scale
      object.shadow.normalBias *= scale
    }
  })
}

export const windowGobo = (columns: number, rows: number, frame = 0.12, options: { size?: number; softness?: number } = {}): THREE.Texture =>
  canvasTexture(options.size ?? 512, options.size ?? 512, (context, width, height) => {
    context.fillStyle = '#000000'
    context.fillRect(0, 0, width, height)
    const margin = width * 0.18
    const inner = width - margin * 2
    const bar = inner * frame
    context.filter = `blur(${(options.softness ?? 0.012) * width}px)`
    context.fillStyle = '#ffffff'
    const cellWidth = (inner - bar * (columns + 1)) / columns
    const cellHeight = (inner - bar * (rows + 1)) / rows
    for (let c = 0; c < columns; ++c) {
      for (let r = 0; r < rows; ++r) {
        context.fillRect(margin + bar + c * (cellWidth + bar), margin + bar + r * (cellHeight + bar), cellWidth, cellHeight)
      }
    }
  })

export const coneLamp = (shade: Color, options: { top?: number; bottom?: number; height?: number; cord?: number; bulb?: Color; glow?: number } = {}): THREE.Group => {
  const top = options.top ?? 0.08
  const bottom = options.bottom ?? 0.22
  const height = options.height ?? 0.42
  const shell = lathe(
    [
      [top * 0.4, height + 0.02],
      [top, height],
      [bottom, 0.012],
      [bottom - 0.008, 0],
      [bottom - 0.018, 0.004],
      [top * 0.92, height - 0.012],
      [top * 0.3, height - 0.012],
    ],
    48,
  )
  const lamp = group('lamp')
  lamp.add(mesh(shell, plastic(shade, { roughness: 0.28, side: THREE.DoubleSide })))
  lamp.add(mesh(transform(new THREE.CircleGeometry(bottom - 0.012, 48), { y: 0.03, rx: Math.PI / 2 }), emissive(options.bulb ?? '#fff6e2', options.glow ?? 3)))
  if ((options.cord ?? 0) > 0) {
    lamp.add(mesh(transform(cylinder(0.012, options.cord ?? 0, 0.002, 12), { y: height }), plastic('black')))
  }
  lamp.traverse(child => {
    child.castShadow = false
  })
  return lamp
}

export const wallBox = (width: number, height: number, depth: number, color: Color, t: Transform = {}, uvScale = 1): THREE.Mesh => {
  const geometry = box(width, height, depth)
  planarUv(geometry, 'x', 'y', uvScale, uvScale)
  return mesh(geometry, paint(color), t)
}

export const roundedSlab = (width: number, height: number, depth: number, radius: number, material: THREE.Material, t: Transform = {}): THREE.Mesh => mesh(roundedBox(width, height, depth, radius, 3), material, t)

export const column = (radius: number, height: number, material: THREE.Material, t: Transform = {}, bevel = radius * 0.05): THREE.Mesh => mesh(cylinder(radius, height, bevel, 64), material, t)

export const ringBand = (outer: number, inner: number, height: number, material: THREE.Material, t: Transform = {}): THREE.Mesh => mesh(tube(outer, inner, height, Math.min(height, outer - inner) * 0.3, 64), material, t)

export const frustum = (bottom: number, top: number, height: number, material: THREE.Material, t: Transform = {}): THREE.Mesh => mesh(cone(bottom, top, height, 0.01, 48), material, t)

export const roundedPanel = (width: number, height: number, depth: number, radius: number, material: THREE.Material, t: Transform = {}, bevel = Math.min(depth * 0.3, 0.02)): THREE.Mesh => mesh(extrude(roundedRect(width, height, radius), depth, bevel), material, t)

export const mergedMesh = (parts: THREE.BufferGeometry[], material: THREE.Material, t: Transform = {}, name = ''): THREE.Mesh => mesh(merge(parts), material, t, name)
