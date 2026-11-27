import * as THREE from 'three'
import type { Sky } from 'three/addons/objects/Sky.js'
import type { SkyMood } from '../sky-color.ts'

export const worldLight = { value: new THREE.Color(1, 1, 1) }

const MOONLIGHT = new THREE.Color(0.07, 0.1, 0.185)
const SKY_BLUE = new THREE.Color(0.7, 0.85, 1)
const HUE_AXIS = new THREE.Vector3(1, 1, 1).normalize()
const LIGHT_TINT = 0.3
const GLARE_LIGHT = 0.3

const rotated = new THREE.Vector3()
const tint = new THREE.Color()
const vivid = new THREE.Color()
const SKY_VIVID = new THREE.Color(0.5, 0.88, 1.6)

export const tintColor = (color: THREE.Color, hue: number): THREE.Color => {
  rotated.set(color.r, color.g, color.b).applyAxisAngle(HUE_AXIS, hue)
  return color.setRGB(Math.max(rotated.x, 0), Math.max(rotated.y, 0), Math.max(rotated.z, 0))
}

export const luminance = (color: THREE.Color): number => color.r * 0.2126 + color.g * 0.7152 + color.b * 0.0722

export const dusk = (night: number): number => 1 - (1 - night) ** 2

const saturate = (color: THREE.Color, hue: number): THREE.Color => {
  const tinted = Math.min(1, Math.abs(hue) * 2) * 0.6
  const brightness = luminance(color)
  tintColor(vivid.copy(SKY_VIVID), hue).multiplyScalar(brightness / luminance(vivid))
  return tintColor(color, hue).lerp(vivid, tinted)
}

export const moodLight = (mood: SkyMood, target: THREE.Color): THREE.Color => {
  saturate(tint.copy(SKY_BLUE), mood.hue)
  target
    .setRGB(1, 1, 1)
    .lerp(MOONLIGHT, dusk(mood.night))
    .multiplyScalar(1 + mood.glare * GLARE_LIGHT)
  target.r *= THREE.MathUtils.lerp(1, tint.r / SKY_BLUE.r, LIGHT_TINT)
  target.g *= THREE.MathUtils.lerp(1, tint.g / SKY_BLUE.g, LIGHT_TINT)
  target.b *= THREE.MathUtils.lerp(1, tint.b / SKY_BLUE.b, LIGHT_TINT)
  return target
}

export const moodSkyColor = (color: THREE.Color, mood: SkyMood): THREE.Color => saturate(color, mood.hue).multiply(tint.setRGB(1, 1, 1).lerp(MOONLIGHT, dusk(mood.night)))

const declarations = /* glsl */ `
uniform float skyHue;
uniform float skyNight;
uniform float skyGlare;
uniform float skyTime;
uniform float islandSkyExposure;
uniform float islandSkyLimit;

vec3 skyTint( vec3 color ) {
  const vec3 axis = vec3( 0.57735 );
  float c = cos( skyHue );
  float s = sin( skyHue );
  return max( color * c + cross( axis, color ) * s + axis * dot( axis, color ) * ( 1.0 - c ), 0.0 );
}

float skyHash( vec3 p ) {
  p = fract( p * 0.1031 );
  p += dot( p, p.zyx + 31.32 );
  return fract( ( p.x + p.y ) * p.z );
}

float skyStars( vec3 direction ) {
  vec3 p = direction * 170.0;
  vec3 cell = floor( p );
  float seed = skyHash( cell );
  vec3 center = vec3( skyHash( cell + 1.7 ), skyHash( cell + 5.3 ), skyHash( cell + 9.1 ) ) * 0.4 + 0.3;
  float spot = 1.0 - smoothstep( 0.05, 0.3, length( fract( p ) - center ) );
  float twinkle = 0.7 + 0.3 * sin( skyTime * ( 1.2 + seed * 2.5 ) + seed * 40.0 );
  return step( 0.965, seed ) * spot * twinkle * ( 0.35 + 0.65 * fract( seed * 71.0 ) );
}
`

