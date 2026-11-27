import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { markSharedShaderHook } from '../effect/render-batches.ts'
import { octahedralShader, sphericalFibonacciShader, texelDirectionShader } from './gi/probe-math.ts'
import { placeProbe } from './gi/probe-placement.ts'
import { ScreenGather, screenSamplingShader } from './gi/screen-gather.ts'
import { collectStaticSurfaces, surfaceSignature, TracedScene, traceShader } from './gi/traced-scene.ts'

const spacing = new THREE.Vector3(6, 4, 6)
const raysPerProbe = 48
const irradianceTexels = 8
const visibilityTexels = 16
const atlasColumns = 128
const batchRows = 2
const batchProbes = atlasColumns * batchRows
const dataWidth = 256
const hysteresis = 0.9
const rayReach = 400
const visibilityReach = spacing.length() * 1.5
const normalBias = 0.25
const viewBias = 0.15
const readyFadeStep = 0.04
const skyInterval = 20
const sceneCheckInterval = 180
const albedoRefreshInterval = 60
const skySize = 32
const skyLimit = 3
const DEBUG_LAYER = 7

const float = (value: number): string => (Number.isInteger(value) ? `${value}.0` : `${value}`)
const uniform = <T>(value: T): { value: T } => ({ value })
const fullScreenVertex = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }'

export const samplingShader = `
uniform sampler2D islandProbeData;
uniform sampler2D islandIrradiance;
uniform sampler2D islandVisibility;
uniform vec3 islandGridOrigin;
uniform vec3 islandGridSize;
uniform float islandProbeReady;
${octahedralShader}
vec2 islandAtlasUv(float slot, vec2 octahedral, float texels, vec2 atlasSize) {
  vec2 cell = vec2(mod(slot, ${float(atlasColumns)}), floor(slot / ${float(atlasColumns)}));
  return (cell * texels + 1.0 + (octahedral * 0.5 + 0.5) * (texels - 2.0)) / atlasSize;
}
vec4 islandGI(vec3 position, vec3 normal, vec3 toViewer) {
  vec3 grid = clamp((position - islandGridOrigin) / vec3(${float(spacing.x)}, ${float(spacing.y)}, ${float(spacing.z)}), vec3(0.0), islandGridSize - 1.0);
  vec3 base = min(floor(grid), islandGridSize - 2.0);
  vec3 fraction = clamp(grid - base, 0.0, 1.0);
  vec3 biased = position + normal * ${float(normalBias)} + toViewer * ${float(viewBias)};
  vec2 irradianceSize = vec2(textureSize(islandIrradiance, 0));
  vec2 visibilitySize = vec2(textureSize(islandVisibility, 0));
  vec2 irradianceDirection = islandOctahedralEncode(normal);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int n = 0; n < 8; ++n) {
    vec3 corner = vec3(n & 1, (n >> 1) & 1, (n >> 2) & 1);
    vec3 cell = base + corner;
    int index = int(cell.x + islandGridSize.x * (cell.z + islandGridSize.z * cell.y));
    vec4 probe = texelFetch(islandProbeData, ivec2(index % ${dataWidth}, index / ${dataWidth}), 0);
    if (probe.w < 0.0) {
      continue;
    }
    vec3 trilinear = mix(1.0 - fraction, fraction, corner);
    float weight = trilinear.x * trilinear.y * trilinear.z;
    float facing = (dot(normalize(probe.xyz - position), normal) + 1.0) * 0.5;
    weight *= facing * facing + 0.2;
    vec3 fromProbe = biased - probe.xyz;
    float separation = length(fromProbe);
    vec2 moments = texture(islandVisibility, islandAtlasUv(probe.w, islandOctahedralEncode(fromProbe / max(separation, 0.0001)), ${float(visibilityTexels)}, visibilitySize)).rg;
    if (separation > moments.x) {
      float variance = abs(moments.x * moments.x - moments.y);
      float excess = separation - moments.x;
      float chebyshev = variance / (variance + excess * excess);
      weight *= max(chebyshev * chebyshev * chebyshev, 0.05);
    }
    weight = max(weight, 0.000001);
    if (weight < 0.2) {
      weight *= weight * weight / 0.04;
    }
    sum += texture(islandIrradiance, islandAtlasUv(probe.w, irradianceDirection, ${float(irradianceTexels)}, irradianceSize)).rgb * weight;
    total += weight;
  }
  return total > 0.0 ? vec4(sum / total, 1.0) : vec4(0.0);
}`

