import type * as THREE from 'three'
import { canvasTexture, circle } from '../../kit/decals.ts'

export const planePrint = (background: string): THREE.Texture =>
  canvasTexture(512, 512, (context, size) => {
    context.fillStyle = '#9fd3f2'
    context.fillRect(0, 0, size, size)
    context.fillStyle = background
    context.fillRect(size * 0.1, size * 0.1, size * 0.8, size * 0.8)
    context.save()
    context.translate(size / 2, size / 2)
    context.rotate(-0.32)
    context.lineJoin = 'round'
    context.fillStyle = '#cde9f8'
    context.strokeStyle = '#5f8fb4'
    context.lineWidth = size * 0.012
    context.beginPath()
    context.moveTo(size * 0.32, 0)
    context.lineTo(-size * 0.3, size * 0.03)
    context.lineTo(-size * 0.08, size * 0.08)
    context.closePath()
    context.fill()
    context.stroke()
    context.fillStyle = '#e8f6fd'
    context.beginPath()
    context.moveTo(size * 0.32, 0)
    context.lineTo(-size * 0.22, -size * 0.12)
    context.lineTo(-size * 0.1, size * 0.03)
    context.closePath()
    context.fill()
    context.stroke()
    context.fillStyle = '#7fa9c9'
    context.beginPath()
    context.moveTo(size * 0.32, 0)
    context.lineTo(-size * 0.1, size * 0.04)
    context.lineTo(-size * 0.16, size * 0.18)
    context.closePath()
    context.fill()
    context.stroke()
    context.restore()
  })

export const sunPrint = (lit: boolean): THREE.Texture =>
  canvasTexture(256, 256, (context, size) => {
    const r = size / 2
    context.fillStyle = '#8c1418'
    context.beginPath()
    for (let n = 0; n < 16; ++n) {
      const angle = (n * Math.PI) / 8
      const radius = n % 2 === 0 ? r * 0.98 : r * 0.62
      context.lineTo(r + Math.cos(angle) * radius, r + Math.sin(angle) * radius)
    }
    context.closePath()
    context.fill()
    circle(context, r, r, r * 0.64, lit ? '#ffd21c' : '#a8b81a', '#6d6a12', size * 0.025)
    if (lit) {
      circle(context, r * 0.85, r * 0.85, r * 0.16, 'rgba(255,255,230,0.9)')
    }
  })

export const moonPrint = (lit: boolean): THREE.Texture =>
  canvasTexture(256, 256, (context, size) => {
    const r = size / 2
    context.fillStyle = lit ? '#ffe03a' : '#c8c020'
    context.strokeStyle = '#1d3f9c'
    context.lineWidth = size * 0.05
    context.beginPath()
    context.arc(r, r, r * 0.8, -Math.PI * 0.32, Math.PI * 0.62, false)
    context.arc(r * 0.72, r * 0.9, r * 0.6, Math.PI * 0.55, -Math.PI * 0.3, true)
    context.closePath()
    context.fill()
    context.stroke()
  })

