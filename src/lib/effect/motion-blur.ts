import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { Effect } from './effect.ts'
import motionBlurFrag from './shader/motion-blur.glsl'

const SHUTTER = 0.6
const REFERENCE_FRAME = 1 / 60
const MAXIMUM_LENGTH = 0.04
const TELEPORT_DISTANCE = 4
const FADE_RESPONSE = 6

export class MotionBlur {
  public enabled = false
  private readonly _target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })
  private readonly _previousViewProjection = new THREE.Matrix4()
  private readonly _previousPosition = new THREE.Vector3()
  private readonly _position = new THREE.Vector3()
  private readonly _material: THREE.ShaderMaterial
  private readonly _quad: FullScreenQuad
  private _strength = 0
  private _hasPrevious = false
  private _lastRender = 0

  public constructor(depth: THREE.DepthTexture) {
    this._material = new THREE.ShaderMaterial({
      uniforms: {
        source: { value: null },
        depth: { value: depth },
        projectionInverse: { value: new THREE.Matrix4() },
        cameraWorld: { value: new THREE.Matrix4() },
        previousViewProjection: { value: this._previousViewProjection },
        scale: { value: 0 },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D source;
        uniform sampler2D depth;
        uniform mat4 projectionInverse;
        uniform mat4 cameraWorld;
        uniform mat4 previousViewProjection;
        uniform float scale;
        void main() {
          vec4 view = projectionInverse * vec4(vUv * 2.0 - 1.0, texture2D(depth, vUv).r * 2.0 - 1.0, 1.0);
          vec4 previous = previousViewProjection * (cameraWorld * vec4(view.xyz / view.w, 1.0));
          vec2 velocity = (vUv - (previous.xy / previous.w * 0.5 + 0.5)) * scale;
          float speed = length(velocity);
          velocity *= speed > ${MAXIMUM_LENGTH.toFixed(4)} ? ${MAXIMUM_LENGTH.toFixed(4)} / speed : 1.0;
          if (previous.w <= 0.0 || length(velocity * vec2(textureSize(source, 0))) < 0.75) {
            gl_FragColor = texture2D(source, vUv);
            return;
          }
          vec4 color = vec4(0.0);
          for (int n = 0; n < 13; ++n) {
            color += texture2D(source, clamp(vUv + velocity * (float(n) / 12.0 - 0.5), vec2(0.0), vec2(1.0)));
          }
          gl_FragColor = color / 13.0;
        }`,
      depthTest: false,
      depthWrite: false,
    })
    this._quad = new FullScreenQuad(this._material)
  }

  public resize(width: number, height: number): void {
    this._target.setSize(width, height)
  }

  public render(renderer: THREE.WebGLRenderer, source: THREE.Texture, camera: THREE.PerspectiveCamera): THREE.Texture | null {
    const now = performance.now()
    const delta = this._lastRender === 0 ? REFERENCE_FRAME : Math.max(0.001, (now - this._lastRender) / 1000)
    this._lastRender = now
    this._strength = THREE.MathUtils.damp(this._strength, this.enabled ? 1 : 0, FADE_RESPONSE, Math.min(delta, 0.1))
    camera.updateMatrixWorld()
    camera.getWorldPosition(this._position)
    const continuous = this._hasPrevious && this._position.distanceTo(this._previousPosition) < TELEPORT_DISTANCE
    let output: THREE.Texture | null = null
    if (continuous && this._strength > 0.01) {
      this._material.uniforms.source.value = source
      this._material.uniforms.projectionInverse.value.copy(camera.projectionMatrixInverse)
      this._material.uniforms.cameraWorld.value.copy(camera.matrixWorld)
      this._material.uniforms.scale.value = this._strength * SHUTTER * Math.min(2, REFERENCE_FRAME / delta)
      const target = renderer.getRenderTarget()
      renderer.setRenderTarget(this._target)
      this._quad.render(renderer)
      renderer.setRenderTarget(target)
      output = this._target.texture
    }
    this._previousViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this._previousPosition.copy(this._position)
    this._hasPrevious = true
    return output
  }

  public dispose(): void {
    this._target.dispose()
    this._material.dispose()
    this._quad.dispose()
  }
}

export class MotionBlurEffect extends Effect {
  private readonly _blur = new THREE.Vector2()

  public get fragmentShader(): string {
    return motionBlurFrag
  }

  public override get uniforms(): Record<string, THREE.IUniform> {
    return { uMotionBlur: { value: this._blur } }
  }

  public setBlur(x: number, y: number): void {
    this._blur.set(x, y)
  }
}
