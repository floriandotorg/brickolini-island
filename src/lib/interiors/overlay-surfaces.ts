import * as THREE from 'three'
import { Render2D } from '../effect/composer.ts'
import { isPixelRect, type PixelRect } from './tags.ts'

interface Surface {
  layer: number
  rect: PixelRect
  camera: THREE.OrthographicCamera
  target: THREE.WebGLRenderTarget
  material: THREE.MeshBasicMaterial
}

const RESOLUTION = 3

export class OverlayRender extends Render2D {
  private readonly _surfaces: Surface[] = []
  private readonly _clearColor = new THREE.Color()

  public attach(model: THREE.Object3D): void {
    this.detach()
    model.traverse(object => {
      const rect: unknown = object.userData.surface
      if (!isPixelRect(rect) || !(object instanceof THREE.Mesh) || this._surfaces.length >= 30) {
        return
      }
      const [left, top, right, bottom] = rect
      const layer = this._surfaces.length + 1
      const camera = new THREE.OrthographicCamera(left / 320 - 1, right / 320 - 1, 1 - top / 240, 1 - bottom / 240, -100, 100)
      camera.layers.set(layer)
      const target = new THREE.WebGLRenderTarget(Math.max(32, Math.round((right - left) * RESOLUTION)), Math.max(32, Math.round((bottom - top) * RESOLUTION)), { type: THREE.HalfFloatType, depthBuffer: false })
      const material = new THREE.MeshBasicMaterial({ map: target.texture, transparent: true, toneMapped: false, depthWrite: true, alphaTest: object.userData.surfaceWritesDepth === true ? 0 : 0.01, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
      object.material = material
      object.castShadow = false
      object.receiveShadow = false
      object.userData.pickThrough = true
      this._surfaces.push({ layer, rect, camera, target, material })
    })
  }

  public detach(): void {
    for (const surface of this._surfaces) {
      surface.target.dispose()
      surface.material.dispose()
    }
    this._surfaces.length = 0
    for (const child of this.scene.children) {
      child.layers.set(0)
    }
  }

  private layerOf(sprite: THREE.Sprite): number {
    const x = (sprite.position.x + 1) * 320
    const y = (1 - sprite.position.y) * 240
    const width = sprite.scale.x * 320
    const height = sprite.scale.y * 240
    let best: Surface | null = null
    for (const surface of this._surfaces) {
      const [left, top, right, bottom] = surface.rect
      const fits = x >= left && x <= right && y >= top && y <= bottom && width <= (right - left) * 1.3 && height <= (bottom - top) * 1.3
      if (fits && (best == null || (right - left) * (bottom - top) < (best.rect[2] - best.rect[0]) * (best.rect[3] - best.rect[1]))) {
        best = surface
      }
    }
    return best?.layer ?? 0
  }

  public override render(renderer: THREE.WebGLRenderer): void {
    if (this._surfaces.length > 0) {
      for (const child of this.scene.children) {
        if (child instanceof THREE.Sprite) {
          child.layers.set(this.layerOf(child))
        }
      }
      const previous = renderer.getRenderTarget()
      const alpha = renderer.getClearAlpha()
      renderer.getClearColor(this._clearColor)
      renderer.setClearColor(0x000000, 0)
      for (const surface of this._surfaces) {
        renderer.setRenderTarget(surface.target)
        renderer.clear()
        renderer.render(this.scene, surface.camera)
      }
      renderer.setRenderTarget(previous)
      renderer.setClearColor(this._clearColor, alpha)
    }
    super.render(renderer)
  }

  public override dispose(): void {
    this.detach()
    super.dispose()
  }
}
