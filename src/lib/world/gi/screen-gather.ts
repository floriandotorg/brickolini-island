import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

const maximumHistory = 16
const interleave = [0, 3, 1, 2]
const filterSteps = [1, 2, 4]
const resolutionScale = 0.25
const maximumPixels = 160000
const skyDepth = 60000
const fullScreenVertex = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }'

const uniform = <T>(value: T): { value: T } => ({ value })

const reconstruction = `
uniform mat4 uProjectionInverse;
vec3 viewPosition(vec2 sampleUv, float depth) {
  float reciprocalW = 1.0 / (uProjectionInverse[2][3] * (depth * 2.0 - 1.0) + uProjectionInverse[3][3]);
  vec2 plane = (sampleUv * 2.0 - 1.0) * vec2(uProjectionInverse[0][0], uProjectionInverse[1][1]) + uProjectionInverse[3].xy;
  return vec3(plane, -1.0) * reciprocalW;
}`

const surfaceShader = `
${reconstruction}
uniform sampler2D tDepth;
uniform mat4 uCameraWorld;
uniform vec2 uSize;

vec3 depthPosition(ivec2 pixel, ivec2 limit, vec2 texel) {
  ivec2 clamped = clamp(pixel, ivec2(0), limit);
  return viewPosition((vec2(clamped) + 0.5) * texel, texelFetch(tDepth, clamped, 0).r);
}

bool gatherSurface(ivec2 gatherPixel, out vec3 world, out vec3 normal, out float viewDepth) {
  ivec2 depthSize = textureSize(tDepth, 0);
  vec2 texel = 1.0 / vec2(depthSize);
  ivec2 limit = depthSize - 1;
  ivec2 pixel = min(ivec2((vec2(gatherPixel) + 0.5) / uSize * vec2(depthSize)), limit);
  float depth = texelFetch(tDepth, pixel, 0).r;
  if (depth >= 0.999999) {
    return false;
  }
  vec3 center = viewPosition((vec2(pixel) + 0.5) * texel, depth);
  vec3 left = depthPosition(pixel - ivec2(1, 0), limit, texel);
  vec3 right = depthPosition(pixel + ivec2(1, 0), limit, texel);
  vec3 bottom = depthPosition(pixel - ivec2(0, 1), limit, texel);
  vec3 top = depthPosition(pixel + ivec2(0, 1), limit, texel);
  vec3 dx = abs(left.z - center.z) < abs(right.z - center.z) ? center - left : right - center;
  vec3 dy = abs(bottom.z - center.z) < abs(top.z - center.z) ? center - bottom : top - center;
  vec3 crossed = cross(dx, dy);
  if (!(dot(crossed, crossed) > 0.0)) {
    return false;
  }
  vec3 viewNormal = normalize(crossed);
  if (dot(viewNormal, center) > 0.0) {
    viewNormal = -viewNormal;
  }
  viewDepth = -center.z;
  world = (uCameraWorld * vec4(center, 1.0)).xyz;
  normal = normalize(mat3(uCameraWorld) * viewNormal);
  return true;
}`

const traceShader = (lightingShader: string): string => `
precision highp float;
${lightingShader}
${surfaceShader}
uniform float uFrame;
uniform ivec2 uPhase;
out vec4 outColor;

float gradientNoise(vec2 pixel) {
  return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
}

void main() {
  ivec2 gatherPixel = ivec2(gl_FragCoord.xy) * 2 + uPhase;
  vec3 world;
  vec3 normal;
  float viewDepth;
  if (any(greaterThanEqual(gatherPixel, ivec2(uSize))) || !gatherSurface(gatherPixel, world, normal, viewDepth)) {
    outColor = vec4(0.0);
    return;
  }
  vec2 random = fract(vec2(gradientNoise(gl_FragCoord.xy), gradientNoise(gl_FragCoord.yx + 37.0)) + uFrame * vec2(0.7548776662, 0.5698402910));
  vec3 tangent = normalize(abs(normal.y) < 0.99 ? cross(normal, vec3(0.0, 1.0, 0.0)) : cross(normal, vec3(1.0, 0.0, 0.0)));
  vec3 bitangent = cross(normal, tangent);
  float radius = sqrt(random.y);
  float angle = 6.28318530718 * random.x;
  vec3 direction = normalize(tangent * cos(angle) * radius + bitangent * sin(angle) * radius + normal * sqrt(1.0 - random.y));
  vec3 origin = world + normal * (0.03 + 0.003 * viewDepth);

  vec3 light;
  float hitDistance;
  vec3 hitNormal;
  vec3 hitAlbedo;
  bool hitBackface;
  if (!islandTrace(origin, direction, 400.0, hitDistance, hitNormal, hitAlbedo, hitBackface)) {
    light = islandSkyRadiance(direction);
  } else if (hitBackface) {
    light = vec3(0.0);
  } else {
    light = islandSurfaceRadiance(origin + direction * hitDistance, hitNormal, hitAlbedo, -direction);
  }
  outColor = dot(light, vec3(1.0)) >= 0.0 ? vec4(light, 1.0) : vec4(0.0);
}`

