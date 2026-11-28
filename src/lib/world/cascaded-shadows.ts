import * as THREE from 'three'
import { CSM } from 'three/addons/csm/CSM.js'
import { installLightCulling } from '../effect/light-culling.ts'
import { markSharedShaderHook } from '../effect/render-batches.ts'

const SHADOW_MAP_SIZE = 2048
const SCENE_SHADOW_MAP_SIZE = 4096
const CASCADE_DISTANCES = [8, 26]
const SCENE_GRID = 16
const SCENE_PADDING = 4
const SCENE_DEPTH_MARGIN = 50
const SCENE_MEASURE_FRAMES = 30
const SCENE_CASCADE_INTERVAL = 2
const DIRECTION_STEP = THREE.MathUtils.degToRad(0.25)
const SHADOW_DISTANCE = 400
const LIGHT_RANGE = 600
const LIGHT_MARGIN = 250
const NORMAL_BIAS_TEXELS = 1.5
const DEPTH_BIAS_TEXELS = 1

const origin = new THREE.Vector3()
const up = new THREE.Vector3(0, 1, 0)
const corner = new THREE.Vector3()
const lightOrientation = new THREE.Matrix4()
const worldToLight = new THREE.Matrix4()
const objectToLight = new THREE.Matrix4()
const sunDirection = new THREE.Vector3()

const casterBounds = (object: THREE.Object3D): THREE.Box3 | null => {
  if (!(object instanceof THREE.Mesh) || !object.castShadow) {
    return null
  }
  if (object instanceof THREE.InstancedMesh || object instanceof THREE.BatchedMesh) {
    if (object.boundingBox == null) {
      object.computeBoundingBox()
    }
    return object.boundingBox
  }
  if (!(object.geometry instanceof THREE.BufferGeometry)) {
    return null
  }
  if (object.geometry.boundingBox == null) {
    object.geometry.computeBoundingBox()
  }
  return object.geometry.boundingBox
}

