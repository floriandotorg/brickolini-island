import type * as THREE from 'three'

export const isRenderedIn = (object: THREE.Object3D, root: THREE.Object3D): boolean => {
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
  return false
}

const collect = (object: THREE.Object3D, raycaster: THREE.Raycaster, hits: THREE.Intersection[]): void => {
  if (!object.visible) {
    return
  }
  if (object.layers.test(raycaster.layers)) {
    object.raycast(raycaster, hits)
  }
  for (const child of object.children) {
    collect(child, raycaster, hits)
  }
}

export const intersectVisible = (raycaster: THREE.Raycaster, roots: Iterable<THREE.Object3D>): THREE.Intersection[] => {
  const hits: THREE.Intersection[] = []
  for (const root of roots) {
    collect(root, raycaster, hits)
  }
  return hits.sort((a, b) => a.distance - b.distance)
}
