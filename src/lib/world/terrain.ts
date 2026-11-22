import * as THREE from 'three'
import { excludeFromBatching } from '../effect/render-batches.ts'
import { bakeGroundTextures, disposeGroundTextures, type GroundTextures } from './ground-textures.ts'
import { bakeTerrainSplat, createWeightTexture, sampleSplat, type TerrainProximity, type TerrainSplat } from './terrain-splat.ts'

type GroundMaterial = THREE.MeshLambertMaterial | THREE.MeshPhysicalMaterial

export const TERRAIN_LAYERS: readonly string[] = ['grass flat gif', 'sand red gif', 'pebble road', 'beach path']
const GRASS_LAYER = 0
const ROCK_MATERIALS: readonly string[] = ['rock cliffs']
const LAYER_TILE_SIZES = new THREE.Vector4(2.2, 3.2, 2.4, 3.4)
const ROCK_TILE_SIZE = 8
const ROCK_RELIEF = 0.012

const SAND_TILE_SIZE = 1.6
const SAND_RIPPLE_LENGTH = 0.3
const SAND_RIPPLE_SLOPE = 0.06

const terrainNoiseGlsl = `
float terrainHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float terrainNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  vec2 s = f * f * (3.0 - 2.0 * f);
  return mix(mix(terrainHash(cell), terrainHash(cell + vec2(1.0, 0.0)), s.x), mix(terrainHash(cell + vec2(0.0, 1.0)), terrainHash(cell + vec2(1.0, 1.0)), s.x), s.y);
}
float terrainFbm(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int n = 0; n < 4; ++n) {
    value += amplitude * terrainNoise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.0;
    amplitude *= 0.5;
  }
  return value / 0.9375;
}
`

const sharedDeclarations = `
uniform highp sampler2DArray terrainAlbedo;
uniform highp sampler2DArray terrainSurface;
uniform sampler2D terrainGrassMap;
uniform vec3 terrainGrassUvX;
uniform vec3 terrainGrassUvY;
uniform vec3 terrainGrassColor;
${terrainNoiseGlsl}
vec3 terrainGrass(vec2 p, vec2 dx, vec2 dy) {
  vec2 uv = vec2(dot(terrainGrassUvX, vec3(p, 1.0)), dot(terrainGrassUvY, vec3(p, 1.0)));
  vec2 uvDx = vec2(dot(terrainGrassUvX.xy, dx), dot(terrainGrassUvY.xy, dx));
  vec2 uvDy = vec2(dot(terrainGrassUvX.xy, dy), dot(terrainGrassUvY.xy, dy));
  return terrainGrassColor * textureGrad(terrainGrassMap, uv, uvDx, uvDy).rgb;
}
struct TerrainTexel { vec4 albedo; vec4 surface; };
TerrainTexel terrainFetch(float layer, vec2 uv, vec2 dx, vec2 dy) {
  float variation = terrainNoise(uv * 0.6 + 4.0) * 6.0;
  float index = floor(variation);
  float fraction = fract(variation);
  vec2 firstUv = uv + sin(vec2(3.0, 7.0) * index);
  vec2 secondUv = uv + sin(vec2(3.0, 7.0) * (index + 1.0));
  vec4 firstAlbedo = textureGrad(terrainAlbedo, vec3(firstUv, layer), dx, dy);
  vec4 secondAlbedo = textureGrad(terrainAlbedo, vec3(secondUv, layer), dx, dy);
  float blend = smoothstep(0.25, 0.75, fraction + (secondAlbedo.a - firstAlbedo.a) * 0.6);
  return TerrainTexel(mix(firstAlbedo, secondAlbedo, blend), mix(textureGrad(terrainSurface, vec3(firstUv, layer), dx, dy), textureGrad(terrainSurface, vec3(secondUv, layer), dx, dy), blend));
}
vec3 terrainUnpackNormal(vec4 surface, float strength) {
  vec2 xy = (surface.xy * 2.0 - 1.0) * strength;
  return vec3(xy, sqrt(max(1.0 - dot(xy, xy), 0.0)));
}
vec3 terrainApplyNormal(vec3 viewNormal, vec3 tangentNormal) {
  vec3 world = normalize((vec4(viewNormal, 0.0) * viewMatrix).xyz);
  vec3 tangentX = normalize(vec3(1.0, 0.0, 0.0) - world * world.x + vec3(0.0, 0.0, 0.0001));
  vec3 tangentZ = normalize(vec3(0.0, 0.0, 1.0) - world * world.z + vec3(0.0001, 0.0, 0.0));
  vec3 perturbed = normalize(tangentX * tangentNormal.x + tangentZ * tangentNormal.y + world * tangentNormal.z);
  return normalize((viewMatrix * vec4(perturbed, 0.0)).xyz);
}
#define terrainWorldPosition() (cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz)
vec3 terrainNormal = vec3(0.0, 0.0, 1.0);
float terrainRoughness = 0.9;
float terrainOcclusion = 1.0;
`

