import type * as THREE from 'three'
import { DEFAULT_SKY_HUE, DEFAULT_SKY_LIGHTNESS, DEFAULT_SKY_SATURATION, skyMood } from '../../../sky-color.ts'
import { canvasTexture, circle } from '../../kit/decals.ts'

export const SKY_SCREEN = 'sky screen'

const SKYLINE: readonly (readonly [number, number])[] = [
  [0, 0.3],
  [0.08, 0.3],
  [0.08, 0.42],
  [0.2, 0.42],
  [0.2, 0.26],
  [0.3, 0.26],
  [0.3, 0.5],
  [0.37, 0.5],
  [0.37, 0.62],
  [0.4, 0.74],
  [0.43, 0.62],
  [0.43, 0.34],
  [0.56, 0.34],
  [0.56, 0.46],
  [0.68, 0.46],
  [0.68, 0.3],
  [0.78, 0.3],
  [0.78, 0.54],
  [0.9, 0.54],
  [0.9, 0.36],
  [1, 0.36],
]

const WINDOWS: readonly (readonly [number, number])[] = [
  [0.03, 0.2],
  [0.12, 0.32],
  [0.16, 0.22],
  [0.24, 0.16],
  [0.33, 0.4],
  [0.33, 0.24],
  [0.4, 0.5],
  [0.47, 0.22],
  [0.52, 0.12],
  [0.6, 0.36],
  [0.64, 0.2],
  [0.72, 0.18],
  [0.82, 0.44],
  [0.86, 0.28],
  [0.82, 0.14],
  [0.94, 0.24],
]

const STARS: readonly (readonly [number, number])[] = [
  [0.07, 0.2],
  [0.16, 0.42],
  [0.27, 0.16],
  [0.36, 0.3],
  [0.5, 0.2],
  [0.58, 0.4],
  [0.66, 0.14],
  [0.9, 0.44],
  [0.44, 0.48],
  [0.2, 0.3],
]

const paint = (context: CanvasRenderingContext2D, width: number, height: number, hue: number, lightness: number): void => {
  const mood = skyMood(hue, lightness)
  const strip = height * 0.13
  const tone = (scale: number): string => `hsl(${hue * 360} ${DEFAULT_SKY_SATURATION * 100}% ${Math.min(96, lightness * scale * 100)}%)`
  const sky = context.createLinearGradient(0, strip, 0, height)
  sky.addColorStop(0, tone(0.8))
  sky.addColorStop(1, tone(1.25))
  context.fillStyle = sky
  context.fillRect(0, 0, width, height)
  context.fillStyle = `rgba(255, 255, 255, ${mood.night})`
  for (const [x, y] of STARS) {
    circle(context, x * width, strip + y * (height - strip), height * 0.012)
  }
  const bodyX = width * (0.2 + 0.6 * mood.night)
  const bodyY = strip + (height - strip) * 0.24
  const radius = height * 0.105
  if (mood.night < 0.5) {
    context.strokeStyle = '#ffe14a'
    context.lineWidth = height * 0.02
    for (let n = 0; n < 8; ++n) {
      const angle = (n * Math.PI) / 4
      context.beginPath()
      context.moveTo(bodyX + Math.cos(angle) * radius * 1.3, bodyY + Math.sin(angle) * radius * 1.3)
      context.lineTo(bodyX + Math.cos(angle) * radius * 1.75, bodyY + Math.sin(angle) * radius * 1.75)
      context.stroke()
    }
    circle(context, bodyX, bodyY, radius, '#ffdc2e')
  } else {
    const dx = radius * 0.5
    const dy = -radius * 0.25
    const innerRadius = radius * 0.85
    const distance = Math.hypot(dx, dy)
    const tilt = Math.atan2(dy, dx)
    const chordOffset = (radius ** 2 - innerRadius ** 2 + distance ** 2) / (2 * distance)
    const outerAngle = Math.acos(chordOffset / radius)
    const innerAngle = Math.acos((chordOffset - distance) / innerRadius)
    context.beginPath()
    context.arc(bodyX, bodyY, radius, tilt + outerAngle, tilt - outerAngle)
    context.arc(bodyX + dx, bodyY + dy, innerRadius, tilt - innerAngle, tilt + innerAngle, true)
    context.closePath()
    context.fillStyle = '#f4f1d4'
    context.fill()
  }
  context.fillStyle = '#0c0d12'
  context.beginPath()
  context.moveTo(0, height)
  for (const [x, y] of SKYLINE) {
    context.lineTo(x * width, height - y * (height - strip))
  }
  context.lineTo(width, height)
  context.closePath()
  context.fill()
  context.fillStyle = mood.night > 0.3 ? '#ffd84a' : '#8f8452'
  for (const [x, y] of WINDOWS) {
    context.fillRect(x * width, height - y * (height - strip), width * 0.022, height * 0.035)
  }
  const colors = context.createLinearGradient(0, 0, width, 0)
  for (let n = 0; n <= 12; ++n) {
    colors.addColorStop(n / 12, `hsl(${n * 30} 85% 55%)`)
  }
  context.fillStyle = colors
  context.fillRect(0, 0, width, strip)
  context.fillStyle = '#ffffff'
  context.strokeStyle = '#10121a'
  context.lineWidth = height * 0.012
  context.beginPath()
  context.moveTo(hue * width, strip * 1.25)
  context.lineTo(hue * width - strip * 0.55, strip * 0.2)
  context.lineTo(hue * width + strip * 0.55, strip * 0.2)
  context.closePath()
  context.fill()
  context.stroke()
}

export const skyScreenTexture = (): THREE.Texture => canvasTexture(320, 256, (context, width, height) => paint(context, width, height, DEFAULT_SKY_HUE, DEFAULT_SKY_LIGHTNESS))

export const drawSkyScreen = (texture: THREE.Texture, hue: number, lightness: number): void => {
  const canvas: unknown = texture.image
  if (typeof HTMLCanvasElement === 'undefined' || !(canvas instanceof HTMLCanvasElement)) {
    return
  }
  const context = canvas.getContext('2d')
  if (context == null) {
    return
  }
  paint(context, canvas.width, canvas.height, hue, lightness)
  texture.needsUpdate = true
}
