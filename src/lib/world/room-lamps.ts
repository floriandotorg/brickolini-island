import * as THREE from 'three'
import { markSharedShaderHook } from '../effect/render-batches.ts'

const LAMP_LOOP = '#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )'
const INCLUDE = '#include <lights_fragment_begin>'
const unlit = new WeakSet<THREE.Material>()

export const withoutRoomLamps = (lights: string): string => lights.replace(LAMP_LOOP, '#if 0')

export const ignoreRoomLamps = (material: THREE.Material): void => {
  if (unlit.has(material)) {
    return
  }
  unlit.add(material)
  const previous = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer)
    if (shader.batching) {
      shader.fragmentShader = shader.fragmentShader.replace(INCLUDE, withoutRoomLamps(THREE.ShaderChunk.lights_fragment_begin))
    }
  }
  material.customProgramCacheKey = () => `${key}:no-room-lamps`
  material.needsUpdate = true
  markSharedShaderHook(material)
}