const sandDeclarations = `
uniform highp sampler2DArray terrainSandAlbedo;
uniform highp sampler2DArray terrainSandSurface;
uniform float terrainSandTile;
uniform float terrainRippleLength;
uniform float terrainRippleSlope;
TerrainTexel terrainSandFetch(vec2 uv, vec2 dx, vec2 dy) {
  float variation = terrainNoise(uv * 0.7 + 2.0) * 6.0;
  float index = floor(variation);
  float fraction = fract(variation);
  vec3 firstUv = vec3(uv + sin(vec2(3.0, 7.0) * index), 0.0);
  vec3 secondUv = vec3(uv + sin(vec2(3.0, 7.0) * (index + 1.0)), 0.0);
  vec4 firstAlbedo = textureGrad(terrainSandAlbedo, firstUv, dx, dy);
  vec4 secondAlbedo = textureGrad(terrainSandAlbedo, secondUv, dx, dy);
  float blend = smoothstep(0.3, 0.7, fraction + (secondAlbedo.a - firstAlbedo.a) * 0.8);
  return TerrainTexel(mix(firstAlbedo, secondAlbedo, blend), mix(textureGrad(terrainSandSurface, firstUv, dx, dy), textureGrad(terrainSandSurface, secondUv, dx, dy), blend));
}
float terrainRipple(vec2 p) {
  float angle = 0.7 + (terrainFbm(p * 0.015) - 0.5) * 1.6;
  vec2 direction = vec2(cos(angle), sin(angle));
  vec2 warp = vec2(terrainNoise(p * 0.6), terrainNoise(p * 0.6 + 7.3)) - 0.5;
  float phase = dot(p + warp * 0.35, direction) / terrainRippleLength + (terrainNoise(p * 2.1 + 3.0) - 0.5) * 0.5;
  float position = fract(phase);
  return position < 0.68 ? smoothstep(0.0, 0.68, position) : 1.0 - smoothstep(0.68, 1.0, position);
}
TerrainTexel terrainSand(vec2 p, vec2 dx, vec2 dy, float footprint) {
  TerrainTexel micro = terrainSandFetch(p / terrainSandTile, dx / terrainSandTile, dy / terrainSandTile);
  mat2 turn = mat2(0.8, -0.6, 0.6, 0.8) / (terrainSandTile * 4.3);
  TerrainTexel meso = terrainSandFetch(turn * p + 0.37, turn * dx, turn * dy);
  float rippleStrength = smoothstep(0.3, 0.6, terrainFbm(p * 0.045 + 3.0)) * mix(0.5, 1.0, terrainFbm(p * 0.2 + 5.0)) * (1.0 - smoothstep(terrainRippleLength * 0.1, terrainRippleLength * 0.35, footprint));
  float ripple = terrainRipple(p);
  vec2 rippleGradient = vec2(terrainRipple(p + vec2(0.01, 0.0)) - ripple, terrainRipple(p + vec2(0.0, 0.01)) - ripple) / 0.01 * terrainRippleSlope * rippleStrength;
  float trough = (1.0 - smoothstep(0.0, 0.35, ripple)) * rippleStrength;
  float crest = smoothstep(0.7, 1.0, ripple) * rippleStrength;
  float minerals = smoothstep(0.55, 0.8, terrainFbm(p * 0.9 + 11.0));
  vec3 color = mix(micro.albedo.rgb, meso.albedo.rgb, 0.3);
  color *= mix(0.86, 1.07, terrainFbm(p * 0.035 + 9.0)) * mix(vec3(1.02, 1.0, 0.95), vec3(1.07, 1.0, 0.88), terrainFbm(p * 0.02 + 21.0));
  color *= mix(1.0, 0.84, trough * minerals) * (1.0 + 0.04 * crest);
  vec2 slope = (micro.surface.xy * 2.0 - 1.0) + (meso.surface.xy * 2.0 - 1.0) * 0.45 - rippleGradient;
  vec4 surface = vec4(clamp(slope * 0.5 + 0.5, 0.0, 1.0), mix(micro.surface.z, 0.98, trough * 0.3), micro.surface.w * mix(1.0, 0.92, trough));
  return TerrainTexel(vec4(color, micro.albedo.a * 0.6 + ripple * rippleStrength * 0.4), surface);
}
`

