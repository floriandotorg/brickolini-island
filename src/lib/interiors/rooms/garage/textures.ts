import type * as THREE from 'three'
import { canvasTexture, circle, drawInfoGlyph } from '../../kit/decals.ts'

const noise = (context: CanvasRenderingContext2D, width: number, height: number, amount: number, count: number, seed = 1): void => {
  let state = seed
  const random = (): number => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
  context.save()
  for (let n = 0; n < count; ++n) {
    context.fillStyle = random() < 0.5 ? '#000000' : '#ffffff'
    context.globalAlpha = Math.round(random() * amount * 255) / 255
    const size = 1 + random() * 3
    context.fillRect(random() * width, random() * height, size, size)
  }
  context.restore()
}

export const floorTexture = (): THREE.Texture =>
  canvasTexture(
    1024,
    1024,
    (context, width, height) => {
      context.fillStyle = '#e4e4e4'
      context.fillRect(0, 0, width, height)
      noise(context, width, height, 0.06, 26000, 7)
      for (let n = 0; n < 60; ++n) {
        const x = ((n * 389) % 1000) / 1000
        const y = ((n * 613) % 1000) / 1000
        const glow = context.createRadialGradient(x * width, y * height, 0, x * width, y * height, 60 + (n % 5) * 30)
        const dark = n % 2 === 0
        glow.addColorStop(0, dark ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.04)')
        glow.addColorStop(1, 'rgba(0,0,0,0)')
        context.fillStyle = glow
        context.fillRect(0, 0, width, height)
      }
    },
    { repeat: true, key: 'garage-floor' },
  )

export const drawEmblem = (context: CanvasRenderingContext2D, size: number): void => {
  const r = size / 2
  const point = (u: number, v: number): [number, number] => [u * size, v * size]
  const sCurve = (path: CanvasRenderingContext2D): void => {
    path.moveTo(...point(0.16, 0.14))
    path.bezierCurveTo(...point(0.36, 0.12), ...point(0.54, 0.22), ...point(0.55, 0.48))
    path.bezierCurveTo(...point(0.56, 0.7), ...point(0.58, 0.86), ...point(0.62, 1.0))
  }
  circle(context, r, r, r * 0.995, '#151515')
  circle(context, r, r, r * 0.972, '#d6d8da')
  context.save()
  context.beginPath()
  context.arc(r, r, r * 0.93, 0, Math.PI * 2)
  context.clip()
  context.fillStyle = '#e01b1b'
  context.fillRect(0, 0, size, size)
  context.beginPath()
  sCurve(context)
  context.lineTo(...point(0, 1))
  context.lineTo(...point(0, 0))
  context.closePath()
  context.save()
  context.clip()
  circle(context, r, r, r * 0.93, '#151515')
  circle(context, r, r, r * 0.905, '#1a6b26')
  context.restore()
  context.beginPath()
  sCurve(context)
  context.strokeStyle = '#151515'
  context.lineWidth = size * 0.085
  context.lineCap = 'round'
  context.stroke()
  context.beginPath()
  sCurve(context)
  context.strokeStyle = '#d6d8da'
  context.lineWidth = size * 0.05
  context.stroke()
  context.restore()
}

export const emblemTexture = (): THREE.Texture => canvasTexture(1024, 1024, drawEmblem)

export const mapBoardTexture = (): THREE.Texture =>
  canvasTexture(1024, 512, (context, width, height) => {
    context.fillStyle = '#f6f4ef'
    context.fillRect(0, 0, width, height)
    const cx = width * 0.2
    const cy = height * 0.88
    context.strokeStyle = 'rgba(214,150,150,0.75)'
    context.lineWidth = width * 0.004
    context.beginPath()
    context.arc(cx, cy, width * 0.016, 0, Math.PI * 2)
    context.stroke()
    for (let n = 0; n < 8; ++n) {
      const angle = (n * Math.PI) / 4
      context.beginPath()
      context.moveTo(cx + Math.cos(angle) * width * 0.019, cy + Math.sin(angle) * width * 0.019)
      context.lineTo(cx + Math.cos(angle) * width * 0.027, cy + Math.sin(angle) * width * 0.027)
      context.stroke()
    }
  })

export const infoSignTexture = (glyph: string): THREE.Texture =>
  canvasTexture(512, 512, (context, width) => {
    context.fillStyle = '#f7f7f5'
    context.fillRect(0, 0, width, width)
    circle(context, width / 2, width / 2, width * 0.4, '#fbfbf9', '#55504c', width * 0.035)
    drawInfoGlyph(context, width / 2, width / 2 + width * 0.01, width * 0.78, glyph)
  })

export const radioPanelTexture = (): THREE.Texture =>
  canvasTexture(1024, 600, (context, width, height) => {
    context.fillStyle = '#b30c0c'
    context.fillRect(0, 0, width, height)
    const left = width * 0.08
    const top = height * 0.13
    const w = width * 0.31
    const h = height * 0.64
    context.fillStyle = '#9c6a12'
    context.beginPath()
    context.roundRect(left, top, w, h, width * 0.012)
    context.fill()
    let state = 3
    for (let n = 0; n < 9000; ++n) {
      state = (state * 16807) % 2147483647
      const x = left + ((state % 1000) / 1000) * w
      state = (state * 16807) % 2147483647
      const y = top + ((state % 1000) / 1000) * h
      context.fillStyle = n % 3 === 0 ? 'rgba(255,214,90,0.8)' : n % 3 === 1 ? 'rgba(90,50,8,0.7)' : 'rgba(200,140,30,0.8)'
      context.fillRect(x, y, 3, 3)
    }
  })

export const brickWallTexture = (): THREE.Texture =>
  canvasTexture(
    512,
    512,
    (context, width, height) => {
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, width, height)
      noise(context, width, height, 0.05, 9000, 11)
    },
    { repeat: true },
  )
