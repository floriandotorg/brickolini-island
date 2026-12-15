import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { createGradingLut } from './colour-grading.ts'
import { Effect } from './effect.ts'
import screenSpaceBlurFrag from './shader/screen-space-blur.glsl'
import screenSpaceShadingFrag from './shader/screen-space-shading.glsl'
import worldShadingFrag from './shader/world-shading.glsl'
import { shadowFilterFunctions } from './shadow-filter.ts'

const fullScreenVertex = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }'

const createTarget = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false })

export type WorldShadingOptions = { ambientOcclusion: boolean; toneMapping: boolean; plasticEdges: boolean; contactShadows: boolean; autoExposure: boolean }

const sunShadowCascades = 3

const meterColumns = 24
const meterRows = 14
const exposureKey = 0.26
const exposureStrength = 0.65
const exposureRange = [0.4, 3]
const brighteningRate = 0.06
const darkeningRate = 0.025
const sunScatter = 0.07

const meterShader = `
precision highp float;
uniform sampler2D tSource;
uniform sampler2D tPrevious;
uniform bool uReset;
out vec4 outColor;
void main() {
  float sum = 0.0;
  float total = 0.0;
  for (int y = 0; y < ${meterRows}; ++y) {
    for (int x = 0; x < ${meterColumns}; ++x) {
      vec2 uv = (vec2(x, y) + 0.5) / vec2(${meterColumns}.0, ${meterRows}.0);
      float luminance = dot(texture(tSource, uv).rgb, vec3(0.2126, 0.7152, 0.0722));
      float weight = 1.0 - 0.8 * length(uv - 0.5);
      if (luminance >= 0.0) {
        sum += log(max(luminance, 0.0005)) * weight;
        total += weight;
      }
    }
  }
  float measured = total > 0.0 ? exp(sum / total) : ${exposureKey};
  float previous = texelFetch(tPrevious, ivec2(0), 0).r;
  float adapted = uReset || !(previous > 0.0) ? measured : mix(previous, measured, measured > previous ? ${brighteningRate} : ${darkeningRate});
  outColor = vec4(adapted, clamp(pow(${exposureKey} / adapted, ${exposureStrength}), ${exposureRange[0].toFixed(2)}, ${exposureRange[1].toFixed(2)}), 0.0, 1.0);
}`

const createMeter = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false })