export const lightingShader = `
${traceShader}
${samplingShader}
uniform samplerCube islandSky;
uniform vec3 islandSkyColor;
uniform float islandSkyTextured;
uniform vec3 islandSunDirection;
uniform vec3 islandSunColor;
vec3 islandSkyRadiance(vec3 direction) {
  vec3 sky = islandSkyTextured > 0.5 ? textureLod(islandSky, vec3(-direction.x, abs(direction.y), direction.z), 2.0).rgb : islandSkyColor;
  return direction.y < 0.0 ? sky * mix(vec3(0.3, 0.45, 0.5), vec3(0.08, 0.2, 0.26), -direction.y) : sky;
}
vec3 islandSurfaceRadiance(vec3 position, vec3 normal, vec3 albedo, vec3 toViewer) {
  vec3 light = islandGI(position, normal, toViewer).rgb;
  float facing = dot(normal, islandSunDirection);
  if (facing > 0.0 && islandSunColor != vec3(0.0) && !islandOccluded(position + normal * 0.03, islandSunDirection, ${float(rayReach)})) {
    light += islandSunColor * facing * 0.31830988618;
  }
  return albedo * light;
}`

const rayShader = `
${lightingShader}
${sphericalFibonacciShader}
uniform sampler2D islandSlots;
uniform mat3 rayRotation;
uniform float slotOffset;
uniform float slotCount;
out vec4 outColor;
void main() {
  float slot = slotOffset + floor(gl_FragCoord.y);
  if (slot >= slotCount) {
    outColor = vec4(0.0);
    return;
  }
  vec3 origin = texelFetch(islandSlots, ivec2(int(slot) % ${atlasColumns}, int(slot) / ${atlasColumns}), 0).xyz;
  vec3 direction = rayRotation * islandSphericalFibonacci(floor(gl_FragCoord.x), ${float(raysPerProbe)});
  float hitDistance;
  vec3 hitNormal;
  vec3 hitAlbedo;
  bool hitBackface;
  if (!islandTrace(origin, direction, ${float(rayReach)}, hitDistance, hitNormal, hitAlbedo, hitBackface)) {
    outColor = vec4(islandSkyRadiance(direction), ${float(rayReach)});
    return;
  }
  if (hitBackface) {
    outColor = vec4(0.0, 0.0, 0.0, -hitDistance);
    return;
  }
  vec3 radiance = islandSurfaceRadiance(origin + direction * hitDistance, hitNormal, hitAlbedo, -direction);
  outColor = dot(radiance, vec3(1.0)) >= 0.0 ? vec4(radiance, hitDistance) : vec4(0.0, 0.0, 0.0, -hitDistance);
}`

const blendShader = (texels: number, visibility: boolean): string => `
${octahedralShader}
${texelDirectionShader}
${sphericalFibonacciShader}
uniform sampler2D rays;
uniform mat3 rayRotation;
uniform float slotOffset;
uniform float slotCount;
uniform float blend;
out vec4 outColor;
void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  ivec2 cell = pixel / ${texels};
  float slot = float(cell.x + cell.y * ${atlasColumns});
  if (slot >= slotCount) {
    discard;
  }
  int row = int(slot - slotOffset);
  vec3 direction = islandTexelDirection(pixel - cell * ${texels}, ${texels});
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int n = 0; n < ${raysPerProbe}; ++n) {
    vec4 ray = texelFetch(rays, ivec2(n, row), 0);
    float alignment = max(0.0, dot(direction, rayRotation * islandSphericalFibonacci(float(n), ${float(raysPerProbe)})));
    ${
      visibility
        ? `float weight = pow(alignment, 50.0);
    float reach = min(abs(ray.a), ${float(visibilityReach)});
    sum.xy += vec2(reach, reach * reach) * weight;
    total += weight;`
        : `if (ray.a >= 0.0) {
      sum += ray.rgb * alignment;
      total += alignment;
    }`
    }
  }
  if (total < 0.0001) {
    discard;
  }
  outColor = vec4(sum / total, blend);
}`

const debugVertex = `
uniform sampler2D islandSlots;
flat out float vSlot;
out vec3 vNormal;
void main() {
  vSlot = float(gl_InstanceID);
  vNormal = normal;
  vec3 probe = texelFetch(islandSlots, ivec2(gl_InstanceID % ${atlasColumns}, gl_InstanceID / ${atlasColumns}), 0).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(probe + position, 1.0);
}`

