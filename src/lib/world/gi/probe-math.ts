import * as THREE from 'three'

const goldenRatioConjugate = (Math.sqrt(5) - 1) / 2

const signNotZero = (value: number): number => (value >= 0 ? 1 : -1)

export const octahedralEncode = (direction: THREE.Vector3): THREE.Vector2 => {
  const scale = 1 / (Math.abs(direction.x) + Math.abs(direction.y) + Math.abs(direction.z))
  const encoded = new THREE.Vector2(direction.x * scale, direction.y * scale)
  if (direction.z < 0) {
    encoded.set((1 - Math.abs(encoded.y)) * signNotZero(encoded.x), (1 - Math.abs(encoded.x)) * signNotZero(encoded.y))
  }
  return encoded
}

export const octahedralDecode = (encoded: THREE.Vector2): THREE.Vector3 => {
  const direction = new THREE.Vector3(encoded.x, encoded.y, 1 - Math.abs(encoded.x) - Math.abs(encoded.y))
  if (direction.z < 0) {
    direction.set((1 - Math.abs(encoded.y)) * signNotZero(encoded.x), (1 - Math.abs(encoded.x)) * signNotZero(encoded.y), direction.z)
  }
  return direction.normalize()
}

export const sphericalFibonacci = (index: number, count: number): THREE.Vector3 => {
  const azimuth = 2 * Math.PI * ((index * goldenRatioConjugate) % 1)
  const cosine = 1 - (2 * index + 1) / count
  const sine = Math.sqrt(Math.max(0, 1 - cosine * cosine))
  return new THREE.Vector3(Math.cos(azimuth) * sine, Math.sin(azimuth) * sine, cosine)
}

export const wrapBorderTexel = (x: number, y: number, size: number): { x: number; y: number } => {
  const last = size - 1
  const borderX = x === 0 || x === last
  const borderY = y === 0 || y === last
  if (borderX && borderY) {
    return { x: x === 0 ? last - 1 : 1, y: y === 0 ? last - 1 : 1 }
  }
  if (borderX) {
    return { x: x === 0 ? 1 : last - 1, y: last - y }
  }
  if (borderY) {
    return { x: last - x, y: y === 0 ? 1 : last - 1 }
  }
  return { x, y }
}

export const texelDirection = (x: number, y: number, size: number): THREE.Vector3 => {
  const texel = wrapBorderTexel(x, y, size)
  return octahedralDecode(new THREE.Vector2(((texel.x - 0.5) / (size - 2)) * 2 - 1, ((texel.y - 0.5) / (size - 2)) * 2 - 1))
}

export const octahedralShader = `
vec2 islandSignNotZero(vec2 value) {
  return vec2(value.x >= 0.0 ? 1.0 : -1.0, value.y >= 0.0 ? 1.0 : -1.0);
}
vec2 islandOctahedralEncode(vec3 direction) {
  vec2 encoded = direction.xy / (abs(direction.x) + abs(direction.y) + abs(direction.z));
  return direction.z < 0.0 ? (1.0 - abs(encoded.yx)) * islandSignNotZero(encoded) : encoded;
}
vec3 islandOctahedralDecode(vec2 encoded) {
  vec3 direction = vec3(encoded, 1.0 - abs(encoded.x) - abs(encoded.y));
  if (direction.z < 0.0) {
    direction.xy = (1.0 - abs(encoded.yx)) * islandSignNotZero(encoded);
  }
  return normalize(direction);
}`

export const texelDirectionShader = `
ivec2 islandWrapBorderTexel(ivec2 texel, int size) {
  int last = size - 1;
  bool borderX = texel.x == 0 || texel.x == last;
  bool borderY = texel.y == 0 || texel.y == last;
  if (borderX && borderY) {
    return ivec2(texel.x == 0 ? last - 1 : 1, texel.y == 0 ? last - 1 : 1);
  }
  if (borderX) {
    return ivec2(texel.x == 0 ? 1 : last - 1, last - texel.y);
  }
  if (borderY) {
    return ivec2(last - texel.x, texel.y == 0 ? 1 : last - 1);
  }
  return texel;
}
vec3 islandTexelDirection(ivec2 texel, int size) {
  vec2 wrapped = vec2(islandWrapBorderTexel(texel, size));
  return islandOctahedralDecode((wrapped - 0.5) / float(size - 2) * 2.0 - 1.0);
}`

export const sphericalFibonacciShader = `
vec3 islandSphericalFibonacci(float index, float count) {
  float azimuth = 6.28318530718 * fract(index * ${goldenRatioConjugate.toFixed(10)});
  float cosine = 1.0 - (2.0 * index + 1.0) / count;
  float sine = sqrt(max(0.0, 1.0 - cosine * cosine));
  return vec3(cos(azimuth) * sine, sin(azimuth) * sine, cosine);
}`
