import type * as THREE from 'three'
import { canvasTexture, circle } from '../../kit/decals.ts'

type Context = CanvasRenderingContext2D
type Points = readonly (readonly [number, number])[]

const SIZE = 1024

const trace = (context: Context, points: Points, size: number): void => {
  context.beginPath()
  for (let n = 0; n < points.length; ++n) {
    const [x, y] = points[n]
    if (n === 0) {
      context.moveTo(x * size, y * size)
    } else {
      context.lineTo(x * size, y * size)
    }
  }
  context.closePath()
}

const shade = (context: Context, size: number, light: string, dark: string): void => {
  const gradient = context.createRadialGradient(size * 0.36, size * 0.3, size * 0.04, size * 0.5, size * 0.5, size * 0.6)
  gradient.addColorStop(0, light)
  gradient.addColorStop(1, dark)
  context.fillStyle = gradient
  context.fillRect(0, 0, size, size)
}

const outlined = (context: Context, points: Points, size: number, fill: string | CanvasGradient, stroke: string, width: number): void => {
  trace(context, points, size)
  context.fillStyle = fill
  context.fill()
  context.lineJoin = 'round'
  context.lineWidth = width * size
  context.strokeStyle = stroke
  context.stroke()
}

export const hornFace = (background: string, polished = true, rim = '#0c0d0f'): THREE.Texture =>
  canvasTexture(SIZE, SIZE, (context, size) => {
    context.fillStyle = rim
    context.fillRect(0, 0, size, size)
    const r = size / 2
    const face = context.createRadialGradient(r * 0.8, r * 0.7, r * 0.1, r, r, r)
    face.addColorStop(0, background)
    face.addColorStop(1, background)
    circle(context, r, r, r * 0.995, undefined)
    context.fillStyle = face
    context.fill()
    const metal = context.createLinearGradient(0, size * 0.4, 0, size * 0.6)
    const tones = polished ? ['#ffffff', '#e2e4e6', '#a9adb1', '#7d8186'] : ['#b9bcbf', '#6f7378', '#45484c', '#232527']
    metal.addColorStop(0, tones[0])
    metal.addColorStop(0.35, tones[1])
    metal.addColorStop(0.7, tones[2])
    metal.addColorStop(1, tones[3])
    const bell: Points = [
      [0.15, 0.36],
      [0.24, 0.42],
      [0.62, 0.465],
      [0.62, 0.535],
      [0.24, 0.58],
      [0.15, 0.64],
    ]
    outlined(context, bell, size, metal, '#1d1e20', 0.012)
    context.fillStyle = polished ? '#d9dcde' : '#8a8e92'
    context.beginPath()
    context.ellipse(size * 0.155, size * 0.5, size * 0.03, size * 0.14, 0, 0, Math.PI * 2)
    context.fill()
    context.strokeStyle = '#1d1e20'
    context.lineWidth = size * 0.012
    context.stroke()
    context.lineCap = 'round'
    context.strokeStyle = '#1d1e20'
    context.lineWidth = size * 0.05
    context.beginPath()
    context.moveTo(size * 0.5, size * 0.6)
    context.quadraticCurveTo(size * 0.6, size * 0.67, size * 0.7, size * 0.6)
    context.stroke()
    context.strokeStyle = '#7d8185'
    context.lineWidth = size * 0.025
    context.stroke()
    circle(context, size * 0.74, size * 0.5, size * 0.115, '#141518')
    const bulb = context.createRadialGradient(size * 0.71, size * 0.46, size * 0.01, size * 0.74, size * 0.5, size * 0.09)
    bulb.addColorStop(0, '#e9ebed')
    bulb.addColorStop(0.5, '#70747a')
    bulb.addColorStop(1, '#202226')
    circle(context, size * 0.74, size * 0.5, size * 0.085, undefined)
    context.fillStyle = bulb
    context.fill()
    circle(context, size * 0.745, size * 0.505, size * 0.04, '#111214')
  })

const drawFuel = (context: Context, size: number): void => {
  shade(context, size, '#b3b3b3', '#8a8a8a')
  const blue = context.createLinearGradient(size * 0.2, 0, size * 0.62, 0)
  blue.addColorStop(0, '#6f92b7')
  blue.addColorStop(0.35, '#a9c4dc')
  blue.addColorStop(1, '#7c9cbd')
  const outline = '#1f3a5a'
  context.lineCap = 'round'
  context.strokeStyle = outline
  context.lineWidth = size * 0.05
  context.beginPath()
  context.moveTo(size * 0.27, size * 0.36)
  context.bezierCurveTo(size * 0.12, size * 0.38, size * 0.12, size * 0.58, size * 0.2, size * 0.62)
  context.lineTo(size * 0.22, size * 0.72)
  context.stroke()
  context.strokeStyle = '#a9c4dc'
  context.lineWidth = size * 0.026
  context.stroke()
  const pump: Points = [
    [0.25, 0.2],
    [0.6, 0.2],
    [0.6, 0.37],
    [0.54, 0.4],
    [0.54, 0.76],
    [0.61, 0.79],
    [0.61, 0.86],
    [0.24, 0.86],
    [0.24, 0.79],
    [0.31, 0.76],
    [0.31, 0.4],
    [0.25, 0.37],
  ]
  outlined(context, pump, size, blue, outline, 0.032)
  context.fillStyle = '#e7eef5'
  context.strokeStyle = outline
  context.lineWidth = size * 0.012
  context.beginPath()
  context.roundRect(size * 0.35, size * 0.245, size * 0.15, size * 0.06, size * 0.02)
  context.fill()
  context.stroke()
  context.fillStyle = '#5d7fa4'
  context.beginPath()
  context.roundRect(size * 0.405, size * 0.47, size * 0.04, size * 0.25, size * 0.02)
  context.fill()
  context.stroke()
}

