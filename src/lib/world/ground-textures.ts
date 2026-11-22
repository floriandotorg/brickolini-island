import * as THREE from 'three'

export const GROUND_TEXTURE_NAMES = ['pebbles', 'dirt'] as const
export type GroundTextureName = (typeof GROUND_TEXTURE_NAMES)[number]
type BakedLayers = { albedo: THREE.DataArrayTexture; surface: THREE.DataArrayTexture }
export type GroundTextures = BakedLayers & { sandAlbedo: THREE.DataArrayTexture; sandSurface: THREE.DataArrayTexture }

const SIZE = 1024
const SAND_SIZE = 2048

const library = `
float gHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec2 gHash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
vec4 gHash4(vec2 p) {
  vec4 q = fract(vec4(p.xyxy) * vec4(0.1031, 0.103, 0.0973, 0.1099));
  q += dot(q, q.wzxy + 33.33);
  return fract((q.xxyz + q.yzzw) * q.zywx);
}
float gNoise(vec2 uv, float period) {
  vec2 p = uv * period;
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = gHash(mod(i, period));
  float b = gHash(mod(i + vec2(1.0, 0.0), period));
  float c = gHash(mod(i + vec2(0.0, 1.0), period));
  float d = gHash(mod(i + vec2(1.0, 1.0), period));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float gFbm(vec2 uv, float period, int octaves) {
  float value = 0.0;
  float amplitude = 0.5;
  float total = 0.0;
  for (int n = 0; n < 8; ++n) {
    if (n >= octaves) {
      break;
    }
    value += amplitude * gNoise(uv + float(n) * 0.173, period);
    total += amplitude;
    period *= 2.0;
    amplitude *= 0.5;
  }
  return value / total;
}
float gRidged(vec2 uv, float period, int octaves) {
  float value = 0.0;
  float amplitude = 0.5;
  float total = 0.0;
  for (int n = 0; n < 8; ++n) {
    if (n >= octaves) {
      break;
    }
    value += amplitude * (1.0 - abs(gNoise(uv + float(n) * 0.311, period) * 2.0 - 1.0));
    total += amplitude;
    period *= 2.0;
    amplitude *= 0.5;
  }
  return value / total;
}
vec3 gVoronoi(vec2 uv, float period, float jitter) {
  vec2 p = uv * period;
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 nearestOffset = vec2(0.0);
  vec2 nearestCell = vec2(0.0);
  float nearest = 8.0;
  for (int y = -1; y <= 1; ++y) {
    for (int x = -1; x <= 1; ++x) {
      vec2 g = vec2(float(x), float(y));
      vec2 r = g + 0.5 + (gHash2(mod(i + g, period)) - 0.5) * jitter - f;
      float d = dot(r, r);
      if (d < nearest) {
        nearest = d;
        nearestOffset = r;
        nearestCell = mod(i + g, period);
      }
    }
  }
  float edge = 8.0;
  for (int y = -2; y <= 2; ++y) {
    for (int x = -2; x <= 2; ++x) {
      vec2 g = vec2(float(x), float(y));
      vec2 r = g + 0.5 + (gHash2(mod(i + g, period)) - 0.5) * jitter - f;
      vec2 delta = r - nearestOffset;
      if (dot(delta, delta) > 0.00001) {
        edge = min(edge, dot(0.5 * (nearestOffset + r), normalize(delta)));
      }
    }
  }
  return vec3(edge, gHash(nearestCell + 7.31), gHash(nearestCell + 3.17));
}
vec2 gRotate(vec2 v, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
}
struct Stone { float height; float mask; vec4 id; float rim; };
Stone gStones(vec2 uv, float period, float radius, float spread, float coverage, float seed) {
  vec2 p = uv * period;
  vec2 i = floor(p);
  Stone best = Stone(0.0, 0.0, vec4(0.0), 0.0);
  for (int y = -1; y <= 1; ++y) {
    for (int x = -1; x <= 1; ++x) {
      vec2 cell = i + vec2(float(x), float(y));
      vec2 wrapped = mod(cell, period);
      vec4 h = gHash4(wrapped + seed);
      if (h.w > coverage) {
        continue;
      }
      vec2 center = cell + 0.5 + (h.xy - 0.5) * spread;
      vec2 local = gRotate(p - center, h.z * 6.2832);
      vec2 radii = radius * vec2(0.75 + 0.5 * h.x, 0.55 + 0.35 * h.y);
      float wobble = 1.0 + 0.12 * (gNoise(uv + h.xy, period * 3.0) - 0.5);
      float r = length(local / radii) * wobble;
      if (r >= 1.0) {
        continue;
      }
      float dome = sqrt(1.0 - r * r);
      float height = dome * (0.55 + 0.45 * h.y) + h.w * 0.15;
      if (height > best.height) {
        best = Stone(height, smoothstep(1.0, 0.86, r), gHash4(wrapped + seed + 11.0), r);
      }
    }
  }
  return best;
}
vec3 gSrgb(float r, float g, float b) {
  return vec3(r, g, b) / 255.0;
}
`