const debugFragment = `
uniform sampler2D islandIrradiance;
${octahedralShader}
flat in float vSlot;
in vec3 vNormal;
out vec4 outColor;
void main() {
  vec2 cell = vec2(mod(vSlot, ${float(atlasColumns)}), floor(vSlot / ${float(atlasColumns)}));
  vec2 uv = (cell * ${float(irradianceTexels)} + 1.0 + (islandOctahedralEncode(normalize(vNormal)) * 0.5 + 0.5) * ${float(irradianceTexels - 2)}) / vec2(textureSize(islandIrradiance, 0));
  outColor = vec4(texture(islandIrradiance, uv).rgb, 1.0);
}`

const createPass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, blended = false): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: fullScreenVertex,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    blending: blended ? THREE.CustomBlending : THREE.NoBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.ZeroFactor,
  })

const createAtlas = (width: number, height: number, format: THREE.PixelFormat): THREE.WebGLRenderTarget => new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, format, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false })

type Volume = {
  scene: TracedScene
  count: number
  active: number
  buried: number
  relocated: number
  data: THREE.DataTexture
  slots: THREE.DataTexture
  irradiance: THREE.WebGLRenderTarget
  visibility: THREE.WebGLRenderTarget
  buildTime: number
}

export class IrradianceGrid {
  private readonly _origin = new THREE.Vector3()
  private readonly _size = new THREE.Vector3(2, 2, 2)
  private readonly _ready = { value: 0 }
  private readonly _sampling = {
    islandProbeData: uniform<THREE.Texture | null>(null),
    islandIrradiance: uniform<THREE.Texture | null>(null),
    islandVisibility: uniform<THREE.Texture | null>(null),
    islandGridOrigin: { value: this._origin },
    islandGridSize: { value: this._size },
    islandProbeReady: this._ready,
  }
  private readonly _skyTarget = new THREE.WebGLCubeRenderTarget(skySize, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
  private readonly _skyCamera = new THREE.CubeCamera(1, 20000, this._skyTarget)
  private readonly _skyScene = new THREE.Scene()
  private readonly _skyProxy = new THREE.Mesh()
  private readonly _rotation = new THREE.Matrix3()
  private readonly _slotOffset = { value: 0 }
  private readonly _slotCount = { value: 0 }
  private readonly _blend = { value: 1 }
  private readonly _lighting = {
    islandNodes: uniform<THREE.Texture | null>(null),
    islandTriangles: uniform<THREE.Texture | null>(null),
    islandSlots: uniform<THREE.Texture | null>(null),
    islandSky: { value: this._skyTarget.texture },
    islandSkyColor: { value: new THREE.Color(0.3, 0.4, 0.5) },
    islandSkyTextured: { value: 0 },
    islandSunDirection: { value: new THREE.Vector3(0, 1, 0) },
    islandSunColor: { value: new THREE.Color(0, 0, 0) },
  }
  private readonly _rays = new THREE.WebGLRenderTarget(raysPerProbe, batchProbes, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false })
  private readonly _passUniforms = { rays: { value: this._rays.texture }, rayRotation: { value: this._rotation }, slotOffset: this._slotOffset, slotCount: this._slotCount, blend: this._blend }
  private readonly _rayPass = createPass(rayShader, { ...this._sampling, ...this._lighting, ...this._passUniforms })
  private readonly _irradiancePass = createPass(blendShader(irradianceTexels, false), this._passUniforms, true)
  private readonly _visibilityPass = createPass(blendShader(visibilityTexels, true), this._passUniforms, true)
  private readonly _quad = new FullScreenQuad()
  private readonly _materials = new WeakSet<THREE.Material>()
  private readonly _previousSun = new THREE.Vector3()
  private readonly _euler = new THREE.Euler()
  private readonly _matrix = new THREE.Matrix4()
  private readonly _gather = new ScreenGather(lightingShader, { ...this._sampling, ...this._lighting })
  private _volume: Volume | null = null
  private _debug: THREE.InstancedMesh | null = null
  private _frame = 0
  private _batch = 0
  private _cycle = 0

  public constructor() {
    this._skyScene.add(this._skyProxy)
  }

