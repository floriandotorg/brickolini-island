export const RENDER_PIXEL_BUDGET = 2560 * 1440

export const getRenderSize = (width: number, height: number, pixelRatio: number, highDpi: boolean, maxSize: number, maxPixels = Number.POSITIVE_INFINITY): { width: number; height: number } => {
  const safeWidth = Math.max(1, width)
  const safeHeight = Math.max(1, height)
  const density = highDpi && Number.isFinite(pixelRatio) ? Math.min(2, Math.max(1, pixelRatio)) : 1
  const budget = Math.max(1, Math.sqrt(maxPixels / (safeWidth * safeHeight)))
  const scale = Math.min(density, budget, maxSize / safeWidth, maxSize / safeHeight)
  return { width: Math.max(1, Math.round(safeWidth * scale)), height: Math.max(1, Math.round(safeHeight * scale)) }
}

export const getSurfaceProperties = (name: string) => {
  const surface = name.toLowerCase()
  const terrain = ['grass', 'rock', 'sand', 'ocean', 'cave', 'beach', 'mites', 'pebble'].some(value => surface.includes(value))
  const road = ['road', 'curve', 'track', 'path'].some(value => surface.includes(value))
  const glass = surface.includes('windo')
  const rubber = surface.includes('rubber') || surface.includes('tire')
  return {
    metalness: 0,
    roughness: terrain ? 0.95 : road ? 0.85 : rubber ? 0.68 : glass ? 0.12 : 0.32,
    clearcoat: terrain || road || rubber ? 0 : glass ? 0.4 : 0.25,
    clearcoatRoughness: 0.2,
    specularIntensity: glass ? 0.8 : 0.45,
    sheen: rubber ? 0.5 : 0,
    sheenRoughness: 0.5,
    sheenColor: 0x5a5a5a,
    iridescence: 0,
  }
}

export const createAmbientOcclusionSamples = (): Float32Array => {
  const samples = new Float32Array(36)
  for (let n = 0; n < 12; ++n) {
    const angle = Math.fround(n * Math.fround(2.39996323))
    samples.set([Math.cos(angle), Math.sin(angle), Math.sqrt(Math.fround((n + 0.5) / 12))], n * 3)
  }
  return samples
}