const fragmentDeclarations = `
uniform sampler2D terrainSplat;
uniform sampler2D terrainProximity;
uniform vec4 terrainSplatBounds;
uniform vec4 terrainScales;
uniform float terrainWaterLevel;
uniform vec3 terrainSunDirection;
uniform vec3 terrainSunColor;
float terrainGlint = 0.0;
float terrainWetness = 0.0;
${sharedDeclarations}
${sandDeclarations}
float terrainGlints(vec3 world, float density) {
  vec2 cell = floor(world.xz * density);
  vec2 local = fract(world.xz * density) - (vec2(terrainHash(cell + 3.1), terrainHash(cell + 5.7)) * 0.6 + 0.2);
  vec3 facet = normalize(vec3(terrainHash(cell + 1.3) - 0.5, 1.1, terrainHash(cell + 2.9) - 0.5));
  vec3 halfway = normalize(normalize(cameraPosition - world) + terrainSunDirection);
  float aligned = pow(max(dot(facet, halfway), 0.0), 900.0);
  return aligned * step(0.4, terrainHash(cell + 7.7)) * (1.0 - smoothstep(0.03, 0.08, length(local)));
}
`

const mapFragment = (layer: number) => `
vec3 terrainWorld = terrainWorldPosition();
vec2 terrainP = terrainWorld.xz;
vec2 terrainDx = dFdx(terrainP);
vec2 terrainDy = dFdy(terrainP);
float terrainFootprint = max(length(terrainDx), length(terrainDy));
vec2 terrainPlainUv = vec2((terrainP.x - terrainSplatBounds.x) / terrainSplatBounds.z, (terrainSplatBounds.y - terrainP.y) / terrainSplatBounds.w);
vec4 terrainNear = texture(terrainProximity, terrainPlainUv);
float terrainThin = max(terrainNear.z, terrainNear.w);
float terrainWarpScale = 1.0 - 0.7 * smoothstep(0.0, 0.06, terrainThin) * (1.0 - smoothstep(0.18, 0.42, terrainThin));
vec2 terrainWarp = ((vec2(terrainFbm(terrainP * 0.8), terrainFbm(terrainP * 0.8 + 5.2)) - 0.5) * 0.9 + (vec2(terrainNoise(terrainP * 3.7), terrainNoise(terrainP * 3.7 + 2.1)) - 0.5) * 0.25) * terrainWarpScale;
vec2 terrainSplatUv = terrainPlainUv + vec2(terrainWarp.x / terrainSplatBounds.z, -terrainWarp.y / terrainSplatBounds.w);
vec4 terrainWeights = texture(terrainSplat, terrainSplatUv) + vec4(${[0, 1, 2, 3].map(n => (n === layer ? '0.02' : '0.0')).join(', ')});
float terrainEdgeNoise = terrainFbm(terrainP * 0.9 + 13.0) * 0.7 + terrainNoise(terrainP * 4.3) * 0.3;
float terrainMixed = step(0.004, terrainWeights.x) * step(0.004, terrainNear.y) + step(0.004, terrainWeights.y) * step(0.004, terrainNear.x);
float terrainSandPatch = smoothstep(0.66, 0.72, terrainEdgeNoise + terrainNear.y * 0.5) * step(0.05, terrainNear.y) * min(terrainMixed, 1.0);
float terrainGrassPatch = smoothstep(0.74, 0.79, 1.0 - terrainEdgeNoise + terrainNear.x * 0.45) * step(0.22, terrainNear.x) * min(terrainMixed, 1.0) * (1.0 - terrainSandPatch);
terrainWeights.xy = mix(terrainWeights.xy, vec2(0.0, 1.0), terrainSandPatch * (1.0 - terrainWeights.y));
terrainWeights.xy = mix(terrainWeights.xy, vec2(1.0, 0.0), terrainGrassPatch * (1.0 - terrainWeights.x));
TerrainTexel terrainLayers[4];
for (int n = 0; n < 4; ++n) {
  terrainLayers[n] = TerrainTexel(vec4(0.0), vec4(0.5, 0.5, 0.9, 1.0));
}
float terrainSandWetness = 0.0;
if (terrainWeights.x > 0.004) {
  terrainLayers[0] = TerrainTexel(vec4(terrainGrass(terrainP, terrainDx, terrainDy), 0.5), vec4(0.5, 0.5, 0.95, 1.0));
}
if (terrainWeights.y > 0.004) {
  terrainLayers[1] = terrainSand(terrainP, terrainDx, terrainDy, terrainFootprint);
  float tideLine = terrainWaterLevel + 0.4 + (terrainFbm(terrainP * 0.5) - 0.5) * 0.18;
  float soaked = 1.0 - smoothstep(terrainWaterLevel, tideLine, terrainWorld.y);
  terrainSandWetness = (1.0 - smoothstep(tideLine - 0.05, tideLine + 0.03, terrainWorld.y)) * (0.55 + 0.45 * soaked);
  terrainLayers[1].albedo.rgb = mix(terrainLayers[1].albedo.rgb, terrainLayers[1].albedo.rgb * vec3(0.5, 0.47, 0.42), terrainSandWetness);
  terrainGlint = terrainGlints(terrainWorld, 48.0) * (1.0 - smoothstep(0.02, 0.05, terrainFootprint)) * (1.0 - terrainSandWetness * 0.5);
}
if (terrainWeights.z > 0.004) {
  terrainLayers[2] = terrainFetch(0.0, terrainP / terrainScales.z, terrainDx / terrainScales.z, terrainDy / terrainScales.z);
  terrainLayers[2].albedo.rgb *= mix(0.88, 1.08, terrainFbm(terrainP * 0.08 + 11.0));
}
if (terrainWeights.w > 0.004) {
  terrainLayers[3] = terrainFetch(1.0, terrainP / terrainScales.w, terrainDx / terrainScales.w, terrainDy / terrainScales.w);
}
vec4 terrainHeights = vec4(terrainLayers[0].albedo.a, terrainLayers[1].albedo.a, terrainLayers[2].albedo.a, terrainLayers[3].albedo.a);
vec4 terrainPresent = step(vec4(0.004), terrainWeights);
vec4 terrainScore = terrainWeights + terrainHeights * vec4(0.45, 0.35, 0.7, 0.4) - (1.0 - terrainPresent) * 10.0;
float terrainTop = max(max(terrainScore.x, terrainScore.y), max(terrainScore.z, terrainScore.w));
vec4 terrainBlend = max(terrainScore - terrainTop + 0.08, 0.0) * terrainPresent;
terrainBlend /= max(dot(terrainBlend, vec4(1.0)), 0.0001);
vec4 terrainMixedSurface = vec4(0.0);
diffuseColor.rgb = vec3(0.0);
for (int n = 0; n < 4; ++n) {
  diffuseColor.rgb += terrainLayers[n].albedo.rgb * terrainBlend[n];
  terrainMixedSurface += terrainLayers[n].surface * terrainBlend[n];
}
terrainWetness = terrainSandWetness * terrainBlend.y;
terrainGlint *= terrainBlend.y;
terrainNormal = terrainUnpackNormal(terrainMixedSurface, 1.0 - terrainWetness * 0.6);
terrainRoughness = mix(terrainMixedSurface.z, 0.35, terrainWetness);
terrainOcclusion = terrainMixedSurface.w;
diffuseColor.rgb *= mix(1.0, terrainOcclusion, 0.7);
`

