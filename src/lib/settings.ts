export type Preset = 'original' | 'hd' | 'next-gen' | 'custom'

export const graphicsToggleKeys = [
  'realisticWater',
  'sun',
  'hdTextures',
  'pbrMaterials',
  'shadows',
  'globalIllumination',
  'textureFiltering',
  'highDpi',
  'distanceFog',
  'contactShadows',
  'grass',
  'terrainDetail',
  'bloom',
  'depthOfField',
  'motionBlur',
  'ambientOcclusion',
  'screenSpaceShadows',
  'plasticEdges',
  'filmGrain',
  'temporalAntiAliasing',
] as const

export type GraphicsToggle = (typeof graphicsToggleKeys)[number]

export type GraphicsSettings = Record<GraphicsToggle, boolean> & {
  preset: Preset
  toneMapping: 'none' | 'filmic'
}

export interface Settings {
  graphics: GraphicsSettings
  masterVolume: number
  musicVolume: number
  buildingInteriors3d: boolean
  vehicleInteriors3d: boolean
  mouseWasd: boolean
  pauseOnBlur: boolean
  freeRoam: boolean
  fill: boolean
}

const optionKeys = ['buildingInteriors3d', 'vehicleInteriors3d', 'mouseWasd', 'pauseOnBlur', 'freeRoam', 'fill'] as const

export const isPreset = (value: string | null): value is Preset => value === 'original' || value === 'hd' || value === 'next-gen' || value === 'custom'

const presets: Record<Exclude<Preset, 'custom'>, Omit<GraphicsSettings, 'preset'>> = {
  original: {
    realisticWater: false,
    sun: false,
    hdTextures: false,
    pbrMaterials: false,
    shadows: false,
    globalIllumination: false,
    toneMapping: 'none',
    textureFiltering: false,
    highDpi: false,
    distanceFog: false,
    contactShadows: false,
    grass: false,
    terrainDetail: false,
    bloom: false,
    depthOfField: false,
    motionBlur: false,
    ambientOcclusion: false,
    screenSpaceShadows: false,
    plasticEdges: false,
    filmGrain: false,
    temporalAntiAliasing: false,
  },
  hd: {
    realisticWater: false,
    sun: false,
    hdTextures: true,
    pbrMaterials: false,
    shadows: true,
    globalIllumination: false,
    toneMapping: 'filmic',
    textureFiltering: true,
    highDpi: true,
    distanceFog: true,
    contactShadows: true,
    grass: true,
    terrainDetail: true,
    bloom: false,
    depthOfField: false,
    motionBlur: true,
    ambientOcclusion: false,
    screenSpaceShadows: false,
    plasticEdges: false,
    filmGrain: false,
    temporalAntiAliasing: true,
  },
  'next-gen': {
    realisticWater: true,
    sun: true,
    hdTextures: true,
    pbrMaterials: true,
    shadows: true,
    globalIllumination: true,
    toneMapping: 'filmic',
    textureFiltering: true,
    highDpi: true,
    distanceFog: true,
    contactShadows: true,
    grass: true,
    terrainDetail: true,
    bloom: true,
    depthOfField: true,
    motionBlur: true,
    ambientOcclusion: true,
    screenSpaceShadows: true,
    plasticEdges: true,
    filmGrain: true,
    temporalAntiAliasing: true,
  },
}

let snapshotDepth = 0
let snapshot: Settings | null = null
const graphicsListeners = new Set<() => void>()

const isTouchDevice = (): boolean => typeof matchMedia === 'function' && matchMedia('(any-pointer: coarse)').matches

const hasStoredPreset = (): boolean => isPreset(localStorage.getItem('settings.graphics.preset'))

export const onGraphicsSettingsChange = (listener: () => void): (() => void) => {
  graphicsListeners.add(listener)
  return () => graphicsListeners.delete(listener)
}

export const withSettingsSnapshot = <T>(callback: () => T): T => {
  ++snapshotDepth
  try {
    return callback()
  } finally {
    --snapshotDepth
    if (snapshotDepth === 0) {
      snapshot = null
    }
  }
}

export const setSettings = (settings: Partial<Settings>) => {
  const previousGraphics = settings.graphics == null || !hasStoredPreset() ? null : JSON.stringify(getSettings().graphics)
  snapshot = null
  for (const key of optionKeys) {
    if (settings[key] != null) {
      localStorage.setItem(`settings.${key}`, String(settings[key]))
    }
  }
  if (settings.masterVolume != null) {
    localStorage.setItem('settings.volume.master', String(settings.masterVolume))
  }
  if (settings.musicVolume != null) {
    localStorage.removeItem('settings.music')
    localStorage.setItem('settings.volume.music', String(settings.musicVolume))
  }
  if (settings.graphics != null) {
    localStorage.setItem('settings.graphics.preset', settings.graphics.preset)
    localStorage.setItem('settings.graphics.toneMapping', settings.graphics.toneMapping)
    for (const key of graphicsToggleKeys) {
      localStorage.setItem(`settings.graphics.${key}`, String(settings.graphics[key]))
    }
  }
  if (previousGraphics != null && previousGraphics !== JSON.stringify(getSettings().graphics)) {
    for (const listener of graphicsListeners) {
      listener()
    }
  }
}

