import * as THREE from 'three'
import { shadowFilterFunctions } from '../effect/shadow-filter.ts'
import { accelerateRaycasts } from '../raycast-mesh.ts'
import type { VehicleType } from '../vehicle-types.ts'
import { hasRoadSteering, vehicleSteering } from '../world/vehicle-steering.ts'
import { buildCockpit } from './cockpits/index.ts'
import { resetMaterialCache } from './kit/materials.ts'
import { disposeObject, isPressMotion } from './tags.ts'

export const InteriorActions = ['exit', 'horn', 'info', 'takeoff', 'land', 'pizza', 'donut'] as const
export type InteriorAction = (typeof InteriorActions)[number]
export type InteriorMeter = 'speed' | 'fuel'

export const isInteriorAction = (value: unknown): value is InteriorAction => InteriorActions.some(action => action === value)

export interface InteriorOptions {
  variants?: readonly string[]
  disabledActions?: readonly InteriorAction[]
  paint?: (key: string) => THREE.ColorRepresentation | null
}

export const COCKPIT_FOV = 50
export const MAP_LID = 'map lid'

const MAX_LEAN = THREE.MathUtils.degToRad(2)
const LEAN_RESPONSE = 5
const STEER_RESPONSE = 8
const LEAN_PIVOT = new THREE.Vector3(0, -1.4, -0.6)
const FORWARD_AXIS = new THREE.Vector3(0, 0, 1)
const UP_AXIS = new THREE.Vector3(0, 1, 0)

interface Stretch {
  object: THREE.Object3D
  anchor: THREE.Object3D
  target: THREE.Vector3
}

const isStretchTag = (value: unknown): value is { anchor: THREE.Object3D; target: THREE.Vector3 } => value != null && typeof value === 'object' && 'anchor' in value && value.anchor instanceof THREE.Object3D && 'target' in value && value.target instanceof THREE.Vector3

