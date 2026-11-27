import { ShaderChunk } from 'three'

export const shadowFilterFunctions = `
#ifndef SHADOW_FILTER_MAP
#define SHADOW_FILTER_MAP
float filterShadowMap(sampler2DShadow shadowMap, vec3 coord, vec3 coordDx, vec3 coordDy, vec2 spacing, vec2 texel, float slopeLimit) {
  float determinant = coordDx.x * coordDy.y - coordDx.y * coordDy.x;
  vec2 depthSlope = abs(determinant) > 1e-14 ? vec2(coordDy.y * coordDx.z - coordDx.y * coordDy.z, coordDx.x * coordDy.z - coordDy.x * coordDx.z) / determinant : vec2(0.0);
  depthSlope = clamp(depthSlope * spacing, vec2(-slopeLimit), vec2(slopeLimit)) / spacing;
  float depth = coord.z - dot(abs(depthSlope), texel);
  float visibility = 0.0;
  for (int y = 0; y < 4; ++y) {
    for (int x = 0; x < 4; ++x) {
      vec2 offset = (vec2(x, y) - 1.5) * spacing;
      visibility += texture(shadowMap, vec3(coord.xy + offset, depth + dot(depthSlope, offset)));
    }
  }
  return visibility / 16.0;
}
#endif`

let installed = false

export const installSmoothShadowFilter = (): void => {
  if (installed) {
    return
  }
  installed = true
  const source = ShaderChunk.shadowmap_pars_fragment
  const start = source.indexOf('\t\tfloat getShadow( sampler2DShadow')
  const end = source.indexOf('\n\t#elif defined( SHADOWMAP_TYPE_VSM )', start)
  if (start < 0 || end < 0) {
    throw new Error('Unsupported shadow shader for smooth shadow filtering')
  }
  ShaderChunk.shadowmap_pars_fragment = `${source.slice(0, start)}
    ${shadowFilterFunctions}
    float getShadow(sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord) {
      vec3 coord = shadowCoord.xyz / shadowCoord.w;
      coord.z += shadowBias;
      vec3 coordDx = dFdx(coord);
      vec3 coordDy = dFdy(coord);
      if (any(lessThan(coord, vec3(0.0))) || any(greaterThan(coord, vec3(1.0)))) {
        return 1.0;
      }
      float visibility = filterShadowMap(shadowMap, coord, coordDx, coordDy, max(shadowRadius * 0.5, 1.0) / shadowMapSize, 1.0 / shadowMapSize, 0.0002);
      return mix(1.0, visibility, shadowIntensity);
    }
${source.slice(end)}`
}
