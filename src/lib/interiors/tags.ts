import * as THREE from 'three'

export type PixelRect = readonly [left: number, top: number, right: number, bottom: number]

export interface ControlTag {
  name: string
  state?: number
}

export interface PressMotion {
  offset?: readonly [number, number, number]
  rotation?: readonly [number, number, number]
}

export const tagControl = <T extends THREE.Object3D>(object: T, name: string, state?: number, motion: PressMotion = { offset: [0, -0.015, 0] }): T => {
  object.userData.control = { name, state } satisfies ControlTag
  object.userData.press = motion
  return object
}

export const tagHiddenWhenDisabled = <T extends THREE.Object3D>(object: T): T => {
  object.userData.hideWhenDisabled = true
  return object
}

export const tagPressed = <T extends THREE.Object3D>(object: T, pressed: boolean): T => {
  object.userData.pressedVariant = pressed
  return object
}

export const tagImage = <T extends THREE.Object3D>(object: T, key: string, visibleWhenShown = true): T => {
  object.userData.image = { key, visibleWhenShown }
  return object
}

export const tagSurface = <T extends THREE.Mesh>(object: T, rect: PixelRect): T => {
  object.userData.surface = rect
  return object
}

export const tagNoShadow = <T extends THREE.Object3D>(object: T): T => {
  object.traverse(child => {
    child.castShadow = false
  })
  return object
}

export const isControlTag = (value: unknown): value is ControlTag => value != null && typeof value === 'object' && 'name' in value && typeof value.name === 'string'

export const isPressMotion = (value: unknown): value is PressMotion => value != null && typeof value === 'object'

export const isImageTag = (value: unknown): value is { key: string; visibleWhenShown: boolean } => value != null && typeof value === 'object' && 'key' in value && typeof value.key === 'string'

export const isPixelRect = (value: unknown): value is PixelRect => Array.isArray(value) && value.length === 4 && value.every(entry => typeof entry === 'number')

export const disposeObject = (root: THREE.Object3D): void => {
  root.removeFromParent()
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()
  root.traverse(object => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
      geometries.add(object.geometry)
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        materials.add(material)
        for (const value of Object.values(material)) {
          if (value instanceof THREE.Texture) {
            textures.add(value)
          }
        }
      }
    }
    if (object instanceof THREE.PointLight || object instanceof THREE.SpotLight || object instanceof THREE.DirectionalLight) {
      object.shadow.dispose()
    }
    if (object instanceof THREE.Light) {
      object.dispose()
    }
  })
  for (const value of [...geometries, ...materials, ...textures]) {
    value.dispose()
  }
}