const rockDeclarations = `
uniform float terrainRockScale;
uniform float terrainRockRelief;
${sharedDeclarations}
vec3 terrainRockOffset = vec3(0.0);
`

const rockMapDeclarations = `
vec3 rockProject(vec2 uv, vec2 dx, vec2 dy, out vec2 slope) {
  const vec3 luma = vec3(0.299, 0.587, 0.114);
  vec3 color = textureGrad(map, uv, dx, dy).rgb;
  float texel = 2.0 / float(textureSize(map, 0).x);
  float center = dot(color, luma);
  slope = vec2(dot(textureGrad(map, uv + vec2(texel, 0.0), dx, dy).rgb, luma) - center, dot(textureGrad(map, uv + vec2(0.0, texel), dx, dy).rgb, luma) - center) / texel;
  return color;
}
`

const rockMapFragment = `
vec3 rockWorld = terrainWorldPosition();
vec3 rockGeometryNormal = normalize(cross(dFdx(rockWorld), dFdy(rockWorld)));
rockGeometryNormal *= sign(dot(rockGeometryNormal, cameraPosition - rockWorld));
vec3 rockWeights = pow(abs(rockGeometryNormal), vec3(4.0));
rockWeights /= dot(rockWeights, vec3(1.0));
vec3 rockUvw = rockWorld / terrainRockScale;
vec3 rockDx = dFdx(rockUvw);
vec3 rockDy = dFdy(rockUvw);
vec2 rockSlopeX;
vec2 rockSlopeY;
vec2 rockSlopeZ;
vec3 rockColor = rockProject(rockUvw.zy, rockDx.zy, rockDy.zy, rockSlopeX) * rockWeights.x + rockProject(rockUvw.xz + 0.37, rockDx.xz, rockDy.xz, rockSlopeY) * rockWeights.y + rockProject(rockUvw.xy + 0.71, rockDx.xy, rockDy.xy, rockSlopeZ) * rockWeights.z;
vec3 rockOffset = -terrainRockRelief * (vec3(0.0, rockSlopeX.y, rockSlopeX.x) * rockWeights.x + vec3(rockSlopeY.x, 0.0, rockSlopeY.y) * rockWeights.y + vec3(rockSlopeZ.x, rockSlopeZ.y, 0.0) * rockWeights.z);
rockColor *= mix(0.88, 1.08, terrainFbm(rockWorld.xz * 0.05 + rockWorld.y * 0.1));
float rockMoss = smoothstep(0.8, 0.95, rockGeometryNormal.y + (terrainFbm(rockWorld.xz * 0.35) - 0.5) * 0.4);
terrainRoughness = 0.9;
if (rockMoss > 0.001) {
  rockColor = mix(rockColor, terrainGrass(rockWorld.xz, dFdx(rockWorld.xz), dFdy(rockWorld.xz)), rockMoss);
  rockOffset = mix(rockOffset, vec3(0.0), rockMoss);
  terrainRoughness = mix(terrainRoughness, 0.95, rockMoss);
}
terrainRockOffset = rockOffset;
diffuseColor.rgb *= rockColor;
`