const accumulateShader = `
precision highp float;
${surfaceShader}
uniform sampler2D tTrace;
uniform sampler2D tHistory;
uniform sampler2D tHistoryGuide;
uniform mat4 uPreviousProjection;
uniform mat4 uPreviousView;
uniform float uHistory;
uniform ivec2 uPhase;
layout(location = 0) out vec4 outLight;
layout(location = 1) out vec4 outGuide;

void main() {
  ivec2 gatherPixel = ivec2(gl_FragCoord.xy);
  vec3 world;
  vec3 normal;
  float viewDepth;
  if (!gatherSurface(gatherPixel, world, normal, viewDepth)) {
    outLight = vec4(0.0);
    outGuide = vec4(${skyDepth}.0, 0.0, 0.0, 0.0);
    return;
  }
  vec3 history = vec3(0.0);
  float samples = 0.0;
  vec4 previousClip = uPreviousProjection * vec4(world, 1.0);
  if (uHistory > 0.5 && previousClip.w > 0.0) {
    vec2 previousUv = previousClip.xy / previousClip.w * 0.5 + 0.5;
    if (all(greaterThanEqual(previousUv, vec2(0.0))) && all(lessThanEqual(previousUv, vec2(1.0)))) {
      float previousDepth = -(uPreviousView * vec4(world, 1.0)).z;
      ivec2 historyLimit = textureSize(tHistory, 0) - 1;
      vec2 coordinate = previousUv * uSize - 0.5;
      ivec2 base = ivec2(floor(coordinate));
      vec2 fraction = fract(coordinate);
      float total = 0.0;
      for (int n = 0; n < 4; ++n) {
        ivec2 offset = ivec2(n & 1, n >> 1);
        ivec2 tap = clamp(base + offset, ivec2(0), historyLimit);
        vec4 guide = texelFetch(tHistoryGuide, tap, 0);
        vec2 bilinear = mix(1.0 - fraction, fraction, vec2(offset));
        float weight = bilinear.x * bilinear.y * step(abs(guide.r - previousDepth), previousDepth * 0.04 + 0.08) * step(0.85, dot(guide.gba, normal));
        vec4 previous = texelFetch(tHistory, tap, 0);
        history += previous.rgb * weight;
        samples += previous.a * weight;
        total += weight;
      }
      if (total > 0.05 && dot(history, vec3(1.0)) >= 0.0) {
        history /= total;
        samples /= total;
      } else {
        history = vec3(0.0);
        samples = 0.0;
      }
    }
  }
  outGuide = vec4(viewDepth, normal);
  vec4 traced = (gatherPixel & 1) == uPhase ? texelFetch(tTrace, gatherPixel >> 1, 0) : vec4(0.0);
  if (traced.a > 0.5) {
    samples = min(samples + 1.0, ${maximumHistory}.0);
    history = mix(history, traced.rgb, 1.0 / samples);
  }
  outLight = vec4(history, samples);
}`

