import * as THREE from 'three'
import { MeshBVH, SAH } from 'three-mesh-bvh'

type TreeRequest = { id: number; position: Float32Array; index: Uint16Array | Uint32Array | null }

const isTreeRequest = (data: unknown): data is TreeRequest =>
  typeof data === 'object' && data != null && 'id' in data && typeof data.id === 'number' && 'position' in data && data.position instanceof Float32Array && 'index' in data && (data.index == null || data.index instanceof Uint16Array || data.index instanceof Uint32Array)

addEventListener('message', event => {
  const request: unknown = event.data
  if (!isTreeRequest(request)) {
    return
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(request.position, 3))
  if (request.index != null) {
    geometry.setIndex(new THREE.BufferAttribute(request.index, 1))
  }
  const tree = MeshBVH.serialize(new MeshBVH(geometry, { strategy: SAH, indirect: true, verbose: false }), { cloneBuffers: false })
  const buffers = [...tree.roots, ...(tree.indirectBuffer == null ? [] : [tree.indirectBuffer.buffer])]
  postMessage({ id: request.id, roots: tree.roots, indirectBuffer: tree.indirectBuffer }, { transfer: buffers.filter(buffer => buffer instanceof ArrayBuffer) })
})