const sand = `
vec3 sandGrainColor(vec4 id) {
  vec3 color = mix(gSrgb(226.0, 194.0, 142.0), gSrgb(242.0, 220.0, 178.0), id.x);
  color = mix(color, gSrgb(220.0, 170.0, 126.0), step(0.8, id.y) * 0.75);
  color = mix(color, gSrgb(198.0, 152.0, 98.0), step(0.9, id.z) * 0.8);
  color = mix(color, gSrgb(248.0, 244.0, 234.0), step(0.93, id.w));
  color = mix(color, gSrgb(74.0, 68.0, 64.0), step(0.97, fract(id.x * 7.31 + id.z * 3.7)));
  return color;
}
void groundMaterial(vec2 uv, out vec3 albedo, out float height, out float roughness) {
  float clump = gFbm(uv, 6.0, 5);
  float dust = gNoise(uv, 1600.0);
  albedo = mix(gSrgb(192.0, 158.0, 108.0), gSrgb(214.0, 182.0, 132.0), clump) * (0.94 + 0.12 * dust);
  height = 0.1 * clump + 0.04 * dust;
  roughness = 0.97;
  Stone grains[3] = Stone[3](gStones(uv, 560.0, 0.66, 0.7, 1.0, 3.0), gStones(uv + 0.0013, 880.0, 0.64, 0.8, 1.0, 17.0), gStones(uv + 0.0007, 1300.0, 0.62, 0.8, 0.95, 41.0));
  float scales[3] = float[3](1.0, 0.75, 0.55);
  for (int n = 0; n < 3; ++n) {
    Stone grain = grains[n];
    float grainHeight = 0.22 + 0.14 * clump + grain.height * scales[n] * 0.3;
    if (grain.mask > 0.0 && grainHeight > height) {
      vec3 color = sandGrainColor(grain.id) * mix(0.86, 1.03, smoothstep(0.0, 0.85, grain.height));
      albedo = mix(albedo, color, grain.mask);
      height = mix(height, grainHeight, grain.mask);
      roughness = mix(roughness, mix(0.58, 0.92, grain.id.w), grain.mask);
    }
  }
  Stone shell = gStones(uv, 24.0, 0.15, 0.8, 0.05, 23.0);
  if (shell.mask > 0.0) {
    float bands = 0.96 + 0.04 * sin(shell.rim * 9.0 + shell.id.z * 6.0);
    vec3 shellColor = mix(gSrgb(228.0, 214.0, 194.0), gSrgb(206.0, 162.0, 134.0), shell.id.x * 0.8) * bands;
    float shellHeight = 0.42 + 0.18 * shell.height;
    if (shellHeight > height - 0.1) {
      albedo = mix(albedo, shellColor, shell.mask);
      height = mix(height, shellHeight, shell.mask);
      roughness = mix(roughness, 0.42, shell.mask);
    }
  }
  Stone pebble = gStones(uv + 0.37, 40.0, 0.12, 0.8, 0.045, 59.0);
  if (pebble.mask > 0.0) {
    vec3 pebbleColor = mix(gSrgb(128.0, 118.0, 108.0), gSrgb(176.0, 150.0, 120.0), pebble.id.x) * mix(0.68, 1.05, pebble.height) * (0.9 + 0.2 * gNoise(uv + pebble.id.xy, 900.0));
    albedo = mix(albedo, pebbleColor, pebble.mask);
    height = mix(height, 0.5 + 0.4 * pebble.height, pebble.mask);
    roughness = mix(roughness, 0.6, pebble.mask);
  }
  height = clamp(height, 0.0, 1.0);
}
`

