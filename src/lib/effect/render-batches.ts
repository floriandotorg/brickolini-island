import * as THREE from 'three'
import { cacheObjectMatrix, updateVisibleMatrices } from '../matrix-cache.ts'

type BatchMaterial = THREE.MeshBasicMaterial | THREE.MeshLambertMaterial | THREE.MeshPhysicalMaterial

type Source = {
  mesh: THREE.Mesh<THREE.BufferGeometry, BatchMaterial>
  material: BatchMaterial
  map: THREE.Texture | null
  version: number
  geometry: THREE.BufferGeometry
  instance: number
  layers: number
  matrix: THREE.Matrix4
  color: THREE.Color
}

type Batch = { mesh: THREE.BatchedMesh; material: BatchMaterial; sources: Source[] }

type ShaderHookTransfer = (material: THREE.Material) => void

const unbatchedMaterials = new WeakSet<THREE.Material>()

export const excludeFromBatching = (material: THREE.Material): void => {
  unbatchedMaterials.add(material)
}

const sharedShaderHooks = new WeakMap<THREE.Material, ShaderHookTransfer[]>()

export const markSharedShaderHook = (material: THREE.Material, transfer?: ShaderHookTransfer): void => {
  const transfers = sharedShaderHooks.get(material) ?? []
  if (transfer != null) {
    transfers.push(transfer)
  }
  sharedShaderHooks.set(material, transfers)
}

const eligible = (object: THREE.Object3D): object is THREE.Mesh<THREE.BufferGeometry, BatchMaterial> =>
  object instanceof THREE.Mesh &&
  !(object instanceof THREE.SkinnedMesh) &&
  !(object instanceof THREE.InstancedMesh) &&
  !(object instanceof THREE.BatchedMesh) &&
  (object.material instanceof THREE.MeshBasicMaterial || object.material instanceof THREE.MeshLambertMaterial || object.material instanceof THREE.MeshPhysicalMaterial) &&
  !object.material.transparent &&
  !unbatchedMaterials.has(object.material) &&
  object.material.opacity === 1 &&
  (!(object.material instanceof THREE.MeshPhysicalMaterial) || object.material.normalMap == null) &&
  Object.keys(object.geometry.morphAttributes).length === 0 &&
  object.frustumCulled &&
  object.customDepthMaterial == null &&
  object.customDistanceMaterial == null &&
  object.material.clippingPlanes == null &&
  (object.material.onBeforeCompile === THREE.Material.prototype.onBeforeCompile || sharedShaderHooks.has(object.material)) &&
  object.geometry.groups.length === 0 &&
  object.geometry.drawRange.start === 0 &&
  object.geometry.drawRange.count === Number.POSITIVE_INFINITY &&
  object.onBeforeRender === THREE.Object3D.prototype.onBeforeRender &&
  object.onBeforeShadow === THREE.Object3D.prototype.onBeforeShadow

const materialSignatures = new WeakMap<THREE.Material, { version: number; signature: string }>()

const materialSignature = (material: BatchMaterial): string => {
  const cached = materialSignatures.get(material)
  if (cached != null && cached.version === material.version) {
    return cached.signature
  }
  const entries = Object.entries(material)
    .filter(([key]) => !['uuid', 'name', 'color', 'version', 'userData', '_listeners'].includes(key))
    .map(([key, value]) => [key, value instanceof THREE.Texture ? value.uuid : value])
  const signature = JSON.stringify([entries, material.customProgramCacheKey()])
  materialSignatures.set(material, { version: material.version, signature })
  return signature
}

export const warmMaterialSignatures = async (scene: THREE.Object3D, breathe: () => Promise<void>): Promise<void> => {
  const materials = new Set<BatchMaterial>()
  scene.traverse(object => {
    if (eligible(object)) {
      materials.add(object.material)
    }
  })
  for (const material of materials) {
    materialSignature(material)
    await breathe()
  }
}

const geometrySignatures = new WeakMap<THREE.BufferGeometry, string>()

const geometrySignature = (geometry: THREE.BufferGeometry): string => {
  const cached = geometrySignatures.get(geometry)
  if (cached != null) {
    return cached
  }
  const attributes = Object.entries(geometry.attributes).map(([key, attribute]) => [key, attribute.itemSize, attribute.normalized, attribute.array.constructor.name])
  const signature = JSON.stringify([attributes, geometry.index != null])
  geometrySignatures.set(geometry, signature)
  return signature
}

