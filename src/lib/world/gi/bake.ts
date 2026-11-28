import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { placeProbe } from './probe-placement.ts'
import { packScene, tracedBvhOptions } from './traced-scene.ts'

export type BakeInput = { positions: Float32Array; surface: Uint8Array; indices: Uint32Array; spacing: [number, number, number]; dataWidth: number; atlasColumns: number }

export type BakeResult = {
  positions: Float32Array
  surface: Uint8Array
  indices: Uint32Array
  nodes: Float32Array
  triangles: Float32Array
  bounds: number[]
  origin: number[]
  size: number[]
  count: number
  active: number
  buried: number
  relocated: number
  dataPixels: Float32Array
  slotPixels: Float32Array
}

export const tracedGeometry = (positions: Float32Array, surface: Uint8Array, indices: Uint32Array): THREE.BufferGeometry => {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('surface', new THREE.BufferAttribute(surface, 4, true))
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  return geometry
}

export const bakeScene = (input: BakeInput): BakeResult => {
  const bvh = new MeshBVH(tracedGeometry(input.positions, input.surface, input.indices), tracedBvhOptions)
  const packed = packScene(bvh)
  const bounds = bvh.getBoundingBox(new THREE.Box3())
  const spacing = new THREE.Vector3(...input.spacing)
  const grid = bounds.clone().expandByVector(spacing.clone().multiplyScalar(0.5))
  const origin = grid.min.clone()
  const size = grid.max.clone().sub(grid.min).divide(spacing).ceil().addScalar(1)
  const count = size.x * size.y * size.z
  const dataPixels = new Float32Array(input.dataWidth * Math.ceil(count / input.dataWidth) * 4)
  const slots: number[] = []
  const nominal = new THREE.Vector3()
  let buried = 0
  let relocated = 0
  for (let index = 0; index < count; ++index) {
    const x = index % size.x
    const z = Math.floor(index / size.x) % size.z
    const y = Math.floor(index / (size.x * size.z))
    nominal.set(x, y, z).multiply(spacing).add(origin)
    const placement = placeProbe(bvh, nominal, spacing)
    buried += placement.state === 'buried' ? 1 : 0
    if (placement.state !== 'active') {
      dataPixels.set([nominal.x, nominal.y, nominal.z, -1], index * 4)
      continue
    }
    relocated += placement.position.distanceToSquared(nominal) > 0.0001 ? 1 : 0
    dataPixels.set([placement.position.x, placement.position.y, placement.position.z, slots.length / 4], index * 4)
    slots.push(placement.position.x, placement.position.y, placement.position.z, 1)
  }
  const active = slots.length / 4
  const slotPixels = new Float32Array(input.atlasColumns * Math.max(1, Math.ceil(active / input.atlasColumns)) * 4)
  slotPixels.set(slots)
  return {
    positions: input.positions,
    surface: input.surface,
    indices: input.indices,
    nodes: packed.nodes,
    triangles: packed.triangles,
    bounds: [...bounds.min.toArray(), ...bounds.max.toArray()],
    origin: origin.toArray(),
    size: size.toArray(),
    count,
    active,
    buried,
    relocated,
    dataPixels,
    slotPixels,
  }
}