const pebbles = `
vec3 pebbleColor(vec4 id) {
  vec3 color = mix(gSrgb(150.0, 52.0, 36.0), gSrgb(184.0, 82.0, 56.0), id.x);
  color = mix(color, gSrgb(112.0, 34.0, 28.0), step(0.72, id.y));
  color = mix(color, gSrgb(196.0, 120.0, 92.0), step(0.9, id.z));
  color = mix(color, gSrgb(132.0, 116.0, 108.0), step(0.96, id.w));
  return color;
}
void groundMaterial(vec2 uv, out vec3 albedo, out float height, out float roughness) {
  float fine = gNoise(uv, 400.0);
  albedo = mix(gSrgb(78.0, 38.0, 28.0), gSrgb(110.0, 62.0, 44.0), gFbm(uv, 64.0, 3)) * (0.8 + 0.3 * fine);
  height = 0.1 * gFbm(uv, 64.0, 3);
  roughness = 0.95;
  Stone big = gStones(uv, 18.0, 0.62, 0.5, 0.95, 0.0);
  Stone small = gStones(uv + 0.031, 34.0, 0.6, 0.6, 0.9, 37.0);
  Stone tiny = gStones(uv + 0.017, 70.0, 0.55, 0.7, 0.8, 71.0);
  Stone stones[3] = Stone[3](big, small, tiny);
  float scales[3] = float[3](1.0, 0.72, 0.42);
  for (int n = 0; n < 3; ++n) {
    Stone stone = stones[n];
    float stoneHeight = 0.1 + stone.height * scales[n] * 0.9;
    if (stone.mask > 0.0 && stoneHeight > height) {
      vec3 color = pebbleColor(stone.id);
      float speckle = gNoise(uv + stone.id.xy, 260.0);
      color *= 0.86 + 0.24 * speckle;
      color *= mix(0.7, 1.08, smoothstep(0.0, 0.7, stone.height));
      albedo = mix(albedo, color, stone.mask);
      height = mix(height, stoneHeight, stone.mask);
      roughness = mix(roughness, mix(0.5, 0.75, stone.id.w), stone.mask);
    }
  }
}
`

