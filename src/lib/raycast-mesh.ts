import * as THREE from 'three'
import { acceleratedRaycast, MeshBVH, SAH } from 'three-mesh-bvh'
import { breathe } from './time-slice.ts'

const SMALLEST_TREE = 768

type TreeReply = { id: number; roots: ArrayBuffer[]; indirectBuffer: Uint16Array | Uint32Array | null }

const isTreeReply = (data: unknown): data is TreeReply =>
  typeof data === 'object' &&
  data != null &&
  'id' in data &&
  typeof data.id === 'number' &&
  'roots' in data &&
  Array.isArray(data.roots) &&
  data.roots.every(root => root instanceof ArrayBuffer) &&
  'indirectBuffer' in data &&
  (data.indirectBuffer == null || data.indirectBuffer instanceof Uint16Array || data.indirectBuffer instanceof Uint32Array)

const requested = new WeakSet<THREE.BufferGeometry>()
const waiting = new Map<number, THREE.BufferGeometry>()
let worker: Worker | null = null
let nextRequest = 0
const queued: THREE.BufferGeometry[] = []
let sending = false

const wantsTree = (geometry: THREE.BufferGeometry): boolean => (geometry.index?.count ?? geometry.getAttribute('position')?.count ?? 0) >= SMALLEST_TREE && geometry.boundsTree == null && Object.keys(geometry.morphAttributes).length === 0

const buildTree = (geometry: THREE.BufferGeometry): void => {
  geometry.boundsTree = new MeshBVH(geometry, { strategy: SAH, indirect: true, verbose: false })
}

const treeWorker = (): Worker => {
  if (worker == null) {
    worker = new Worker(new URL('./bvh-worker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('message', event => {
      const reply: unknown = event.data
      if (!isTreeReply(reply)) {
        return
      }
      const geometry = waiting.get(reply.id)
      waiting.delete(reply.id)
      if (geometry != null && geometry.boundsTree == null) {
        const serialized = { version: 1, roots: reply.roots, index: null, indirectBuffer: reply.indirectBuffer }
        geometry.boundsTree = MeshBVH.deserialize(serialized, geometry, { setIndex: false })
      }
    })
  }
  return worker
}

const prepareGeometry = (geometry: THREE.BufferGeometry): void => {
  if (requested.has(geometry) || !wantsTree(geometry)) {
    return
  }
  const position = geometry.getAttribute('position')
  const index = geometry.index?.array ?? null
  if (typeof Worker === 'undefined' || !(position instanceof THREE.BufferAttribute) || !(position.array instanceof Float32Array) || position.itemSize !== 3 || !(index == null || index instanceof Uint16Array || index instanceof Uint32Array)) {
    buildTree(geometry)
    return
  }
  requested.add(geometry)
  queued.push(geometry)
  if (!sending) {
    sending = true
    void sendQueued()
  }
}

const sendQueued = async (): Promise<void> => {
  try {
    for (let geometry = queued.shift(); geometry != null; geometry = queued.shift()) {
      await breathe()
      const position = geometry.getAttribute('position')
      const index = geometry.index?.array ?? null
      if (geometry.boundsTree != null || !(position instanceof THREE.BufferAttribute) || !(position.array instanceof Float32Array) || !(index == null || index instanceof Uint16Array || index instanceof Uint32Array)) {
        continue
      }
      const id = ++nextRequest
      waiting.set(id, geometry)
      const positions = position.array.slice()
      const indices = index?.slice() ?? null
      treeWorker().postMessage({ id, position: positions, index: indices }, indices == null ? [positions.buffer] : [positions.buffer, indices.buffer])
    }
  } finally {
    sending = false
  }
}

const plainRaycast = THREE.Mesh.prototype.raycast

const raycastWithTree = function (this: THREE.Mesh, raycaster: THREE.Raycaster, intersects: THREE.Intersection[]): void {
  if (this.geometry.boundsTree == null) {
    plainRaycast.call(this, raycaster, intersects)
    return
  }
  acceleratedRaycast.call(this, raycaster, intersects)
}

export const accelerateRaycasts = (root: THREE.Object3D): void => {
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh || object instanceof THREE.SkinnedMesh || object instanceof THREE.BatchedMesh || object.raycast !== plainRaycast || !(object.geometry instanceof THREE.BufferGeometry)) {
      return
    }
    prepareGeometry(object.geometry)
    if (requested.has(object.geometry) || object.geometry.boundsTree != null) {
      object.raycast = raycastWithTree
    }
  })
}

export class RaycastMesh extends THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  public constructor(geometry: THREE.BufferGeometry = new THREE.BufferGeometry(), material: THREE.Material = new THREE.MeshBasicMaterial()) {
    super(geometry, material)
    prepareGeometry(geometry)
  }

  public override raycast(raycaster: THREE.Raycaster, intersects: THREE.Intersection[]): void {
    prepareGeometry(this.geometry)
    if (this.geometry.boundsTree == null) {
      super.raycast(raycaster, intersects)
      return
    }
    const hits: THREE.Intersection[] = []
    acceleratedRaycast.call(this, raycaster, hits)
    hits.sort((a, b) => (a.faceIndex ?? 0) - (b.faceIndex ?? 0))
    for (const hit of hits) {
      intersects.push(hit)
    }
  }
}
