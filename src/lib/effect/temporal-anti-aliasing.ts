import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import temporalResolveFrag from './shader/temporal-resolve.glsl'

const JITTER_SAMPLES = 16
const TELEPORT_DISTANCE = 4
const CUT_ALIGNMENT = 0.5
const STALE_SECONDS = 0.5

export const halton = (index: number, base: number): number => {
  let result = 0
  let fraction = 1 / base
  let remaining = index
  while (remaining > 0) {
    result += (remaining % base) * fraction
    remaining = Math.floor(remaining / base)
    fraction /= base
  }
  return result
}

export const jitterOffset = (frame: number): [number, number] => {
  const index = (frame % JITTER_SAMPLES) + 1
  return [halton(index, 2) - 0.5, halton(index, 3) - 0.5]
}

const createHistory = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false })

export class TemporalAntiAliasing {
  private _history = [createHistory(), createHistory()]
  private readonly _projection = new THREE.Matrix4()
  private readonly _projectionInverse = new THREE.Matrix4()
  private readonly _previousViewProjection = new THREE.Matrix4()
  private readonly _previousPosition = new THREE.Vector3()
  private readonly _previousForward = new THREE.Vector3()
  private readonly _position = new THREE.Vector3()
  private readonly _forward = new THREE.Vector3()
  private readonly _jitter = new THREE.Vector2()
  private readonly _material: THREE.ShaderMaterial
  private readonly _quad: FullScreenQuad
  private _frame = 0
  private _valid = false
  private _jittered = false
  private _lastResolve = 0
  private _width = 1
  private _height = 1

  public constructor(depth: THREE.DepthTexture) {
    this._material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: temporalResolveFrag,
      uniforms: {
        tCurrent: { value: null },
        tHistory: { value: null },
        tDepth: { value: depth },
        uReproject: { value: new THREE.Matrix4() },
        uJitter: { value: this._jitter },
        uReset: { value: true },
      },
      depthTest: false,
      depthWrite: false,
    })
    this._quad = new FullScreenQuad(this._material)
  }

  public resize(width: number, height: number): void {
    if (width === this._width && height === this._height) {
      return
    }
    this._width = width
    this._height = height
    for (const target of this._history) {
      target.setSize(width, height)
    }
    this._valid = false
  }

  public reset(): void {
    this._valid = false
  }

  public jitter(camera: THREE.PerspectiveCamera): void {
    const [x, y] = jitterOffset(this._frame++)
    this._jitter.set(x / this._width, y / this._height)
    this._projection.copy(camera.projectionMatrix)
    this._projectionInverse.copy(camera.projectionMatrixInverse)
    camera.projectionMatrix.elements[8] -= this._jitter.x * 2
    camera.projectionMatrix.elements[9] -= this._jitter.y * 2
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    this._jittered = true
  }

  public restore(camera: THREE.PerspectiveCamera): void {
    if (!this._jittered) {
      return
    }
    this._jittered = false
    camera.projectionMatrix.copy(this._projection)
    camera.projectionMatrixInverse.copy(this._projectionInverse)
  }

  public resolve(renderer: THREE.WebGLRenderer, source: THREE.Texture, camera: THREE.PerspectiveCamera): THREE.Texture {
    const now = performance.now()
    const stale = (now - this._lastResolve) / 1000 > STALE_SECONDS
    this._lastResolve = now
    camera.getWorldPosition(this._position)
    camera.getWorldDirection(this._forward)
    const cut = this._position.distanceTo(this._previousPosition) > TELEPORT_DISTANCE || this._forward.dot(this._previousForward) < CUT_ALIGNMENT
    const [previous, current] = this._history
    const uniforms = this._material.uniforms
    uniforms.tCurrent.value = source
    uniforms.tHistory.value = previous.texture
    uniforms.uReset.value = !this._valid || stale || cut
    uniforms.uReproject.value.multiplyMatrices(this._previousViewProjection, camera.matrixWorld).multiply(camera.projectionMatrixInverse)
    const target = renderer.getRenderTarget()
    renderer.setRenderTarget(current)
    this._quad.render(renderer)
    renderer.setRenderTarget(target)
    this._history = [current, previous]
    this._previousViewProjection.multiplyMatrices(this._jittered ? this._projection : camera.projectionMatrix, camera.matrixWorldInverse)
    this._previousPosition.copy(this._position)
    this._previousForward.copy(this._forward)
    this._valid = true
    return current.texture
  }

  public dispose(): void {
    for (const target of this._history) {
      target.dispose()
    }
    this._material.dispose()
    this._quad.dispose()
  }
}