const dirt = `
void groundMaterial(vec2 uv, out vec3 albedo, out float height, out float roughness) {
  float broad = gFbm(uv, 5.0, 5);
  float mottled = gFbm(uv + 2.1, 16.0, 4);
  float grain = gNoise(uv, 480.0);
  float coarseGrain = gNoise(uv + 0.5, 160.0);
  vec3 crack = gVoronoi(uv + (vec2(gFbm(uv, 8.0, 3), gFbm(uv + 4.0, 8.0, 3)) - 0.5) * 0.08, 6.0, 0.9);
  float dryArea = smoothstep(0.6, 0.72, gFbm(uv + 8.0, 3.0, 3));
  float crackLine = (1.0 - smoothstep(0.0, 0.012, crack.x)) * dryArea;
  albedo = mix(gSrgb(160.0, 118.0, 66.0), gSrgb(188.0, 148.0, 92.0), broad);
  albedo = mix(albedo, gSrgb(132.0, 96.0, 56.0), smoothstep(0.45, 0.75, mottled) * 0.55);
  albedo = mix(albedo, albedo * vec3(1.08, 1.06, 1.02), dryArea * 0.5);
  albedo *= 0.88 + 0.14 * grain + 0.1 * coarseGrain;
  albedo = mix(albedo, albedo * 0.7, crackLine);
  height = 0.4 + 0.22 * broad + 0.12 * mottled + 0.05 * grain + 0.06 * coarseGrain - 0.12 * crackLine;
  roughness = 0.93;
  for (int n = 0; n < 2; ++n) {
    Stone pebble = gStones(uv + float(n) * 0.37, n == 0 ? 26.0 : 60.0, n == 0 ? 0.3 : 0.38, 0.8, n == 0 ? 0.12 : 0.25, 5.0 + float(n) * 13.0);
    if (pebble.mask > 0.0) {
      vec3 color = mix(gSrgb(132.0, 100.0, 70.0), gSrgb(196.0, 170.0, 130.0), pebble.id.x);
      color = mix(color, gSrgb(150.0, 70.0, 50.0), step(0.85, pebble.id.y));
      color *= mix(0.7, 1.05, pebble.height) * (0.9 + 0.2 * gNoise(uv + pebble.id.xy, 300.0));
      float stoneHeight = 0.55 + 0.3 * pebble.height;
      if (stoneHeight > height) {
        albedo = mix(albedo, color, pebble.mask);
        height = mix(height, stoneHeight, pebble.mask);
        roughness = mix(roughness, 0.75, pebble.mask);
      }
    }
  }
  height = clamp(height, 0.0, 1.0);
}
`

type LayerSource = { glsl: string; relief: number; macro: number }

const sandSource: LayerSource = { glsl: sand, relief: 2.2, macro: 0.4 }

const sources: Record<GroundTextureName, LayerSource> = {
  pebbles: { glsl: pebbles, relief: 5.0, macro: 0.3 },
  dirt: { glsl: dirt, relief: 2.4, macro: 0.5 },
}

const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'

const materialShader = (glsl: string) => `
uniform int mode;
varying vec2 vUv;
${library}
${glsl}
void main() {
  vec3 albedo;
  float height;
  float roughness;
  groundMaterial(fract(vUv), albedo, height, roughness);
  gl_FragColor = mode == 0 ? vec4(clamp(albedo, 0.0, 1.0), height) : vec4(roughness, 0.0, 0.0, 1.0);
}
`

const surfaceShader = `
uniform sampler2D heightMap;
uniform sampler2D roughnessMap;
uniform float relief;
uniform float macro;
uniform float texel;
varying vec2 vUv;
float heightAt(vec2 offset) {
  return texture2D(heightMap, vUv + offset * texel).a;
}
void main() {
  float dx = (heightAt(vec2(1.0, 0.0)) - heightAt(vec2(-1.0, 0.0))) * 0.5 + (heightAt(vec2(2.0, 0.0)) - heightAt(vec2(-2.0, 0.0))) * 0.125;
  float dy = (heightAt(vec2(0.0, 1.0)) - heightAt(vec2(0.0, -1.0))) * 0.5 + (heightAt(vec2(0.0, 2.0)) - heightAt(vec2(0.0, -2.0))) * 0.125;
  for (int n = 2; n <= 5; ++n) {
    float radius = exp2(float(n));
    dx += macro * (heightAt(vec2(radius, 0.0)) - heightAt(vec2(-radius, 0.0))) / 16.0;
    dy += macro * (heightAt(vec2(0.0, radius)) - heightAt(vec2(0.0, -radius))) / 16.0;
  }
  vec3 normal = normalize(vec3(-dx * relief * 40.0, -dy * relief * 40.0, 1.0));
  float center = heightAt(vec2(0.0));
  float occlusion = 0.0;
  for (int n = 0; n < 12; ++n) {
    float angle = float(n) * 2.39996;
    float radius = 2.0 + float(n) * 1.6;
    occlusion += max(heightAt(vec2(cos(angle), sin(angle)) * radius) - center, 0.0);
  }
  float ao = clamp(1.0 - occlusion / 12.0 * relief * 1.2, 0.25, 1.0);
  gl_FragColor = vec4(normal.xy * 0.5 + 0.5, texture2D(roughnessMap, vUv).r, ao);
}
`

