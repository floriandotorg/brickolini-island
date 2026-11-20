import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { shadowFilterFunctions } from '../effect/shadow-filter.ts'
import type { VehicleType } from '../vehicle-types.ts'

export const InteriorActions = ['exit', 'horn', 'info', 'takeoff', 'land', 'pizza', 'donut'] as const
export type InteriorAction = (typeof InteriorActions)[number]
export type InteriorMeter = 'speed' | 'fuel'

export const isInteriorAction = (value: unknown): value is InteriorAction => InteriorActions.some(action => action === value)

export interface InteriorOptions {
  variants?: readonly string[]
  disabledActions?: readonly InteriorAction[]
  paint?: (key: string) => THREE.ColorRepresentation | null
}

const interiorAssets: Record<VehicleType, string> = {
  bike: '/models/interiors/bike.glb',
  moto: '/models/interiors/moto.glb',
  ambul: '/models/interiors/ambul.glb',
  towtk: '/models/interiors/towtk.glb',
  dunecar: '/models/interiors/dunecar.glb',
  jetski: '/models/interiors/jetski.glb',
  racecar: '/models/interiors/racecar.glb',
  helicopter: '/models/interiors/helicopter.glb',
  skate: '/models/interiors/skate.glb',
}

export const getVehicleInteriorAsset = (type: VehicleType, enabled: boolean): string | null => (enabled ? interiorAssets[type] : null)

const MAX_LEAN = THREE.MathUtils.degToRad(2.5)
const LEAN_RESPONSE = 5
const STEER_RESPONSE = 7
const LEAN_PIVOT = new THREE.Vector3(0, -1.25, -0.5)
const FORWARD_AXIS = new THREE.Vector3(0, 0, 1)
const STEER_AXIS = new THREE.Vector3(0, 1, 0)

interface Meter {
  kind: InteriorMeter
  mesh: THREE.Mesh
  plane: THREE.Plane
  start: number
  length: number
}

interface Steer {
  object: THREE.Object3D
  rest: THREE.Quaternion
  angle: number
}

interface Bend {
  mesh: THREE.Mesh
  steer: THREE.Object3D
  rest: Float32Array
  restNormals: Float32Array | null
  weights: Float32Array
  steerRest: THREE.Matrix4
}

interface BendDescription {
  steer: string
  from: [number, number, number]
  to: [number, number, number]
}

const isPoint = (value: unknown): value is [number, number, number] => Array.isArray(value) && value.length === 3 && value.every(entry => typeof entry === 'number')

const parseBend = (value: unknown): BendDescription | null => {
  const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value
  if (parsed == null || typeof parsed !== 'object' || !('steer' in parsed) || !('from' in parsed) || !('to' in parsed)) {
    return null
  }
  const { steer, from, to } = parsed
  return typeof steer === 'string' && isPoint(from) && isPoint(to) ? { steer, from, to } : null
}

const fromBlender = ([x, y, z]: [number, number, number]): THREE.Vector3 => new THREE.Vector3(x, z, -y)

const bendWeights = (mesh: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3): Float32Array => {
  const positions = mesh.geometry.getAttribute('position')
  const inverse = mesh.matrixWorld.clone().invert()
  const start = from.clone().applyMatrix4(inverse)
  const axis = to.clone().applyMatrix4(inverse).sub(start)
  const lengthSquared = Math.max(axis.lengthSq(), 1e-9)
  const point = new THREE.Vector3()
  const weights = new Float32Array(positions.count)
  for (let n = 0; n < positions.count; ++n) {
    const t = THREE.MathUtils.clamp(point.fromBufferAttribute(positions, n).sub(start).dot(axis) / lengthSquared, 0, 1)
    weights[n] = t * t * (3 - 2 * t)
  }
  return weights
}

