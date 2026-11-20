import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { WorldName } from '../world/world'
import { disposeModel } from './vehicle-interior.ts'

const buildingAssets: Partial<Record<WorldName, string>> = {
  hospital: '/models/interiors/hospital.glb',
  garage: '/models/interiors/garage.glb',
  police: '/models/interiors/police.glb',
  infomain: '/models/interiors/infocenter.glb',
  infoscor: '/models/interiors/infocenter.glb',
  infodoor: '/models/interiors/infocenter.glb',
  elevbott: '/models/interiors/infocenter.glb',
}

export const getBuildingInteriorAsset = (world: WorldName, enabled: boolean): string | null => (enabled ? (buildingAssets[world] ?? null) : null)

export interface ControlState {
  visible: boolean
  pressed: boolean
}

interface LightDescription {
  type: 'point' | 'spot' | 'directional' | 'hemisphere' | 'ambient'
  color?: string
  groundColor?: string
  intensity?: number
  distance?: number
  decay?: number
  angle?: number
  penumbra?: number
  castShadow?: boolean
  shadowRadius?: number
}

const isLightDescription = (value: unknown): value is LightDescription => value != null && typeof value === 'object' && 'type' in value && typeof value.type === 'string' && ['point', 'spot', 'directional', 'hemisphere', 'ambient'].includes(value.type)

const parseLight = (value: unknown): LightDescription | null => {
  const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value
  return isLightDescription(parsed) ? parsed : null
}

const DOWN = new THREE.Vector3(0, -1, 0)

const createLight = (description: LightDescription, shadows: boolean): THREE.Light => {
  const color = description.color ?? '#ffffff'
  const intensity = description.intensity ?? 1
  switch (description.type) {
    case 'point': {
      const light = new THREE.PointLight(color, intensity, description.distance ?? 0, description.decay ?? 2)
      light.castShadow = shadows && description.castShadow === true
      light.shadow.mapSize.set(1024, 1024)
      light.shadow.bias = -0.0005
      light.shadow.radius = description.shadowRadius ?? 3
      return light
    }
    case 'spot': {
      const light = new THREE.SpotLight(color, intensity, description.distance ?? 0, THREE.MathUtils.degToRad(description.angle ?? 30), description.penumbra ?? 0.5, description.decay ?? 2)
      light.castShadow = shadows && description.castShadow === true
      light.shadow.mapSize.set(1024, 1024)
      light.shadow.bias = -0.0003
      light.shadow.radius = description.shadowRadius ?? 3
      return light
    }
    case 'directional': {
      const light = new THREE.DirectionalLight(color, intensity)
      light.castShadow = shadows && description.castShadow === true
      light.shadow.mapSize.set(2048, 2048)
      light.shadow.bias = -0.0003
      light.shadow.normalBias = 0.02
      light.shadow.radius = description.shadowRadius ?? 3
      light.shadow.camera.left = -12
      light.shadow.camera.right = 12
      light.shadow.camera.top = 12
      light.shadow.camera.bottom = -12
      light.shadow.camera.near = 0.1
      light.shadow.camera.far = 60
      return light
    }
    case 'hemisphere':
      return new THREE.HemisphereLight(color, description.groundColor ?? '#404040', intensity)
    case 'ambient':
      return new THREE.AmbientLight(color, intensity)
  }
}

interface StatefulGroup {
  object: THREE.Object3D
  rest: THREE.Vector3
  up: THREE.Object3D[]
  down: THREE.Object3D[]
}

const collectStates = (object: THREE.Object3D): StatefulGroup => {
  const up: THREE.Object3D[] = []
  const down: THREE.Object3D[] = []
  object.traverse(child => {
    if (child.userData.interiorState === 'up') {
      up.push(child)
    } else if (child.userData.interiorState === 'down') {
      down.push(child)
    }
  })
  return { object, rest: object.position.clone(), up, down }
}

export class BuildingInterior {
  private _model: THREE.Group | null = null
  private readonly _controls = new Map<string, StatefulGroup[]>()
  private readonly _images = new Map<string, THREE.Object3D[]>()
  private readonly _hiddenByImages = new Map<string, THREE.Object3D[]>()
  private readonly _lights: THREE.Light[] = []
  private readonly _load: (url: string) => Promise<THREE.Group>

  public constructor(load: (url: string) => Promise<THREE.Group> = async url => (await new GLTFLoader().loadAsync(url)).scene) {
    this._load = load
  }

  public get model(): THREE.Group | null {
    return this._model
  }

  public get lights(): readonly THREE.Light[] {
    return this._lights
  }

  public async show(url: string, shadows: boolean): Promise<THREE.Group> {
    this.clear()
    const model = await this._load(url)
    const lights: [THREE.Object3D, LightDescription][] = []
    model.traverse(object => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = object.userData.interiorNoShadow !== true
        object.receiveShadow = true
      }
      const control: unknown = object.userData.interiorControl
      if (typeof control === 'string') {
        const group = collectStates(object)
        for (const down of group.down) {
          down.visible = false
        }
        this._controls.set(control, [...(this._controls.get(control) ?? []), group])
      }
      const image: unknown = object.userData.interiorImage
      if (typeof image === 'string') {
        object.visible = false
        this._images.set(image, [...(this._images.get(image) ?? []), object])
      }
      const hiddenBy: unknown = object.userData.interiorImageHidden
      if (typeof hiddenBy === 'string') {
        this._hiddenByImages.set(hiddenBy, [...(this._hiddenByImages.get(hiddenBy) ?? []), object])
      }
      const light = parseLight(object.userData.interiorLight)
      if (light != null) {
        lights.push([object, light])
      }
    })
    for (const [anchor, description] of lights) {
      const light = createLight(description, shadows)
      if (light instanceof THREE.SpotLight || light instanceof THREE.DirectionalLight) {
        light.target.position.copy(DOWN).multiplyScalar(5)
        anchor.add(light.target)
      }
      anchor.add(light)
      this._lights.push(light)
    }
    this._model = model
    return model
  }

  public hasControl(name: string): boolean {
    return this._controls.has(name)
  }

  public hasImage(key: string): boolean {
    return this._images.has(key) || this._hiddenByImages.has(key)
  }

  public setControl(name: string, state: ControlState): void {
    for (const group of this._controls.get(name) ?? []) {
      group.object.visible = state.visible
      if (group.up.length > 0 || group.down.length > 0) {
        for (const object of group.up) {
          object.visible = !state.pressed
        }
        for (const object of group.down) {
          object.visible = state.pressed
        }
      } else {
        group.object.position.copy(group.rest)
        if (state.pressed && group.object.parent != null) {
          group.object.position.y -= 0.02
        }
      }
    }
  }

  public setImage(key: string, visible: boolean): void {
    for (const object of this._images.get(key) ?? []) {
      object.visible = visible
    }
    for (const object of this._hiddenByImages.get(key) ?? []) {
      object.visible = !visible
    }
  }

  public clear(): void {
    this._controls.clear()
    this._images.clear()
    this._hiddenByImages.clear()
    for (const light of this._lights) {
      if (light instanceof THREE.PointLight || light instanceof THREE.SpotLight || light instanceof THREE.DirectionalLight) {
        light.shadow.dispose()
      }
      light.dispose()
    }
    this._lights.length = 0
    if (this._model != null) {
      disposeModel(this._model)
      this._model = null
    }
  }
}