const createArrayTexture = (pixels: Uint8Array, size: number, depth: number, colorSpace: THREE.ColorSpace, anisotropy: number): THREE.DataArrayTexture => {
  const texture = new THREE.DataArrayTexture(pixels, size, size, depth)
  texture.format = THREE.RGBAFormat
  texture.colorSpace = colorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = anisotropy
  texture.needsUpdate = true
  return texture
}

const bakeLayers = (renderer: THREE.WebGLRenderer, layers: readonly LayerSource[], size: number): BakedLayers => {
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
  quad.frustumCulled = false
  scene.add(quad)
  const targetOptions = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } as const
  const heightTarget = new THREE.WebGLRenderTarget(size, size, targetOptions)
  const roughnessTarget = new THREE.WebGLRenderTarget(size, size, targetOptions)
  const surfaceTarget = new THREE.WebGLRenderTarget(size, size, targetOptions)
  const surfaceMaterial = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: surfaceShader,
    uniforms: { heightMap: { value: heightTarget.texture }, roughnessMap: { value: roughnessTarget.texture }, relief: { value: 1 }, macro: { value: 0 }, texel: { value: 1 / size } },
  })
  const anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy())
  const previousTarget = renderer.getRenderTarget()
  const previousAutoClear = renderer.autoClear
  const layerBytes = size * size * 4
  const albedo = new Uint8Array(layerBytes * layers.length)
  const surface = new Uint8Array(layerBytes * layers.length)
  try {
    renderer.autoClear = false
    layers.forEach((source, layer) => {
      const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader: materialShader(source.glsl), uniforms: { mode: { value: 0 } } })
      quad.material = material
      renderer.setRenderTarget(heightTarget)
      renderer.render(scene, camera)
      renderer.readRenderTargetPixels(heightTarget, 0, 0, size, size, albedo.subarray(layerBytes * layer, layerBytes * (layer + 1)))
      material.uniforms.mode.value = 1
      renderer.setRenderTarget(roughnessTarget)
      renderer.render(scene, camera)
      material.dispose()
      surfaceMaterial.uniforms.relief.value = source.relief
      surfaceMaterial.uniforms.macro.value = source.macro
      quad.material = surfaceMaterial
      renderer.setRenderTarget(surfaceTarget)
      renderer.render(scene, camera)
      renderer.readRenderTargetPixels(surfaceTarget, 0, 0, size, size, surface.subarray(layerBytes * layer, layerBytes * (layer + 1)))
    })
    return { albedo: createArrayTexture(albedo, size, layers.length, THREE.SRGBColorSpace, anisotropy), surface: createArrayTexture(surface, size, layers.length, THREE.NoColorSpace, anisotropy) }
  } finally {
    renderer.autoClear = previousAutoClear
    renderer.setRenderTarget(previousTarget)
    heightTarget.dispose()
    roughnessTarget.dispose()
    surfaceTarget.dispose()
    surfaceMaterial.dispose()
    quad.geometry.dispose()
  }
}

export const bakeGroundTextures = (renderer: THREE.WebGLRenderer): GroundTextures => {
  const ground = bakeLayers(
    renderer,
    GROUND_TEXTURE_NAMES.map(name => sources[name]),
    SIZE,
  )
  const sandLayers = bakeLayers(renderer, [sandSource], SAND_SIZE)
  return { ...ground, sandAlbedo: sandLayers.albedo, sandSurface: sandLayers.surface }
}

export const disposeGroundTextures = (textures: GroundTextures): void => {
  textures.albedo.dispose()
  textures.surface.dispose()
  textures.sandAlbedo.dispose()
  textures.sandSurface.dispose()
}
