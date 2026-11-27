import type * as THREE from 'three'
import { canvasTexture, circle, drawInfoGlyph } from '../../kit/decals.ts'

const shieldPath = (context: CanvasRenderingContext2D, cx: number, top: number, width: number, height: number): void => {
  const half = width / 2
  context.beginPath()
  context.moveTo(cx - half, top + height * 0.05)
  context.quadraticCurveTo(cx, top - height * 0.05, cx + half, top + height * 0.05)
  context.lineTo(cx + half, top + height * 0.42)
  context.quadraticCurveTo(cx + half * 0.96, top + height * 0.78, cx, top + height)
  context.quadraticCurveTo(cx - half * 0.96, top + height * 0.78, cx - half, top + height * 0.42)
  context.closePath()
}

export const starPath = (context: CanvasRenderingContext2D, cx: number, cy: number, outer: number, inner: number): void => {
  context.beginPath()
  for (let n = 0; n < 10; ++n) {
    const radius = n % 2 === 0 ? outer : inner
    const angle = -Math.PI / 2 + (n * Math.PI) / 5
    const x = cx + Math.cos(angle) * radius
    const y = cy + Math.sin(angle) * radius
    if (n === 0) {
      context.moveTo(x, y)
    } else {
      context.lineTo(x, y)
    }
  }
  context.closePath()
}

export const floorBadgeTexture = (): THREE.Texture =>
  canvasTexture(1024, 1024, (context, width, height) => {
    context.clearRect(0, 0, width, height)
    const cx = width / 2
    const top = height * 0.06
    context.fillStyle = '#f4f2ec'
    shieldPath(context, cx, top, width * 0.96, height * 0.86)
    context.fill()
    context.fillStyle = '#111114'
    shieldPath(context, cx, top + height * 0.05, width * 0.86, height * 0.74)
    context.fill()
    context.fillStyle = '#f4f2ec'
    shieldPath(context, cx, top + height * 0.11, width * 0.74, height * 0.6)
    context.fill()
    context.save()
    shieldPath(context, cx, top + height * 0.11, width * 0.74, height * 0.6)
    context.clip()
    context.fillStyle = '#111114'
    context.fillRect(0, height * 0.34, width, height * 0.13)
    context.restore()
    context.fillStyle = '#f7b40c'
    starPath(context, cx, height * 0.39, width * 0.24, width * 0.1)
    context.fill()
  })

export const wallShieldTexture = (): THREE.Texture =>
  canvasTexture(256, 384, (context, width, height) => {
    context.clearRect(0, 0, width, height)
    const cx = width / 2
    const crown = (y: number, w: number): void => {
      context.beginPath()
      context.moveTo(cx - w / 2, y + w * 0.3)
      context.lineTo(cx - w / 2 + w * 0.14, y)
      context.lineTo(cx - w * 0.16, y + w * 0.14)
      context.lineTo(cx, y - w * 0.06)
      context.lineTo(cx + w * 0.16, y + w * 0.14)
      context.lineTo(cx + w / 2 - w * 0.14, y)
      context.lineTo(cx + w / 2, y + w * 0.3)
    }
    context.fillStyle = '#1b1c20'
    crown(height * 0.08, width * 0.92)
    context.lineTo(cx + width * 0.46, height * 0.5)
    context.quadraticCurveTo(cx + width * 0.4, height * 0.82, cx, height * 0.98)
    context.quadraticCurveTo(cx - width * 0.4, height * 0.82, cx - width * 0.46, height * 0.5)
    context.closePath()
    context.fill()
    context.fillStyle = '#f2f3f6'
    crown(height * 0.11, width * 0.8)
    context.lineTo(cx + width * 0.4, height * 0.5)
    context.quadraticCurveTo(cx + width * 0.34, height * 0.78, cx, height * 0.93)
    context.quadraticCurveTo(cx - width * 0.34, height * 0.78, cx - width * 0.4, height * 0.5)
    context.closePath()
    context.fill()
    circle(context, cx, height * 0.47, width * 0.3, '#1b1c20')
    context.fillStyle = '#f2b416'
    starPath(context, cx, height * 0.48, width * 0.26, width * 0.11)
    context.fill()
  })

export const policeLetteringTexture = (): THREE.Texture =>
  canvasTexture(1024, 256, (context, width, height) => {
    context.fillStyle = '#f3f4f2'
    context.fillRect(0, 0, width, height)
    context.fillStyle = '#16203a'
    context.fillRect(width * 0.02, height * 0.14, height * 0.62, height * 0.72)
    context.fillStyle = '#121216'
    context.font = `900 ${height * 0.78}px "Arial Black", Arial, sans-serif`
    context.textBaseline = 'middle'
    context.textAlign = 'left'
    const text = 'POLICE'
    const textWidth = context.measureText(text).width
    const available = width * 0.84
    context.save()
    context.translate(width * 0.14, height * 0.54)
    context.scale(available / textWidth, 1)
    context.fillText(text, 0, 0)
    context.restore()
  })

