import * as THREE from 'three'

export type GroundTextures = { ground: THREE.DataArrayTexture; sand: THREE.DataArrayTexture }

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
vec3 gVoronoi(vec2 uv, float period, float jitter, float rounding) {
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
        float distanceToEdge = dot(0.5 * (nearestOffset + r), normalize(delta));
        float corner = max(0.0, rounding - abs(distanceToEdge - edge));
        edge = min(edge, distanceToEdge) - 0.25 * corner * corner / rounding;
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
        best = Stone(height, 1.0 - smoothstep(0.86, 1.0, r), gHash4(wrapped + seed + 11.0), r);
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
  float clump = gFbm(uv, 9.0, 5);
  float flecks = gFbm(uv + 0.31, 65.0, 4);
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
      roughness = mix(roughness, mix(0.89, 0.99, grain.id.w), grain.mask);
    }
  }
  Stone shell = gStones(uv, 24.0, 0.18, 0.9, 0.085, 23.0);
  if (shell.mask > 0.0) {
    float bands = 0.96 + 0.04 * sin(shell.rim * 9.0 + shell.id.z * 6.0);
    vec3 shellColor = mix(gSrgb(228.0, 214.0, 194.0), gSrgb(206.0, 162.0, 134.0), shell.id.x * 0.8) * bands;
    float shellHeight = 0.42 + 0.18 * shell.height;
    if (shellHeight > height - 0.1) {
      albedo = mix(albedo, shellColor, shell.mask);
      height = mix(height, shellHeight, shell.mask);
      roughness = mix(roughness, 0.78, shell.mask);
    }
  }
  Stone pebble = gStones(uv + 0.37, 40.0, 0.14, 0.9, 0.075, 59.0);
  if (pebble.mask > 0.0) {
    vec3 pebbleColor = mix(gSrgb(128.0, 118.0, 108.0), gSrgb(176.0, 150.0, 120.0), pebble.id.x) * mix(0.68, 1.05, pebble.height) * (0.9 + 0.2 * gNoise(uv + pebble.id.xy, 900.0));
    albedo = mix(albedo, pebbleColor, pebble.mask);
    height = mix(height, 0.5 + 0.4 * pebble.height, pebble.mask);
    roughness = mix(roughness, 0.84, pebble.mask);
  }
  float sediment = smoothstep(0.46, 0.76, 0.6 * flecks + 0.4 * clump);
  albedo *= mix(vec3(0.96, 0.95, 0.95), vec3(0.77, 0.72, 0.64), sediment);
  height = clamp(height + 0.09 * (flecks - 0.5), 0.0, 1.0);
}
`

const pebbles = `
vec3 gravelColor(float shade, float mineral) {
  vec3 rust = mix(gSrgb(69.0, 19.0, 13.0), gSrgb(155.0, 55.0, 40.0), shade);
  return mix(rust, gSrgb(185.0, 100.0, 77.0), smoothstep(0.89, 1.0, mineral));
}
void groundMaterial(vec2 uv, out vec3 albedo, out float height, out float roughness) {
  vec2 warp = vec2(gFbm(uv, 24.0, 4), gFbm(uv + 0.37, 24.0, 4)) - 0.5;
  vec2 p = uv + 0.014 * warp;
  float grain = gNoise(uv, 680.0);
  float dust = gFbm(uv, 135.0, 3);
  float packing = gFbm(uv, 6.0, 4);
  albedo = mix(gSrgb(50.0, 14.0, 9.0), gSrgb(108.0, 39.0, 26.0), dust);
  height = 0.12 + 0.12 * dust;
  roughness = 0.95;
  Stone fines = gStones(p, 103.0, 0.61, 0.94, 0.94, 7.0);
  albedo = mix(albedo, gravelColor(fines.id.x, fines.id.y), fines.mask * 0.92);
  height += 0.23 * fines.height * fines.mask;
  vec3 stone = gVoronoi(p, 44.0, 1.0, 0.21);
  float edge = stone.x + (dust - 0.5) * 0.16 - 0.17 * stone.z;
  float mask = smoothstep(0.0, 0.055, edge) * smoothstep(0.24, 0.43, packing + 0.42 * (stone.y - 0.5));
  float bevel = smoothstep(0.0, 0.17, edge);
  float facets = gRidged(uv + stone.yz, 54.0, 3);
  vec3 chip = gravelColor(stone.y, stone.z) * (0.73 + 0.18 * bevel + 0.28 * facets);
  albedo = mix(albedo, chip, mask) * (0.78 + 0.44 * grain);
  height = mix(height, 0.34 + 0.12 * bevel + 0.19 * facets + 0.09 * stone.y, mask) + 0.045 * grain;
  roughness = mix(roughness, 0.72 + 0.16 * stone.z, mask);
}
`

type LayerSource = { glsl: string; relief: number; macro: number }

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
vec3 encodeSrgb(vec3 color) {
  return mix(color * 12.92, 1.055 * pow(color, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, color));
}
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
  vec3 normal = normalize(vec3(-vec2(dx, dy) * relief * 5.0, 1.0));
  float center = heightAt(vec2(0.0));
  float occlusion = 0.0;
  for (int n = 0; n < 12; ++n) {
    float angle = float(n) * 2.39996;
    float radius = 2.0 + float(n) * 1.6;
    occlusion += max(heightAt(vec2(cos(angle), sin(angle)) * radius) - center, 0.0);
  }
  float ao = clamp(1.0 - occlusion / 12.0 * relief * 1.2, 0.25, 1.0);
  gl_FragColor = vec4(encodeSrgb(vec3(normal.xy * 0.5 + 0.5, texture2D(roughnessMap, vUv).r)), ao);
}
`