const rockNormalFragment = `
normal = normalize((viewMatrix * vec4(normalize((vec4(normal, 0.0) * viewMatrix).xyz + terrainRockOffset), 0.0)).xyz);
`

const roadDeclarations = sharedDeclarations

const roadMapFragment = `
#include <map_fragment>
terrainRoughness = mix(0.3, 0.4, terrainFbm(terrainWorldPosition().xz * 0.12 + 3.0));
`

const roughnessFragment = `
#ifdef STANDARD
roughnessFactor = terrainRoughness;
#endif
`

const emissiveFragment = `
totalEmissiveRadiance += terrainSunColor * terrainGlint * 6.0;
`

const normalFragment = `
normal = terrainApplyNormal(normal, terrainNormal);
`

const isGroundMaterial = (material: THREE.Material | THREE.Material[]): material is GroundMaterial => material instanceof THREE.MeshLambertMaterial || material instanceof THREE.MeshPhysicalMaterial

const isRoadMaterial = (name: string): boolean => /road|curve|track grey/.test(name) && !TERRAIN_LAYERS.includes(name)

const layerOf = (material: GroundMaterial): number => TERRAIN_LAYERS.indexOf(material.name)

type GrassReference = { map: THREE.Texture; uvX: THREE.Vector3; uvY: THREE.Vector3; color: THREE.Color }

