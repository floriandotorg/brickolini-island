import type * as THREE from 'three'
import { canvasTexture, circle } from '../../kit/decals.ts'

const SIZE = 512

type Context = CanvasRenderingContext2D

const radialFace = (context: Context, size: number, light: string, dark: string): void => {
  const gradient = context.createRadialGradient(size * 0.38, size * 0.34, size * 0.05, size * 0.5, size * 0.5, size * 0.56)
  gradient.addColorStop(0, light)
  gradient.addColorStop(1, dark)
  context.fillStyle = gradient
  context.fillRect(0, 0, size, size)
}

const path = (context: Context, points: readonly (readonly [number, number])[], scale: number, offsetX = 0, offsetY = 0): void => {
  context.beginPath()
  points.forEach(([x, y], index) => {
    if (index === 0) {
      context.moveTo(offsetX + x * scale, offsetY + y * scale)
    } else {
      context.lineTo(offsetX + x * scale, offsetY + y * scale)
    }
  })
  context.closePath()
}

const infoGlyph: readonly (readonly [number, number])[] = [
  [-0.12, -0.1],
  [0.075, -0.1],
  [0.075, 0.27],
  [0.13, 0.27],
  [0.13, 0.36],
  [-0.13, 0.36],
  [-0.13, 0.27],
  [-0.075, 0.27],
  [-0.075, -0.01],
  [-0.12, -0.01],
]

const drawInfo = (context: Context, size: number, color: string, dark: string, light: string): void => {
  const cx = size / 2
  const cy = size / 2 + size * 0.02
  const scale = size
  context.save()
  context.lineJoin = 'round'
  context.lineWidth = size * 0.035
  context.strokeStyle = dark
  path(context, infoGlyph, scale, cx, cy)
  context.stroke()
  circle(context, cx, cy - size * 0.24, size * 0.1, undefined, dark, size * 0.035)
  const body = context.createLinearGradient(cx - size * 0.13, 0, cx + size * 0.13, 0)
  body.addColorStop(0, light)
  body.addColorStop(0.35, color)
  body.addColorStop(1, dark)
  context.fillStyle = body
  path(context, infoGlyph, scale, cx, cy)
  context.fill()
  const dot = context.createRadialGradient(cx - size * 0.035, cy - size * 0.275, size * 0.01, cx, cy - size * 0.24, size * 0.1)
  dot.addColorStop(0, '#ffffff')
  dot.addColorStop(0.3, light)
  dot.addColorStop(0.7, color)
  dot.addColorStop(1, dark)
  circle(context, cx, cy - size * 0.24, size * 0.1, undefined)
  context.fillStyle = dot
  context.fill()
  context.restore()
}

export const infoFaceTexture = (glyph: 'green' | 'red', ring: string | null = null): THREE.Texture =>
  canvasTexture(SIZE, SIZE, (context, size) => {
    radialFace(context, size, '#ffffff', '#d7d9dc')
    if (ring != null) {
      circle(context, size / 2, size / 2, size * 0.47, undefined, ring, size * 0.03)
    }
    if (glyph === 'green') {
      drawInfo(context, size, '#14a92a', '#0b5c19', '#7de38a')
    } else {
      drawInfo(context, size, '#e3111b', '#7d0a0e', '#ff8a8a')
    }
  })