interface Indicator {
  mesh: THREE.Object3D
  index: number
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

export const disposeModel = (model: THREE.Object3D): void => {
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

const findInherited = (object: THREE.Object3D, key: string, root: THREE.Object3D): unknown => {
  let current: THREE.Object3D | null = object
  while (current != null) {
    if (current.userData[key] != null) {
      return current.userData[key]
    }
    if (current === root) {
      return null
    }
    current = current.parent
  }
  return null
}

const isShown = (object: THREE.Object3D, root: THREE.Object3D): boolean => {
  let current: THREE.Object3D | null = object
  while (current != null) {
    if (!current.visible) {
      return false
    }
    if (current === root) {
      return true
    }
    current = current.parent
  }
  return true
}

export class VehicleInterior {
  private _model: THREE.Group | null = null
  private _generation = 0
  private readonly _raycaster = new THREE.Raycaster()
  private readonly _pointer = new THREE.Vector2()
  private readonly _pressed = new Map<THREE.Object3D, THREE.Vector3>()
  private readonly _meters: Meter[] = []
  private readonly _steers: Steer[] = []
  private readonly _indicators: Indicator[] = []
  private readonly _bends: Bend[] = []
  private readonly _bendMatrix = new THREE.Matrix4()
  private readonly _bendNormalMatrix = new THREE.Matrix3()
  private readonly _bendPoint = new THREE.Vector3()
  private readonly _bendMoved = new THREE.Vector3()
  private readonly _modelInverse = new THREE.Matrix4()
  private readonly _meshLocal = new THREE.Matrix4()
  private readonly _steerLocal = new THREE.Matrix4()
  private readonly _localPlane = new THREE.Plane()
  private readonly _pressBounds = new THREE.Box3()
  private readonly _pressDirection = new THREE.Vector3()
  private readonly _leanOffset = new THREE.Vector3()
  private readonly _steerRotation = new THREE.Quaternion()
  private _disabledActions: readonly InteriorAction[] = []
  private _lean = 0
  private _steer = 0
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

  public async show(type: VehicleType, enabled: boolean, options: InteriorOptions = {}): Promise<boolean> {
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
    const variants = options.variants ?? []
    const paintedMaterials = new Map<string, THREE.MeshStandardMaterial>()
    const replacedMaterials = new Set<THREE.Material>()
    model.traverse(object => {
      const variant: unknown = object.userData.interiorVariant
      if (typeof variant === 'string') {
        object.visible = variants.includes(variant)
      }
      const steer: unknown = object.userData.interiorSteer
      if (typeof steer === 'number') {
        this._steers.push({ object, rest: object.quaternion.clone(), angle: THREE.MathUtils.degToRad(steer) })
      }
      const indicator: unknown = object.userData.interiorIndicator
      if (typeof indicator === 'number') {
        this._indicators.push({ mesh: object, index: indicator })
      }
      if (!(object instanceof THREE.Mesh)) {
        return
      }
      object.castShadow = true
      object.receiveShadow = true
      const paintKey = findInherited(object, 'interiorColor', model)
      const paint = typeof paintKey === 'string' ? (options.paint?.(paintKey) ?? null) : null
      if (paint != null && object.material instanceof THREE.MeshStandardMaterial) {
        const paintColor = new THREE.Color(paint)
        const key = `${object.material.uuid}/${paintColor.getHexString()}`
        let painted = paintedMaterials.get(key)
        if (painted == null) {
          painted = object.material.clone()
          painted.color.copy(paintColor)
          paintedMaterials.set(key, painted)
        }
        replacedMaterials.add(object.material)
        object.material = painted
      }
      const kind: unknown = object.userData.interiorMeter
      if ((kind === 'speed' || kind === 'fuel') && object.material instanceof THREE.Material) {
        object.geometry.computeBoundingBox()
        const box = object.geometry.boundingBox ?? new THREE.Box3()
        const plane = new THREE.Plane()
        replacedMaterials.add(object.material)
        object.material = object.material.clone()
        object.material.clippingPlanes = [plane]
        this._meters.push({ kind, mesh: object, plane, start: box.min.x, length: box.max.x - box.min.x })
      }
    })
    model.traverse(object => {
      if (object instanceof THREE.Mesh) {
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          replacedMaterials.delete(material)
        }
      }
    })
    for (const material of replacedMaterials) {
      material.dispose()
    }
    this.collectBends(model)
    this._disabledActions = options.disabledActions ?? []
    this._frameWidth = measureFrameWidth(model)
    this._model = model
    for (const material of this.materials) {
      hookLighting(material, this.lighting)
    }
    this._lean = 0
    this._steer = 0
    this.setMeters(0, 0)
    this.setIndicators(0)
    return true
  }

  private collectBends(model: THREE.Group): void {
    model.updateMatrixWorld(true)
    model.traverse(object => {
      const description = parseBend(object.userData.interiorBend)
      if (description == null) {
        return
      }
      const steer = model.getObjectByName(description.steer.replaceAll(' ', '_')) ?? model.getObjectByName(description.steer)
      if (steer == null) {
        return
      }
      const meshes: THREE.Mesh[] = []
      object.traverse(child => {
        if (child instanceof THREE.Mesh) {
          meshes.push(child)
        }
      })
      for (const mesh of meshes) {
        const geometry = mesh.geometry.clone()
        mesh.geometry.dispose()
        mesh.geometry = geometry
        const normals = geometry.getAttribute('normal')
        this._bends.push({
          mesh,
          steer,
          rest: Float32Array.from(geometry.getAttribute('position').array),
          restNormals: normals == null ? null : Float32Array.from(normals.array),
          weights: bendWeights(mesh, fromBlender(description.from), fromBlender(description.to)),
          steerRest: model.matrixWorld.clone().invert().multiply(steer.matrixWorld).invert(),
        })
      }
    })
  }

  private updateBends(): void {
    const model = this._model
    if (this._bends.length === 0 || model == null) {
      return
    }
    model.updateMatrixWorld(true)
    this._modelInverse.copy(model.matrixWorld).invert()
    for (const bend of this._bends) {
      this._meshLocal.multiplyMatrices(this._modelInverse, bend.mesh.matrixWorld)
      this._steerLocal.multiplyMatrices(this._modelInverse, bend.steer.matrixWorld)
      this._bendMatrix.copy(this._meshLocal).invert().multiply(this._steerLocal).multiply(bend.steerRest).multiply(this._meshLocal)
      this._bendNormalMatrix.setFromMatrix4(this._bendMatrix)
      const positions = bend.mesh.geometry.getAttribute('position')
      const normals = bend.mesh.geometry.getAttribute('normal')
      for (let n = 0; n < positions.count; ++n) {
        const weight = bend.weights[n]
        this._bendPoint.fromArray(bend.rest, n * 3)
        this._bendMoved.copy(this._bendPoint).applyMatrix4(this._bendMatrix)
        this._bendPoint.lerp(this._bendMoved, weight)
        positions.setXYZ(n, this._bendPoint.x, this._bendPoint.y, this._bendPoint.z)
        if (bend.restNormals != null && normals != null) {
          this._bendPoint.fromArray(bend.restNormals, n * 3)
          this._bendMoved.copy(this._bendPoint).applyMatrix3(this._bendNormalMatrix)
          this._bendPoint.lerp(this._bendMoved, weight).normalize()
          normals.setXYZ(n, this._bendPoint.x, this._bendPoint.y, this._bendPoint.z)
        }
      }
      positions.needsUpdate = true
      if (normals != null) {
        normals.needsUpdate = true
      }
      bend.mesh.geometry.computeBoundingSphere()
      bend.mesh.geometry.computeBoundingBox()
    }
  }

  public lean(turn: number, delta: number): void {
    if (this._model == null) {
      return
    }
    const target = THREE.MathUtils.clamp(turn, -1, 1)
    this._lean = THREE.MathUtils.damp(this._lean, target * MAX_LEAN, LEAN_RESPONSE, delta)
    this._model.quaternion.setFromAxisAngle(FORWARD_AXIS, this._lean)
    this._model.position.copy(LEAN_PIVOT).sub(this._leanOffset.copy(LEAN_PIVOT).applyQuaternion(this._model.quaternion))
    this._steer = THREE.MathUtils.damp(this._steer, target, STEER_RESPONSE, delta)
    for (const steer of this._steers) {
      steer.object.quaternion.copy(steer.rest).multiply(this._steerRotation.setFromAxisAngle(STEER_AXIS, this._steer * steer.angle))
    }
    this.updateBends()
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

  public setIndicators(count: number): void {
    for (const indicator of this._indicators) {
      indicator.mesh.visible = indicator.index <= count
    }
  }

  public pick(camera: THREE.PerspectiveCamera, x: number, y: number): InteriorAction | null {
    const model = this._model
    if (model == null) {
      return null
    }
    model.updateMatrixWorld(true)
    camera.updateMatrixWorld(true)
    this._raycaster.setFromCamera(this._pointer.set(x, y), camera)
    const hit = this._raycaster.intersectObject(model, true).find(intersection => isShown(intersection.object, model))
    if (hit == null) {
      return null
    }
    const action = findInherited(hit.object, 'interiorAction', model)
    return isInteriorAction(action) && !this._disabledActions.includes(action) ? action : null
  }

  public press(action: InteriorAction): void {
    this.release()
    this._model?.traverse(object => {
      if (object.userData.interiorAction === action && action !== 'exit' && object.visible) {
        this._pressed.set(object, object.position.clone())
        object.updateWorldMatrix(true, true)
        this._pressBounds.setFromObject(object).getCenter(this._pressDirection)
        const camera = this._model?.parent
        if (camera != null) {
          this._pressDirection.sub(camera.getWorldPosition(this._leanOffset))
        }
        if (object.parent != null) {
          this._pressDirection.applyQuaternion(object.parent.getWorldQuaternion(this._steerRotation).invert())
        }
        object.position.addScaledVector(this._pressDirection.normalize(), action === 'horn' ? 0.012 : 0.008)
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
    this._steers.length = 0
    this._indicators.length = 0
    this._bends.length = 0
    this._disabledActions = []
    if (this._model != null) {
      disposeModel(this._model)
      this._model = null
    }
  }
}