const fallbackGrassMap = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
fallbackGrassMap.needsUpdate = true

const grassReference = (meshes: readonly THREE.Mesh<THREE.BufferGeometry, GroundMaterial>[]): GrassReference => {
  const sums = new THREE.Matrix3().set(0, 0, 0, 0, 0, 0, 0, 0, 0)
  const targetU = new THREE.Vector3()
  const targetV = new THREE.Vector3()
  const point = new THREE.Vector3()
  for (const mesh of meshes) {
    const { position, uv } = mesh.geometry.attributes
    if (position == null || uv == null) {
      continue
    }
    for (let n = 0; n < position.count; ++n) {
      point.fromBufferAttribute(position, n).applyMatrix4(mesh.matrixWorld)
      const row = [point.x, point.z, 1]
      for (let column = 0; column < 3; ++column) {
        for (let other = 0; other < 3; ++other) {
          sums.elements[column * 3 + other] += row[column] * row[other]
        }
      }
      targetU.add(new THREE.Vector3(...row).multiplyScalar(uv.getX(n)))
      targetV.add(new THREE.Vector3(...row).multiplyScalar(uv.getY(n)))
    }
  }
  const material = meshes[0]?.material
  if (material == null || sums.determinant() === 0) {
    return { map: fallbackGrassMap, uvX: new THREE.Vector3(0.2, 0, 0), uvY: new THREE.Vector3(0, 0.2, 0), color: new THREE.Color(0.2, 0.5, 0.1) }
  }
  const inverse = sums.clone().invert()
  return { map: material.map ?? fallbackGrassMap, uvX: targetU.applyMatrix3(inverse), uvY: targetV.applyMatrix3(inverse), color: material.color.clone() }
}

type Hook = { key: string; uniforms: Record<string, THREE.IUniform>; declarations: string; mapDeclarations?: string; map: string; normal: string; extras: boolean }

export class Terrain {
  private readonly _splatTexture: THREE.DataTexture
  private readonly _proximityTexture: THREE.DataTexture
  private readonly _textures: GroundTextures
  private readonly _sunDirection = new THREE.Vector3(0, 1, 0)
  private readonly _sunColor = new THREE.Color(0, 0, 0)
  private readonly _hooked = new WeakSet<THREE.Material>()
  public readonly splat: TerrainSplat

  private constructor(renderer: THREE.WebGLRenderer, splat: TerrainSplat, proximity: TerrainProximity, waterLevel: number, grass: GrassReference) {
    this.splat = splat
    this._splatTexture = createWeightTexture(splat.weights, splat.width, splat.height)
    this._proximityTexture = createWeightTexture(proximity.data, proximity.width, proximity.height)
    this._textures = bakeGroundTextures(renderer)
    this._uniforms = {
      terrainSplat: { value: this._splatTexture },
      terrainProximity: { value: this._proximityTexture },
      terrainSplatBounds: { value: splat.bounds },
      terrainAlbedo: { value: this._textures.albedo },
      terrainSurface: { value: this._textures.surface },
      terrainScales: { value: LAYER_TILE_SIZES },
      terrainRockScale: { value: ROCK_TILE_SIZE },
      terrainRockRelief: { value: ROCK_RELIEF },
      terrainSandAlbedo: { value: this._textures.sandAlbedo },
      terrainSandSurface: { value: this._textures.sandSurface },
      terrainSandTile: { value: SAND_TILE_SIZE },
      terrainRippleLength: { value: SAND_RIPPLE_LENGTH },
      terrainRippleSlope: { value: SAND_RIPPLE_SLOPE },
      terrainGrassMap: { value: grass.map },
      terrainGrassUvX: { value: grass.uvX },
      terrainGrassUvY: { value: grass.uvY },
      terrainGrassColor: { value: grass.color },
      terrainWaterLevel: { value: waterLevel },
      terrainSunDirection: { value: this._sunDirection },
      terrainSunColor: { value: this._sunColor },
    }
  }