export const skyPrint = (): THREE.Texture =>
  canvasTexture(512, 384, (context, width, height) => {
    const bands = ['#d0601a', '#b8b412', '#3cb417', '#18a26a', '#1ab0e6', '#1c52e0', '#7c1fd6', '#d21cc2', '#c8183c']
    for (const [n, color] of bands.entries()) {
      context.fillStyle = color
      context.fillRect((n * width) / bands.length, 0, width / bands.length + 1, height)
    }
    const blur = context.createLinearGradient(0, 0, width, 0)
    blur.addColorStop(0, 'rgba(255,255,255,0.05)')
    blur.addColorStop(1, 'rgba(255,255,255,0.12)')
    context.fillStyle = blur
    context.fillRect(0, 0, width, height)
    context.fillStyle = '#060606'
    const skyline: [number, number][] = [
      [0, 0.62],
      [0.08, 0.62],
      [0.08, 0.55],
      [0.16, 0.55],
      [0.16, 0.66],
      [0.24, 0.66],
      [0.24, 0.6],
      [0.29, 0.6],
      [0.29, 0.48],
      [0.33, 0.48],
      [0.33, 0.7],
      [0.42, 0.7],
      [0.42, 0.58],
      [0.47, 0.58],
      [0.47, 0.66],
      [0.58, 0.66],
      [0.58, 0.52],
      [0.66, 0.52],
      [0.66, 0.45],
      [0.71, 0.45],
      [0.71, 0.56],
      [0.8, 0.56],
      [0.8, 0.62],
      [0.88, 0.62],
      [0.88, 0.54],
      [0.94, 0.54],
      [0.94, 0.64],
      [1, 0.64],
      [1, 1],
      [0, 1],
    ]
    context.beginPath()
    for (const [x, y] of skyline) {
      context.lineTo(x * width, y * height)
    }
    context.closePath()
    context.fill()
    context.fillRect(width * 0.385, height * 0.3, width * 0.025, height * 0.4)
    context.beginPath()
    context.ellipse(width * 0.397, height * 0.3, width * 0.06, height * 0.045, 0, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = '#f1d23a'
    for (let n = 0; n < 26; ++n) {
      const x = ((n * 37) % 97) / 97
      const y = 0.72 + ((n * 53) % 23) / 100
      context.fillRect(x * width, y * height, width * 0.012, height * 0.018)
    }
  })

export const grillePrint = (): THREE.Texture =>
  canvasTexture(512, 256, (context, width, height) => {
    context.fillStyle = '#5a2a16'
    context.fillRect(0, 0, width, height)
    for (let y = height * 0.06; y < height * 0.92; y += height * 0.075) {
      context.fillStyle = '#3a170b'
      context.fillRect(width * 0.02, y, width * 0.96, height * 0.035)
      context.fillStyle = 'rgba(160,90,50,0.6)'
      context.fillRect(width * 0.02, y + height * 0.035, width * 0.96, height * 0.012)
    }
  })

export const dialPrint = (lit: boolean): THREE.Texture =>
  canvasTexture(256, 256, (context, size) => {
    const r = size / 2
    circle(context, r, r, r * 0.98, lit ? '#fff3b0' : '#8e949e')
    circle(context, r, r, r * 0.7, lit ? '#ffd84a' : '#6f757e')
    context.strokeStyle = lit ? '#7a5a10' : '#3c4048'
    context.lineWidth = size * 0.02
    for (let n = 0; n < 24; ++n) {
      const angle = (n * Math.PI) / 12
      context.beginPath()
      context.moveTo(r + Math.cos(angle) * r * 0.78, r + Math.sin(angle) * r * 0.78)
      context.lineTo(r + Math.cos(angle) * r * 0.92, r + Math.sin(angle) * r * 0.92)
      context.stroke()
    }
    context.fillStyle = lit ? '#c0201a' : '#2c3a66'
    context.beginPath()
    context.moveTo(r - r * 0.08, r + r * 0.1)
    context.lineTo(r + r * 0.5, r - r * 0.45)
    context.lineTo(r + r * 0.1, r + r * 0.08)
    context.closePath()
    context.fill()
  })

export const infoLogo = (): THREE.Texture =>
  canvasTexture(1024, 1024, (context, size) => {
    const r = size / 2
    context.clearRect(0, 0, size, size)
    circle(context, r, r, r * 0.995, '#f4f6f8')
    circle(context, r, r, r * 0.91, '#3a4652')
    circle(context, r, r, r * 0.84, '#f4f6f8')
    context.fillStyle = '#b80606'
    circle(context, r, r * 0.66, r * 0.19, '#b80606')
    context.beginPath()
    context.moveTo(r * 0.64, r * 0.95)
    context.lineTo(r * 1.2, r * 0.95)
    context.lineTo(r * 1.2, r * 1.56)
    context.lineTo(r * 1.4, r * 1.56)
    context.lineTo(r * 1.4, r * 1.78)
    context.lineTo(r * 0.6, r * 1.78)
    context.lineTo(r * 0.6, r * 1.56)
    context.lineTo(r * 0.8, r * 1.56)
    context.lineTo(r * 0.8, r * 1.12)
    context.lineTo(r * 0.64, r * 1.12)
    context.closePath()
    context.fill()
  })
