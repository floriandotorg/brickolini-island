import * as THREE from 'three'
import { accelerateRaycasts } from '../raycast-mesh.ts'
import type { WorldName } from '../world/world'
import { buildRoom, hasRoom, type RoomContext } from './rooms/index.ts'
import { disposeObject, isControlTag, isImageTag, isPressMotion } from './tags.ts'

export interface ControlState {
  visible: boolean
  pressed: boolean
  state?: number
}

interface ControlBinding {
  object: THREE.Object3D
  state: number | null
  hideWhenDisabled: boolean
  restPosition: THREE.Vector3
  restRotation: THREE.Euler
  offset: THREE.Vector3
  rotation: THREE.Euler
  pressedVariants: THREE.Object3D[]
  releasedVariants: THREE.Object3D[]
}

interface ImageBinding {
  object: THREE.Object3D
  visibleWhenShown: boolean
}

export const hasBuildingInterior = (world: WorldName, enabled: boolean): boolean => enabled && hasRoom(world)

export class BuildingInterior {
  private _model: THREE.Group | null = null
  private readonly _controls = new Map<string, ControlBinding[]>()
  private readonly _images = new Map<string, ImageBinding[]>()
  private readonly _raycaster = new THREE.Raycaster()
  private readonly _pointer = new THREE.Vector2()

  public get model(): THREE.Group | null {
    return this._model
  }

  public async show(world: WorldName, context: RoomContext): Promise<THREE.Group | null> {
    this.clear()
    const model = await buildRoom(world, context)
    if (model == null) {
      return null
    }
    model.traverse(object => {
      if (object instanceof THREE.Mesh) {
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          material.userData.interior = true
        }
      }
      if (object instanceof THREE.Mesh && !Array.isArray(object.material) && ((object.material.transparent && object.material.opacity < 0.6) || object.material instanceof THREE.MeshBasicMaterial)) {
        object.castShadow = false
      }
      const control: unknown = object.userData.control
      if (isControlTag(control)) {
        const press: unknown = object.userData.press
        const motion = isPressMotion(press) ? press : {}
        const pressedVariants: THREE.Object3D[] = []
        const releasedVariants: THREE.Object3D[] = []
        object.traverse(child => {
          const variant: unknown = child.userData.pressedVariant
          if (variant === true) {
            pressedVariants.push(child)
          } else if (variant === false) {
            releasedVariants.push(child)
          }
        })
        const binding: ControlBinding = {
          object,
          state: control.state ?? null,
          hideWhenDisabled: object.userData.hideWhenDisabled === true,
          restPosition: object.position.clone(),
          restRotation: object.rotation.clone(),
          offset: new THREE.Vector3(...(motion.offset ?? [0, 0, 0])),
          rotation: new THREE.Euler(...(motion.rotation ?? [0, 0, 0])),
          pressedVariants,
          releasedVariants,
        }
        this._controls.set(control.name, [...(this._controls.get(control.name) ?? []), binding])
        this.applyControl(binding, { visible: true, pressed: false })
      }
      const image: unknown = object.userData.image
      if (isImageTag(image)) {
        this._images.set(image.key, [...(this._images.get(image.key) ?? []), { object, visibleWhenShown: image.visibleWhenShown }])
        object.visible = !image.visibleWhenShown
      }
    })
    accelerateRaycasts(model)
    this._model = model
    return model
  }

  public pick(camera: THREE.Camera, ndcX: number, ndcY: number, enabled: (name: string) => boolean): { name: string; state: number } | null {
    if (this._model == null) {
      return null
    }
    this._raycaster.layers.enableAll()
    this._raycaster.setFromCamera(this._pointer.set(ndcX, ndcY), camera)
    for (const hit of this._raycaster.intersectObject(this._model, true)) {
      if (!isShown(hit.object, this._model) || hit.object.userData.pickThrough === true) {
        continue
      }
      for (let current: THREE.Object3D | null = hit.object; current != null && current !== this._model; current = current.parent) {
        const control: unknown = current.userData.control
        if (isControlTag(control) && enabled(control.name)) {
          return { name: control.name, state: control.state ?? 1 }
        }
      }
      return null
    }
    return null
  }

  public controlObject(name: string): THREE.Object3D | null {
    return this._controls.get(name)?.[0]?.object ?? null
  }

  public hasControl(name: string): boolean {
    return this._controls.has(name)
  }

  public setControl(name: string, state: ControlState): void {
    for (const binding of this._controls.get(name) ?? []) {
      this.applyControl(binding, state)
    }
  }

  private applyControl(binding: ControlBinding, state: ControlState): void {
    const pressed = state.visible && state.pressed && (binding.state == null || state.state == null || binding.state === state.state)
    if (binding.hideWhenDisabled) {
      binding.object.visible = state.visible
    }
    binding.object.position.copy(binding.restPosition)
    binding.object.rotation.copy(binding.restRotation)
    if (pressed) {
      binding.object.position.add(binding.offset)
      binding.object.rotation.set(binding.restRotation.x + binding.rotation.x, binding.restRotation.y + binding.rotation.y, binding.restRotation.z + binding.rotation.z, binding.restRotation.order)
    }
    for (const object of binding.pressedVariants) {
      object.visible = pressed
    }
    for (const object of binding.releasedVariants) {
      object.visible = !pressed
    }
  }

  public hasImage(key: string): boolean {
    return this._images.has(key)
  }

  public setImage(key: string, shown: boolean): void {
    for (const binding of this._images.get(key) ?? []) {
      binding.object.visible = shown === binding.visibleWhenShown
    }
  }

  public clear(): void {
    this._controls.clear()
    this._images.clear()
    if (this._model != null) {
      disposeObject(this._model)
      this._model = null
    }
  }
}

const isShown = (object: THREE.Object3D, root: THREE.Object3D): boolean => {
  for (let current: THREE.Object3D | null = object; current != null; current = current.parent) {
    if (!current.visible) {
      return false
    }
    if (current === root) {
      return true
    }
  }
  return true
}
