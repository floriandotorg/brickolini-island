import * as THREE from 'three'

export const snapshotObject = (source: THREE.Object3D): THREE.Object3D | null => {
  if (source instanceof THREE.Light || source instanceof THREE.Camera || source instanceof THREE.BatchedMesh || source instanceof THREE.Sprite || !source.visible) {
    return null
  }
  const copy = source instanceof THREE.Mesh ? new THREE.Mesh(source.geometry, source.material) : new THREE.Group()
  copy.name = source.name
  copy.position.copy(source.position)
  copy.quaternion.copy(source.quaternion)
  copy.scale.copy(source.scale)
  copy.castShadow = source.castShadow
  copy.receiveShadow = source.receiveShadow
  for (const child of source.children) {
    const childCopy = snapshotObject(child)
    if (childCopy != null) {
      copy.add(childCopy)
    }
  }
  return copy
}
