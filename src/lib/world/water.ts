import * as THREE from 'three'
import { Water } from 'three/addons/objects/Water.js'
import { createOpenSeaTexture } from './shoreline.ts'

const openSea = createOpenSeaTexture()
const HORIZON_EXTENT = 1e6
const horizonVertexDeclaration = '#undef varying\n#define varying centroid out\nvarying vec2 horizonClipDepth;\n'
const horizonFragmentDeclaration = '#undef varying\n#define varying centroid in\nvarying vec2 horizonClipDepth;\n'
const horizonVertex = 'horizonClipDepth = gl_Position.zw;\ngl_Position.z = min(gl_Position.z, gl_Position.w);'
const horizonFragment = `gl_FragDepth = min(0.5 + 0.5 * horizonClipDepth.x / horizonClipDepth.y, ${1 - 2 ** -22});`

const fragmentShader = `
  uniform float alpha;
  uniform float time;
  uniform vec3 sunColor;
  uniform vec3 sunDirection;
  uniform vec3 eye;
  uniform sampler2D islandWaterMap;
  uniform sampler2D islandSceneDepth;
  uniform vec2 islandViewport;
  uniform vec2 islandCameraRange;
  uniform sampler2D islandShore;
  uniform vec4 islandShoreBounds;
  uniform vec3 islandSkyColor;
  uniform sampler2D islandHistory;
  uniform mat4 islandHistoryView;
  uniform mat4 islandHistoryViewProjection;
  uniform float islandHistoryValid;

  varying vec4 worldPosition;

  #include <common>
  #include <packing>
  #include <bsdfs>
  #include <fog_pars_fragment>
  #include <logdepthbuf_pars_fragment>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  #include <shadowmask_pars_fragment>

  float islandLinearDepth(float value) {
    return islandCameraRange.x * islandCameraRange.y / (islandCameraRange.y - value * (islandCameraRange.y - islandCameraRange.x));
  }

  vec3 islandHistoryUv(vec3 point) {
    vec4 clip = islandHistoryViewProjection * vec4(point, 1.0);
    return clip.w <= 0.0 ? vec3(-1.0) : vec3(clip.xy / clip.w * 0.5 + 0.5, -(islandHistoryView * vec4(point, 1.0)).z);
  }

  float islandHistoryBehind(vec3 point, out vec2 uv) {
    vec3 projected = islandHistoryUv(point);
    uv = projected.xy;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) {
      return -1e5;
    }
    return projected.z - texture2D(islandHistory, uv).a;
  }

  vec4 islandScreenReflection(vec3 origin, vec3 direction) {
    float travelled = 0.0;
    float stride = 0.3;
    bool inFront = false;
    for (int n = 0; n < 40; ++n) {
      float previous = travelled;
      travelled += stride;
      stride *= 1.1;
      vec2 uv;
      float behind = islandHistoryBehind(origin + direction * travelled, uv);
      if (behind < -1e4) {
        return vec4(0.0);
      }
      if (behind <= 0.0) {
        inFront = true;
        continue;
      }
      float thickness = stride * 2.0 + 0.5;
      if (inFront && behind < thickness) {
        float near = previous;
        float far = travelled;
        for (int m = 0; m < 5; ++m) {
          float middle = 0.5 * (near + far);
          if (islandHistoryBehind(origin + direction * middle, uv) > 0.0) {
            far = middle;
          } else {
            near = middle;
          }
        }
        islandHistoryBehind(origin + direction * far, uv);
        float border = smoothstep(0.0, 0.08, min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)));
        float reach = 1.0 - smoothstep(25.0, 40.0, float(n));
        return vec4(texture2D(islandHistory, uv).rgb, border * reach * (1.0 - smoothstep(0.5, 1.0, behind / thickness)));
      }
    }
    return vec4(0.0);
  }

  void main() {
    #include <logdepthbuf_fragment>
    ${horizonFragment}
    vec3 worldToEye = eye - worldPosition.xyz;
    float distance = length(worldToEye);
    vec3 eyeDirection = worldToEye / distance;
    vec2 position = worldPosition.xz;

    float openSea = smoothstep(50.0, 220.0, distance);
    vec3 swell = mix(texture2D(islandWaterMap, position * 0.021 + vec2(time * 0.031, -time * 0.023)).rgb, texture2D(islandWaterMap, position.yx * 0.0037 + vec2(time * 0.006, -time * 0.004)).rgb, openSea);
    vec2 warp = (swell.rg - vec2(0.3, 0.6)) * 0.05;
    vec3 paint = mix(texture2D(islandWaterMap, position * 0.055 + vec2(-time * 0.017, time * 0.011) + warp).rgb, texture2D(islandWaterMap, position.yx * 0.0093 + vec2(time * 0.004, -time * 0.003) + warp).rgb, openSea);
    float detail = dot(paint, vec3(0.3, 0.4, 0.3));

    float floorSample = texture2D(islandSceneDepth, gl_FragCoord.xy / islandViewport).r;
    float floorDepth = floorSample < 1.0 ? islandLinearDepth(floorSample) : 1e9;
    float surfaceDepth = horizonClipDepth.y;
    float depth = max(floorDepth - surfaceDepth, 0.0) * distance / surfaceDepth * abs(eyeDirection.y);
    float shore = texture2D(islandShore, vec2((position.x - islandShoreBounds.x) / islandShoreBounds.z, (islandShoreBounds.y - position.y) / islandShoreBounds.w)).r;

    float shadow = getShadowMask();
    float daylight = 0.45 + 0.55 * clamp(sunDirection.y * 1.5, 0.0, 1.0);
    vec3 light = mix(vec3(dot(sunColor, vec3(0.2126, 0.7152, 0.0722))), sunColor, 0.35) * daylight * (0.55 + 0.45 * shadow);
    float shallow = max(1.0 - smoothstep(0.0, 3.0, depth), 1.0 - smoothstep(0.0, 9.0, shore));
    vec3 deepColor = mix(vec3(0.02, 0.16, 0.3), vec3(0.04, 0.27, 0.42), smoothstep(0.35, 0.8, swell.b));
    vec3 shallowColor = vec3(0.1, 0.52, 0.55);
    vec3 water = mix(deepColor, shallowColor, shallow) * (0.82 + 0.36 * detail);
    vec3 color = water * light;

    vec3 normal = normalize(vec3(warp.x * 4.0, 1.0, warp.y * 4.0) + vec3(paint.r - 0.5, 0.0, paint.g - 0.5) * 0.06);
    float facing = max(dot(eyeDirection, normal), 0.0);
    float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
    vec3 reflected = reflect(-eyeDirection, normal);
    vec3 sky = mix(islandSkyColor * vec3(0.85, 0.95, 1.05), islandSkyColor * vec3(0.6, 0.78, 1.0), clamp(reflected.y * 1.5, 0.0, 1.0)) * daylight;
    float reflectance = clamp(fresnel, 0.0, 0.55);
    if (islandHistoryValid > 0.5 && distance < 160.0) {
      vec4 hit = islandScreenReflection(worldPosition.xyz + vec3(0.0, 0.05, 0.0), normalize(reflected + vec3(0.0, 0.02, 0.0)));
      float strength = hit.a * (1.0 - smoothstep(110.0, 160.0, distance));
      sky = mix(sky, hit.rgb, strength * 0.6);
      reflectance = max(reflectance, strength * 0.18);
    }
    color = mix(color, sky, reflectance);

    vec3 halfway = normalize(sunDirection + eyeDirection);
    float glint = pow(max(dot(normal, halfway), 0.0), 600.0) * smoothstep(0.55, 0.85, detail);
    color += sunColor * glint * 2.5 * shadow * (1.0 - smoothstep(40.0, 140.0, distance));

    float fade = 1.0 - smoothstep(60.0, 140.0, distance);
    float wobble = (texture2D(islandWaterMap, position * 0.013 + vec2(time * 0.004)).g - 0.6) * 1.4;
    float surge = time * 0.75 + wobble;
    float depthRim = 1.0 - smoothstep(0.06, 0.1 + paint.r * 0.12, depth);
    float shoreRim = 1.0 - smoothstep(0.25, 0.55 + paint.r * 0.4 + 0.15 * sin(6.2832 * surge), shore);
    float rim = max(depthRim, shoreRim) * (0.5 + 0.5 * fade);
    float crest = fract(shore * 0.55 + surge);
    float patches = mix(0.35, 1.0, smoothstep(0.3, 0.6, swell.b));
    float waves = smoothstep(0.75, 0.79, crest) * (1.0 - smoothstep(0.8, 1.0, crest)) * patches;
    waves *= smoothstep(0.3, 0.9, shore) * (1.0 - smoothstep(1.5, 5.5, shore)) * fade;
    color = mix(color, vec3(0.86, 0.93, 0.96) * light, max(rim, waves) * 0.85);

    color = any(isnan(color)) || any(isinf(color)) ? deepColor * mix(vec3(dot(sunColor, vec3(0.2126, 0.7152, 0.0722))), sunColor, 0.35) * daylight : color;
    gl_FragColor = vec4(color, alpha);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

const replaceOnce = (source: string, search: string, replacement: string): string => {
  if (!source.includes(search)) {
    throw new Error(`Unsupported ocean shader: ${search}`)
  }
  return source.replace(search, replacement)
}

const createHorizonGeometry = (geometry: THREE.BufferGeometry): THREE.BufferGeometry => {
  const positions = geometry.getAttribute('position')
  const normals = geometry.getAttribute('normal')
  const uvs = geometry.getAttribute('uv')
  const indices = geometry.getIndex()
  if (indices == null || indices.count < 3 || !(uvs instanceof THREE.BufferAttribute)) {
    throw new Error('Ocean geometry needs indexed, textured triangles')
  }
  const vertex = (n: number) => new THREE.Vector3().fromBufferAttribute(positions, indices.getX(n))
  const texel = (n: number) => new THREE.Vector2().fromBufferAttribute(uvs, indices.getX(n))
  const origin = vertex(0)
  const originUv = texel(0)
  const [edgeB, edgeC] = [vertex(1).sub(origin), vertex(2).sub(origin)]
  const [uvEdgeB, uvEdgeC] = [texel(1).sub(originUv), texel(2).sub(originUv)]
  const determinant = edgeB.x * edgeC.z - edgeC.x * edgeB.z
  const gradientX = uvEdgeB.clone().multiplyScalar(edgeC.z).addScaledVector(uvEdgeC, -edgeB.z).divideScalar(determinant)
  const gradientZ = uvEdgeC.clone().multiplyScalar(edgeB.x).addScaledVector(uvEdgeB, -edgeC.x).divideScalar(determinant)
  geometry.computeBoundingBox()
  const bounds = geometry.boundingBox
  if (bounds == null) {
    throw new Error('Ocean geometry has no bounds')
  }
  const inner = [new THREE.Vector2(bounds.min.x, bounds.min.z), new THREE.Vector2(bounds.max.x, bounds.min.z), new THREE.Vector2(bounds.max.x, bounds.max.z), new THREE.Vector2(bounds.min.x, bounds.max.z)]
  const outer = inner.map(point => new THREE.Vector2(Math.sign(point.x - (bounds.min.x + bounds.max.x) / 2), Math.sign(point.y - (bounds.min.z + bounds.max.z) / 2)).multiplyScalar(HORIZON_EXTENT).add(point))
  const points = [...inner, ...outer]
  const up = normals.getY(0) >= 0
  const index: number[] = []
  for (let n = 0; n < 4; ++n) {
    const next = (n + 1) % 4
    for (const [first, second, third] of [
      [n, next, next + 4],
      [n, next + 4, n + 4],
    ]) {
      const cross = (points[second].y - points[first].y) * (points[third].x - points[first].x) - (points[second].x - points[first].x) * (points[third].y - points[first].y)
      index.push(...(cross > 0 === up ? [first, second, third] : [first, third, second]))
    }
  }
  const horizon = new THREE.BufferGeometry()
  horizon.setIndex(index)
  horizon.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      points.flatMap(point => [point.x, origin.y, point.y]),
      3,
    ),
  )
  horizon.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      points.flatMap(() => [normals.getX(0), normals.getY(0), normals.getZ(0)]),
      3,
    ),
  )
  const mapped = points.flatMap(point =>
    originUv
      .clone()
      .addScaledVector(gradientX, point.x - origin.x)
      .addScaledVector(gradientZ, point.y - origin.z)
      .toArray(),
  )
  for (const name of ['uv', 'uv2']) {
    if (geometry.hasAttribute(name)) {
      horizon.setAttribute(name, new THREE.Float32BufferAttribute(mapped, 2))
    }
  }
  return horizon
}

const extendToHorizon = (material: THREE.Material): void => {
  if (material instanceof THREE.MeshLambertMaterial || material instanceof THREE.MeshStandardMaterial) {
    material.flatShading = false
  }
  const previous = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer)
    shader.vertexShader = horizonVertexDeclaration + replaceOnce(shader.vertexShader, '#include <project_vertex>', `#include <project_vertex>\n${horizonVertex}`)
    shader.fragmentShader = horizonFragmentDeclaration + replaceOnce(shader.fragmentShader, '#include <logdepthbuf_fragment>', `#include <logdepthbuf_fragment>\n${horizonFragment}`)
  }
  material.customProgramCacheKey = () => `${key}:ocean-horizon`
  material.needsUpdate = true
}

