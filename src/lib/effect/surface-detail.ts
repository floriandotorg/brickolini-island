import * as THREE from 'three'
import { markSharedShaderHook } from './render-batches.ts'

export type SurfaceKind = 'grass' | 'ground' | 'rock'

export const surfaceKind = (name: string): SurfaceKind | null => {
  const surface = name.toLowerCase()
  if (surface.includes('grass')) {
    return 'grass'
  }
  if (['sand', 'beach', 'mites', 'pebble'].some(value => surface.includes(value))) {
    return 'ground'
  }
  if (['rock', 'cave'].some(value => surface.includes(value))) {
    return 'rock'
  }
  return null
}

const noise = `
float islandDetailHash(vec2 point) {
  point = fract(point * vec2(123.34, 456.21));
  point += dot(point, point + 45.32);
  return fract(point.x * point.y);
}
float islandDetailNoise(vec2 point) {
  vec2 cell = floor(point);
  vec2 blend = fract(point);
  blend = blend * blend * (3.0 - 2.0 * blend);
  return mix(mix(islandDetailHash(cell), islandDetailHash(cell + vec2(1.0, 0.0)), blend.x), mix(islandDetailHash(cell + vec2(0.0, 1.0)), islandDetailHash(cell + vec2(1.0, 1.0)), blend.x), blend.y);
}
float islandDetailFade(vec2 point) {
  return 1.0 - smoothstep(0.35, 1.0, max(length(dFdx(point)), length(dFdy(point))));
}`

const world = 'vec3 detailWorld = cameraPosition + transpose(mat3(viewMatrix)) * -vViewPosition;'

const variation: Record<SurfaceKind, string> = {
  grass: `${world}
    float detailMacro = islandDetailNoise(detailWorld.xz * 0.045) * 0.6 + islandDetailNoise(detailWorld.xz * 0.17 + 31.7) * 0.4;
    float detailDry = smoothstep(0.5, 0.85, islandDetailNoise(detailWorld.xz * 0.028 + 7.3));
    diffuseColor.rgb *= mix(0.68, 1.42, detailMacro) * mix(vec3(1.0), vec3(1.4, 1.14, 0.72), detailDry * 0.7);`,
  ground: `${world}
    float detailMacro = islandDetailNoise(detailWorld.xz * 0.06) * 0.6 + islandDetailNoise(detailWorld.xz * 0.23 + 31.7) * 0.4;
    diffuseColor.rgb *= mix(0.86, 1.12, detailMacro);`,
  rock: `${world}
    vec2 detailFace = vec2(detailWorld.x + detailWorld.z, detailWorld.y * 1.6);
    float detailMacro = islandDetailNoise(detailFace * 0.11) * 0.6 + islandDetailNoise(detailFace * 0.37 + 31.7) * 0.4;
    diffuseColor.rgb *= mix(0.82, 1.16, detailMacro);`,
}

const reliefNoise = `
vec2 islandReliefSlope(vec2 point) {
  float fade = islandDetailFade(point);
  if (fade <= 0.0) {
    return vec2(0.0);
  }
  float height = islandDetailNoise(point);
  return vec2(islandDetailNoise(point + vec2(0.35, 0.0)) - height, islandDetailNoise(point + vec2(0.0, 0.35)) - height) * fade;
}`

const relief: Partial<Record<SurfaceKind, string>> = {
  ground: `${world}
    vec2 reliefSlope = islandReliefSlope(detailWorld.xz * vec2(1.1, 3.2)) * 0.55 + islandReliefSlope(detailWorld.xz * 16.0 + 5.0) * 0.4;
    normal = normalize(normal - mat3(viewMatrix) * vec3(reliefSlope.x, 0.0, reliefSlope.y));`,
}

export const applySurfaceDetail = (material: THREE.MeshStandardMaterial, kind: SurfaceKind): void => {
  const previous = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${noise}\n${reliefNoise}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n{\n${variation[kind]}\n}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n{\n${relief[kind] ?? ''}\n}`)
  }
  material.customProgramCacheKey = () => `${key}:surface-detail-v4-${kind}`
  markSharedShaderHook(material, batched => {
    if (batched instanceof THREE.MeshStandardMaterial) {
      applySurfaceDetail(batched, kind)
    }
  })
}
