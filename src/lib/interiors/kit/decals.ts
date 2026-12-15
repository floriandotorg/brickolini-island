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
    context.scale(width / 200, width / 200)
    context.save()
    context.translate(100, 100)
    context.fillStyle = color
    for (let n = 0; n < 3; ++n) {
      context.fillRect(-28, -95, 56, 190)
      context.rotate(Math.PI / 3)
    }
    context.restore()

    const staff = new Path2D('M94 26 A6 6 0 0 1 106 26 L101 178 Q100 181 99 178 Z')
    const serpent = new Path2D(`
      M107 39 Q110 43 106 43 Q104 46 99 43
      C88 37 84 47 87 58 Q88 64 94 69 L94.5 79
      C74 67 72 43 85 36 Q96 29 107 39 Z

      M106 74 C119 80 114 90 104 100
      C96 108 90 112 96 118 L96.3 126
      C74 110 105 98 105.6 85 Z

      M104.6 123 C116 132 105 140 100 147
      Q95 154 97.4 165 Q87 151 100 139
      Q104 135 104.3 131 Z

      M103 165 Q109 171 96 177 Q103 171 103 165 Z
    `)
    context.fillStyle = '#fff'
    context.fill(staff)
    context.strokeStyle = color
    context.lineWidth = 2
    context.lineJoin = 'round'
    context.stroke(serpent)
    context.fill(serpent)
    context.fillStyle = color
    context.fill(new Path2D('M97 36 Q101 36 102 39 Q98 39 97 36 Z'))
  })
