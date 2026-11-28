import * as THREE from 'three'
import { environmentInSteps, getEnvironmentGenerator } from '../../effect/environment.ts'
import { warmInSlices } from '../../warm-up.ts'

const OUTDOOR_LOOPS = ['NUM_SUN_LIGHTS', 'NUM_DIR_LIGHTS', 'NUM_POINT_LIGHTS'].map(count => `#if ( ${count} > 0 ) && defined( RE_Direct )`)
const INCLUDE = '#include <lights_fragment_begin>'
const ENVIRONMENT_INTENSITY = 0.6
const ENVIRONMENT_BLUR = 0.04
const ENVIRONMENT_NEAR = 0.05
const ENVIRONMENT_FAR = 200

export const indoorLights = (source: string): string => {
  let result = source
  for (const loop of OUTDOOR_LOOPS) {
    result = result.replaceAll(loop, '#if 0')
  }
  return result.replace('vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );', 'vec3 irradiance = vec3( 0.0 );').replace('irradiance += getLightProbeIrradiance( lightProbe, geometryNormal );', '').replace('#if NUM_LIGHT_PROBE_GRIDS > 0', '#if 0')
}

const materialsOf = (root: THREE.Object3D): Set<THREE.Material> => {
  const materials = new Set<THREE.Material>()
  root.traverse(object => {
    if (object instanceof THREE.Mesh) {
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (material instanceof THREE.Material) {
          materials.add(material)
        }
      }
    }
  })
  return materials
}

export const keepIndoors = (root: THREE.Object3D): void => {
  for (const material of materialsOf(root)) {
    if (material.userData.indoor === true) {
      continue
    }
    material.userData.indoor = true
    material.userData.isolatedFromWorld = true
    if ('fog' in material) {
      material.fog = false
    }
    if (!(material instanceof THREE.MeshStandardMaterial)) {
      continue
    }
    const previous = material.onBeforeCompile
    const key = material.customProgramCacheKey()
    material.onBeforeCompile = (shader, renderer) => {
      previous.call(material, shader, renderer)
      shader.fragmentShader = shader.fragmentShader.replace(INCLUDE, indoorLights(THREE.ShaderChunk.lights_fragment_begin))
    }
    material.customProgramCacheKey = () => `${key}:indoor`
  }
}

export const captureOwnWalls = (room: THREE.Object3D, renderer: THREE.WebGLRenderer, center: THREE.Vector3): THREE.WebGLRenderTarget => {
  const parent = room.parent
  const stage = new THREE.Scene()
  stage.add(room)
  const target = getEnvironmentGenerator(renderer).fromScene(stage, ENVIRONMENT_BLUR, ENVIRONMENT_NEAR, ENVIRONMENT_FAR, { position: center })
  stage.remove(room)
  parent?.add(room)
  return target
}

export const captureOwnWallsInSteps = async (room: THREE.Object3D, renderer: THREE.WebGLRenderer, center: THREE.Vector3): Promise<THREE.WebGLRenderTarget | null> => {
  const parent = room.parent
  const stage = new THREE.Scene()
  stage.add(room)
  try {
    await warmInSlices(renderer, stage)
    return await environmentInSteps(renderer, stage, { position: center, blur: ENVIRONMENT_BLUR, near: ENVIRONMENT_NEAR, far: ENVIRONMENT_FAR })
  } finally {
    stage.remove(room)
    parent?.add(room)
  }
}

export const lightFromCapture = (room: THREE.Object3D, target: THREE.WebGLRenderTarget): void => {
  for (const material of materialsOf(room)) {
    if (material instanceof THREE.MeshStandardMaterial) {
      material.envMap = target.texture
      material.envMapIntensity = ENVIRONMENT_INTENSITY
    }
  }
}