const filterShader = `
precision highp float;
${reconstruction}
uniform sampler2D tLight;
uniform sampler2D tGuide;
uniform mat4 uView;
uniform int uStep;
out vec4 outColor;
void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  ivec2 size = textureSize(tLight, 0);
  vec4 centerGuide = texelFetch(tGuide, pixel, 0);
  vec4 center = texelFetch(tLight, pixel, 0);
  if (centerGuide.r > ${skyDepth / 2}.0) {
    outColor = center;
    return;
  }
  vec2 texel = 1.0 / vec2(size);
  vec3 viewNormal = mat3(uView) * centerGuide.gba;
  vec3 centerRay = vec3(((vec2(pixel) + 0.5) * texel * 2.0 - 1.0) * vec2(uProjectionInverse[0][0], uProjectionInverse[1][1]), -1.0);
  vec3 centerPosition = centerRay * centerGuide.r;
  float tolerance = 0.04 + 0.012 * centerGuide.r;
  const float kernel[2] = float[2](0.5, 0.25);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int y = -1; y <= 1; ++y) {
    for (int x = -1; x <= 1; ++x) {
      ivec2 tap = pixel + ivec2(x, y) * uStep;
      if (any(lessThan(tap, ivec2(0))) || any(greaterThanEqual(tap, size))) {
        continue;
      }
      vec4 guide = texelFetch(tGuide, tap, 0);
      vec3 position = vec3(((vec2(tap) + 0.5) * texel * 2.0 - 1.0) * vec2(uProjectionInverse[0][0], uProjectionInverse[1][1]), -1.0) * guide.r;
      float plane = abs(dot(position - centerPosition, viewNormal));
      float alignment = max(dot(guide.gba, centerGuide.gba), 0.0);
      vec4 light = texelFetch(tLight, tap, 0);
      float weight = kernel[abs(x)] * kernel[abs(y)] * exp(-plane / tolerance) * pow(alignment, 24.0) * min(light.a, 4.0);
      sum += light.rgb * weight;
      total += weight;
    }
  }
  outColor = total > 0.0001 ? vec4(sum / total, max(center.a, 1.0)) : center;
}`

export const screenSamplingShader = `
uniform sampler2D islandScreenLight;
uniform sampler2D islandScreenGuide;
uniform mat4 islandScreenProjection;
uniform mat4 islandScreenView;
uniform float islandScreenReady;
vec4 islandScreenGI(vec3 position, vec3 normal) {
  if (islandScreenReady < 0.5) {
    return vec4(0.0);
  }
  vec4 clip = islandScreenProjection * vec4(position, 1.0);
  if (clip.w <= 0.0) {
    return vec4(0.0);
  }
  vec2 screenUv = clip.xy / clip.w * 0.5 + 0.5;
  if (any(lessThan(screenUv, vec2(0.0))) || any(greaterThan(screenUv, vec2(1.0)))) {
    return vec4(0.0);
  }
  float depth = -(islandScreenView * vec4(position, 1.0)).z;
  ivec2 size = textureSize(islandScreenLight, 0);
  vec2 coordinate = screenUv * vec2(size) - 0.5;
  ivec2 base = ivec2(floor(coordinate));
  vec2 fraction = fract(coordinate);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int n = 0; n < 4; ++n) {
    ivec2 offset = ivec2(n & 1, n >> 1);
    ivec2 tap = clamp(base + offset, ivec2(0), size - 1);
    vec4 guide = texelFetch(islandScreenGuide, tap, 0);
    vec2 bilinear = mix(1.0 - fraction, fraction, vec2(offset));
    float alignment = max(dot(guide.gba, normal), 0.0);
    float weight = (bilinear.x * bilinear.y + 0.01) * max(0.0, 1.0 - abs(guide.r - depth) / (depth * 0.03 + 0.06)) * alignment * alignment * alignment * alignment;
    sum += texelFetch(islandScreenLight, tap, 0).rgb * weight;
    total += weight;
  }
  return total > 0.0001 ? vec4(sum / total, smoothstep(0.02, 0.3, total)) : vec4(0.0);
}`

const createPass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: fullScreenVertex, fragmentShader, uniforms, depthTest: false, depthWrite: false })

const targetOptions = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }

export class ScreenGather {
  private _accumulation = [new THREE.WebGLRenderTarget(1, 1, { ...targetOptions, count: 2 }), new THREE.WebGLRenderTarget(1, 1, { ...targetOptions, count: 2 })]
  private readonly _filtered = [new THREE.WebGLRenderTarget(1, 1, targetOptions), new THREE.WebGLRenderTarget(1, 1, targetOptions), new THREE.WebGLRenderTarget(1, 1, targetOptions)]
  private readonly _size = new THREE.Vector2(1, 1)
  private readonly _previousProjection = new THREE.Matrix4()
  private readonly _previousView = new THREE.Matrix4()
  private readonly _quad = new FullScreenQuad()
  private readonly _traced = new THREE.WebGLRenderTarget(1, 1, targetOptions)
  private readonly _phase = new THREE.Vector2()
  private readonly _trace: THREE.ShaderMaterial
  private readonly _accumulate: THREE.ShaderMaterial
  private readonly _filter: THREE.ShaderMaterial
  private _frame = 0
  private _history = false
  public readonly uniforms = {
    islandScreenLight: uniform<THREE.Texture | null>(null),
    islandScreenGuide: uniform<THREE.Texture | null>(null),
    islandScreenProjection: uniform(new THREE.Matrix4()),
    islandScreenView: uniform(new THREE.Matrix4()),
    islandScreenReady: uniform(0),
  }

