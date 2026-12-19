import { type ColorName, isColorTableName } from '../color-table.ts'

export { type ColorName, ColorNames, type ColorTableName, ColorTableNames, getDefaultColor, isColorName, isColorTableName } from '../color-table.ts'

import * as THREE from 'three'
import { applySurfaceDetail, surfaceKind } from '../effect/surface-detail.ts'
import { engine } from '../engine'
import { getSurfaceProperties } from '../graphics.ts'
import { VehicleTextureSlots } from '../save-game'
import { getSettings, onGraphicsSettingsChange } from '../settings'
import { getFileUrl, manager } from './load'
import { RoiModel } from './model'
import { RetryingTextureLoader } from './retrying-loaders.ts'
import { WDB } from './wdb'

export const textureLoader = new RetryingTextureLoader(manager)

export const colorAliases: Record<ColorName, WDB.Color> = {
  'lego black': { red: 0x21, green: 0x21, blue: 0x21, alpha: 1 },
  'lego black f': { red: 0x21, green: 0x21, blue: 0x21, alpha: 1 },
  'lego black flat': { red: 0x21, green: 0x21, blue: 0x21, alpha: 1 },
  'lego blue': { red: 0x00, green: 0x54, blue: 0x8c, alpha: 1 },
  'lego blue flat': { red: 0x00, green: 0x54, blue: 0x8c, alpha: 1 },
  'lego brown': { red: 0x4a, green: 0x23, blue: 0x1a, alpha: 1 },
  'lego brown flt': { red: 0x4a, green: 0x23, blue: 0x1a, alpha: 1 },
  'lego brown flat': { red: 0x4a, green: 0x23, blue: 0x1a, alpha: 1 },
  'lego drk grey': { red: 0x40, green: 0x40, blue: 0x40, alpha: 1 },
  'lego drk grey flt': { red: 0x40, green: 0x40, blue: 0x40, alpha: 1 },
  'lego dk grey flt': { red: 0x40, green: 0x40, blue: 0x40, alpha: 1 },
  'lego green': { red: 0x00, green: 0x78, blue: 0x2d, alpha: 1 },
  'lego green flat': { red: 0x00, green: 0x78, blue: 0x2d, alpha: 1 },
  'lego lt grey': { red: 0x82, green: 0x82, blue: 0x82, alpha: 1 },
  'lego lt grey flt': { red: 0x82, green: 0x82, blue: 0x82, alpha: 1 },
  'lego lt grey fla': { red: 0x82, green: 0x82, blue: 0x82, alpha: 1 },
  'lego red': { red: 0xcb, green: 0x12, blue: 0x20, alpha: 1 },
  'lego red flat': { red: 0xcb, green: 0x12, blue: 0x20, alpha: 1 },
  'lego white': { red: 0xfa, green: 0xfa, blue: 0xfa, alpha: 1 },
  'lego white flat': { red: 0xfa, green: 0xfa, blue: 0xfa, alpha: 1 },
  'lego yellow': { red: 0xff, green: 0xb9, blue: 0x00, alpha: 1 },
  'lego yellow flat': { red: 0xff, green: 0xb9, blue: 0x00, alpha: 1 },
}

export const colorFromName = (name: string): WDB.Color | null => {
  if (name.length > 0 && (name.toLowerCase().startsWith('indir-f-') || name.toLowerCase().startsWith('indir-g-'))) {
    const colorTableName = `c_${name.substring('indir-f-'.length)}`.toLowerCase()

    if (!isColorTableName(colorTableName)) {
      console.warn(`Variable ${colorTableName} not found in variable table`)
      return null
    }

    const colorTableValue = engine.currentSaveGame.getColor(colorTableName)
    const aliasedColor = colorAliases[colorTableValue]
    if (aliasedColor != null) {
      return aliasedColor
    }
  }
  return null
}

