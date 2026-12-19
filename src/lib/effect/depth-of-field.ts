import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

const FOCUS_REST = 18
const FOCUS_REACH = 100
const FOCUS_RESPONSE = 0.04
const CINEMATIC_FOCUS_RESPONSE = 0.2
const SUBJECT_GRID = 5
const SUBJECT_SPAN = 0.4

const createFocus = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false })

export class DepthOfField {
  public cinematic = false
  private readonly _target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })
  private readonly _material: THREE.ShaderMaterial
  private readonly _quad: FullScreenQuad
  private readonly _focus = [createFocus(), createFocus()]
  private readonly _focusMaterial: THREE.ShaderMaterial
  private _focused = false
  private _frame = 0

  public constructor(camera: THREE.PerspectiveCamera, depth: THREE.DepthTexture) {
    this._material = new THREE.ShaderMaterial({
      uniforms: {
        source: { value: null },
        depth: { value: depth },
        projectionInverse: { value: camera.projectionMatrixInverse },
        focus: { value: null },
        strength: { value: 1 },
        phase: { value: 0 },
        sampleScale: { value: 1 },
      },
      vertexShader: 'uniform sampler2D focus; varying vec2 vUv; varying float vFocus; void main() { vUv = uv; vFocus = texture2D(focus, vec2(0.5)).r; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        varying vec2 vUv;
        varying float vFocus;
        uniform sampler2D source;
        uniform sampler2D depth;
        uniform mat4 projectionInverse;
        uniform float strength;
        uniform float phase;
        uniform float sampleScale;
        float distanceAt(vec2 uv) {
          vec4 p = projectionInverse * vec4(uv * 2.0 - 1.0, texture2D(depth, uv).r * 2.0 - 1.0, 1.0);
          return -p.z / p.w;
        }
        void main() {
          vec2 resolution = vec2(textureSize(source, 0));
          float distance = distanceAt(vUv);
          float coc = clamp(abs(distance - vFocus) / max(distance, 0.1), 0.0, 1.0);
          float tilt = smoothstep(0.2, 0.5, abs(vUv.y - 0.5));
          float radius = min(coc * strength + tilt * 0.6, 8.0);
          vec4 sharp = texture2D(source, vUv);
          if (radius < 0.35) {
            gl_FragColor = sharp;
            return;
          }
          int samples = int((radius < 2.0 ? 12.0 : 32.0) * sampleScale);
          vec4 color = vec4(0.0);
          float weight = 0.0;
          for (int n = 0; n < samples; ++n) {
            float index = float(n) + phase;
            float angle = index * 2.399963;
            vec2 offset = vec2(cos(angle), sin(angle)) * sqrt((index + 0.5) / float(samples)) * radius / resolution;
            vec2 uv = clamp(vUv + offset, vec2(0.0), vec2(1.0));
            float sampleDistance = distanceAt(uv);
            float accept = 1.0 - smoothstep(0.5, 2.0, max(distance - sampleDistance, 0.0));
            color += texture2D(source, uv) * accept;
            weight += accept;
          }
          vec4 blurred = weight > 0.001 ? color / weight : sharp;
          gl_FragColor = mix(sharp, blurred, smoothstep(0.35, 1.5, radius));
        }`,
      depthTest: false,
      depthWrite: false,
    })
    this._quad = new FullScreenQuad(this._material)
    this._focusMaterial = new THREE.ShaderMaterial({
      uniforms: { depth: { value: depth }, previous: { value: null }, projectionInverse: { value: camera.projectionMatrixInverse }, settled: { value: false }, cinematic: { value: false } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D depth;
        uniform sampler2D previous;
        uniform mat4 projectionInverse;
        uniform bool settled;
        uniform bool cinematic;
        float distanceAt(vec2 uv) {
          float sampled = texture2D(depth, uv).r;
          vec4 p = projectionInverse * vec4(uv * 2.0 - 1.0, sampled * 2.0 - 1.0, 1.0);
          float distance = -p.z / p.w;
          return sampled >= 0.999999 || distance > ${FOCUS_REACH.toFixed(1)} ? ${FOCUS_REST.toFixed(1)} : max(distance, 1.0);
        }
        void main() {
          float aim = distanceAt(vec2(0.5));
          if (cinematic) {
            for (int y = 0; y < ${SUBJECT_GRID}; ++y) {
              for (int x = 0; x < ${SUBJECT_GRID}; ++x) {
                vec2 uv = vec2(0.5) + (vec2(float(x), float(y)) / ${(SUBJECT_GRID - 1).toFixed(1)} - 0.5) * ${SUBJECT_SPAN};
                aim = min(aim, distanceAt(uv));
              }
            }
          }
          float response = cinematic ? ${CINEMATIC_FOCUS_RESPONSE} : ${FOCUS_RESPONSE};
          float focus = settled ? mix(texture2D(previous, vec2(0.5)).r, aim, response) : aim;
          gl_FragColor = vec4(focus, 0.0, 0.0, 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
    })
  }

  public render(renderer: THREE.WebGLRenderer, source: THREE.Texture, accumulated = false): THREE.Texture {
    ++this._frame
    const previous = this._focus[this._frame % 2]
    const current = this._focus[(this._frame + 1) % 2]
    this._focusMaterial.uniforms.previous.value = previous.texture
    this._focusMaterial.uniforms.settled.value = this._focused
    this._focusMaterial.uniforms.cinematic.value = this.cinematic
    this._quad.material = this._focusMaterial
    renderer.setRenderTarget(current)
    this._quad.render(renderer)
    this._quad.material = this._material
    this._focused = true
    this._material.uniforms.focus.value = current.texture
    this._material.uniforms.strength.value = this.cinematic ? 7 : 1.1
    this._material.uniforms.source.value = source
    this._material.uniforms.phase.value = accumulated ? (this._frame % 4) / 4 : 0
    this._material.uniforms.sampleScale.value = accumulated ? 0.5 : 1
    renderer.setRenderTarget(this._target)
    this._quad.render(renderer)
    renderer.setRenderTarget(null)
    return this._target.texture
  }

  public resize(width: number, height: number): void {
    this._target.setSize(width, height)
  }

  public dispose(): void {
    this._target.dispose()
    for (const focus of this._focus) {
      focus.dispose()
    }
    this._focusMaterial.dispose()
    this._material.dispose()
    this._quad.dispose()
  }
}