  public get status(): string {
    const volume = this._volume
    if (volume == null) {
      return 'no pbr surfaces'
    }
    const batches = Math.ceil(volume.active / batchProbes)
    return `${this._ready.value > 0 ? 'on' : 'warming up'}, ${volume.active} active probes of ${volume.count} (${volume.relocated} moved, ${volume.buried} buried), grid ${this._size.x}x${this._size.y}x${this._size.z} at ${spacing.x}x${spacing.y}x${spacing.z}, ${raysPerProbe} rays, batch ${this._batch + 1}/${batches}, cycle ${this._cycle}, ${volume.scene.triangles} triangles, built in ${volume.buildTime.toFixed(0)} ms`
  }

  public showDebug(scene: THREE.Scene, camera: THREE.Camera, visible: boolean): void {
    const volume = this._volume
    if (visible && this._debug == null && volume != null) {
      const material = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: debugVertex, fragmentShader: debugFragment, uniforms: { islandSlots: this._lighting.islandSlots, islandIrradiance: this._sampling.islandIrradiance } })
      this._debug = new THREE.InstancedMesh(new THREE.SphereGeometry(0.25, 16, 12), material, volume.active)
      this._debug.frustumCulled = false
      this._debug.name = 'irradiance-probes'
      this._debug.layers.set(DEBUG_LAYER)
    }
    if (this._debug == null) {
      return
    }
    if (visible && this._debug.parent !== scene) {
      scene.add(this._debug)
    } else if (!visible && this._debug.parent != null) {
      this._debug.removeFromParent()
    }
    if (visible) {
      camera.layers.enable(DEBUG_LAYER)
    } else {
      camera.layers.disable(DEBUG_LAYER)
    }
  }

  public suspend(): void {
    this._ready.value = 0
    this._gather.suspend()
  }

  public resize(width: number, height: number): void {
    this._gather.resize(width, height)
  }

  public gather(renderer: THREE.WebGLRenderer, depth: THREE.DepthTexture, camera: THREE.PerspectiveCamera): void {
    if (this._volume == null || this._ready.value === 0) {
      return
    }
    const xr = renderer.xr.enabled
    renderer.xr.enabled = false
    try {
      this._gather.render(renderer, depth, camera)
    } finally {
      renderer.xr.enabled = xr
    }
  }

  public prepare(scene: THREE.Scene): void {
    ++this._frame
    const volume = this._volume
    if (volume != null && !volume.scene.settled && this._frame % albedoRefreshInterval === 0) {
      volume.scene.refreshAlbedo()
    }
    if (volume != null && this._frame % sceneCheckInterval !== 0) {
      return
    }
    const surfaces = collectStaticSurfaces(scene)
    if (surfaces.length === 0 || (volume != null && surfaceSignature(surfaces) === volume.scene.signature)) {
      return
    }
    this._build(new TracedScene(surfaces))
  }

  private _build(traced: TracedScene): void {
    const start = performance.now()
    this._disposeVolume()
    const bounds = traced.bounds.clone().expandByVector(spacing.clone().multiplyScalar(0.5))
    this._origin.copy(bounds.min)
    this._size.copy(bounds.max).sub(bounds.min).divide(spacing).ceil().addScalar(1)
    const count = this._size.x * this._size.y * this._size.z
    const dataPixels = new Float32Array(dataWidth * Math.ceil(count / dataWidth) * 4)
    const positions: THREE.Vector3[] = []
    const nominal = new THREE.Vector3()
    let buried = 0
    let relocated = 0
    for (let index = 0; index < count; ++index) {
      const x = index % this._size.x
      const z = Math.floor(index / this._size.x) % this._size.z
      const y = Math.floor(index / (this._size.x * this._size.z))
      nominal.set(x, y, z).multiply(spacing).add(this._origin)
      const placement = placeProbe(traced.bvh, nominal, spacing)
      buried += placement.state === 'buried' ? 1 : 0
      if (placement.state !== 'active') {
        dataPixels.set([nominal.x, nominal.y, nominal.z, -1], index * 4)
        continue
      }
      relocated += placement.position.distanceToSquared(nominal) > 0.0001 ? 1 : 0
      dataPixels.set([placement.position.x, placement.position.y, placement.position.z, positions.length], index * 4)
      positions.push(placement.position)
    }
    const rows = Math.max(1, Math.ceil(positions.length / atlasColumns))
    const slotPixels = new Float32Array(atlasColumns * rows * 4)
    for (let n = 0; n < positions.length; ++n) {
      slotPixels.set([positions[n].x, positions[n].y, positions[n].z, 1], n * 4)
    }
    const data = new THREE.DataTexture(dataPixels, dataWidth, Math.ceil(count / dataWidth), THREE.RGBAFormat, THREE.FloatType)
    const slots = new THREE.DataTexture(slotPixels, atlasColumns, rows, THREE.RGBAFormat, THREE.FloatType)
    data.needsUpdate = true
    slots.needsUpdate = true
    const irradiance = createAtlas(atlasColumns * irradianceTexels, rows * irradianceTexels, THREE.RGBAFormat)
    const visibility = createAtlas(atlasColumns * visibilityTexels, rows * visibilityTexels, THREE.RGFormat)
    this._volume = { scene: traced, count, active: positions.length, buried, relocated, data, slots, irradiance, visibility, buildTime: performance.now() - start }
    this._sampling.islandProbeData.value = data
    this._sampling.islandIrradiance.value = irradiance.texture
    this._sampling.islandVisibility.value = visibility.texture
    this._lighting.islandNodes.value = traced.uniforms.islandNodes.value
    this._lighting.islandTriangles.value = traced.uniforms.islandTriangles.value
    this._lighting.islandSlots.value = slots
    this._slotCount.value = positions.length
    this._batch = 0
    this._cycle = 0
    this._ready.value = 0
  }

  public update(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    const volume = this._volume
    if (volume == null || volume.active === 0) {
      return
    }
    const target = renderer.getRenderTarget()
    const xr = renderer.xr.enabled
    const autoClear = renderer.autoClear
    renderer.xr.enabled = false
    try {
      if (this._cycle === 0 && this._batch === 0) {
        this._clear(renderer, volume.irradiance, 0, 0)
        this._clear(renderer, volume.visibility, visibilityReach, visibilityReach * visibilityReach)
      }
      this._updateSun(scene)
      if (this._frame % skyInterval === 1 || this._cycle === 0) {
        this._captureSky(renderer, scene)
      }
      this._rotation.setFromMatrix4(this._matrix.makeRotationFromEuler(this._euler.set(Math.random() * Math.PI * 2, Math.random() * Math.PI * 2, Math.random() * Math.PI * 2)))
      this._slotOffset.value = this._batch * batchProbes
      this._blend.value = Math.max(1 - hysteresis, 1 / (this._cycle + 1))
      renderer.autoClear = false
      renderer.setRenderTarget(this._rays)
      this._quad.material = this._rayPass
      this._quad.render(renderer)
      this._blendAtlas(renderer, volume.irradiance, this._irradiancePass, irradianceTexels)
      this._blendAtlas(renderer, volume.visibility, this._visibilityPass, visibilityTexels)
      if (++this._batch * batchProbes >= volume.active) {
        this._batch = 0
        ++this._cycle
      }
      if (this._cycle > 0) {
        this._ready.value = Math.min(1, this._ready.value + readyFadeStep)
      }
    } finally {
      renderer.autoClear = autoClear
      renderer.xr.enabled = xr
      renderer.setRenderTarget(target)
    }
  }

  private _clear(renderer: THREE.WebGLRenderer, atlas: THREE.WebGLRenderTarget, red: number, green: number): void {
    const color = renderer.getClearColor(new THREE.Color())
    const alpha = renderer.getClearAlpha()
    renderer.setRenderTarget(atlas)
    renderer.setClearColor(new THREE.Color().setRGB(red, green, 0, THREE.LinearSRGBColorSpace), 1)
    renderer.clear(true, false, false)
    renderer.setClearColor(color, alpha)
  }

  private _blendAtlas(renderer: THREE.WebGLRenderer, atlas: THREE.WebGLRenderTarget, pass: THREE.ShaderMaterial, texels: number): void {
    atlas.scissor.set(0, this._batch * batchRows * texels, atlas.width, batchRows * texels)
    atlas.scissorTest = true
    renderer.setRenderTarget(atlas)
    this._quad.material = pass
    this._quad.render(renderer)
    atlas.scissorTest = false
  }

  private _updateSun(scene: THREE.Scene): void {
    let sun: THREE.DirectionalLight | null = null
    for (const object of scene.children) {
      if (object instanceof THREE.DirectionalLight && object.visible && object.intensity > (sun?.intensity ?? 0)) {
        sun = object
      }
    }
    const direction = this._lighting.islandSunDirection.value
    const color = this._lighting.islandSunColor.value
    if (sun == null) {
      color.setRGB(0, 0, 0)
      return
    }
    direction.subVectors(sun.position, sun.target.position).normalize()
    color.copy(sun.color).multiplyScalar(sun.intensity)
    if (direction.dot(this._previousSun) < 0.995) {
      this._cycle = Math.min(this._cycle, 1)
      this._previousSun.copy(direction)
    }
  }

  private _captureSky(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    const sky = scene.children.find((object): object is THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> => object instanceof THREE.Mesh && object.material instanceof THREE.ShaderMaterial && object.material.name === 'SkyShader' && object.visible)
    this._lighting.islandSkyTextured.value = sky == null ? 0 : 1
    if (sky == null) {
      const color = scene.background instanceof THREE.Color ? scene.background : (scene.fog?.color ?? null)
      if (color != null) {
        this._lighting.islandSkyColor.value.copy(color)
      }
      return
    }
    const limit = sky.material.uniforms.islandSkyLimit
    const previous = limit?.value
    if (limit != null) {
      limit.value = skyLimit
    }
    this._skyProxy.geometry = sky.geometry
    this._skyProxy.material = sky.material
    this._skyProxy.scale.copy(sky.scale)
    try {
      this._skyCamera.update(renderer, this._skyScene)
    } finally {
      if (limit != null) {
        limit.value = previous
      }
    }
  }

  public hook(material: THREE.MeshStandardMaterial, screen = true): void {
    if (this._materials.has(material)) {
      return
    }
    this._materials.add(material)
    const previous = material.onBeforeCompile
    const key = material.customProgramCacheKey()
    material.onBeforeCompile = (shader, renderer) => {
      previous.call(material, shader, renderer)
      Object.assign(shader.uniforms, this._sampling, screen ? this._gather.uniforms : {})
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${samplingShader}\n${screen ? screenSamplingShader : ''}`).replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>
        if (islandProbeReady > 0.0) {
          vec3 probeWorld = cameraPosition + transpose(mat3(viewMatrix)) * -vViewPosition;
          vec3 probeNormal = transformNormalByInverseViewMatrix(geometryNormal, viewMatrix);
          vec4 probeLight = ${screen ? 'islandScreenGI(probeWorld, probeNormal)' : 'vec4(0.0)'};
          if (probeLight.a < 1.0) {
            vec4 gridLight = islandGI(probeWorld, probeNormal, normalize(cameraPosition - probeWorld));
            probeLight = vec4(mix(gridLight.rgb, probeLight.rgb, probeLight.a), max(gridLight.a, probeLight.a));
          }
          float probeBlend = islandProbeReady * probeLight.a;
          vec3 probeIrradiance = probeLight.rgb * PI;
          float probeOpenness = clamp(dot(probeIrradiance, vec3(0.2126, 0.7152, 0.0722)) / max(dot(iblIrradiance, vec3(0.2126, 0.7152, 0.0722)), 0.0001), 0.0, 1.0);
          float probeSpecular = mix(1.0, probeOpenness, probeBlend);
          radiance *= probeSpecular;
          #ifdef USE_CLEARCOAT
            clearcoatRadiance *= probeSpecular;
          #endif
          irradiance *= 1.0 - probeBlend;
          iblIrradiance = mix(iblIrradiance, probeIrradiance, probeBlend);
        }`,
      )
    }
    material.customProgramCacheKey = () => `${key}:island-grid-v7${screen ? '-screen' : ''}`
    material.needsUpdate = true
    markSharedShaderHook(material)
  }

  private _disposeVolume(): void {
    const volume = this._volume
    if (volume == null) {
      return
    }
    this._debug?.removeFromParent()
    this._debug?.geometry.dispose()
    if (this._debug?.material instanceof THREE.Material) {
      this._debug.material.dispose()
    }
    this._debug = null
    volume.scene.dispose()
    volume.data.dispose()
    volume.slots.dispose()
    volume.irradiance.dispose()
    volume.visibility.dispose()
    this._volume = null
  }

  public dispose(): void {
    this._disposeVolume()
    this._gather.dispose()
    this._skyTarget.dispose()
    this._rays.dispose()
    this._rayPass.dispose()
    this._irradiancePass.dispose()
    this._visibilityPass.dispose()
    this._quad.dispose()
  }
}