const quantize = (bounds: THREE.Box3): void => {
  bounds.min.x = Math.floor((bounds.min.x - SCENE_PADDING) / SCENE_GRID) * SCENE_GRID
  bounds.min.y = Math.floor((bounds.min.y - SCENE_PADDING) / SCENE_GRID) * SCENE_GRID
  bounds.max.x = Math.ceil((bounds.max.x + SCENE_PADDING) / SCENE_GRID) * SCENE_GRID
  bounds.max.y = Math.ceil((bounds.max.y + SCENE_PADDING) / SCENE_GRID) * SCENE_GRID
  bounds.min.z = Math.floor(bounds.min.z / SCENE_GRID) * SCENE_GRID
  bounds.max.z = Math.ceil(bounds.max.z / SCENE_GRID) * SCENE_GRID
}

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
  private _frame = 0
  private _frustumExtent = 0
  private _sceneFitted = false
  private readonly _sceneBounds = new THREE.Box3()
  private readonly _measured = new THREE.Box3()

  private _measureScene(scene: THREE.Scene, direction: THREE.Vector3): void {
    lightOrientation.lookAt(origin, direction, up)
    worldToLight.copy(lightOrientation).invert()
    this._measured.makeEmpty()
    scene.traverseVisible(object => {
      const bounds = casterBounds(object)
      if (bounds == null || bounds.isEmpty()) {
        return
      }
      objectToLight.multiplyMatrices(worldToLight, object.matrixWorld)
      for (let n = 0; n < 8; ++n) {
        this._measured.expandByPoint(corner.set(n & 1 ? bounds.max.x : bounds.min.x, n & 2 ? bounds.max.y : bounds.min.y, n & 4 ? bounds.max.z : bounds.min.z).applyMatrix4(objectToLight))
      }
    })
    if (this._measured.isEmpty()) {
      this._sceneBounds.makeEmpty()
      return
    }
    quantize(this._measured)
    this._sceneBounds.copy(this._measured)
  }

  private _fitScene(csm: CSM): void {
    const light = csm.lights[csm.lights.length - 1]
    const bounds = this._sceneBounds
    const width = bounds.max.x - bounds.min.x
    const height = bounds.max.y - bounds.min.y
    const camera = light.shadow.camera
    if (bounds.isEmpty() || Math.max(width, height) >= this._frustumExtent) {
      if (this._sceneFitted) {
        this._sceneFitted = false
        camera.far = LIGHT_RANGE
        csm.updateFrustums()
      }
      return
    }
    this._sceneFitted = true
    const far = bounds.max.z - bounds.min.z + SCENE_DEPTH_MARGIN * 2
    if (camera.right !== width / 2 || camera.top !== height / 2 || camera.far !== far) {
      camera.left = -width / 2
      camera.right = width / 2
      camera.top = height / 2
      camera.bottom = -height / 2
      camera.far = far
      camera.updateProjectionMatrix()
    }
    lightOrientation.lookAt(origin, csm.lightDirection, up)
    light.position.set((bounds.min.x + bounds.max.x) / 2, (bounds.min.y + bounds.max.y) / 2, bounds.max.z + SCENE_DEPTH_MARGIN).applyMatrix4(lightOrientation)
    light.target.position.copy(light.position).add(csm.lightDirection)
  }

  private _updateFrustums(csm: CSM): void {
    csm.updateFrustums()
    const camera = csm.lights[csm.lights.length - 1].shadow.camera
    this._frustumExtent = camera.right - camera.left
    this._sceneFitted = false
  }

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
      installLightCulling()
      this._csm.fade = true
      this._csm.lights[this._csm.lights.length - 1].shadow.mapSize.set(SCENE_SHADOW_MAP_SIZE, SCENE_SHADOW_MAP_SIZE)
      this._updateFrustums(this._csm)
      this._frame = 0
    }
    const csm = this._csm
    const sun = this._sun
    if (sun == null) {
      return created
    }
    sunDirection.subVectors(sun.target.position, sun.position).normalize()
    const turned = csm.lightDirection.angleTo(sunDirection) >= DIRECTION_STEP
    if (turned) {
      csm.lightDirection.copy(sunDirection)
    }
    if (turned || this._frame++ % SCENE_MEASURE_FRAMES === 0) {
      this._measureScene(scene, csm.lightDirection)
    }
    this._intensity = sun.intensity || this._intensity
    sun.intensity = 0
    if (this._aspect !== camera.aspect || this._fov !== camera.fov) {
      this._aspect = camera.aspect
      this._fov = camera.fov
      this._updateFrustums(csm)
    }
    camera.updateWorldMatrix(true, false)
    csm.update()
    this._fitScene(csm)
    this._paceSceneCascade(csm.lights[csm.lights.length - 1])
    for (const light of csm.lights) {
      light.color.copy(sun.color)
      light.intensity = this._intensity
      const shadowCamera = light.shadow.camera
      const texel = Math.max((shadowCamera.right - shadowCamera.left) / light.shadow.mapSize.x, (shadowCamera.top - shadowCamera.bottom) / light.shadow.mapSize.y)
      light.shadow.normalBias = texel * NORMAL_BIAS_TEXELS
      light.shadow.bias = (-texel * DEPTH_BIAS_TEXELS) / (shadowCamera.far - shadowCamera.near)
      light.shadow.radius = 2
    }
    return created
  }

  private _paceSceneCascade(light: THREE.DirectionalLight): void {
    const shadow = light.shadow
    const camera = shadow.camera
    const moved = !this._scenePosition.equals(light.position) || this._sceneExtent.x !== camera.right || this._sceneExtent.y !== camera.top || this._sceneExtent.z !== camera.far
    this._scenePosition.copy(light.position)
    this._sceneExtent.set(camera.right, camera.top, camera.far)
    shadow.autoUpdate = !this._sceneFitted
    if (this._sceneFitted && (moved || shadow.map == null || ++this._sceneFrame % SCENE_CASCADE_INTERVAL === 0)) {
      shadow.needsUpdate = true
    }
  }

  private readonly _scenePosition = new THREE.Vector3()
  private readonly _sceneExtent = new THREE.Vector3()
  private _sceneFrame = 0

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
