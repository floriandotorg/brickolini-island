import * as THREE from 'three'

export const palette = {
  red: '#c4171d',
  darkRed: '#7b1a1a',
  blue: '#0b4fb5',
  darkBlue: '#152f6b',
  lightBlue: '#8fc1ec',
  skyBlue: '#cfe4f7',
  yellow: '#f7c71a',
  orange: '#e8741a',
  green: '#1c7a3c',
  darkGreen: '#184f2c',
  lime: '#8fc23a',
  black: '#1c1d20',
  white: '#f3f2ec',
  lightGray: '#a9acae',
  gray: '#86898b',
  darkGray: '#575a5e',
  tan: '#e2cf9c',
  cream: '#efe0b6',
  brown: '#6b4024',
  darkBrown: '#40261a',
  skin: '#f6cf3a',
  chrome: '#d8dadd',
} as const

export type PaletteColor = keyof typeof palette
export type Color = PaletteColor | THREE.ColorRepresentation

const isPaletteColor = (color: unknown): color is PaletteColor => typeof color === 'string' && color in palette

export const colorOf = (color: Color): THREE.Color => new THREE.Color(isPaletteColor(color) ? palette[color] : color)

export type MaterialCache = Map<string, THREE.Material>

let cache: MaterialCache = new Map()

export const withMaterialCache = <T>(scoped: MaterialCache, work: () => T): T => {
  const outer = cache
  cache = scoped
  try {
    return work()
  } finally {
    cache = outer
  }
}

const cached = <T extends THREE.Material>(key: string, create: () => T): T => {
  const existing = cache.get(key)
  if (existing != null) {
    return existing as T
  }
  const material = create()
  cache.set(key, material)
  return material
}

export const resetMaterialCache = (): void => {
  cache.clear()
}

const key = (color: Color): string => colorOf(color).getHexString()

export interface PlasticOptions {
  roughness?: number
  clearcoat?: number
  emissive?: Color
  emissiveIntensity?: number
  side?: THREE.Side
}

export const plastic = (color: Color, options: PlasticOptions = {}): THREE.MeshPhysicalMaterial =>
  cached(`plastic:${key(color)}:${options.roughness ?? ''}:${options.clearcoat ?? ''}:${options.emissive == null ? '' : key(options.emissive)}:${options.emissiveIntensity ?? ''}:${options.side ?? ''}`, () => {
    const material = new THREE.MeshPhysicalMaterial({
      color: colorOf(color),
      roughness: options.roughness ?? 0.32,
      metalness: 0,
      clearcoat: options.clearcoat ?? 0.25,
      clearcoatRoughness: 0.3,
      specularIntensity: 0.5,
      side: options.side ?? THREE.FrontSide,
    })
    if (options.emissive != null) {
      material.emissive = colorOf(options.emissive)
      material.emissiveIntensity = options.emissiveIntensity ?? 1
    }
    return material
  })

export const paint = (color: Color, roughness = 0.62): THREE.MeshStandardMaterial => cached(`paint:${key(color)}:${roughness}`, () => new THREE.MeshStandardMaterial({ color: colorOf(color), roughness, metalness: 0 }))

export const glass = (color: Color = '#dcecf5', opacity = 0.25, roughness = 0.04): THREE.MeshPhysicalMaterial =>
  cached(
    `glass:${key(color)}:${opacity}:${roughness}`,
    () =>
      new THREE.MeshPhysicalMaterial({
        color: colorOf(color),
        roughness,
        metalness: 0,
        transparent: true,
        opacity,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
  )

export const translucent = (color: Color, opacity = 0.6, emissive = 0): THREE.MeshPhysicalMaterial =>
  cached(`translucent:${key(color)}:${opacity}:${emissive}`, () => {
    const material = new THREE.MeshPhysicalMaterial({ color: colorOf(color), roughness: 0.12, transparent: true, opacity, clearcoat: 1, depthWrite: false })
    if (emissive > 0) {
      material.emissive = colorOf(color)
      material.emissiveIntensity = emissive
    }
    return material
  })

export const chrome = (color: Color = 'chrome', roughness = 0.12): THREE.MeshStandardMaterial => cached(`chrome:${key(color)}:${roughness}`, () => new THREE.MeshStandardMaterial({ color: colorOf(color), metalness: 1, roughness }))

export const rubber = (color: Color = '#1d1e20', roughness = 0.82): THREE.MeshStandardMaterial => cached(`rubber:${key(color)}:${roughness}`, () => new THREE.MeshStandardMaterial({ color: colorOf(color), roughness, metalness: 0 }))

export const emissive = (color: Color, intensity = 2): THREE.MeshStandardMaterial => cached(`emissive:${key(color)}:${intensity}`, () => new THREE.MeshStandardMaterial({ color: colorOf(color), emissive: colorOf(color), emissiveIntensity: intensity, roughness: 0.4, metalness: 0 }))

export const basic = (color: Color): THREE.MeshBasicMaterial => cached(`basic:${key(color)}`, () => new THREE.MeshBasicMaterial({ color: colorOf(color) }))

export interface PrintOptions {
  roughness?: number
  transparent?: boolean
  emissive?: number
  clearcoat?: number
  side?: THREE.Side
}

export const printed = (texture: THREE.Texture, options: PrintOptions = {}): THREE.MeshPhysicalMaterial => {
  const material = new THREE.MeshPhysicalMaterial({
    map: texture,
    roughness: options.roughness ?? 0.45,
    clearcoat: options.clearcoat ?? 0.12,
    clearcoatRoughness: 0.38,
    specularIntensity: 0.4,
    transparent: options.transparent ?? false,
    alphaTest: options.transparent === true ? 0.05 : 0,
    side: options.side ?? THREE.FrontSide,
  })
  if (options.emissive != null) {
    material.emissiveMap = texture
    material.emissive.set('#ffffff')
    material.emissiveIntensity = options.emissive
  }
  return material
}

export const decal = (texture: THREE.Texture, options: PrintOptions = {}): THREE.MeshPhysicalMaterial => {
  const material = printed(texture, { transparent: true, ...options })
  material.depthWrite = false
  material.polygonOffset = true
  material.polygonOffsetFactor = -2
  material.polygonOffsetUnits = -2
  return material
}