  public constructor(lightingShader: string, lighting: Record<string, THREE.IUniform>) {
    const surface = {
      tDepth: uniform<THREE.Texture | null>(null),
      uProjectionInverse: uniform(new THREE.Matrix4()),
      uCameraWorld: uniform(new THREE.Matrix4()),
      uSize: uniform(this._size),
      uPhase: uniform(this._phase),
    }
    this._trace = createPass(traceShader(lightingShader), { ...lighting, ...surface, uFrame: uniform(0) })
    this._accumulate = createPass(accumulateShader, {
      ...surface,
      tTrace: uniform(this._traced.texture),
      tHistory: uniform<THREE.Texture | null>(null),
      tHistoryGuide: uniform<THREE.Texture | null>(null),
      uPreviousProjection: uniform(this._previousProjection),
      uPreviousView: uniform(this._previousView),
      uHistory: uniform(0),
    })
    this._filter = createPass(filterShader, {
      tLight: uniform<THREE.Texture | null>(null),
      tGuide: uniform<THREE.Texture | null>(null),
      uProjectionInverse: uniform(new THREE.Matrix4()),
      uView: uniform(new THREE.Matrix4()),
      uStep: uniform(1),
    })
  }

  public resize(width: number, height: number): void {
    const scale = Math.min(resolutionScale, Math.sqrt(maximumPixels / Math.max(1, width * height)))
    this._size.set(Math.max(1, Math.ceil(width * scale)), Math.max(1, Math.ceil(height * scale)))
    for (const target of [...this._accumulation, ...this._filtered]) {
      target.setSize(this._size.x, this._size.y)
    }
    this._traced.setSize(Math.ceil(this._size.x / 2), Math.ceil(this._size.y / 2))
    this.suspend()
  }

  public suspend(): void {
    this._history = false
    this.uniforms.islandScreenReady.value = 0
  }

  public render(renderer: THREE.WebGLRenderer, depth: THREE.DepthTexture, camera: THREE.PerspectiveCamera): void {
    const [previous, current] = this._accumulation
    const target = renderer.getRenderTarget()
    const phase = interleave[this._frame % interleave.length]
    this._phase.set(phase & 1, phase >> 1)
    const trace = this._trace.uniforms
    const accumulate = this._accumulate.uniforms
    for (const uniforms of [trace, accumulate]) {
      uniforms.tDepth.value = depth
      uniforms.uProjectionInverse.value.copy(camera.projectionMatrixInverse)
      uniforms.uCameraWorld.value.copy(camera.matrixWorld)
    }
    trace.uFrame.value = Math.floor(this._frame++ / interleave.length) % 1024
    renderer.setRenderTarget(this._traced)
    this._quad.material = this._trace
    this._quad.render(renderer)
    accumulate.tHistory.value = previous.textures[0]
    accumulate.tHistoryGuide.value = previous.textures[1]
    accumulate.uHistory.value = this._history ? 1 : 0
    renderer.setRenderTarget(current)
    this._quad.material = this._accumulate
    this._quad.render(renderer)

    const filter = this._filter.uniforms
    filter.tGuide.value = current.textures[1]
    filter.uProjectionInverse.value.copy(camera.projectionMatrixInverse)
    filter.uView.value.copy(camera.matrixWorldInverse)
    this._quad.material = this._filter
    let source = current.textures[0]
    for (let n = 0; n < filterSteps.length; ++n) {
      const destination = this._filtered[n === filterSteps.length - 1 ? 2 : n % 2]
      filter.tLight.value = source
      filter.uStep.value = filterSteps[n]
      renderer.setRenderTarget(destination)
      this._quad.render(renderer)
      source = destination.texture
    }
    renderer.setRenderTarget(target)

    this._previousView.copy(camera.matrixWorldInverse)
    this._previousProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.uniforms.islandScreenLight.value = this._filtered[2].texture
    this.uniforms.islandScreenGuide.value = current.textures[1]
    this.uniforms.islandScreenProjection.value.copy(this._previousProjection)
    this.uniforms.islandScreenView.value.copy(this._previousView)
    this.uniforms.islandScreenReady.value = 1
    this._accumulation = [current, previous]
    this._history = true
  }

  public dispose(): void {
    for (const target of [...this._accumulation, ...this._filtered]) {
      target.dispose()
    }
    this._traced.dispose()
    this._trace.dispose()
    this._accumulate.dispose()
    this._filter.dispose()
    this._quad.dispose()
  }
}