const drawSpeed = (context: Context, size: number): void => {
  shade(context, size, '#b3b3b3', '#8a8a8a')
  context.strokeStyle = '#1b1b1b'
  context.lineWidth = size * 0.016
  context.lineJoin = 'round'
  context.beginPath()
  context.moveTo(size * 0.3, size * 0.32)
  context.bezierCurveTo(size * 0.36, size * 0.18, size * 0.56, size * 0.16, size * 0.62, size * 0.27)
  context.stroke()
  const wing: Points = [
    [0.1, 0.4],
    [0.18, 0.35],
    [0.3, 0.32],
    [0.44, 0.31],
    [0.56, 0.35],
    [0.6, 0.43],
    [0.52, 0.49],
    [0.42, 0.47],
    [0.4, 0.5],
    [0.31, 0.46],
    [0.28, 0.49],
    [0.2, 0.44],
    [0.16, 0.46],
  ]
  const feather = context.createLinearGradient(0, size * 0.3, 0, size * 0.5)
  feather.addColorStop(0, '#ffffff')
  feather.addColorStop(1, '#b9bec3')
  outlined(context, wing, size, feather, '#1b1b1b', 0.022)
  const car: Points = [
    [0.5, 0.4],
    [0.62, 0.35],
    [0.88, 0.35],
    [0.84, 0.43],
    [0.68, 0.58],
    [0.52, 0.58],
  ]
  const red = context.createLinearGradient(size * 0.5, size * 0.35, size * 0.8, size * 0.58)
  red.addColorStop(0, '#ff3a2e')
  red.addColorStop(0.5, '#d40c0c')
  red.addColorStop(1, '#8e0606')
  outlined(context, car, size, red, '#2a0505', 0.022)
  context.fillStyle = '#ff6a5c'
  for (const [x, y] of [
    [0.66, 0.37],
    [0.75, 0.37],
  ]) {
    context.beginPath()
    context.ellipse(size * x, size * y, size * 0.035, size * 0.018, 0, 0, Math.PI * 2)
    context.fill()
  }
}

export const pizzaFace = (): THREE.Texture =>
  canvasTexture(SIZE, SIZE, (context, size) => {
    const r = size / 2
    const crust = context.createRadialGradient(r, r, r * 0.78, r, r, r)
    crust.addColorStop(0, '#f0a020')
    crust.addColorStop(0.6, '#f6c04a')
    crust.addColorStop(1, '#c07812')
    circle(context, r, r, r * 0.995, undefined)
    context.fillStyle = crust
    context.fill()
    const sauce = context.createRadialGradient(r * 0.8, r * 0.7, r * 0.1, r, r, r * 0.86)
    sauce.addColorStop(0, '#f2301c')
    sauce.addColorStop(1, '#c4100c')
    circle(context, r, r, r * 0.84, undefined)
    context.fillStyle = sauce
    context.fill()
    const random = (seed: number): number => {
      const value = Math.sin(seed * 12.9898) * 43758.5453
      return value - Math.floor(value)
    }
    for (let n = 0; n < 90; ++n) {
      const angle = random(n) * Math.PI * 2
      const distance = Math.sqrt(random(n + 500)) * r * 0.8
      circle(context, r + Math.cos(angle) * distance, r + Math.sin(angle) * distance, size * (0.005 + random(n + 900) * 0.007), random(n + 77) > 0.5 ? '#ffb02a' : '#e8501c')
    }
    for (let n = 0; n < 26; ++n) {
      const angle = random(n + 1300) * Math.PI * 2
      const distance = Math.sqrt(random(n + 1700)) * r * 0.74
      context.fillStyle = '#2f6e1e'
      context.beginPath()
      context.ellipse(r + Math.cos(angle) * distance, r + Math.sin(angle) * distance, size * 0.018, size * 0.011, angle, 0, Math.PI * 2)
      context.fill()
    }
    context.strokeStyle = '#ffb21e'
    context.lineWidth = size * 0.016
    for (let n = 0; n < 4; ++n) {
      const angle = (n * Math.PI) / 4 + 0.2
      context.beginPath()
      context.moveTo(r + Math.cos(angle) * r * 0.84, r + Math.sin(angle) * r * 0.84)
      context.lineTo(r - Math.cos(angle) * r * 0.84, r - Math.sin(angle) * r * 0.84)
      context.stroke()
    }
  })

export const fuelFace = (track = false): THREE.Texture =>
  canvasTexture(SIZE, SIZE, (context, size) => {
    drawFuel(context, size)
    if (track) {
      context.fillStyle = '#0b0b0c'
      context.beginPath()
      context.roundRect(size * 0.69, size * 0.2, size * 0.09, size * 0.62, size * 0.015)
      context.fill()
    }
  })

export const speedFace = (track = false): THREE.Texture =>
  canvasTexture(SIZE, SIZE, (context, size) => {
    drawSpeed(context, size)
    if (track) {
      trace(
        context,
        [
          [0.1, 0.66],
          [0.68, 0.66],
          [0.68, 0.6],
          [0.9, 0.7],
          [0.68, 0.8],
          [0.68, 0.74],
          [0.1, 0.74],
        ],
        size,
      )
      context.fillStyle = '#0b0b0c'
      context.fill()
    }
  })