export const configureInteriorCamera = (camera: THREE.PerspectiveCamera, width: number, height: number, frameWidth = 640): void => {
  const aspect = Math.max(1, width) / Math.max(1, height)
  const viewWidth = Math.max(frameWidth, 480 * aspect)
  const viewHeight = viewWidth / aspect
  camera.setViewOffset(640, 480, (640 - viewWidth) / 2, 480 - viewHeight, viewWidth, viewHeight)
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
  return filterShadowMap(map, coord, projection * positionDx, projection * positionDy, vec2(texel), vec2(texel), 0.0005);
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

interface Meter {
  kind: InteriorMeter
  mesh: THREE.Mesh
  plane: THREE.Plane
  axis: 'x' | 'y'
  start: number
  length: number
}

interface Steer {
  object: THREE.Object3D
  rest: THREE.Quaternion
  axis: THREE.Vector3
  angle: number
}

interface Pressable {
  object: THREE.Object3D
  action: InteriorAction
  rest: THREE.Vector3
  restRotation: THREE.Euler
  offset: THREE.Vector3
  rotation: THREE.Euler
}

const isShown = (object: THREE.Object3D, root: THREE.Object3D): boolean => {
  for (let current: THREE.Object3D | null = object; current != null && current !== root; current = current.parent) {
    if (!current.visible) {
      return false
    }
  }
  return true
}

const measureFrameWidth = (model: THREE.Group): number => {
  const reference = new THREE.PerspectiveCamera(COCKPIT_FOV, 4 / 3, 0.01, 10)
  reference.updateMatrixWorld()
  model.updateMatrixWorld(true)
  const point = new THREE.Vector3()
  let extent = 0
  model.traverse(object => {
    if (!(object instanceof THREE.Mesh) || !isShown(object, model)) {
      return
    }
    let framed = false
    for (let current: THREE.Object3D | null = object; current != null; current = current.parent) {
      framed ||= current.userData.frame === true
    }
    if (!framed) {
      return
    }
    const positions = object.geometry.getAttribute('position')
    for (let n = 0; n < positions.count; ++n) {
      extent = Math.max(extent, Math.abs(point.fromBufferAttribute(positions, n).applyMatrix4(object.matrixWorld).project(reference).x))
    }
  })
  return Math.max(640, extent * 640 * 1.03)
}

interface Cockpit {
  type: VehicleType
  signature: string
  paints: readonly string[]
  model: THREE.Group
  frameWidth: number
  meters: Meter[]
  wheels: { object: THREE.Object3D; radius: number }[]
  steers: Steer[]
  stretches: Stretch[]
  pressables: Pressable[]
  indicators: { object: THREE.Object3D; index: number }[]
}

const SPARE_COCKPITS = 9

const signatureOf = (paints: readonly string[], options: InteriorOptions): string => {
  const colors = paints.map(key => {
    const color = options.paint?.(key) ?? null
    return color == null ? '' : new THREE.Color(color).getHexString()
  })
  return colors.join(',')
}

const applyVariants = (cockpit: Cockpit, variants: readonly string[]): void => {
  cockpit.model.traverse(object => {
    const variant: unknown = object.userData.variant
    if (typeof variant === 'string') {
      object.visible = variants.includes(variant)
    }
  })
  cockpit.frameWidth = measureFrameWidth(cockpit.model)
  accelerateRaycasts(cockpit.model)
}

const materialsOf = (model: THREE.Object3D): THREE.MeshStandardMaterial[] => {
  const materials = new Set<THREE.MeshStandardMaterial>()
  model.traverse(object => {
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

const stretchAll = (stretches: readonly Stretch[], from: THREE.Vector3, direction: THREE.Vector3): void => {
  for (const stretch of stretches) {
    const parent = stretch.object.parent
    if (parent == null) {
      continue
    }
    stretch.anchor.updateWorldMatrix(true, false)
    parent.updateWorldMatrix(true, false)
    parent.worldToLocal(stretch.anchor.getWorldPosition(from))
    direction.subVectors(stretch.target, from)
    stretch.object.position.copy(from)
    const length = direction.length()
    stretch.object.quaternion.setFromUnitVectors(UP_AXIS, direction.normalize())
    stretch.object.scale.set(1, length, 1)
  }
}

const assemble = (type: VehicleType, model: THREE.Group, options: InteriorOptions, lighting: InteriorLighting): Cockpit => {
  const painted = new Map<string, THREE.Material>()
  const paints = new Set<string>()
  const cockpit: Cockpit = { type, signature: '', paints: [], model, frameWidth: 640, meters: [], wheels: [], steers: [], stretches: [], pressables: [], indicators: [] }
  model.traverse(object => {
    const paint: unknown = object.userData.paint
    if (typeof paint === 'string') {
      paints.add(paint)
    }
    const color = typeof paint === 'string' ? (options.paint?.(paint) ?? null) : null
    if (object instanceof THREE.Mesh && color != null && object.material instanceof THREE.MeshStandardMaterial) {
      const key = `${object.material.uuid}:${new THREE.Color(color).getHexString()}`
      const material = painted.get(key) ?? object.material.clone()
      if (material instanceof THREE.MeshStandardMaterial) {
        material.color.set(color)
      }
      painted.set(key, material)
      object.material = material
    }
    const action: unknown = object.userData.action
    if (isInteriorAction(action)) {
      const press: unknown = object.userData.press
      const motion = isPressMotion(press) ? press : { offset: [0, 0, 0.01] as const }
      cockpit.pressables.push({ object, action, rest: object.position.clone(), restRotation: object.rotation.clone(), offset: new THREE.Vector3(...(motion.offset ?? [0, 0, 0])), rotation: new THREE.Euler(...(motion.rotation ?? [0, 0, 0])) })
    }
    const radius: unknown = object.userData.rollingRadius
    if (typeof radius === 'number' && radius > 0) {
      cockpit.wheels.push({ object, radius })
    }
    const steer: unknown = object.userData.steer
    if (typeof steer === 'number') {
      const axis: unknown = object.userData.steerAxis
      cockpit.steers.push({ object, rest: object.quaternion.clone(), axis: Array.isArray(axis) ? new THREE.Vector3(...axis.map(Number)) : new THREE.Vector3(0, 1, 0), angle: steer })
    }
    const stretch: unknown = object.userData.stretch
    if (isStretchTag(stretch)) {
      cockpit.stretches.push({ object, anchor: stretch.anchor, target: stretch.target })
    }
    const indicator: unknown = object.userData.indicator
    if (typeof indicator === 'number') {
      cockpit.indicators.push({ object, index: indicator })
    }
    if (object instanceof THREE.Mesh) {
      object.castShadow = object.userData.noShadow !== true
      object.receiveShadow = true
      const kind: unknown = object.userData.meter
      if ((kind === 'speed' || kind === 'fuel') && object.material instanceof THREE.Material) {
        object.geometry.computeBoundingBox()
        const box = object.geometry.boundingBox ?? new THREE.Box3()
        const axis = object.userData.meterAxis === 'y' ? 'y' : 'x'
        const plane = new THREE.Plane()
        object.material = object.material.clone()
        object.material.clippingPlanes = [plane]
        cockpit.meters.push({ kind, mesh: object, plane, axis, start: box.min[axis], length: box.max[axis] - box.min[axis] })
      }
    }
  })
  for (const material of new Set(painted.values())) {
    if (material instanceof THREE.MeshStandardMaterial) {
      material.needsUpdate = true
    }
  }
  stretchAll(cockpit.stretches, new THREE.Vector3(), new THREE.Vector3())
  applyVariants(cockpit, options.variants ?? [])
  for (const material of materialsOf(model)) {
    hookLighting(material, lighting)
  }
  cockpit.paints = [...paints]
  cockpit.signature = signatureOf(cockpit.paints, options)
  return cockpit
}

export class VehicleInterior {
  private _cockpit: Cockpit | null = null
  private _spares: Cockpit[] = []
  private readonly _building = new Map<VehicleType, Promise<Cockpit | null>>()
  private readonly _hidden: THREE.Object3D[] = []
  private _generation = 0
  private _lean = 0
  private _steer = 0
  private _reveal = 1
  private readonly _raycaster = new THREE.Raycaster()
  private readonly _pointer = new THREE.Vector2()
  private readonly _pressed = new Set<Pressable>()
  private readonly _fills = { speed: 0, fuel: 0 }
  private readonly _localPlane = new THREE.Plane()
  private readonly _leanOffset = new THREE.Vector3()
  private readonly _steerRotation = new THREE.Quaternion()
  private readonly _stretchFrom = new THREE.Vector3()
  private readonly _stretchDirection = new THREE.Vector3()
  private _disabled: readonly InteriorAction[] = []
  public readonly lighting: InteriorLighting = {
    worldShadowMap0: { value: null },
    worldShadowMap1: { value: null },
    worldShadowMap2: { value: null },
    worldShadowMatrices: { value: Array.from({ length: WORLD_SHADOW_CASCADES }, () => new THREE.Matrix4()) },
    worldShadowTexel: { value: new THREE.Vector3() },
    worldShadowBias: { value: new THREE.Vector2() },
    worldShadowCount: { value: 0 },
  }

  public get model(): THREE.Group | null {
    return this._cockpit?.model ?? null
  }

  public get generation(): number {
    return this._generation
  }

  public get frameWidth(): number {
    return this._cockpit?.frameWidth ?? 640
  }

  public get materials(): THREE.MeshStandardMaterial[] {
    return this._cockpit == null ? [] : materialsOf(this._cockpit.model)
  }

  private spare(type: VehicleType, options: InteriorOptions): Cockpit | null {
    return this._spares.find(cockpit => cockpit.type === type && cockpit.signature === signatureOf(cockpit.paints, options)) ?? null
  }

  private keep(cockpit: Cockpit): void {
    this._spares = [cockpit, ...this._spares.filter(spare => spare !== cockpit)]
    for (const surplus of this._spares.splice(SPARE_COCKPITS)) {
      disposeObject(surplus.model)
    }
  }

  private async build(type: VehicleType, options: InteriorOptions): Promise<Cockpit | null> {
    resetMaterialCache()
    const model = await buildCockpit(type)
    resetMaterialCache()
    return model == null ? null : assemble(type, model, options, this.lighting)
  }

  public async prepare(type: VehicleType, options: InteriorOptions = {}): Promise<THREE.Group | null> {
    const ready = this.spare(type, options)
    if (ready != null || this._building.has(type) || (this._cockpit?.type === type && this._cockpit.signature === signatureOf(this._cockpit.paints, options))) {
      return null
    }
    const building = this.build(type, options)
    this._building.set(type, building)
    try {
      const cockpit = await building
      if (cockpit == null) {
        return null
      }
      this.keep(cockpit)
      return cockpit.model
    } finally {
      this._building.delete(type)
    }
  }

  public isSpare(model: THREE.Object3D): boolean {
    return this._spares.some(cockpit => cockpit.model === model)
  }

  public spareModel(type: VehicleType, options: InteriorOptions = {}): THREE.Group | null {
    return this.spare(type, options)?.model ?? null
  }

  public async show(type: VehicleType, enabled: boolean, options: InteriorOptions = {}): Promise<boolean> {
    this.clear()
    if (!enabled) {
      return false
    }
    const generation = this._generation
    await this._building.get(type)?.catch(() => null)
    const cockpit = this.spare(type, options) ?? (await this.build(type, options))
    if (cockpit == null) {
      return false
    }
    if (generation !== this._generation) {
      this.keep(cockpit)
      return false
    }
    this._spares = this._spares.filter(spare => spare !== cockpit)
    this._disabled = options.disabledActions ?? []
    applyVariants(cockpit, options.variants ?? [])
    this._cockpit = cockpit
    this._lean = 0
    this._steer = 0
    this.setMeters(0, 0)
    this.setIndicators(0)
    this.reveal = this._reveal
    return true
  }

  public set reveal(value: number) {
    this._reveal = THREE.MathUtils.clamp(value, 0, 1)
    if (this._cockpit != null) {
      const hidden = 1 - this._reveal
      this._cockpit.model.position.y = -hidden * hidden * 0.9
    }
  }

  public drive(turn: number, delta: number, velocity = 0): void {
    const cockpit = this._cockpit
    if (cockpit == null) {
      return
    }
    const target = THREE.MathUtils.clamp(turn, -1, 1)
    for (const { object, radius } of cockpit.wheels) {
      object.rotation.x = (object.rotation.x - (velocity * delta) / radius) % (2 * Math.PI)
    }
    const road = hasRoadSteering(cockpit.type) ? vehicleSteering(cockpit.type, target, velocity) : null
    this._lean = THREE.MathUtils.damp(this._lean, (road?.lean ?? 0) * MAX_LEAN, LEAN_RESPONSE, delta)
    this._steer = road?.steer ?? THREE.MathUtils.damp(this._steer, target, STEER_RESPONSE, delta)
    for (const steer of cockpit.steers) {
      steer.object.quaternion.copy(steer.rest).multiply(this._steerRotation.setFromAxisAngle(steer.axis, this._steer * steer.angle))
    }
    stretchAll(cockpit.stretches, this._stretchFrom, this._stretchDirection)
    cockpit.model.quaternion.setFromAxisAngle(FORWARD_AXIS, this._lean)
    const hidden = 1 - this._reveal
    cockpit.model.position.copy(LEAN_PIVOT).sub(this._leanOffset.copy(LEAN_PIVOT).applyQuaternion(cockpit.model.quaternion))
    cockpit.model.position.y -= hidden * hidden * 0.9
  }

  public setMeters(speed: number, fuel: number): void {
    this._fills.speed = speed
    this._fills.fuel = fuel
    this.updateMeters()
  }

  public setIndicators(count: number): void {
    for (const { object, index } of this._cockpit?.indicators ?? []) {
      object.visible = index < count
    }
  }

  public updateMeters(): void {
    for (const meter of this._cockpit?.meters ?? []) {
      const fill = THREE.MathUtils.clamp(this._fills[meter.kind], 0, 1)
      meter.mesh.visible = fill > 0.001
      meter.mesh.updateWorldMatrix(true, false)
      this._localPlane.normal.set(meter.axis === 'x' ? -1 : 0, meter.axis === 'y' ? -1 : 0, 0)
      this._localPlane.constant = meter.start + meter.length * fill
      meter.plane.copy(this._localPlane).applyMatrix4(meter.mesh.matrixWorld)
    }
  }

  public hasAction(action: InteriorAction): boolean {
    return (this._cockpit?.pressables ?? []).some(pressable => pressable.action === action && !this._disabled.includes(action))
  }

  public hidePart(name: string): void {
    const part = this._cockpit?.model.getObjectByName(name)
    if (part?.visible === true) {
      part.visible = false
      this._hidden.push(part)
    }
  }

  public hasMeter(kind: InteriorMeter): boolean {
    return (this._cockpit?.meters ?? []).some(meter => meter.kind === kind)
  }

  public pick(camera: THREE.PerspectiveCamera, x: number, y: number): InteriorAction | null {
    const model = this._cockpit?.model
    if (model == null) {
      return null
    }
    model.updateMatrixWorld(true)
    camera.updateMatrixWorld(true)
    this._raycaster.setFromCamera(this._pointer.set(x, y), camera)
    for (const hit of this._raycaster.intersectObject(model, true)) {
      if (!isShown(hit.object, model)) {
        continue
      }
      for (let object: THREE.Object3D | null = hit.object; object != null; object = object.parent) {
        const action: unknown = object.userData.action
        if (isInteriorAction(action)) {
          return this._disabled.includes(action) ? null : action
        }
      }
      return null
    }
    return null
  }

  public press(action: InteriorAction): void {
    this.release()
    for (const pressable of this._cockpit?.pressables ?? []) {
      if (pressable.action === action) {
        pressable.object.position.copy(pressable.rest).add(pressable.offset)
        pressable.object.rotation.set(pressable.restRotation.x + pressable.rotation.x, pressable.restRotation.y + pressable.rotation.y, pressable.restRotation.z + pressable.rotation.z, pressable.restRotation.order)
        this._pressed.add(pressable)
      }
    }
  }

  public release(): void {
    for (const pressable of this._pressed) {
      pressable.object.position.copy(pressable.rest)
      pressable.object.rotation.copy(pressable.restRotation)
    }
    this._pressed.clear()
  }

  public clear(): void {
    ++this._generation
    this.release()
    const cockpit = this._cockpit
    this._cockpit = null
    if (cockpit == null) {
      return
    }
    for (const part of this._hidden.splice(0)) {
      part.visible = true
    }
    for (const steer of cockpit.steers) {
      steer.object.quaternion.copy(steer.rest)
    }
    stretchAll(cockpit.stretches, this._stretchFrom, this._stretchDirection)
    cockpit.model.position.set(0, 0, 0)
    cockpit.model.quaternion.identity()
    cockpit.model.removeFromParent()
    this.keep(cockpit)
  }

  public dispose(): void {
    this.clear()
    for (const cockpit of this._spares.splice(0)) {
      disposeObject(cockpit.model)
    }
  }
}
