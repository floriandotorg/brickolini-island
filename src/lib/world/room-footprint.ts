import * as THREE from 'three'
import { Roi3D } from '../assets/model'
import { Character } from './character'
import type { World } from './world'

type Outline = [number, number][]

const isPoint = (point: unknown): point is [number, number] => Array.isArray(point) && point.length === 2 && point.every(value => typeof value === 'number')

const inside = (outline: Outline, x: number, z: number): boolean => {
  let result = false
  for (let n = 0, previous = outline.length - 1; n < outline.length; previous = n++) {
    const [xn, zn] = outline[n]
    const [xp, zp] = outline[previous]
    if (zn > z !== zp > z && x < ((xp - xn) * (z - zn)) / (zp - zn) + xn) {
      result = !result
    }
  }
  return result
}

export const clearRoomFootprint = (world: World, model: THREE.Object3D | null): void => {
  if (model == null) {
    return
  }
  const hide: unknown = model.userData.hide
  for (const name of Array.isArray(hide) ? hide : []) {
    const roi = typeof name === 'string' ? world.findRoi(name) : null
    if (roi != null) {
      roi.visible = false
    }
  }
  const footprint: unknown = model.userData.footprint
  if (!Array.isArray(footprint)) {
    return
  }
  const outline = footprint.filter(isPoint)
  const matrix = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const collapsed = new THREE.Matrix4().makeScale(0, 0, 0)
  const owned = new Set<THREE.Object3D>()
  model.traverse(object => owned.add(object))
  world.scene.traverse(object => {
    if (owned.has(object)) {
      return
    }
    if (object instanceof THREE.InstancedMesh && object.name === 'grass-chunk') {
      for (let n = 0; n < object.count; ++n) {
        object.getMatrixAt(n, matrix)
        position.setFromMatrixPosition(matrix)
        if (inside(outline, position.x, position.z)) {
          object.setMatrixAt(n, collapsed)
        }
      }
      object.instanceMatrix.needsUpdate = true
    } else if (object.parent?.name === 'plants') {
      object.getWorldPosition(position)
      if (inside(outline, position.x, position.z)) {
        object.visible = false
      }
    }
  })
}

const SCAN_INTERVAL = 0.2

const rootOf = (object: THREE.Object3D): Roi3D | null => {
  let roi = 'roi3d' in object && object.roi3d instanceof Roi3D ? object.roi3d : null
  while (roi?.parent != null) {
    roi = roi.parent
  }
  return roi
}

export class FootprintGuard {
  private readonly _hidden = new Set<THREE.Object3D>()
  private readonly _position = new THREE.Vector3()
  private _outline: Outline = []
  private _wait = 0

  public constructor(private readonly _world: World) {}

  public watch(model: THREE.Object3D | null): void {
    const footprint: unknown = model?.userData.footprint
    this._outline = Array.isArray(footprint) ? footprint.filter(isPoint) : []
    this._wait = 0
  }

  public update(delta: number): void {
    this._wait -= delta
    if (this._outline.length === 0 || this._wait > 0) {
      return
    }
    this._wait = SCAN_INTERVAL
    for (const object of this._world.scene.children) {
      const root = rootOf(object)
      if (root == null || (root.actor == null && !(root instanceof Character))) {
        continue
      }
      root.model.getWorldPosition(this._position)
      if (inside(this._outline, this._position.x, this._position.z)) {
        if (object.visible) {
          object.visible = false
          this._hidden.add(object)
        }
      } else if (this._hidden.delete(object)) {
        object.visible = true
      }
    }
  }

  public release(): void {
    for (const object of this._hidden) {
      object.visible = true
    }
    this._hidden.clear()
  }
}
