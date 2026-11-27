export const changeSkyLightness = (lightness: number, sun: boolean): number => {
  const next = Math.round((lightness + (sun ? 0.1 : -0.1)) * 100) / 100
  return sun && next > 0.9 ? 1 : Math.max(0.1, next)
}
export const cycleSkyHue = (hue: number): number => {
  const next = Math.round((hue + 0.05) * 100) / 100
  return next > 1 ? Math.round((next - 1) * 100) / 100 : next
}

export const DEFAULT_SKY_HUE = 0.56
export const DEFAULT_SKY_LIGHTNESS = 0.54
export const DEFAULT_SKY_SATURATION = 0.68

export interface SkyMood {
  night: number
  glare: number
  hue: number
}

const NIGHT_LIGHTNESS = 0.2

const unit = (value: number): number => Math.min(1, Math.max(0, value))

const wrapAngle = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle))

export const skyMood = (hue: number, lightness: number): SkyMood => ({
  night: unit(Math.round(((DEFAULT_SKY_LIGHTNESS - lightness) / (DEFAULT_SKY_LIGHTNESS - NIGHT_LIGHTNESS)) * 1000) / 1000),
  glare: unit(Math.round(((lightness - DEFAULT_SKY_LIGHTNESS) / (1 - DEFAULT_SKY_LIGHTNESS)) * 1000) / 1000),
  hue: wrapAngle((hue - DEFAULT_SKY_HUE) * Math.PI * 2),
})

export const fadeSkyMood = (from: SkyMood, to: SkyMood, amount: number): SkyMood => ({
  night: from.night + (to.night - from.night) * amount,
  glare: from.glare + (to.glare - from.glare) * amount,
  hue: wrapAngle(from.hue + wrapAngle(to.hue - from.hue) * amount),
})