const signature = (mesh: THREE.Mesh<THREE.BufferGeometry, BatchMaterial>): string => `${materialSignature(mesh.material)}|${geometrySignature(mesh.geometry)}|${mesh.castShadow}|${mesh.receiveShadow}|${mesh.renderOrder}|${mesh.layers.mask}`

export class RenderBatches {
  private readonly _lights = new Set<THREE.DirectionalLight>()
  private readonly _pending = new Set<THREE.Object3D>()
  private readonly _watched = new Set<THREE.Object3D>()
  private readonly _added = (event: THREE.Object3DEventMap['childadded']) => this._pending.add(event.child)
  private readonly _removed = (event: THREE.Object3DEventMap['childremoved']) => {
    event.child.traverse(object => {
      object.removeEventListener('childadded', this._added)
      object.removeEventListener('childremoved', this._removed)
      if (object instanceof THREE.DirectionalLight) {
        this._lights.delete(object)
      }
      this._watched.delete(object)
      this._pending.delete(object)
    })
  }
  private readonly _seen = new WeakSet<THREE.Object3D>()
  private readonly _batches: Batch[] = []
  private readonly _hidden: Source[] = []
  private _scene: THREE.Scene | null = null
  private _matrixWorldAutoUpdate = true
  private _initializedMatrices = false

  public get directionalLights(): Iterable<THREE.DirectionalLight> {
    return this._lights
  }

  private _watch(scene: THREE.Scene): THREE.Mesh<THREE.BufferGeometry, BatchMaterial>[] {
    if (this._scene == null) {
      this._pending.add(scene)
    }
    this._scene = scene
    const fresh: THREE.Mesh<THREE.BufferGeometry, BatchMaterial>[] = []
    for (const root of this._pending) {
      root.traverse(object => {
        if (!this._watched.has(object)) {
          this._watched.add(object)
          if (object instanceof THREE.DirectionalLight) {
            this._lights.add(object)
          }
          object.addEventListener('childadded', this._added)
          object.addEventListener('childremoved', this._removed)
        }
        if (this._seen.has(object)) {
          return
        }
        this._seen.add(object)
        cacheObjectMatrix(object)
        if (eligible(object)) {
          fresh.push(object)
        }
      })
    }
    this._pending.clear()
    return fresh
  }

  private _updateMatrices(scene: THREE.Scene): void {
    if (this._initializedMatrices) {
      updateVisibleMatrices(scene)
    } else {
      scene.updateMatrixWorld()
      this._initializedMatrices = true
    }
  }

  public async prepareInSteps(scene: THREE.Scene, breathe: () => Promise<void>): Promise<void> {
    const groups = new Map<string, THREE.Mesh<THREE.BufferGeometry, BatchMaterial>[]>()
    for (const object of this._watch(scene)) {
      await breathe()
      const key = signature(object)
      const group = groups.get(key)
      if (group == null) {
        groups.set(key, [object])
      } else {
        group.push(object)
      }
    }
    this._updateMatrices(scene)
    for (const meshes of groups.values()) {
      if (meshes.length < 2) {
        continue
      }
      const creation = this._createSteps(scene, meshes)
      for (let step = creation.next(); step.done !== true; step = creation.next()) {
        await breathe()
      }
    }
  }