export const toThreeColor = (color: WDB.Color): THREE.Color => new THREE.Color(color.red / 255, color.green / 255, color.blue / 255).convertSRGBToLinear()

export const colorMesh = (object: THREE.Object3D, color: THREE.Color): void =>
  RoiModel.traverseWithOffset(object, object => {
    if (object instanceof THREE.Mesh) {
      object.material.color = color
    }
  })

const textures = new Map<string, THREE.Texture>()
const textureLoads = new WeakMap<THREE.Texture, Promise<void>>()
const namedTextureMaterials = new Map<string, Set<THREE.MeshBasicMaterial | THREE.MeshLambertMaterial | THREE.MeshPhysicalMaterial>>()
const textureKey = (name: string): string => name.toLowerCase().replace(/\.[^.]+$/, '')

export const replaceNamedTexture = (name: string, texture: THREE.Texture): void => {
  for (const material of namedTextureMaterials.get(textureKey(name)) ?? []) {
    material.map = texture
    material.needsUpdate = true
  }
}

export const configureTextureFiltering = (texture: THREE.Texture): void => {
  const smooth = getSettings().graphics.textureFiltering
  texture.magFilter = smooth ? THREE.LinearFilter : THREE.NearestFilter
  texture.minFilter = smooth ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter
  texture.anisotropy = smooth ? Math.min(8, engine.renderer.capabilities.getMaxAnisotropy()) : 1
}

const applyTextureFiltering = (): void => {
  for (const texture of textures.values()) {
    if (texture.image == null) {
      continue
    }
    const minFilter = texture.minFilter
    configureTextureFiltering(texture)
    if (texture.minFilter !== minFilter) {
      texture.needsUpdate = true
    }
  }
}

onGraphicsSettingsChange(applyTextureFiltering)

const createTexture = (name: string, source: 'model' | 'part' | 'image'): THREE.Texture => {
  const sourceToPath = {
    model: 'model_textures',
    part: 'part_textures',
    image: 'images',
  }
  const slot = VehicleTextureSlots.find(slot => slot === textureKey(name))
  const override = slot == null ? null : engine.currentSaveGame.getVehicleTexture(slot)
  const path = override != null && /^(copter|dunecar|jetski|racecar)\/\d+$/.test(override) ? `${override}.png` : `world/${sourceToPath[source]}/${name.toLowerCase()}.png`
  const url = getFileUrl(path)
  const cached = textures.get(url)
  if (cached != null) {
    return cached
  }
  let settle = (): void => {}
  const loading = new Promise<void>(resolve => {
    settle = resolve
  })
  const loaded = textureLoader.load(
    url,
    texture => {
      texture.name = name.toLowerCase()
      texture.colorSpace = THREE.SRGBColorSpace
      texture.wrapS = THREE.RepeatWrapping
      texture.wrapT = THREE.RepeatWrapping
      configureTextureFiltering(texture)
      settle()
    },
    undefined,
    settle,
  )
  loaded.name = name.toLowerCase()
  textures.set(url, loaded)
  textureLoads.set(loaded, loading)
  return loaded
}

export const texturesLoaded = async (root: THREE.Object3D): Promise<void> => {
  const loads: Promise<void>[] = []
  root.traverse(object => {
    if (object instanceof THREE.Mesh && !Array.isArray(object.material) && 'map' in object.material && object.material.map instanceof THREE.Texture) {
      const loading = textureLoads.get(object.material.map)
      if (loading != null) {
        loads.push(loading)
      }
    }
  })
  await Promise.all(loads)
}

const CLEAR_PLASTIC = { density: 0.55, roughness: 0.1, clearcoat: 0.6 }

const flatten = (rows: readonly (readonly number[])[], width: number): Float32Array => {
  const flat = new Float32Array(rows.length * width)
  for (let n = 0; n < rows.length; ++n) {
    const row = rows[n]
    for (let column = 0; column < width; ++column) {
      flat[n * width + column] = row[column]
    }
  }
  return flat
}