export class WorldShadingEffect extends Effect {
  private readonly _sunDirection = new THREE.Vector3(0, 1, 0)
  private readonly _contact = { value: false }
  private readonly _atmosphere = { value: false }
  private readonly _indoorReach = { value: 0 }
  private readonly _sunShadowMaps = Array.from({ length: sunShadowCascades }, (): { value: THREE.Texture | null } => ({ value: null }))
  private readonly _sunShadowMatrices = { value: Array.from({ length: sunShadowCascades }, () => new THREE.Matrix4()) }
  private readonly _sunShadowTexels = { value: new THREE.Vector3() }
  private readonly _sunShadowBias = { value: new THREE.Vector3() }
  private readonly _sunShadowNormalBias = { value: new THREE.Vector3() }
  private readonly _sunShadowCount = { value: 0 }
  private readonly _fogColor = new THREE.Color()
  private readonly _fogSun = new THREE.Color()
  private readonly _grading = ['dawn', 'noon', 'dusk'].map(mood => {
    if (mood !== 'dawn' && mood !== 'noon' && mood !== 'dusk') {
      throw new Error('Invalid grading mood')
    }
    return createGradingLut(mood)
  })
  private readonly _dayPhase = { value: 0.5 }
  private readonly _raw = createTarget()
  private readonly _blurred = createTarget()
  private readonly _size = new THREE.Vector2(1, 1)
  private readonly _active = { value: false }
  private readonly _ambientOcclusion = { value: false }
  private readonly _filmic = { value: false }
  private readonly _plasticEdges = { value: false }
  private _contactShadows = false
  private _meters = [createMeter(), createMeter()]
  private _metered = false
  private _measuresExposure = false
  private readonly _exposure: { value: THREE.Texture | null } = { value: null }
  private readonly _exposed = { value: false }
  private readonly _meterMaterial = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: fullScreenVertex,
    fragmentShader: meterShader,
    uniforms: { tSource: { value: null }, tPrevious: { value: null }, uReset: { value: true } },
    depthTest: false,
    depthWrite: false,
  })
  private readonly _copyMaterial = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: fullScreenVertex,
    fragmentShader: 'uniform sampler2D tSource; out vec4 outColor; void main() { outColor = texelFetch(tSource, ivec2(0), 0); }',
    uniforms: { tSource: { value: null } },
    depthTest: false,
    depthWrite: false,
  })
  private readonly _shadingMaterial: THREE.ShaderMaterial
  private readonly _blurMaterial: THREE.ShaderMaterial
  private readonly _quad = new FullScreenQuad()

  public constructor(
    private readonly _camera: THREE.PerspectiveCamera,
    private readonly _depth: THREE.DepthTexture,
    options: WorldShadingOptions,
  ) {
    super()
    this.configure(options)
    this._shadingMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: fullScreenVertex,
      fragmentShader: `${shadowFilterFunctions}\n${screenSpaceShadingFrag}`,
      uniforms: {
        tDepth: { value: _depth },
        uProjection: { value: _camera.projectionMatrix },
        uProjectionInverse: { value: _camera.projectionMatrixInverse },
        uContactDirection: { value: this._sunDirection },
        uAmbientOcclusion: this._ambientOcclusion,
        uContactShadows: this._contact,
        uIndoorReach: this._indoorReach,
        uSize: { value: this._size },
        uCameraWorld: { value: _camera.matrixWorld },
        tSunShadow0: this._sunShadowMaps[0],
        tSunShadow1: this._sunShadowMaps[1],
        tSunShadow2: this._sunShadowMaps[2],
        uSunShadowMatrices: this._sunShadowMatrices,
        uSunShadowTexels: this._sunShadowTexels,
        uSunShadowBias: this._sunShadowBias,
        uSunShadowNormalBias: this._sunShadowNormalBias,
        uSunShadowCount: this._sunShadowCount,
      },
      depthTest: false,
      depthWrite: false,
    })
    this._blurMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: fullScreenVertex,
      fragmentShader: screenSpaceBlurFrag,
      uniforms: { tShading: { value: this._raw.texture } },
      depthTest: false,
      depthWrite: false,
    })
  }

  public configure(options: WorldShadingOptions): void {
    this._ambientOcclusion.value = options.ambientOcclusion
    this._filmic.value = options.toneMapping
    this._plasticEdges.value = options.plasticEdges
    this._contactShadows = options.contactShadows
    this._measuresExposure = options.autoExposure
    if (!options.autoExposure) {
      this._metered = false
      this.exposureTexture = null
    }
  }

  public get exposureTexture(): THREE.Texture | null {
    return this._exposure.value
  }

  public set exposureTexture(texture: THREE.Texture | null) {
    this._exposure.value = texture
    this._exposed.value = texture != null
  }

  public measureExposure(renderer: THREE.WebGLRenderer, source: THREE.Texture): void {
    if (!this._measuresExposure) {
      return
    }
    const [previous, current] = this._meters
    const target = renderer.getRenderTarget()
    this._meterMaterial.uniforms.tSource.value = source
    this._meterMaterial.uniforms.tPrevious.value = previous.texture
    this._meterMaterial.uniforms.uReset.value = !this._metered
    renderer.setRenderTarget(current)
    this._quad.material = this._meterMaterial
    this._quad.render(renderer)
    renderer.setRenderTarget(target)
    this._meters = [current, previous]
    this._metered = true
    this.exposureTexture = current.texture
  }

  public adoptExposure(renderer: THREE.WebGLRenderer, source: WorldShadingEffect): void {
    if (!this._measuresExposure || !source._metered) {
      return
    }
    const target = renderer.getRenderTarget()
    this._copyMaterial.uniforms.tSource.value = source._meters[0].texture
    renderer.setRenderTarget(this._meters[0])
    this._quad.material = this._copyMaterial
    this._quad.render(renderer)
    renderer.setRenderTarget(target)
    this._metered = true
    this.exposureTexture = this._meters[0].texture
  }

  public resize(width: number, height: number): void {
    this._size.set(Math.max(1, Math.ceil(width / 2)), Math.max(1, Math.ceil(height / 2)))
    this._raw.setSize(this._size.x, this._size.y)
    this._blurred.setSize(this._size.x, this._size.y)
  }

  public dispose(): void {
    for (const texture of this._grading) {
      texture.dispose()
    }
    for (const meter of this._meters) {
      meter.dispose()
    }
    this._meterMaterial.dispose()
    this._copyMaterial.dispose()
    this._raw.dispose()
    this._blurred.dispose()
    this._shadingMaterial.dispose()
    this._blurMaterial.dispose()
    this._quad.dispose()
  }

  public updateSun(scene: THREE.Scene): void {
    this._dayPhase.value = typeof scene.userData.dayPhase === 'number' ? scene.userData.dayPhase : 0.5
    const sun = scene.children.find(object => object instanceof THREE.DirectionalLight && object.intensity > 0)
    this._contact.value = this._contactShadows && sun instanceof THREE.DirectionalLight
    this._atmosphere.value = scene.fog != null && scene.userData.atmosphericFog === true
    this._indoorReach.value = typeof scene.userData.indoorReach === 'number' ? scene.userData.indoorReach : 0
    if (scene.fog != null) {
      this._fogColor.copy(scene.fog.color)
    }
    this._fogSun.setRGB(0, 0, 0)
    if (sun instanceof THREE.DirectionalLight) {
      this._sunDirection.subVectors(sun.position, sun.target.position).normalize().transformDirection(this._camera.matrixWorldInverse)
      this._fogSun.copy(sun.color).multiplyScalar(sun.intensity * sunScatter)
    }
  }

  public updateSunShadows(lights: readonly THREE.DirectionalLight[]): void {
    let count = 0
    for (const [n, map] of this._sunShadowMaps.entries()) {
      const shadow = lights[n]?.shadow
      map.value = shadow?.map?.depthTexture ?? null
      if (shadow == null || map.value == null || count !== n) {
        continue
      }
      this._sunShadowMatrices.value[n].copy(shadow.matrix)
      this._sunShadowTexels.value.setComponent(n, 1 / shadow.mapSize.x)
      this._sunShadowBias.value.setComponent(n, shadow.bias)
      this._sunShadowNormalBias.value.setComponent(n, shadow.normalBias)
      ++count
    }
    this._sunShadowCount.value = count
  }

  public renderScreenSpace(renderer: THREE.WebGLRenderer): void {
    this._active.value = this._ambientOcclusion.value || this._contact.value
    if (!this._active.value) {
      return
    }
    const target = renderer.getRenderTarget()
    renderer.setRenderTarget(this._raw)
    this._quad.material = this._shadingMaterial
    this._quad.render(renderer)
    renderer.setRenderTarget(this._blurred)
    this._quad.material = this._blurMaterial
    this._quad.render(renderer)
    renderer.setRenderTarget(target)
  }

  public get fragmentShader(): string {
    return worldShadingFrag
  }

  public override get uniforms(): Record<string, THREE.IUniform> {
    return {
      tWorldDepth: { value: this._depth },
      uProjectionInverse: { value: this._camera.projectionMatrixInverse },
      uProjection: { value: this._camera.projectionMatrix },
      uCameraWorld: { value: this._camera.matrixWorld },
      uAtmosphere: this._atmosphere,
      uIndoorReach: this._indoorReach,
      uFogColor: { value: this._fogColor },
      uFogSun: { value: this._fogSun },
      uSunView: { value: this._sunDirection },
      tDawnLut: { value: this._grading[0] },
      tNoonLut: { value: this._grading[1] },
      tDuskLut: { value: this._grading[2] },
      uDayPhase: this._dayPhase,
      tScreenShading: { value: this._blurred.texture },
      uScreenShading: this._active,
      uPlasticEdges: this._plasticEdges,
      uFilmic: this._filmic,
      tExposure: this._exposure,
      uExposed: this._exposed,
      toneMappingExposure: { value: 1 },
    }
  }
}
