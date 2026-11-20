import * as THREE from 'three'
import { Render } from '../effect/composer.ts'
import { disposeModel } from './vehicle-interior.ts'

export class FixedRoomRender extends Render {
  public readonly scene = new THREE.Scene()
  public readonly camera = new THREE.PerspectiveCamera(50, 4 / 3, 0.01, 64)
  private readonly _target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 })

  public constructor(private readonly _room: THREE.Group) {
    super()
    this.scene.add(_room)
  }

  public get texture(): THREE.Texture {
    return this._target.texture
  }

  public resize(width: number, height: number): void {
    this._target.setSize(width, height)
    this.camera.aspect = width / height
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(25)) * Math.max(1, 4 / 3 / this.camera.aspect)))
    this.camera.updateProjectionMatrix()
  }

  public render(renderer: THREE.WebGLRenderer): void {
    renderer.setRenderTarget(this._target)
    renderer.render(this.scene, this.camera)
    renderer.setRenderTarget(null)
  }

  public override dispose(): void {
    disposeModel(this._room)
    this._target.dispose()
    super.dispose()
  }
}
