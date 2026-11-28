import * as THREE from 'three'
import { suspendCityLights } from './city-lights.ts'
import { luminance, worldLight } from './island-sky.ts'

const allFaces = [0, 1, 2, 3, 4, 5]

export const renderCubeFace = (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.CubeCamera, face: number): void => {
  const target = renderer.getRenderTarget()
  const activeFace = renderer.getActiveCubeFace()
  const level = renderer.getActiveMipmapLevel()
  const xr = renderer.xr.enabled
  renderer.xr.enabled = false
  try {
    if (camera.coordinateSystem !== renderer.coordinateSystem) {
      camera.coordinateSystem = renderer.coordinateSystem
      camera.updateCoordinateSystem()
    }
    camera.updateMatrixWorld()
    const view = camera.children[face]
    if (!(view instanceof THREE.Camera)) {
      throw new Error('Cube camera face is missing')
    }
    renderer.setRenderTarget(camera.renderTarget, face, camera.activeMipmapLevel)
    renderer.render(scene, view)
  } finally {
    renderer.xr.enabled = xr
    renderer.setRenderTarget(target, activeFace, level)
  }
}

export const captureProbe = (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.CubeCamera, faces: readonly number[] = allFaces): void => {
  const sky = scene.children.filter(object => object instanceof THREE.Mesh && object.material instanceof THREE.ShaderMaterial && object.material.name === 'SkyShader' && object.visible)
  for (const object of sky) {
    object.visible = false
  }
  const background = scene.background
  const light = worldLight.value.clone()
  const environmentIntensity = scene.environmentIntensity
  const lights = scene.children.filter(object => object instanceof THREE.DirectionalLight || object instanceof THREE.AmbientLight)
  const neutral = (color: THREE.Color): THREE.Color => color.setRGB(color.r / light.r, color.g / light.g, color.b / light.b)
  const target = renderer.getRenderTarget()
  const face = renderer.getActiveCubeFace()
  const level = renderer.getActiveMipmapLevel()
  const xr = renderer.xr.enabled
  const shadows = renderer.shadowMap.autoUpdate
  const texture = camera.renderTarget.texture
  const mipmaps = texture.mipmapsAutoUpdate
  scene.background = neutral(scene.fog?.color.clone() ?? new THREE.Color(0x9bbacc)).multiplyScalar(0.4)
  scene.environmentIntensity = environmentIntensity / luminance(light)
  worldLight.value.setRGB(1, 1, 1)
  const resumeCityLights = suspendCityLights()
  for (const object of lights) {
    neutral(object.color)
  }
  renderer.xr.enabled = false
  renderer.shadowMap.autoUpdate = false
  try {
    if (camera.coordinateSystem !== renderer.coordinateSystem) {
      camera.coordinateSystem = renderer.coordinateSystem
      camera.updateCoordinateSystem()
    }
    camera.updateMatrixWorld()
    for (const index of faces) {
      texture.mipmapsAutoUpdate = mipmaps && index === 5
      renderer.setRenderTarget(camera.renderTarget, index, camera.activeMipmapLevel)
      const view = camera.children[index]
      if (!(view instanceof THREE.Camera)) {
        throw new Error('Cube camera face is missing')
      }
      renderer.render(scene, view)
    }
  } finally {
    texture.mipmapsAutoUpdate = mipmaps
    scene.background = background
    scene.environmentIntensity = environmentIntensity
    worldLight.value.copy(light)
    resumeCityLights()
    for (const object of lights) {
      object.color.multiply(light)
    }
    renderer.xr.enabled = xr
    renderer.shadowMap.autoUpdate = shadows
    renderer.setRenderTarget(target, face, level)
    for (const object of sky) {
      object.visible = true
    }
  }
}