export const helicopterSignTexture = (): THREE.Texture =>
  canvasTexture(512, 256, (context, width, height) => {
    const glow = context.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, width * 0.6)
    glow.addColorStop(0, '#ffffff')
    glow.addColorStop(1, '#dce9f6')
    context.fillStyle = glow
    context.fillRect(0, 0, width, height)
    context.fillStyle = '#15171c'
    context.strokeStyle = '#15171c'
    context.lineCap = 'round'
    context.lineWidth = height * 0.035
    context.beginPath()
    context.moveTo(width * 0.18, height * 0.24)
    context.lineTo(width * 0.82, height * 0.24)
    context.stroke()
    context.fillRect(width * 0.48, height * 0.24, width * 0.03, height * 0.12)
    context.beginPath()
    context.ellipse(width * 0.42, height * 0.52, width * 0.15, height * 0.17, 0, 0, Math.PI * 2)
    context.fill()
    context.beginPath()
    context.moveTo(width * 0.52, height * 0.46)
    context.lineTo(width * 0.8, height * 0.44)
    context.lineTo(width * 0.82, height * 0.5)
    context.lineTo(width * 0.52, height * 0.6)
    context.closePath()
    context.fill()
    context.fillRect(width * 0.78, height * 0.34, width * 0.035, height * 0.2)
    context.lineWidth = height * 0.03
    context.beginPath()
    context.moveTo(width * 0.28, height * 0.8)
    context.lineTo(width * 0.58, height * 0.8)
    context.moveTo(width * 0.34, height * 0.68)
    context.lineTo(width * 0.32, height * 0.8)
    context.moveTo(width * 0.5, height * 0.68)
    context.lineTo(width * 0.52, height * 0.8)
    context.stroke()
    context.fillStyle = '#9fd0f2'
    context.beginPath()
    context.ellipse(width * 0.36, height * 0.48, width * 0.06, height * 0.08, 0, 0, Math.PI * 2)
    context.fill()
  })

export const infoSignTexture = (glyph: string): THREE.Texture =>
  canvasTexture(512, 512, (context, width) => {
    context.clearRect(0, 0, width, width)
    circle(context, width / 2, width / 2, width * 0.49, '#1d1d1f')
    const face = context.createRadialGradient(width * 0.4, width * 0.35, 0, width / 2, width / 2, width * 0.46)
    face.addColorStop(0, '#ffffff')
    face.addColorStop(1, '#e4eaf0')
    circle(context, width / 2, width / 2, width * 0.445, '#ffffff')
    context.fillStyle = face
    context.beginPath()
    context.arc(width / 2, width / 2, width * 0.445, 0, Math.PI * 2)
    context.fill()
    drawInfoGlyph(context, width / 2, width * 0.5, width * 0.86, glyph)
  })

export const wantedPosterTexture = (seed: number): THREE.Texture =>
  canvasTexture(256, 352, (context, width, height) => {
    let state = seed * 9301 + 49297
    const random = (): number => {
      state = (state * 9301 + 49297) % 233280
      return state / 233280
    }
    context.fillStyle = '#fbfbf8'
    context.fillRect(0, 0, width, height)
    context.strokeStyle = '#c9ccd2'
    context.lineWidth = 3
    context.strokeRect(1.5, 1.5, width - 3, height - 3)
    const photo = (x: number, flip: boolean): void => {
      const w = width * 0.4
      const h = height * 0.27
      const y = height * 0.04
      context.fillStyle = '#b8c3cf'
      context.fillRect(x, y, w, h)
      const skin = '#f2c21c'
      context.fillStyle = '#7d1c18'
      context.fillRect(x + w * 0.18, y + h * 0.76, w * 0.64, h * 0.24)
      context.fillStyle = skin
      context.beginPath()
      context.roundRect(x + w * 0.3, y + h * 0.26, w * 0.4, h * 0.48, w * 0.08)
      context.fill()
      context.fillStyle = flip ? '#2a2420' : '#3b2a1c'
      context.beginPath()
      context.roundRect(x + w * 0.26, y + h * 0.14, w * 0.48, h * 0.18, w * 0.06)
      context.fill()
      context.fillStyle = '#1a1a1a'
      context.fillRect(x + w * 0.4, y + h * 0.42, w * 0.05, h * 0.06)
      context.fillRect(x + w * 0.55, y + h * 0.42, w * 0.05, h * 0.06)
      context.fillRect(x + w * 0.42, y + h * 0.6, w * 0.16, h * 0.025)
    }
    photo(width * 0.07, false)
    photo(width * 0.53, true)
    context.fillStyle = '#1b1b1d'
    context.font = `bold ${height * 0.06}px Arial, sans-serif`
    context.textAlign = 'center'
    context.fillText('WANTED', width / 2, height * 0.4)
    context.fillStyle = '#5a5d63'
    for (let row = 0; row < 11; ++row) {
      const y = height * (0.45 + row * 0.048)
      const length = row % 4 === 3 ? 0.5 + random() * 0.2 : 0.78 + random() * 0.08
      context.fillRect(width * 0.09, y, width * length, height * 0.018)
    }
  })

