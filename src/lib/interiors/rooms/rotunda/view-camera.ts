import * as THREE from 'three'

export type RotundaView = 'infomain' | 'infodoor' | 'infoscor' | 'elevbott'

export const isRotundaView = (value: unknown): value is RotundaView => value === 'infomain' || value === 'infodoor' || value === 'infoscor' || value === 'elevbott'

interface CameraDefinition {
  position: readonly [number, number, number]
  quaternion: readonly [number, number, number, number]
  horizontalFov: number
}

const definitions: Record<RotundaView, CameraDefinition> = {
  infomain: { position: [1.5946, 0.8307, -11.5418], quaternion: [0.00001, 0.99908, 0.04298, -0.00016], horizontalFov: 63 },
  infodoor: { position: [0.054, 0.4629, -16.0743], quaternion: [0.00013, 0.99752, 0.07029, -0.00192], horizontalFov: 62 },
  infoscor: { position: [2.47, -0.5354, -10.9373], quaternion: [-0.00023, 0.99938, 0.00674, 0.03467], horizontalFov: 40 },
  elevbott: { position: [0.0958, 0.5639, -14.9837], quaternion: [-0.00021, 0.99289, 0.119, 0.00176], horizontalFov: 62 },
}

const cameras = new Map<RotundaView, THREE.PerspectiveCamera>()

export const viewCamera = (view: RotundaView): THREE.PerspectiveCamera => {
  const existing = cameras.get(view)
  if (existing != null) {
    return existing
  }
  const definition = definitions[view]
  const verticalFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(definition.horizontalFov / 2)) / (4 / 3)))
  const camera = new THREE.PerspectiveCamera(verticalFov, 4 / 3, 0.01, 1000)
  camera.position.set(...definition.position)
  camera.quaternion.set(...definition.quaternion)
  camera.updateMatrixWorld(true)
  cameras.set(view, camera)
  return camera
}

export type Axis = 'x' | 'y' | 'z'

const raycaster = new THREE.Raycaster()
const ndc = new THREE.Vector2()
const normals: Record<Axis, THREE.Vector3> = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }

export const pixelRay = (view: RotundaView, px: number, py: number): THREE.Ray => {
  raycaster.setFromCamera(ndc.set(px / 320 - 1, 1 - py / 240), viewCamera(view))
  return raycaster.ray.clone()
}

export const pixelOnPlane = (view: RotundaView, px: number, py: number, axis: Axis, value: number): THREE.Vector3 => {
  const hit = pixelRay(view, px, py).intersectPlane(new THREE.Plane(normals[axis], -value), new THREE.Vector3())
  if (hit == null) {
    throw new Error(`Pixel ${px},${py} does not hit plane ${axis}=${value}`)
  }
  return hit
}

export const screenQuad = (corners: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3]): THREE.BufferGeometry => {
  const [topLeft, topRight, bottomRight, bottomLeft] = corners
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([...bottomLeft.toArray(), ...bottomRight.toArray(), ...topRight.toArray(), ...topLeft.toArray()], 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  geometry.computeVertexNormals()
  return geometry
}

export const pixelRectOnPlane = (view: RotundaView, rect: readonly [number, number, number, number], axis: Axis, value: number): THREE.BufferGeometry => {
  const [left, top, right, bottom] = rect
  return screenQuad([pixelOnPlane(view, left, top, axis, value), pixelOnPlane(view, right, top, axis, value), pixelOnPlane(view, right, bottom, axis, value), pixelOnPlane(view, left, bottom, axis, value)])
}
