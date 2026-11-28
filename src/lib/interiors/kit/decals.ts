import * as THREE from 'three'

export type Draw = (context: CanvasRenderingContext2D, width: number, height: number) => void

const fallback = (): THREE.Texture => {
  const texture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
  texture.needsUpdate = true
  return texture
}

const canvases = new Map<string, HTMLCanvasElement>()

const drawnCanvas = (width: number, height: number, draw: Draw, key: string | undefined): HTMLCanvasElement | null => {
  const cached = key == null ? undefined : canvases.get(key)
  if (cached != null) {
    return cached
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (context == null) {
    return null
  }
  draw(context, width, height)
  if (key != null) {
    canvases.set(key, canvas)
  }
  return canvas
}

export const canvasTexture = (width: number, height: number, draw: Draw, options: { repeat?: boolean; srgb?: boolean; key?: string } = {}): THREE.Texture => {
  const canvas = typeof document === 'undefined' ? null : drawnCanvas(width, height, draw, options.key)
  if (canvas == null) {
    return fallback()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = options.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace
  texture.anisotropy = 8
  if (options.repeat === true) {
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
  }
  return texture
}

export const imageTexture = async (url: string, options: { repeat?: boolean } = {}): Promise<THREE.Texture> => {
  if (typeof document === 'undefined') {
    return fallback()
  }
  const texture = await new THREE.TextureLoader().loadAsync(url)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  if (options.repeat === true) {
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
  }
  return texture
}

export const circle = (context: CanvasRenderingContext2D, x: number, y: number, radius: number, fill?: string, stroke?: string, lineWidth = 0): void => {
  context.beginPath()
  context.arc(x, y, radius, 0, Math.PI * 2)
  if (fill != null) {
    context.fillStyle = fill
    context.fill()
  }
  if (stroke != null && lineWidth > 0) {
    context.strokeStyle = stroke
    context.lineWidth = lineWidth
    context.stroke()
  }
}

export const roundedRectPath = (context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void => {
  context.beginPath()
  context.roundRect(x, y, width, height, radius)
}

export const drawInfoGlyph = (context: CanvasRenderingContext2D, cx: number, cy: number, size: number, color = '#c8141c'): void => {
  context.fillStyle = color
  circle(context, cx, cy - size * 0.3, size * 0.13, color)
  context.beginPath()
  const top = cy - size * 0.12
  const bottom = cy + size * 0.36
  const stem = size * 0.13
  context.moveTo(cx - stem - size * 0.07, top)
  context.lineTo(cx + stem, top)
  context.lineTo(cx + stem, bottom - size * 0.08)
  context.lineTo(cx + stem + size * 0.1, bottom - size * 0.08)
  context.lineTo(cx + stem + size * 0.1, bottom)
  context.lineTo(cx - stem - size * 0.1, bottom)
  context.lineTo(cx - stem - size * 0.1, bottom - size * 0.08)
  context.lineTo(cx - stem, bottom - size * 0.08)
  context.lineTo(cx - stem, top + size * 0.08)
  context.lineTo(cx - stem - size * 0.07, top + size * 0.08)
  context.closePath()
  context.fill()
}

export const infoBadge = (size = 512, options: { ring?: string; background?: string; glyph?: string; ringWidth?: number } = {}): THREE.Texture =>
  canvasTexture(size, size, (context, width) => {
    const r = width / 2
    circle(context, r, r, r * 0.98, options.ring ?? '#8d1016')
    circle(context, r, r, r * (1 - (options.ringWidth ?? 0.08)), options.background ?? '#fbfbf7')
    drawInfoGlyph(context, r, r, width * 0.95, options.glyph ?? '#c8141c')
  })

export const arrowSign = (direction: 'left' | 'right', size = 512, options: { arrow?: string; background?: string; ring?: string } = {}): THREE.Texture =>
  canvasTexture(size, size, (context, width) => {
    const r = width / 2
    circle(context, r, r, r * 0.99, options.ring ?? '#d9dcdc')
    circle(context, r, r, r * 0.9, options.background ?? '#fbfbf9')
    context.save()
    context.translate(r, r)
    if (direction === 'left') {
      context.scale(-1, 1)
    }
    context.fillStyle = options.arrow ?? '#c8141c'
    context.beginPath()
    context.moveTo(-r * 0.62, -r * 0.16)
    context.lineTo(r * 0.06, -r * 0.16)
    context.lineTo(r * 0.06, -r * 0.42)
    context.lineTo(r * 0.66, 0)
    context.lineTo(r * 0.06, r * 0.42)
    context.lineTo(r * 0.06, r * 0.16)
    context.lineTo(-r * 0.62, r * 0.16)
    context.closePath()
    context.fill()
    context.restore()
  })

export const starOfLife = (size = 512, color = '#2a6fc9', background: string | null = null): THREE.Texture =>
  canvasTexture(size, size, (context, width) => {
    if (background != null) {
      context.fillStyle = background
      context.fillRect(0, 0, width, width)
    }
    const r = width / 2
    context.save()
    context.translate(r, r)
    context.fillStyle = color
    for (let n = 0; n < 3; ++n) {
      context.save()
      context.rotate((n * Math.PI) / 3)
      context.fillRect(-r * 0.17, -r * 0.82, r * 0.34, r * 1.64)
      context.restore()
    }
    context.strokeStyle = '#ffffff'
    context.lineWidth = r * 0.07
    context.beginPath()
    context.moveTo(0, -r * 0.62)
    context.lineTo(0, r * 0.62)
    context.stroke()
    context.lineWidth = r * 0.05
    context.beginPath()
    for (let n = 0; n <= 24; ++n) {
      const t = n / 24
      const y = -r * 0.5 + t * r * 1.05
      const x = Math.sin(t * Math.PI * 3) * r * 0.16
      if (n === 0) {
        context.moveTo(x, y)
      } else {
        context.lineTo(x, y)
      }
    }
    context.stroke()
    context.restore()
  })
