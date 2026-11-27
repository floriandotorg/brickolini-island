import * as THREE from 'three'
import { CSM } from 'three/addons/csm/CSM.js'
import { markSharedShaderHook } from '../effect/render-batches.ts'

const SHADOW_MAP_SIZE = 2048
const CASCADE_DISTANCES = [10, 34, 110]
const SHADOW_DISTANCE = 400
const LIGHT_RANGE = 600
const LIGHT_MARGIN = 250
const NORMAL_BIAS_TEXELS = 1.5
const DEPTH_BIAS_TEXELS = 1

const splitCascades = (_cascades: number, _near: number, far: number, target: number[]): void => {
  for (const distance of CASCADE_DISTANCES) {
    target.push(Math.min(distance / far, 1))
  }
  target.push(1)
}

export class CascadedShadows {
  private _csm: CSM | null = null
  private _sun: THREE.DirectionalLight | null = null
  private readonly _previousHooks = new Map<THREE.Material, THREE.Material['onBeforeCompile']>()
  private _aspect = 0
  private _fov = 0

  public update(scene: THREE.Scene, camera: THREE.PerspectiveCamera): boolean {
    let created = false
    if (this._csm == null) {
      const sun = scene.children.find(object => object instanceof THREE.DirectionalLight && object.castShadow)
      if (!(sun instanceof THREE.DirectionalLight)) {
        return false
      }
      created = true
      this._sun = sun
      sun.castShadow = false
      this._csm = new CSM({
        camera,
        parent: scene,
        cascades: CASCADE_DISTANCES.length + 1,
        maxFar: SHADOW_DISTANCE,
        lightFar: LIGHT_RANGE,
        lightMargin: LIGHT_MARGIN,
        mode: 'custom',
        customSplitsCallback: splitCascades,
        shadowMapSize: SHADOW_MAP_SIZE,
        shadowBias: -0.00005,
        lightDirection: new THREE.Vector3().subVectors(sun.target.position, sun.position).normalize(),
      })
      this._csm.fade = true
      this._csm.updateFrustums()
    }
    const csm = this._csm
    const sun = this._sun
    if (sun == null) {
      return created
    }
    csm.lightDirection.subVectors(sun.target.position, sun.position).normalize()
    for (const light of csm.lights) {
      light.color.copy(sun.color)
      light.intensity = sun.intensity || this._intensity
      const texel = (light.shadow.camera.right - light.shadow.camera.left) / SHADOW_MAP_SIZE
      light.shadow.normalBias = texel * NORMAL_BIAS_TEXELS
      light.shadow.bias = (-texel * DEPTH_BIAS_TEXELS) / LIGHT_RANGE
      light.shadow.radius = 2
    }
    this._intensity = sun.intensity || this._intensity
    sun.intensity = 0
    if (this._aspect !== camera.aspect || this._fov !== camera.fov) {
      this._aspect = camera.aspect
      this._fov = camera.fov
      csm.updateFrustums()
    }
    camera.updateWorldMatrix(true, false)
    csm.update()
    return created
  }

  public setupMaterial(material: THREE.Material): void {
    const csm = this._csm
    if (csm == null || !(material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshLambertMaterial || material instanceof THREE.MeshPhongMaterial) || this._previousHooks.has(material)) {
      return
    }
    const previous = material.onBeforeCompile
    this._previousHooks.set(material, previous)
    csm.setupMaterial(material)
    const compile = material.onBeforeCompile
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer)
      previous.call(material, shader, renderer)
    }
    material.needsUpdate = true
    markSharedShaderHook(material)
  }

  private _intensity = 1

  public get lights(): readonly THREE.DirectionalLight[] {
    return this._csm?.lights ?? []
  }

  public dispose(): void {
    if (this._csm) {
      for (const light of this._csm.lights) {
        light.shadow.dispose()
      }
      this._csm.remove()
      this._csm.dispose()
      this._csm = null
    }
    for (const [material, previous] of this._previousHooks) {
      material.onBeforeCompile = previous
    }
    this._previousHooks.clear()
    if (this._sun != null) {
      this._sun.castShadow = true
      this._sun.intensity = this._intensity
      this._sun = null
    }
  }
}
