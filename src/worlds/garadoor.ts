import * as THREE from 'three'
import { GaraDoor as GaraDoor_StartUp } from '../actions/isle'
import { JBMusic2 } from '../actions/jukebox'
import type { Composer } from '../lib/effect/composer'
import type { NormalizedMouseEvent } from '../lib/engine'
import { switchWorld } from '../lib/switch-world'
import { Building } from '../lib/world/building'
import { Isle } from './isle'

export class GarDoor extends Isle {
  private readonly _building = new Building()

  constructor() {
    super('garadoor', true)
  }

  public override async init(): Promise<void> {
    await super.init()

    await this._building.init({
      world: this,
      startUpAction: GaraDoor_StartUp,
      backgroundMusic: JBMusic2,
      exitSpawnPoint: { spawn: 'garageExited' },
    })

    this._building.onButtonClicked = buttonName => {
      switch (buttonName) {
        case 'GaraDoor_LeftArrow_Ctl':
        case 'GaraDoor_RightArrow_Ctl':
          void switchWorld('garage')
          return true
      }
      return false
    }

    this.getRoi('gas').visible = false

    this._updateCameraProjection([-31.694365, 1.25, -2.814015], [0.650445, 0.0, 0.759553], [0.0, 1.0, 0.0], 90)
  }

  public override async activate(composer: Composer): Promise<void> {
    await super.activate(composer)
    this.clearRoomFootprint()
    this._building.activate(composer)
  }

  private clearRoomFootprint(): void {
    const model = this._building.interior.model
    if (model == null) {
      return
    }
    const hide: unknown = model.userData.hide
    for (const name of Array.isArray(hide) ? hide : []) {
      const roi = typeof name === 'string' ? this.findRoi(name) : null
      if (roi != null) {
        roi.visible = false
      }
    }
    const outline: unknown = model.userData.footprint
    if (!Array.isArray(outline)) {
      return
    }
    const footprint = outline.filter((point): point is [number, number] => Array.isArray(point) && point.length === 2 && point.every(value => typeof value === 'number'))
    const inside = (x: number, z: number): boolean => {
      let result = false
      for (let n = 0, previous = footprint.length - 1; n < footprint.length; previous = n++) {
        const [xn, zn] = footprint[n]
        const [xp, zp] = footprint[previous]
        if (zn > z !== zp > z && x < ((xp - xn) * (z - zn)) / (zp - zn) + xn) {
          result = !result
        }
      }
      return result
    }
    const matrix = new THREE.Matrix4()
    const position = new THREE.Vector3()
    const collapsed = new THREE.Matrix4().makeScale(0, 0, 0)
    const owned = new Set<THREE.Object3D>()
    model.traverse(object => owned.add(object))
    this.scene.traverse(object => {
      if (owned.has(object)) {
        return
      }
      if (object instanceof THREE.InstancedMesh && object.name === 'grass-chunk') {
        for (let n = 0; n < object.count; ++n) {
          object.getMatrixAt(n, matrix)
          position.setFromMatrixPosition(matrix)
          if (inside(position.x, position.z)) {
            object.setMatrixAt(n, collapsed)
          }
        }
        object.instanceMatrix.needsUpdate = true
      } else if (object.parent?.name === 'plants') {
        object.getWorldPosition(position)
        if (inside(position.x, position.z)) {
          object.visible = false
        }
      }
    })
  }

  public override async pointerDown(event: NormalizedMouseEvent): Promise<void> {
    if (this._building.pointerDown(event)) {
      return
    }
    await super.pointerDown(event)
  }

  public override pointerUp(_event: NormalizedMouseEvent): void {
    this._building.pointerUp()
  }
}
