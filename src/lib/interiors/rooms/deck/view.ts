import * as THREE from 'three'

export interface DeckView {
  position: readonly [number, number, number]
  quaternion: readonly [number, number, number, number]
  zoom: number
  tilt: number
  shift?: number
  scale?: number
  eye: number
}

const rayDirection = (view: DeckView, px: number, py: number): THREE.Vector3 => {
  const u = (320 - px) / 240 / view.zoom
  const w = ((240 - py) / 240 - (view.shift ?? 0)) / view.zoom
  const cos = Math.cos(view.tilt)
  const sin = Math.sin(view.tilt)
  const direction = new THREE.Vector3(u, w * cos - sin, w * sin + cos)
  return direction.divideScalar(direction.z)
}

export const atDepth = (view: DeckView, px: number, py: number, depth: number): THREE.Vector3 =>
  rayDirection(view, px, py)
    .multiplyScalar(depth)
    .add(new THREE.Vector3(0, view.eye, 0))

export const onPlane = (view: DeckView, px: number, py: number, point: THREE.Vector3, normal: THREE.Vector3): THREE.Vector3 => {
  const direction = rayDirection(view, px, py)
  const origin = new THREE.Vector3(0, view.eye, 0)
  const t = point.clone().sub(origin).dot(normal) / direction.dot(normal)
  return origin.addScaledVector(direction, t)
}

export const pixelQuad = (corners: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3]): THREE.BufferGeometry => {
  const [topLeft, topRight, bottomRight, bottomLeft] = corners
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([...bottomLeft.toArray(), ...bottomRight.toArray(), ...topRight.toArray(), ...topLeft.toArray()], 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  geometry.computeVertexNormals()
  return geometry
}
