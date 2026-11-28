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

export const emblemTexture = (): THREE.Texture =>
  canvasTexture(1024, 1024, (context, size) => {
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
  })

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

export const calendarTexture = (): THREE.Texture =>
  canvasTexture(512, 600, (context, width, height) => {
    context.fillStyle = '#f7f7f4'
    context.fillRect(0, 0, width, height)
    const pictureTop = height * 0.04
    const pictureHeight = height * 0.4
    const sky = context.createLinearGradient(0, pictureTop, 0, pictureTop + pictureHeight)
    sky.addColorStop(0, '#86aedc')
    sky.addColorStop(1, '#b8d0ea')
    context.fillStyle = sky
    context.fillRect(width * 0.05, pictureTop, width * 0.9, pictureHeight)
    context.fillStyle = 'rgba(255,255,255,0.85)'
    for (const [x, y, w] of [
      [0.12, 0.17, 0.2],
      [0.6, 0.28, 0.3],
      [0.78, 0.12, 0.14],
    ]) {
      context.beginPath()
      context.ellipse(x * width + (w * width) / 2, y * height, (w * width) / 2, height * 0.025, 0, 0, Math.PI * 2)
      context.fill()
    }
    context.fillStyle = '#d8b046'
    context.beginPath()
    context.moveTo(width * 0.05, pictureTop + pictureHeight * 0.78)
    context.quadraticCurveTo(width * 0.25, pictureTop + pictureHeight * 0.7, width * 0.42, pictureTop + pictureHeight * 0.95)
    context.lineTo(width * 0.95, pictureTop + pictureHeight * 0.96)
    context.lineTo(width * 0.95, pictureTop + pictureHeight)
    context.lineTo(width * 0.05, pictureTop + pictureHeight)
    context.closePath()
    context.fill()
    context.fillStyle = '#b48a2a'
    for (let n = 0; n < 90; ++n) {
      context.fillRect(width * (0.06 + ((n * 37) % 100) / 300), pictureTop + pictureHeight * (0.8 + ((n * 53) % 100) / 600), 3, 3)
    }
    const buggy = (x: number, y: number, scale: number): void => {
      context.save()
      context.translate(x, y)
      context.scale(scale, scale)
      context.rotate(-0.08)
      context.fillStyle = '#d62d2d'
      context.beginPath()
      context.moveTo(-70, -10)
      context.lineTo(-40, -32)
      context.lineTo(30, -26)
      context.lineTo(70, -10)
      context.lineTo(62, 8)
      context.lineTo(-62, 8)
      context.closePath()
      context.fill()
      context.fillStyle = '#f4f2ee'
      context.fillRect(-30, -22, 60, 16)
      context.strokeStyle = '#e8e6e2'
      context.lineWidth = 5
      context.beginPath()
      context.moveTo(-20, -30)
      context.lineTo(-6, -58)
      context.lineTo(20, -60)
      context.stroke()
      context.fillStyle = '#f0c419'
      context.fillRect(-18, -64, 10, 8)
      context.fillStyle = '#c3171d'
      circle(context, 32, -74, 15, '#c3171d')
      context.fillStyle = '#2a3a8c'
      context.fillRect(26, -80, 16, 8)
      context.fillStyle = '#2a2a2a'
      context.fillRect(22, -60, 20, 26)
      context.fillStyle = '#3f66c8'
      context.fillRect(44, -52, 14, 10)
      for (const wheel of [-52, 54]) {
        circle(context, wheel, 14, 30, '#262628')
        circle(context, wheel, 14, 16, '#ffffff')
        circle(context, wheel, 14, 6, '#bfbfbf')
      }
      context.restore()
    }
    buggy(width * 0.45, pictureTop + pictureHeight * 0.56, 1.75)
    const gridTop = height * 0.5
    const gridBottom = height * 0.975
    const left = width * 0.07
    const right = width * 0.93
    context.strokeStyle = '#7d7d7d'
    context.lineWidth = 4
    for (let n = 0; n <= 7; ++n) {
      const x = left + ((right - left) * n) / 7
      context.beginPath()
      context.moveTo(x, gridTop)
      context.lineTo(x, gridBottom)
      context.stroke()
    }
    for (let n = 0; n <= 4; ++n) {
      const y = gridTop + ((gridBottom - gridTop) * n) / 4
      context.beginPath()
      context.moveTo(left, y)
      context.lineTo(right, y)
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

export const wheelSignTexture = (lit: boolean): THREE.Texture =>
  canvasTexture(512, 512, (context, width) => {
    const r = width / 2
    circle(context, r, r, r * 0.98, lit ? '#2a0606' : '#071a10')
    const glow = context.createRadialGradient(r, r * 1.05, 0, r, r, r)
    glow.addColorStop(0, lit ? 'rgba(255,60,60,0.35)' : 'rgba(80,160,110,0.25)')
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    context.fillStyle = glow
    context.fillRect(0, 0, width, width)
    const body = lit ? '#ff7a7a' : '#e7ece9'
    const shade = lit ? '#c82a2a' : '#9aa49f'
    context.save()
    context.translate(r, r * 1.08)
    context.rotate(-0.12)
    context.fillStyle = lit ? '#ff2a2a' : '#c41a1a'
    context.fillRect(-r * 0.2, -r * 0.82, r * 0.12, r * 0.3)
    context.fillStyle = shade
    context.beginPath()
    context.roundRect(-r * 0.55, -r * 0.22, r * 1.1, r * 0.3, r * 0.06)
    context.fill()
    context.fillStyle = body
    context.beginPath()
    context.roundRect(-r * 0.32, -r * 0.5, r * 0.62, r * 0.34, r * 0.08)
    context.fill()
    context.beginPath()
    context.roundRect(-r * 0.14, -r * 0.68, r * 0.3, r * 0.22, r * 0.05)
    context.fill()
    for (const [x, y, s] of [
      [-0.42, 0.18, 0.24],
      [0.42, 0.18, 0.24],
      [-0.28, 0.32, 0.2],
      [0.3, 0.34, 0.2],
    ]) {
      circle(context, x * r, y * r, s * r, shade)
      circle(context, x * r - s * r * 0.15, y * r - s * r * 0.15, s * r * 0.82, body)
      circle(context, x * r, y * r, s * r * 0.35, shade)
    }
    context.restore()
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