const sharedGeometry = (modelMesh: WDB.Mesh): THREE.BufferGeometry => {
  if (modelMesh.geometry != null) {
    return modelMesh.geometry
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(modelMesh.indices)
  geometry.setAttribute('position', new THREE.BufferAttribute(flatten(modelMesh.vertices, 3), 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(flatten(modelMesh.normals, 3), 3))
  if (modelMesh.textureName) {
    const uv = new THREE.BufferAttribute(flatten(modelMesh.uvs, 2), 2)
    geometry.setAttribute('uv', uv)
    geometry.setAttribute('uv2', uv)
  }
  geometry.computeBoundingBox()
  Object.defineProperty(modelMesh, 'geometry', { value: geometry, enumerable: false })
  return geometry
}

const createGeometryAndMaterial = (modelMesh: WDB.Mesh, customColor: WDB.Color | null, texture: string | THREE.Texture | null, type: 'model' | 'part'): [THREE.BufferGeometry, THREE.Material] => {
  const material = (() => {
    if (getSettings().graphics.pbrMaterials && modelMesh.shading !== WDB.Shading.WireFrame) {
      const physical = new THREE.MeshPhysicalMaterial({ flatShading: modelMesh.shading === WDB.Shading.Flat, ...getSurfaceProperties(modelMesh.materialName) })
      const kind = surfaceKind(modelMesh.materialName)
      if (kind != null) {
        applySurfaceDetail(physical, kind)
      }
      return physical
    }

    switch (modelMesh.shading) {
      case WDB.Shading.WireFrame:
        return new THREE.MeshBasicMaterial({ wireframe: true })
      case WDB.Shading.Gouraud:
        return new THREE.MeshLambertMaterial()
      case WDB.Shading.Flat:
        return new THREE.MeshLambertMaterial({ flatShading: true })
      default:
        throw new Error(`Unknown shading: ${modelMesh.shading}`)
    }
  })()
  material.shadowSide = THREE.DoubleSide
  const geometry = sharedGeometry(modelMesh)

  if (modelMesh.textureName) {
    if (material.map == null) {
      if (texture instanceof THREE.Texture) {
        material.map = texture
      } else {
        material.map = createTexture(texture ?? modelMesh.textureName, texture ? 'image' : type)
      }
    }
  } else {
    const color = customColor ?? colorFromName(modelMesh.materialName) ?? modelMesh.color
    material.color = toThreeColor(color)
    if (color.alpha < 0.99) {
      material.transparent = true
      material.opacity = color.alpha
      if (material instanceof THREE.MeshPhysicalMaterial) {
        material.opacity = color.alpha * CLEAR_PLASTIC.density
        material.roughness = CLEAR_PLASTIC.roughness
        material.clearcoat = CLEAR_PLASTIC.clearcoat
      }
    }
  }
  if (modelMesh.textureName) {
    const key = textureKey(modelMesh.textureName)
    const materials = namedTextureMaterials.get(key) ?? new Set()
    materials.add(material)
    namedTextureMaterials.set(key, materials)
  }
  return [geometry, material]
}

export const createGeometryAndMaterials = (lod: WDB.Lod, customColor: WDB.Color | null, texture: string | THREE.Texture | null, type: 'model' | 'part'): [THREE.BufferGeometry, THREE.Material][] => {
  const result: [THREE.BufferGeometry, THREE.Material][] = []
  for (const modelMesh of lod.meshesBeforeOffset) {
    const [geometry, material] = createGeometryAndMaterial(modelMesh, null, null, type)
    material.name = modelMesh.materialName.toLowerCase()
    result.push([geometry, material])
  }
  for (const modelMesh of lod.meshesAfterOffset) {
    const [geometry, material] = createGeometryAndMaterial(modelMesh, customColor, texture, type)
    material.name = modelMesh.materialName.toLowerCase()
    result.push([geometry, material])
  }
  return result
}
