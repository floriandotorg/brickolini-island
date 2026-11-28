import * as THREE from 'three'
import { Water } from 'three/addons/objects/Water.js'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { compilePasses } from './compile-passes.ts'

const bounds = new THREE.Sphere()
const waterBounds = new THREE.Box3()

const historyFragment = `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 uRange;
varying vec2 vUv;
void main() {
  float depth = texture2D(tDepth, vUv).r;
  float linear = depth >= 1.0 ? 1e5 : uRange.x * uRange.y / (uRange.y - depth * (uRange.y - uRange.x));
  gl_FragColor = vec4(texture2D(tColor, vUv).rgb, linear);
}
`

const createHistoryTarget = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false })

const reachesBelow = (mesh: THREE.Mesh | THREE.BatchedMesh, level: number): boolean => {
  if (mesh instanceof THREE.BatchedMesh || mesh.geometry.boundingSphere == null) {
    return true
  }
  bounds.copy(mesh.geometry.boundingSphere).applyMatrix4(mesh.matrixWorld)
  return bounds.center.y - bounds.radius < level
}

export class WaterDepth {
  private readonly _depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType)
  private readonly _target = new THREE.WebGLRenderTarget(1, 1, { depthTexture: this._depth, stencilBuffer: false })
  private readonly _material = new THREE.MeshDepthMaterial({ colorWrite: false })
  private readonly _size = new THREE.Vector2(1, 1)
  private readonly _range = new THREE.Vector2()
  private readonly _hidden: THREE.Object3D[] = []
  private readonly _history = createHistoryTarget()
  private readonly _historyRange = new THREE.Vector2(0.1, 1000)
  private readonly _historyMaterial = new THREE.ShaderMaterial({
    uniforms: { tColor: { value: null }, tDepth: { value: null }, uRange: { value: this._historyRange } },
    vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: historyFragment,
    depthTest: false,
    depthWrite: false,
  })
  private readonly _historyQuad = new FullScreenQuad(this._historyMaterial)
  private readonly _historyView = new THREE.Matrix4()
  private readonly _historyViewProjection = new THREE.Matrix4()
  private readonly _historyValid = { value: 0 }

  public resize(width: number, height: number): void {
    this._size.set(width, height)
    this._target.setSize(width, height)
    this._history.setSize(Math.max(1, Math.ceil(width / 2)), Math.max(1, Math.ceil(height / 2)))
    this._historyValid.value = 0
  }

  private _captureHistory(renderer: THREE.WebGLRenderer, color: THREE.Texture, depth: THREE.DepthTexture, camera: THREE.PerspectiveCamera): void {
    if (this._historyValid.value > 0) {
      this._historyMaterial.uniforms.tColor.value = color
      this._historyMaterial.uniforms.tDepth.value = depth
      renderer.setRenderTarget(this._history)
      this._historyQuad.render(renderer)
    }
    this._historyRange.set(camera.near, camera.far)
    this._historyView.copy(camera.matrixWorldInverse)
    this._historyViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  }

  private _waters: Water[] = []
  private readonly _visibleWaters: Water[] = []
  private _level = 0
  private _frame = 0
  private readonly _reflectedView = new THREE.Matrix4()
  private readonly _reflectedViewProjection = new THREE.Matrix4()
  private readonly _reflectionValid = { value: 0 }
  private readonly _waterUniforms = {
    islandSceneDepth: { value: this._depth },
    islandViewport: { value: this._size },
    islandCameraRange: { value: this._range },
    islandHistory: { value: this._history.texture },
    islandHistoryView: { value: this._reflectedView },
    islandHistoryViewProjection: { value: this._reflectedViewProjection },
    islandHistoryValid: this._reflectionValid,
  }
  private readonly _hideAbove = (object: THREE.Object3D): void => {
    if ((object instanceof THREE.Mesh || object instanceof THREE.BatchedMesh) && !reachesBelow(object, this._level)) {
      this._hidden.push(object)
    }
  }

  public render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, previousColor: THREE.Texture, previousDepth: THREE.DepthTexture): void {
    if (this._frame++ % 60 === 0) {
      this._waters = []
      scene.traverse(object => {
        if (object instanceof Water) {
          this._waters.push(object)
        }
      })
      this._level = Math.max(...this._waters.map(water => waterBounds.setFromObject(water).max.y)) + 0.5
    }
    const waters = this._visibleWaters
    waters.length = 0
    for (const water of this._waters) {
      if (water.visible && water.parent != null) {
        waters.push(water)
      }
    }
    if (waters.length === 0) {
      this._historyValid.value = 0
      return
    }
    const target = renderer.getRenderTarget()
    this._reflectedView.copy(this._historyView)
    this._reflectedViewProjection.copy(this._historyViewProjection)
    this._reflectionValid.value = this._historyValid.value > 1 ? 1 : 0
    this._captureHistory(renderer, previousColor, previousDepth, camera)
    this._historyValid.value = Math.min(this._historyValid.value + 1, 2)
    this._range.set(camera.near, camera.far)
    for (const water of waters) {
      water.visible = false
      if (water.material.uniforms.islandSceneDepth !== this._waterUniforms.islandSceneDepth) {
        Object.assign(water.material.uniforms, this._waterUniforms)
      }
    }
    scene.traverseVisible(this._hideAbove)
    for (const object of this._hidden) {
      object.visible = false
    }
    const override = scene.overrideMaterial
    const shadows = renderer.shadowMap.autoUpdate
    scene.overrideMaterial = this._material
    renderer.shadowMap.autoUpdate = false
    try {
      renderer.setRenderTarget(this._target)
      renderer.render(scene, camera)
    } finally {
      scene.overrideMaterial = override
      renderer.shadowMap.autoUpdate = shadows
      renderer.setRenderTarget(target)
      for (const water of waters) {
        water.visible = true
      }
      for (const object of this._hidden) {
        object.visible = true
      }
      this._hidden.length = 0
    }
  }

  public compile(renderer: THREE.WebGLRenderer): void {
    compilePasses(renderer, this._history, [this._historyMaterial])
  }

  public dispose(): void {
    this._target.dispose()
    this._depth.dispose()
    this._material.dispose()
    this._history.dispose()
    this._historyMaterial.dispose()
    this._historyQuad.dispose()
  }
}