export const radioGrilleTexture = (): THREE.Texture =>
  canvasTexture(512, 320, (context, width, height) => {
    const gradient = context.createLinearGradient(0, 0, 0, height)
    gradient.addColorStop(0, '#ffa035')
    gradient.addColorStop(1, '#f07c10')
    context.fillStyle = gradient
    context.fillRect(0, 0, width, height)
    context.fillStyle = 'rgba(150,60,0,0.55)'
    for (let row = 0; row < 12; ++row) {
      context.fillRect(width * 0.04, height * (0.07 + row * 0.077), width * 0.92, height * 0.02)
    }
    context.fillStyle = 'rgba(255,220,160,0.35)'
    for (let row = 0; row < 12; ++row) {
      context.fillRect(width * 0.04, height * (0.09 + row * 0.077), width * 0.92, height * 0.012)
    }
  })

export const radioDialTexture = (on: boolean): THREE.Texture =>
  canvasTexture(512, 128, (context, width, height) => {
    context.fillStyle = on ? '#ffe27a' : '#2a2620'
    context.fillRect(0, 0, width, height)
    if (on) {
      const glow = context.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, width * 0.5)
      glow.addColorStop(0, 'rgba(255,255,230,0.9)')
      glow.addColorStop(1, 'rgba(255,190,60,0)')
      context.fillStyle = glow
      context.fillRect(0, 0, width, height)
    }
    context.fillStyle = on ? '#6b3a06' : '#8a8478'
    for (let n = 0; n < 23; ++n) {
      const x = width * (0.05 + n * 0.04)
      const tall = n % 2 === 0
      context.fillRect(x, height * (tall ? 0.2 : 0.35), width * 0.012, height * (tall ? 0.6 : 0.3))
    }
    context.fillStyle = '#c4141a'
    context.fillRect(width * 0.58, height * 0.1, width * 0.014, height * 0.8)
  })

export const sprinkleTexture = (): THREE.Texture =>
  canvasTexture(256, 256, (context, width, height) => {
    context.fillStyle = '#d7a04a'
    context.fillRect(0, 0, width, height)
    let state = 7
    const random = (): number => {
      state = (state * 16807) % 2147483647
      return state / 2147483647
    }
    for (let n = 0; n < 900; ++n) {
      const shade = random()
      context.fillStyle = shade < 0.4 ? '#f0c878' : shade < 0.7 ? '#a8692a' : shade < 0.85 ? '#fff2d0' : '#6e3b16'
      context.fillRect(random() * width, random() * height, 3 + random() * 4, 3 + random() * 4)
    }
  })

export const frostedStripesTexture = (shield: boolean): THREE.Texture =>
  canvasTexture(512, 256, (context, width, height) => {
    context.clearRect(0, 0, width, height)
    const stripes = 7
    for (let n = 0; n < stripes; ++n) {
      const y = height * (0.06 + (n * 0.9) / stripes)
      context.fillStyle = 'rgba(150,175,230,0.85)'
      context.fillRect(0, y, width, (height * 0.9) / stripes - height * 0.045)
    }
    if (shield) {
      const cx = width * 0.25
      context.save()
      context.globalAlpha = 0.85
      context.fillStyle = '#b4c4ee'
      context.strokeStyle = '#7d93cf'
      context.lineWidth = width * 0.012
      context.beginPath()
      context.moveTo(cx - width * 0.08, height * 0.12)
      context.lineTo(cx + width * 0.08, height * 0.12)
      context.lineTo(cx + width * 0.08, height * 0.5)
      context.quadraticCurveTo(cx + width * 0.07, height * 0.78, cx, height * 0.9)
      context.quadraticCurveTo(cx - width * 0.07, height * 0.78, cx - width * 0.08, height * 0.5)
      context.closePath()
      context.fill()
      context.stroke()
      context.fillStyle = '#8ea3dc'
      starPath(context, cx, height * 0.45, width * 0.05, width * 0.02)
      context.fill()
      context.restore()
    }
  })