const composition = /* glsl */ `
vec3 skyColor = min( texColor * islandSkyExposure, vec3( islandSkyLimit ) );
float skyLuma = dot( skyColor, vec3( 0.2126, 0.7152, 0.0722 ) );
float skyTinted = clamp( abs( skyHue ) * 2.0, 0.0, 1.0 ) * 0.8 * ( 1.0 - smoothstep( 6.0, 12.0, skyLuma ) );
skyColor = mix( skyTint( skyColor ), skyTint( vec3( 0.12, 0.42, 1.25 ) ) * min( skyLuma, 1.6 ), skyTinted );
skyColor = mix( skyColor, vec3( skyLuma ), skyGlare * 0.45 ) * ( 1.0 + skyGlare * 0.7 );
if ( skyNight > 0.0 ) {
  float height = clamp( direction.y, 0.0, 1.0 );
  vec3 night = skyTint( mix( vec3( 0.036, 0.06, 0.125 ), vec3( 0.004, 0.009, 0.032 ), pow( height, 0.45 ) ) );
  night = mix( night, skyTint( vec3( 0.03, 0.043, 0.075 ) ), skyCloud * 0.85 );
  float clear = ( 1.0 - skyCloud ) * smoothstep( 0.02, 0.22, direction.y );
  night += vec3( 0.8, 0.88, 1.0 ) * skyStars( direction ) * clear * 1.5 * smoothstep( 0.6, 1.0, skyNight );
  vec3 side = normalize( cross( vSunDirection, vec3( 0.0, 1.0, 0.001 ) ) );
  float moonDistance = length( direction - vSunDirection );
  float disc = 1.0 - smoothstep( 0.027, 0.03, moonDistance );
  float bite = 1.0 - smoothstep( 0.025, 0.028, length( direction - normalize( vSunDirection + side * 0.015 + vec3( 0.0, 0.007, 0.0 ) ) ) );
  float halo = exp( -moonDistance * 26.0 ) * 0.18 + exp( -moonDistance * 5.0 ) * 0.035;
  night += vec3( 0.86, 0.93, 1.0 ) * ( disc * ( 1.0 - bite * 0.94 ) * 3.2 + halo ) * ( 1.0 - skyCloud * 0.7 ) * smoothstep( 0.75, 1.0, skyNight );
  skyColor = min( skyColor, vec3( mix( islandSkyLimit, 1.0, smoothstep( 0.0, 0.6, skyNight ) ) ) ) * ( 1.0 - skyNight ) + night * smoothstep( 0.0, 0.9, skyNight );
}
gl_FragColor = vec4( skyColor, 1.0 );`

const replaceOnce = (source: string, search: string, replacement: string): string => {
  if (!source.includes(search)) {
    throw new Error('Unsupported sky shader')
  }
  return source.replace(search, replacement)
}

export const enhanceSky = (sky: Sky): void => {
  const material = sky.material
  Object.assign(material.uniforms, { skyHue: { value: 0 }, skyNight: { value: 0 }, skyGlare: { value: 0 }, skyTime: { value: 0 }, islandSkyExposure: { value: 0.3 }, islandSkyLimit: { value: 24 } })
  let fragment = material.fragmentShader
  fragment = replaceOnce(fragment, 'void main() {', `${declarations}\nvoid main() {\nfloat skyCloud = 0.0;`)
  fragment = replaceOnce(fragment, 'texColor = mix( texColor, cloudAerial, alpha );', 'texColor = mix( texColor, cloudAerial, alpha );\nskyCloud = alpha;')
  material.fragmentShader = replaceOnce(fragment, 'gl_FragColor = vec4( texColor, 1.0 );', composition)
}

export const applySkyMood = (sky: Sky, mood: SkyMood, time: number): void => {
  const uniforms = sky.material.uniforms
  uniforms.skyHue.value = mood.hue
  uniforms.skyNight.value = dusk(mood.night)
  uniforms.skyGlare.value = mood.glare
  uniforms.skyTime.value = time
}
