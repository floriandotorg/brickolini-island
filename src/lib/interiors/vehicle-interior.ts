import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { shadowFilterFunctions } from '../effect/shadow-filter.ts'
import type { VehicleType } from '../vehicle-types.ts'

export type InteriorAction = 'exit' | 'horn' | 'info'
export type InteriorMeter = 'speed' | 'fuel'

const interiorAssets: Partial<Record<VehicleType, string>> = {
  bike: '/models/interiors/bike.glb',
  moto: '/models/interiors/moto.glb',
}

export const getVehicleInteriorAsset = (type: VehicleType, enabled: boolean): string | null => (enabled ? (interiorAssets[type] ?? null) : null)

const MAX_LEAN = THREE.MathUtils.degToRad(2.5)
const LEAN_RESPONSE = 5
const LEAN_PIVOT = new THREE.Vector3(0, -1.25, -0.5)
const FORWARD_AXIS = new THREE.Vector3(0, 0, 1)

interface Meter {
  kind: InteriorMeter
  mesh: THREE.Mesh
  plane: THREE.Plane
  start: number
  length: number
}

export const configureInteriorCamera = (camera: THREE.PerspectiveCamera, width: number, height: number, frameWidth = 640): void => {
  const aspect = Math.max(1, width) / Math.max(1, height)
  const viewWidth = Math.max(frameWidth, 480 * aspect)
  const viewHeight = viewWidth / aspect
  camera.setViewOffset(640, 480, (640 - viewWidth) / 2, 480 - viewHeight, viewWidth, viewHeight)
}

const HAND_MARGIN = 1.04

const measureFrameWidth = (model: THREE.Group): number => {
  const reference = new THREE.PerspectiveCamera(50, 4 / 3, 0.01, 10)
  reference.updateMatrixWorld()
  model.updateMatrixWorld(true)
  const point = new THREE.Vector3()
  let extent = 0
  model.traverse(object => {
    if (object instanceof THREE.Mesh && /curved[_ ]hand/i.test(object.name)) {
      const positions = object.geometry.getAttribute('position')
      for (let n = 0; n < positions.count; ++n) {
        extent = Math.max(extent, Math.abs(point.fromBufferAttribute(positions, n).applyMatrix4(object.matrixWorld).project(reference).x))
      }
    }
  })
  return Math.max(640, extent * 640 * HAND_MARGIN)
}

export const WORLD_SHADOW_CASCADES = 3

export interface InteriorLighting {
  worldShadowMap0: { value: THREE.Texture | null }
  worldShadowMap1: { value: THREE.Texture | null }
  worldShadowMap2: { value: THREE.Texture | null }
  worldShadowMatrices: { value: THREE.Matrix4[] }
  worldShadowTexel: { value: THREE.Vector3 }
  worldShadowBias: { value: THREE.Vector2 }
  worldShadowCount: { value: number }
}

const lightingDeclarations = `
uniform sampler2DShadow worldShadowMap0;
uniform sampler2DShadow worldShadowMap1;
uniform sampler2DShadow worldShadowMap2;
uniform mat4 worldShadowMatrices[${WORLD_SHADOW_CASCADES}];
uniform vec3 worldShadowTexel;
uniform vec2 worldShadowBias;
uniform int worldShadowCount;
${shadowFilterFunctions}

float worldShadowCascade(sampler2DShadow map, int cascade, float texel, vec3 position, vec3 positionDx, vec3 positionDy, inout bool found) {
  vec3 coord = (worldShadowMatrices[cascade] * vec4(position, 1.0)).xyz;
  coord.z += worldShadowBias.x;
  found = all(greaterThan(coord.xy, vec2(texel * 3.0))) && all(lessThan(coord.xy, vec2(1.0 - texel * 3.0))) && coord.z > 0.0 && coord.z < 1.0;
  if (!found) {
    return 1.0;
  }
  mat3 projection = mat3(worldShadowMatrices[cascade]);
  return filterShadowMap(map, coord, projection * positionDx, projection * positionDy, vec2(texel), vec2(texel));
}

float worldShadow(vec3 position, vec3 normal) {
  vec3 offset = position + normal * worldShadowBias.y;
  vec3 positionDx = dFdx(offset);
  vec3 positionDy = dFdy(offset);
  bool found = false;
  float visibility = worldShadowCount > 0 ? worldShadowCascade(worldShadowMap0, 0, worldShadowTexel.x, offset, positionDx, positionDy, found) : 1.0;
  if (!found && worldShadowCount > 1) {
    visibility = worldShadowCascade(worldShadowMap1, 1, worldShadowTexel.y, offset, positionDx, positionDy, found);
  }
  if (!found && worldShadowCount > 2) {
    visibility = worldShadowCascade(worldShadowMap2, 2, worldShadowTexel.z, offset, positionDx, positionDy, found);
  }
  return visibility;
}`

