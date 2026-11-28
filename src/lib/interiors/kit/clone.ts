import * as THREE from 'three'

export interface TreeCopy<T extends THREE.Object3D> {
  root: T
  copyOf: (source: THREE.Object3D) => THREE.Object3D
  meshCopyOf: (source: THREE.Mesh) => THREE.Mesh
}

const copyMaterial = (source: THREE.Material, materials: Map<THREE.Material, THREE.Material>): THREE.Material => {
  const existing = materials.get(source)
  if (existing != null) {
    return existing
  }
  const copy = source.clone()
  copy.onBeforeCompile = source.onBeforeCompile
  copy.customProgramCacheKey = source.customProgramCacheKey
  materials.set(source, copy)
  return copy
}

const copyNode = <O extends THREE.Object3D>(source: O, objects: Map<THREE.Object3D, THREE.Object3D>, materials: Map<THREE.Material, THREE.Material>): O => {
  const copy = source.clone(false)
  objects.set(source, copy)
  if (source instanceof THREE.Mesh && copy instanceof THREE.Mesh) {
    copy.material = Array.isArray(source.material) ? source.material.map((material: THREE.Material) => copyMaterial(material, materials)) : copyMaterial(source.material, materials)
  }
  if (source instanceof THREE.SpotLight && copy instanceof THREE.SpotLight) {
    copy.map = source.map
  }
  for (const child of source.children) {
    copy.add(copyNode(child, objects, materials))
  }
  return copy
}

export const cloneTree = <T extends THREE.Object3D>(source: T): TreeCopy<T> => {
  const objects = new Map<THREE.Object3D, THREE.Object3D>()
  const root = copyNode(source, objects, new Map())
  for (const [original, copy] of objects) {
    if ((original instanceof THREE.SpotLight && copy instanceof THREE.SpotLight) || (original instanceof THREE.DirectionalLight && copy instanceof THREE.DirectionalLight)) {
      const target = objects.get(original.target)
      if (target != null) {
        copy.target = target
      }
    }
  }
  const copyOf = (original: THREE.Object3D): THREE.Object3D => {
    const copy = objects.get(original)
    if (copy == null) {
      throw new Error(`No copy of ${original.name === '' ? original.type : original.name}`)
    }
    return copy
  }
  const meshCopyOf = (original: THREE.Mesh): THREE.Mesh => {
    const copy = copyOf(original)
    if (!(copy instanceof THREE.Mesh)) {
      throw new Error(`Copy of ${original.name} is not a mesh`)
    }
    return copy
  }
  return { root, copyOf, meshCopyOf }
}
