import type * as THREE from 'three'
import type { Roi3D } from '../assets/model'
import type { ClickAction } from './world'

export abstract class Entity {
  constructor(private readonly _roi: Roi3D) {}

  public get roi(): Roi3D {
    return this._roi
  }

  public clickAction(_object?: THREE.Object3D): ClickAction | null {
    return null
  }
}