const createArrayTexture = (pixels: Uint8Array, size: number, depth: number, anisotropy: number): THREE.DataArrayTexture => {
  const texture = new THREE.DataArrayTexture(pixels, size, size, depth)
  texture.format = THREE.RGBAFormat
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = anisotropy
  texture.needsUpdate = true
  return texture
}

const bakeLayers = (renderer: THREE.WebGLRenderer, layers: readonly LayerSource[], size: number): THREE.DataArrayTexture => {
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
  const pixels = new Uint8Array(layerBytes * layers.length * 2)
  const layerPixels = (layer: number) => pixels.subarray(layerBytes * layer, layerBytes * (layer + 1))
  try {
    renderer.autoClear = false
    layers.forEach((source, layer) => {
      const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader: materialShader(source.glsl), uniforms: { mode: { value: 0 } } })
      quad.material = material
      renderer.setRenderTarget(heightTarget)
      renderer.render(scene, camera)
      renderer.readRenderTargetPixels(heightTarget, 0, 0, size, size, layerPixels(layer))
      material.uniforms.mode.value = 1
      renderer.setRenderTarget(roughnessTarget)
      renderer.render(scene, camera)
      material.dispose()
      surfaceMaterial.uniforms.relief.value = source.relief
      surfaceMaterial.uniforms.macro.value = source.macro
      quad.material = surfaceMaterial
      renderer.setRenderTarget(surfaceTarget)
      renderer.render(scene, camera)
      renderer.readRenderTargetPixels(surfaceTarget, 0, 0, size, size, layerPixels(layers.length + layer))
    })
    return createArrayTexture(pixels, size, layers.length * 2, anisotropy)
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

export const bakeGroundTextures = (renderer: THREE.WebGLRenderer): GroundTextures => ({
  ground: bakeLayers(renderer, [{ glsl: pebbles, relief: 1.1, macro: 0.28 }], SIZE),
  sand: bakeLayers(renderer, [{ glsl: sand, relief: 0.6, macro: 0.2 }], SAND_SIZE),
})

export const disposeGroundTextures = (textures: GroundTextures): void => {
  textures.ground.dispose()
  textures.sand.dispose()
}