export const setPreset = (preset: Preset) => {
  snapshot = null
  localStorage.setItem('preset', preset)
  if (preset === 'custom') {
    if (localStorage.getItem('settings.graphics.preset') === 'next-gen') {
      setSettings({ graphics: { preset, ...presets['next-gen'] } })
      return
    }
    localStorage.setItem('settings.graphics.preset', 'custom')
    return
  }
  const graphics = { preset, ...presets[preset] }
  setSettings(preset === 'next-gen' ? { graphics, fill: true, buildingInteriors3d: true, vehicleInteriors3d: true } : { graphics })
}

const interiorsOverride = (): boolean | null => {
  if (!import.meta.env?.DEV || typeof location === 'undefined') {
    return null
  }
  const value = new URLSearchParams(location.search).get('interiors')
  return value == null ? null : value === '1'
}

export const getSettings = (): Settings => {
  if (snapshotDepth > 0 && snapshot != null) {
    return snapshot
  }
  if (!hasStoredPreset()) {
    setPreset(isTouchDevice() ? 'original' : 'next-gen')
  }

  const storedPreset = localStorage.getItem('settings.graphics.preset')
  const preset = isPreset(storedPreset) ? storedPreset : 'custom'
  const enhanced = preset !== 'original'
  const flag = (key: string, fallback: boolean): boolean => {
    const value = localStorage.getItem(key)
    return value == null ? fallback : value === 'true'
  }
  const graphicsOption = (key: string, fallback: boolean): boolean => flag(`settings.graphics.${key}`, fallback)
  const postProcessing = graphicsOption('postProcessing', preset === 'next-gen')
  const pbrMaterials = graphicsOption('pbrMaterials', false)
  const volume = (channel: 'master' | 'music'): number => {
    const value = Number.parseFloat(localStorage.getItem(`settings.volume.${channel}`) ?? '1')
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1
  }

  const legacyInteriors = flag('settings.interiors3d', true)
  const override = interiorsOverride()
  const settings: Settings = {
    graphics:
      preset === 'next-gen'
        ? { preset, ...presets[preset] }
        : {
            preset,
            realisticWater: graphicsOption('realisticWater', false),
            sun: graphicsOption('sun', false),
            hdTextures: graphicsOption('hdTextures', false),
            pbrMaterials,
            shadows: graphicsOption('shadows', false),
            globalIllumination: graphicsOption('globalIllumination', pbrMaterials),
            toneMapping: localStorage.getItem('settings.graphics.toneMapping') === 'filmic' ? 'filmic' : 'none',
            textureFiltering: graphicsOption('textureFiltering', enhanced),
            highDpi: graphicsOption('highDpi', enhanced),
            distanceFog: graphicsOption('distanceFog', enhanced),
            contactShadows: graphicsOption('contactShadows', enhanced),
            grass: graphicsOption('grass', enhanced),
            terrainDetail: graphicsOption('terrainDetail', enhanced),
            bloom: graphicsOption('bloom', postProcessing),
            depthOfField: graphicsOption('depthOfField', postProcessing),
            motionBlur: graphicsOption('motionBlur', enhanced),
            ambientOcclusion: graphicsOption('ambientOcclusion', false),
            screenSpaceShadows: graphicsOption('screenSpaceShadows', postProcessing),
            plasticEdges: graphicsOption('plasticEdges', postProcessing),
            filmGrain: graphicsOption('filmGrain', postProcessing),
            temporalAntiAliasing: graphicsOption('temporalAntiAliasing', enhanced),
          },
    masterVolume: volume('master'),
    musicVolume: flag('settings.music', true) ? volume('music') : 0,
    buildingInteriors3d: override ?? flag('settings.buildingInteriors3d', legacyInteriors),
    vehicleInteriors3d: override ?? flag('settings.vehicleInteriors3d', legacyInteriors),
    mouseWasd: flag('settings.mouseWasd', !isTouchDevice()),
    pauseOnBlur: flag('settings.pauseOnBlur', true),
    freeRoam: flag('settings.freeRoam', false),
    fill: flag('settings.fill', true),
  }
  if (snapshotDepth > 0) {
    snapshot = settings
  }
  return settings
}