export const isOceanMaterial = (material: THREE.Material): boolean => material.name.toLowerCase() === 'ocean flat'

export const isWaterSurface = (object: THREE.Object3D): boolean => object instanceof Water || (object instanceof THREE.Mesh && object.material instanceof THREE.Material && isOceanMaterial(object.material))

export const addOceanHorizon = (ocean: THREE.Mesh<THREE.BufferGeometry, THREE.Material>): void => {
  extendToHorizon(ocean.material)
  const horizon = new THREE.Mesh(createHorizonGeometry(ocean.geometry), ocean.material)
  horizon.name = `${ocean.name}-horizon`
  horizon.raycast = () => {}
  horizon.receiveShadow = ocean.receiveShadow
  ocean.add(horizon)
}

const createWater = (geometry: THREE.BufferGeometry, map: THREE.Texture): Water => {
  const normals = geometry.getAttribute('normal')
  const normal = new THREE.Vector3(normals.getX(0), normals.getY(0), normals.getZ(0)).normalize()
  const rotation = new THREE.Quaternion().setFromUnitVectors(normal, new THREE.Vector3(0, 0, 1))
  const surface = geometry.clone().applyQuaternion(rotation)
  const water = new Water(surface, {
    textureWidth: 1,
    textureHeight: 1,
    sunColor: 0xfff4df,
    sunDirection: new THREE.Vector3(-1, 2, -1).normalize(),
    fog: true,
  })
  water.quaternion.copy(rotation).invert()
  Object.assign(water.material.uniforms, {
    islandWaterMap: { value: map },
    islandSceneDepth: { value: null },
    islandViewport: { value: new THREE.Vector2(1, 1) },
    islandCameraRange: { value: new THREE.Vector2(0.1, 1000) },
    islandShore: { value: openSea },
    islandShoreBounds: { value: new THREE.Vector4(0, 0, 1, 1) },
    islandSkyColor: { value: new THREE.Color(0xa8cddd) },
    islandHistory: { value: null },
    islandHistoryView: { value: new THREE.Matrix4() },
    islandHistoryViewProjection: { value: new THREE.Matrix4() },
    islandHistoryValid: { value: 0 },
  })
  water.material.vertexShader = horizonVertexDeclaration + replaceOnce(water.material.vertexShader, 'gl_Position = projectionMatrix * mvPosition;', `gl_Position = projectionMatrix * mvPosition;\n${horizonVertex}`)
  water.material.fragmentShader = horizonFragmentDeclaration + fragmentShader
  water.onBeforeRender = (_renderer, _scene, camera) => {
    water.material.uniforms.eye.value.setFromMatrixPosition(camera.matrixWorld)
  }
  return water
}

export const waterSurfaceLevel = (water: Water): number => new THREE.Box3().setFromObject(water, true).max.y

export const createIslandWater = (geometry: THREE.BufferGeometry, map: THREE.Texture): Water => {
  const water = createWater(geometry, map)
  const horizon = createWater(createHorizonGeometry(geometry), map)
  horizon.quaternion.identity()
  horizon.raycast = () => {}
  water.add(horizon)
  return water
}
