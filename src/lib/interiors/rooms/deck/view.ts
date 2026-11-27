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

const levelYaw = (view: DeckView): THREE.Quaternion => {
  const forward = new THREE.Vector3(0, 0, -1)
    .applyQuaternion(new THREE.Quaternion(...view.quaternion))
    .setY(0)
    .normalize()
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), forward)
}

export const viewMatrix = (view: DeckView): THREE.Matrix4 =>
  new THREE.Matrix4()
    .compose(new THREE.Vector3(...view.position), levelYaw(view), new THREE.Vector3(1, 1, 1))
    .multiply(new THREE.Matrix4().makeRotationY(Math.PI))
    .multiply(new THREE.Matrix4().makeScale(view.scale ?? 1, view.scale ?? 1, view.scale ?? 1))
    .multiply(new THREE.Matrix4().makeTranslation(0, -view.eye, 0))

export interface ViewCamera {
  position: [number, number, number]
  target: [number, number, number]
  fov: number
  shift: number
}

export const viewCamera = (view: DeckView): ViewCamera => {
  const tilt = view.tilt
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(levelYaw(view))
  const target = new THREE.Vector3(...view.position).addScaledVector(forward, Math.cos(tilt) * 10).add(new THREE.Vector3(0, -Math.sin(tilt) * 10, 0))
  return { position: [...view.position], target: [target.x, target.y, target.z], fov: THREE.MathUtils.radToDeg(2 * Math.atan(1 / view.zoom)), shift: view.shift ?? 0 }
}

export const placeView = (root: THREE.Group, view: DeckView): THREE.Group => {
  root.matrixAutoUpdate = false
  root.matrix.copy(viewMatrix(view))
  root.matrixWorldNeedsUpdate = true
  return root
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

export const onHeight = (view: DeckView, px: number, py: number, height: number): THREE.Vector3 => {
  const direction = rayDirection(view, px, py)
  return direction.multiplyScalar((height - view.eye) / direction.y).add(new THREE.Vector3(0, view.eye, 0))
}

export const onPlaneZ = (view: DeckView, px: number, py: number, z: number): THREE.Vector3 => atDepth(view, px, py, z)

export const onPlaneX = (view: DeckView, px: number, py: number, x: number): THREE.Vector3 => {
  const direction = rayDirection(view, px, py)
  return direction.multiplyScalar(x / direction.x).add(new THREE.Vector3(0, view.eye, 0))
}

export const toPixel = (view: DeckView, point: THREE.Vector3Like): [number, number] => {
  const y = point.y - view.eye
  const cos = Math.cos(view.tilt)
  const sin = Math.sin(view.tilt)
  const depth = point.z * cos - y * sin
  return [320 - (240 * view.zoom * point.x) / depth, 240 - (240 * view.zoom * (y * cos + point.z * sin)) / depth - 240 * (view.shift ?? 0)]
}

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