const lightingApplication = `
float interiorShadow = worldShadow(cameraPosition + transpose(mat3(viewMatrix)) * -vViewPosition, inverseTransformDirection(geometryNormal, viewMatrix));
reflectedLight.directDiffuse *= interiorShadow;
reflectedLight.directSpecular *= interiorShadow;
#include <lights_fragment_end>`

const hookLighting = (material: THREE.MeshStandardMaterial, lighting: InteriorLighting): void => {
  const previous = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer)
    Object.assign(shader.uniforms, lighting)
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>${lightingDeclarations}`).replace('#include <lights_fragment_end>', lightingApplication)
  }
  material.customProgramCacheKey = () => `${key}:interior-world-shadow`
  material.needsUpdate = true
}

const disposeModel = (model: THREE.Group): void => {
  model.removeFromParent()
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()
  model.traverse(object => {
    if (object instanceof THREE.Mesh) {
      geometries.add(object.geometry)
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        materials.add(material)
        for (const value of Object.values(material)) {
          if (value instanceof THREE.Texture) {
            textures.add(value)
          }
        }
      }
    }
  })
  for (const value of [...geometries, ...materials, ...textures]) {
    value.dispose()
  }
}

export class VehicleInterior {
  private _model: THREE.Group | null = null
  private _generation = 0
  private readonly _raycaster = new THREE.Raycaster()
  private readonly _pointer = new THREE.Vector2()
  private readonly _pressed = new Map<THREE.Object3D, THREE.Vector3>()
  private readonly _meters: Meter[] = []
  private readonly _localPlane = new THREE.Plane()
  private readonly _pressBounds = new THREE.Box3()
  private readonly _pressDirection = new THREE.Vector3()
  private readonly _leanOffset = new THREE.Vector3()
  private _lean = 0
  private _frameWidth = 640
  private readonly _fills = { speed: 0, fuel: 0 }
  public readonly lighting: InteriorLighting = {
    worldShadowMap0: { value: null },
    worldShadowMap1: { value: null },
    worldShadowMap2: { value: null },
    worldShadowMatrices: { value: Array.from({ length: WORLD_SHADOW_CASCADES }, () => new THREE.Matrix4()) },
    worldShadowTexel: { value: new THREE.Vector3() },
    worldShadowBias: { value: new THREE.Vector2() },
    worldShadowCount: { value: 0 },
  }
  private readonly _load: (url: string) => Promise<THREE.Group>

  public constructor(load: (url: string) => Promise<THREE.Group> = async url => (await new GLTFLoader().loadAsync(url)).scene) {
    this._load = load
  }

  public get model(): THREE.Group | null {
    return this._model
  }

  public get frameWidth(): number {
    return this._frameWidth
  }

  public get materials(): THREE.MeshStandardMaterial[] {
    const materials = new Set<THREE.MeshStandardMaterial>()
    this._model?.traverse(object => {
      if (object instanceof THREE.Mesh) {
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          if (material instanceof THREE.MeshStandardMaterial) {
            materials.add(material)
          }
        }
      }
    })
    return [...materials]
  }

  public async show(type: VehicleType, enabled: boolean): Promise<boolean> {
    this.clear()
    const url = getVehicleInteriorAsset(type, enabled)
    if (url == null) {
      return false
    }
    const generation = this._generation
    const model = await this._load(url)
    if (generation !== this._generation) {
      disposeModel(model)
      return false
    }
    model.traverse(object => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true
        object.receiveShadow = true
        const kind: unknown = object.userData.interiorMeter
        if ((kind === 'speed' || kind === 'fuel') && object.material instanceof THREE.Material) {
          object.geometry.computeBoundingBox()
          const box = object.geometry.boundingBox ?? new THREE.Box3()
          const plane = new THREE.Plane()
          object.material = object.material.clone()
          object.material.clippingPlanes = [plane]
          this._meters.push({ kind, mesh: object, plane, start: box.min.x, length: box.max.x - box.min.x })
        }
      }
    })
    this._frameWidth = measureFrameWidth(model)
    this._model = model
    for (const material of this.materials) {
      hookLighting(material, this.lighting)
    }
    this._lean = 0
    this.setMeters(0, 0)
    return true
  }

  public lean(turn: number, delta: number): void {
    if (this._model == null) {
      return
    }
    this._lean = THREE.MathUtils.damp(this._lean, THREE.MathUtils.clamp(turn, -1, 1) * MAX_LEAN, LEAN_RESPONSE, delta)
    this._model.quaternion.setFromAxisAngle(FORWARD_AXIS, this._lean)
    this._model.position.copy(LEAN_PIVOT).sub(this._leanOffset.copy(LEAN_PIVOT).applyQuaternion(this._model.quaternion))
  }

  public setMeters(speed: number, fuel: number): void {
    this._fills.speed = speed
    this._fills.fuel = fuel
    this.updateMeters()
  }

  public updateMeters(): void {
    for (const meter of this._meters) {
      const fill = THREE.MathUtils.clamp(this._fills[meter.kind], 0, 1)
      meter.mesh.visible = fill > 0.001
      meter.mesh.updateWorldMatrix(true, false)
      this._localPlane.normal.set(-1, 0, 0)
      this._localPlane.constant = meter.start + meter.length * fill
      meter.plane.copy(this._localPlane).applyMatrix4(meter.mesh.matrixWorld)
    }
  }

  public pick(camera: THREE.PerspectiveCamera, x: number, y: number): InteriorAction | null {
    if (this._model == null) {
      return null
    }
    this._model.updateMatrixWorld(true)
    camera.updateMatrixWorld(true)
    this._raycaster.setFromCamera(this._pointer.set(x, y), camera)
    const hit = this._raycaster.intersectObject(this._model, true)[0]
    let object: THREE.Object3D | null = hit?.object ?? null
    while (object != null) {
      const action: unknown = object.userData.interiorAction
      if (action === 'exit' || action === 'horn' || action === 'info') {
        return action
      }
      object = object.parent
    }
    return null
  }

  public press(action: InteriorAction): void {
    this.release()
    this._model?.traverse(object => {
      if (object.userData.interiorAction === action && action !== 'exit') {
        this._pressed.set(object, object.position.clone())
        if (action === 'horn') {
          object.position.y -= 0.012
        } else {
          object.updateWorldMatrix(true, true)
          this._pressBounds.setFromObject(object).getCenter(this._pressDirection)
          object.position.addScaledVector(this._pressDirection.normalize(), 0.008)
        }
      }
    })
  }

  public release(): void {
    for (const [object, position] of this._pressed) {
      object.position.copy(position)
    }
    this._pressed.clear()
  }

  public clear(): void {
    ++this._generation
    this.release()
    this._meters.length = 0
    if (this._model != null) {
      disposeModel(this._model)
      this._model = null
    }
  }
}