const drawFuelPump = (context: Context, x: number, y: number, s: number): void => {
  context.save()
  context.translate(x, y)
  context.scale(s, s)
  context.lineJoin = 'round'
  context.lineCap = 'round'
  context.lineWidth = 0.035
  context.strokeStyle = '#2c4b9a'
  const body = context.createLinearGradient(-0.25, 0, 0.25, 0)
  body.addColorStop(0, '#b7cdf5')
  body.addColorStop(1, '#7f9ee0')
  context.fillStyle = body
  context.beginPath()
  context.roundRect(-0.2, -0.36, 0.4, 0.62, 0.06)
  context.fill()
  context.stroke()
  context.fillStyle = '#5c79c4'
  context.beginPath()
  context.roundRect(-0.13, -0.29, 0.26, 0.08, 0.02)
  context.fill()
  context.stroke()
  context.fillStyle = '#e9efff'
  context.fillRect(-0.1, -0.27, 0.2, 0.04)
  context.fillStyle = body
  context.beginPath()
  context.roundRect(-0.26, 0.24, 0.52, 0.1, 0.03)
  context.fill()
  context.stroke()
  context.beginPath()
  context.moveTo(-0.2, -0.1)
  context.lineTo(-0.3, -0.1)
  context.quadraticCurveTo(-0.36, -0.1, -0.36, -0.03)
  context.lineTo(-0.36, 0.12)
  context.lineWidth = 0.075
  context.strokeStyle = '#2c4b9a'
  context.stroke()
  context.lineWidth = 0.04
  context.strokeStyle = '#a9c0f0'
  context.stroke()
  context.fillStyle = '#7f9ee0'
  context.strokeStyle = '#2c4b9a'
  context.lineWidth = 0.03
  context.beginPath()
  context.roundRect(-0.4, 0.1, 0.09, 0.12, 0.02)
  context.fill()
  context.stroke()
  context.beginPath()
  context.roundRect(-0.07, -0.12, 0.14, 0.26, 0.03)
  context.fillStyle = '#93b0ea'
  context.fill()
  context.stroke()
  context.restore()
}

const greyDisc = (context: Context, size: number): void => {
  radialFace(context, size, '#c6c8ca', '#8a8c8f')
}

export const fuelFaceTexture = (pumpX = 0.4, scale = 1.15): THREE.Texture =>
  canvasTexture(SIZE, SIZE, (context, size) => {
    greyDisc(context, size)
    drawFuelPump(context, size * pumpX, size * 0.5, size * scale)
  })

const drawWingedShoe = (context: Context, x: number, y: number, s: number): void => {
  context.save()
  context.translate(x, y)
  context.scale(s, s)
  context.lineJoin = 'round'
  context.lineWidth = 0.025
  context.strokeStyle = '#3a0a0a'
  const shoe = context.createLinearGradient(0, -0.1, 0, 0.12)
  shoe.addColorStop(0, '#ff3a33')
  shoe.addColorStop(1, '#a8070b')
  context.fillStyle = shoe
  path(
    context,
    [
      [0.02, -0.04],
      [0.18, -0.12],
      [0.26, -0.12],
      [0.3, -0.06],
      [0.28, 0.02],
      [0.12, 0.1],
      [-0.02, 0.12],
      [-0.06, 0.06],
    ],
    1,
  )
  context.fill()
  context.stroke()
  context.fillStyle = '#5a0606'
  path(
    context,
    [
      [-0.06, 0.06],
      [0.12, 0.04],
      [0.28, 0.02],
      [0.12, 0.1],
      [-0.02, 0.12],
    ],
    1,
  )
  context.fill()
  context.fillStyle = '#ffffff'
  context.strokeStyle = '#4a4a4a'
  context.lineWidth = 0.02
  context.beginPath()
  context.moveTo(0.06, -0.02)
  context.bezierCurveTo(-0.05, -0.2, -0.25, -0.2, -0.36, -0.1)
  context.lineTo(-0.3, -0.07)
  context.lineTo(-0.36, -0.03)
  context.lineTo(-0.28, -0.01)
  context.lineTo(-0.32, 0.04)
  context.lineTo(-0.2, 0.03)
  context.bezierCurveTo(-0.1, 0.06, 0.02, 0.04, 0.06, -0.02)
  context.closePath()
  context.fill()
  context.stroke()
  context.beginPath()
  context.moveTo(-0.24, -0.09)
  context.quadraticCurveTo(-0.12, -0.08, -0.02, -0.03)
  context.moveTo(-0.22, -0.02)
  context.quadraticCurveTo(-0.12, -0.02, -0.02, 0)
  context.stroke()
  context.restore()
}

export const speedFaceTexture = (shoeY = 0.36, scale = 1.25): THREE.Texture =>
  canvasTexture(SIZE, SIZE, (context, size) => {
    greyDisc(context, size)
    drawWingedShoe(context, size * 0.53, size * shoeY, size * scale)
  })