  private readonly _uniforms: Record<string, THREE.IUniform>

  public static create(renderer: THREE.WebGLRenderer, ground: readonly THREE.Object3D[], waterLevel: number | null): Terrain | null {
    const layers: THREE.Mesh<THREE.BufferGeometry, GroundMaterial>[][] = TERRAIN_LAYERS.map(() => [])
    for (const object of ground) {
      object.updateWorldMatrix(true, true)
      object.traverse(child => {
        if (!(child instanceof THREE.Mesh) || !child.visible || !isGroundMaterial(child.material)) {
          return
        }
        const layer = layerOf(child.material)
        if (layer >= 0) {
          layers[layer].push(child)
        }
      })
    }
    const baked = bakeTerrainSplat(renderer, layers)
    if (baked == null) {
      return null
    }
    const terrain = new Terrain(renderer, baked.splat, baked.proximity, waterLevel ?? Number.NEGATIVE_INFINITY, grassReference(layers[GRASS_LAYER]))
    layers.forEach((meshes, layer) => {
      if (layer === GRASS_LAYER) {
        return
      }
      for (const mesh of meshes) {
        terrain._hookLayer(mesh.material, layer)
      }
    })
    terrain.hookSurfaces(ground)
    return terrain
  }

  public hookSurfaces(ground: readonly THREE.Object3D[]): void {
    for (const object of ground) {
      object.traverse(child => {
        if (!(child instanceof THREE.Mesh) || !isGroundMaterial(child.material)) {
          return
        }
        if (isRoadMaterial(child.material.name)) {
          this._hook(child.material, { key: 'road-plastic-v2', uniforms: this._uniforms, declarations: roadDeclarations, map: roadMapFragment, normal: '', extras: false })
        } else if (ROCK_MATERIALS.includes(child.material.name) && child.material.map != null) {
          this._hook(child.material, { key: 'rock-v3', uniforms: this._uniforms, declarations: rockDeclarations, mapDeclarations: rockMapDeclarations, map: rockMapFragment, normal: rockNormalFragment, extras: false })
        }
      })
    }
  }

  public coverage(x: number, z: number, layer: number): number {
    return sampleSplat(this.splat, x, z, layer)
  }

  private _hookLayer(material: GroundMaterial, layer: number): void {
    this._hook(material, { key: `terrain-${layer}-v4`, uniforms: this._uniforms, declarations: fragmentDeclarations, map: mapFragment(layer), normal: normalFragment, extras: true })
  }

  private _hook(material: GroundMaterial, hook: Hook): void {
    if (this._hooked.has(material)) {
      return
    }
    this._hooked.add(material)
    excludeFromBatching(material)
    const previous = material.onBeforeCompile
    const key = material.customProgramCacheKey()
    material.onBeforeCompile = (shader, renderer) => {
      previous.call(material, shader, renderer)
      Object.assign(shader.uniforms, hook.uniforms)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${hook.declarations}`)
        .replace('#include <map_pars_fragment>', `#include <map_pars_fragment>\n${hook.mapDeclarations ?? ''}`)
        .replace('#include <map_fragment>', hook.map)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${roughnessFragment}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${hook.normal}`)
      if (hook.extras) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${emissiveFragment}`)
      }
    }
    material.customProgramCacheKey = () => `${key}:${hook.key}`
    material.needsUpdate = true
  }

  public update(sun: THREE.DirectionalLight | null): void {
    if (sun == null) {
      this._sunColor.setRGB(0, 0, 0)
      return
    }
    this._sunDirection.subVectors(sun.position, sun.target.position).normalize()
    this._sunColor.copy(sun.color).multiplyScalar(this._sunDirection.y > 0 ? sun.intensity : 0)
  }

  public dispose(): void {
    this._splatTexture.dispose()
    this._proximityTexture.dispose()
    disposeGroundTextures(this._textures)
  }
}