  public prepare(scene: THREE.Scene): boolean {
    const batchCount = this._batches.length
    const groups = new Map<string, THREE.Mesh<THREE.BufferGeometry, BatchMaterial>[]>()
    for (const object of this._watch(scene)) {
      const key = signature(object)
      const group = groups.get(key)
      if (group == null) {
        groups.set(key, [object])
      } else {
        group.push(object)
      }
    }
    this._matrixWorldAutoUpdate = scene.matrixWorldAutoUpdate
    this._updateMatrices(scene)
    for (const meshes of groups.values()) {
      if (meshes.length < 2) {
        continue
      }
      const creation = this._createSteps(scene, meshes)
      let step = creation.next()
      while (step.done !== true) {
        step = creation.next()
      }
    }
    for (const batch of this._batches) {
      batch.mesh.visible = true
      let removed: Set<Source> | null = null
      for (const source of batch.sources) {
        const { mesh, material, geometry, instance } = source
        const compatible =
          mesh.material === material &&
          mesh.geometry === geometry &&
          material.version === source.version &&
          !material.transparent &&
          material.opacity === 1 &&
          material.map === source.map &&
          mesh.layers.mask === batch.mesh.layers.mask &&
          mesh.castShadow === batch.mesh.castShadow &&
          mesh.receiveShadow === batch.mesh.receiveShadow &&
          mesh.renderOrder === batch.mesh.renderOrder
        let visible = compatible && material.visible
        let parent: THREE.Object3D | null = mesh
        while (parent != null && parent !== scene) {
          visible &&= parent.visible
          parent = parent.parent
        }
        if (parent !== scene) {
          batch.mesh.deleteInstance(instance)
          this._seen.delete(mesh)
          removed ??= new Set()
          removed.add(source)
          continue
        }
        batch.mesh.setVisibleAt(instance, visible)
        if (visible) {
          if (!source.matrix.equals(mesh.matrixWorld)) {
            batch.mesh.setMatrixAt(instance, mesh.matrixWorld)
            source.matrix.copy(mesh.matrixWorld)
          }
          if (!source.color.equals(material.color)) {
            batch.mesh.setColorAt(instance, material.color)
            source.color.copy(material.color)
          }
        }
        if (compatible) {
          source.layers = mesh.layers.mask
          mesh.layers.mask = 0
          this._hidden.push(source)
        }
      }
      if (removed != null) {
        const removedSources = removed
        batch.sources = batch.sources.filter(source => !removedSources.has(source))
      }
    }
    for (let n = this._batches.length - 1; n >= 0; --n) {
      const batch = this._batches[n]
      if (batch.sources.length === 0) {
        batch.mesh.removeFromParent()
        batch.mesh.dispose()
        batch.material.dispose()
        this._batches.splice(n, 1)
      }
    }
    scene.matrixWorldAutoUpdate = false
    return this._batches.length > batchCount
  }

  private *_createSteps(scene: THREE.Scene, meshes: THREE.Mesh<THREE.BufferGeometry, BatchMaterial>[]): Generator<void, void, void> {
    const geometries = new Set(meshes.map(mesh => mesh.geometry))
    let vertices = 0
    let indices = 0
    for (const geometry of geometries) {
      vertices += geometry.getAttribute('position').count
      indices += geometry.index?.count ?? 0
    }
    const material = meshes[0].material.clone()
    material.color.set(0xffffff)
    for (const transfer of sharedShaderHooks.get(meshes[0].material) ?? []) {
      transfer(material)
    }
    const mesh = new THREE.BatchedMesh(meshes.length, vertices, indices, material)
    mesh.name = 'opaque-batch'
    mesh.visible = false
    mesh.raycast = () => {}
    mesh.castShadow = meshes[0].castShadow
    mesh.receiveShadow = meshes[0].receiveShadow
    mesh.renderOrder = meshes[0].renderOrder
    mesh.layers.mask = meshes[0].layers.mask
    mesh.matrixWorldAutoUpdate = false
    mesh.frustumCulled = false
    mesh.perObjectFrustumCulled = false
    mesh.sortObjects = false
    const ids = new Map<THREE.BufferGeometry, number>()
    for (const geometry of geometries) {
      ids.set(geometry, mesh.addGeometry(geometry))
      yield
    }
    const sources = meshes.map(object => {
      const id = ids.get(object.geometry)
      if (id == null) {
        throw new Error('Missing batch geometry')
      }
      const instance = mesh.addInstance(id)
      mesh.setMatrixAt(instance, object.matrixWorld)
      mesh.setColorAt(instance, object.material.color)
      return { mesh: object, material: object.material, map: object.material.map, version: object.material.version, geometry: object.geometry, instance, layers: object.layers.mask, matrix: object.matrixWorld.clone(), color: object.material.color.clone() }
    })
    scene.add(mesh)
    this._batches.push({ mesh, material, sources })
  }

  public restore(): void {
    for (const source of this._hidden) {
      source.mesh.layers.mask = source.layers
    }
    this._hidden.length = 0
    for (const batch of this._batches) {
      batch.mesh.visible = false
    }
    if (this._scene != null) {
      this._scene.matrixWorldAutoUpdate = this._matrixWorldAutoUpdate
    }
  }

  public dispose(): void {
    this.restore()
    for (const batch of this._batches) {
      batch.mesh.removeFromParent()
      batch.mesh.dispose()
      batch.material.dispose()
    }
    this._batches.length = 0
    for (const object of this._watched) {
      object.removeEventListener('childadded', this._added)
      object.removeEventListener('childremoved', this._removed)
    }
    this._watched.clear()
    this._lights.clear()
    this._pending.clear()
    this._scene = null
    this._initializedMatrices = false
  }
}