export const hornFaceTexture = (): THREE.Texture =>
  canvasTexture(SIZE, SIZE, (context, size) => {
    radialFace(context, size, '#3fe03f', '#0d9a12')
    circle(context, size / 2, size / 2, size * 0.48, undefined, '#0b6d10', size * 0.03)
    context.save()
    context.translate(size / 2, size / 2)
    context.scale(size, size)
    context.lineJoin = 'round'
    context.strokeStyle = '#1e2224'
    context.lineWidth = 0.022
    const metal = context.createLinearGradient(0, -0.12, 0, 0.1)
    metal.addColorStop(0, '#e3e6e8')
    metal.addColorStop(0.5, '#8d9296')
    metal.addColorStop(1, '#4b5054')
    context.fillStyle = metal
    context.beginPath()
    context.moveTo(-0.34, -0.15)
    context.quadraticCurveTo(-0.22, -0.04, 0.12, -0.04)
    context.lineTo(0.12, 0.04)
    context.quadraticCurveTo(-0.22, 0.04, -0.34, 0.15)
    context.closePath()
    context.fill()
    context.stroke()
    context.beginPath()
    context.ellipse(-0.34, 0, 0.04, 0.15, 0, 0, Math.PI * 2)
    context.fillStyle = '#5b6064'
    context.fill()
    context.stroke()
    context.beginPath()
    context.moveTo(0.05, 0.04)
    context.bezierCurveTo(0.02, 0.2, 0.2, 0.2, 0.2, 0.05)
    context.lineWidth = 0.028
    context.stroke()
    const bulb = context.createRadialGradient(0.18, -0.04, 0.01, 0.2, 0, 0.1)
    bulb.addColorStop(0, '#7b7f82')
    bulb.addColorStop(1, '#0c0d0e')
    circle(context, 0.2, 0, 0.09, undefined)
    context.fillStyle = bulb
    context.fill()
    context.lineWidth = 0.02
    context.stroke()
    context.restore()
  })

export const grilleFaceTexture = (): THREE.Texture =>
  canvasTexture(SIZE, SIZE, (context, size) => {
    const gradient = context.createLinearGradient(0, 0, size, 0)
    gradient.addColorStop(0, '#d9dbdd')
    gradient.addColorStop(0.5, '#a9acaf')
    gradient.addColorStop(1, '#737679')
    context.fillStyle = gradient
    context.fillRect(0, 0, size, size)
    for (let n = 0; n < 5; ++n) {
      const y = size * (0.24 + n * 0.11)
      const inset = n === 0 ? 0.2 : 0.12
      context.fillStyle = '#16181a'
      context.beginPath()
      context.roundRect(size * inset, y, size * (1 - inset * 2), size * 0.05, size * 0.025)
      context.fill()
    }
  })

export const infoArchTexture = (aspect: number): THREE.Texture =>
  canvasTexture(SIZE, Math.round(SIZE * aspect), (context, width, height) => {
    const gradient = context.createLinearGradient(0, 0, width, 0)
    gradient.addColorStop(0, '#ffffff')
    gradient.addColorStop(1, '#d9dbde')
    context.fillStyle = gradient
    context.fillRect(0, 0, width, height)
    context.save()
    context.translate(0, height * 0.52 - width / 2)
    circle(context, width / 2, width / 2, width * 0.44, '#ffffff', '#1d8a2c', width * 0.025)
    context.translate(width * 0.06, width * 0.06)
    context.scale(0.88, 0.88)
    drawInfo(context, width, '#14a92a', '#0b5c19', '#7de38a')
    context.restore()
  })

export const grilleArchTexture = (aspect: number): THREE.Texture =>
  canvasTexture(SIZE, Math.round(SIZE * aspect), (context, width, height) => {
    const gradient = context.createLinearGradient(0, 0, width, height * 0.3)
    gradient.addColorStop(0, '#d2d4d6')
    gradient.addColorStop(0.6, '#a2a5a8')
    gradient.addColorStop(1, '#7c7f82')
    context.fillStyle = gradient
    context.fillRect(0, 0, width, height)
    for (let n = 0; n < 5; ++n) {
      const y = height * (0.3 + n * 0.095)
      const inset = n === 0 ? 0.28 : 0.18
      context.fillStyle = '#121416'
      context.beginPath()
      context.roundRect(width * inset, y, width * (1 - inset * 2), height * 0.04, height * 0.02)
      context.fill()
    }
  })
