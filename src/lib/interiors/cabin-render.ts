import * as THREE from 'three'
import { Effect, Render } from '../effect/composer.ts'
import { programSkips, skippingUnusedPrograms } from '../effect/deferred-programs.ts'
import { WorldShadingEffect, type WorldShadingOptions } from '../effect/world-shading.ts'
import { getSettings } from '../settings.ts'
import { pumpPrograms } from '../warm-up.ts'
import { CABIN_CENTER, CABIN_HEIGHT, CABIN_LAYER, CABIN_NAME, CABIN_RADIUS, CABIN_SHELL, CABIN_WINDOW, CABIN_WINDOW_LAYER, cabinDoors, turnCabinLight } from './rooms/elevator/cabin.ts'
import { cabinView } from './rooms/elevator/view.ts'

const NEAR = 0.02
const FAR = 14
const REACH = CABIN_RADIUS + CABIN_SHELL + 0.05

const shading = (): WorldShadingOptions => ({ ambientOcclusion: false, toneMapping: getSettings().graphics.toneMapping === 'filmic', plasticEdges: false, contactShadows: false, autoExposure: false })

class StraightAlpha extends Effect {
  public get fragmentShader(): string {
    return 'void mainImage(const in vec4 inputColor, out vec4 outputColor) { outputColor = inputColor.a > 0.0 ? vec4(inputColor.rgb / inputColor.a, inputColor.a) : vec4(0.0); }'
  }
}

class WindowView extends Effect {
  public readonly enabled = { value: false }

  public constructor(private readonly _texture: THREE.Texture) {
    super()
  }

  public get fragmentShader(): string {
    return `uniform sampler2D tCabinWindow;
uniform bool uCabinWindow;
void mainImage(const in vec4 inputColor, out vec4 outputColor) {
  outputColor = inputColor;
  if (uCabinWindow) {
    vec4 view = texture(tCabinWindow, uv);
    float alpha = inputColor.a + view.a * (1.0 - inputColor.a);
    outputColor = alpha > 0.0 ? vec4((inputColor.rgb * inputColor.a + view.rgb * (1.0 - inputColor.a)) / alpha, alpha) : vec4(0.0);
  }
}`
  }

  public override get uniforms(): Record<string, THREE.IUniform> {
    return { tCabinWindow: { value: this._texture }, uCabinWindow: this.enabled }
  }
}

export const findCabin = (model: THREE.Object3D): THREE.Object3D | null => model.getObjectByName(CABIN_NAME) ?? null

export class CabinRender extends Render {
  public readonly scene = new THREE.Scene()
  public readonly camera = new THREE.PerspectiveCamera()
  private readonly _windowCamera = new THREE.PerspectiveCamera()
  private readonly _depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType)
  private readonly _target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthTexture: this._depth, stencilBuffer: false, samples: 4 })
  private readonly _windowTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, stencilBuffer: false, samples: 4 })
  private readonly _shading = new WorldShadingEffect(this.camera, this._depth, shading())
  private readonly _window = new WindowView(this._windowTarget.texture)
  private readonly _clearColor = new THREE.Color()
  private readonly _eye = new THREE.Vector3()
  private readonly _scale = new THREE.Vector3()
  private _cabin: THREE.Object3D | null = null
  private _doors: THREE.Object3D[] = []
  private _view: THREE.PerspectiveCamera | null = null
  private _windowView: THREE.ShaderMaterial | null = null

  public constructor() {
    super()
    this.camera.layers.set(CABIN_LAYER)
    this._windowCamera.layers.set(CABIN_WINDOW_LAYER)
    this.addEffect(new StraightAlpha())
    this.addEffect(this._shading)
    this.addEffect(this._window)
  }

  public attach(cabin: THREE.Object3D | null, view: THREE.PerspectiveCamera): void {
    this._cabin = cabin
    this._view = view
    this._doors = cabin == null ? [] : cabinDoors(cabin)
    const pane = cabin?.getObjectByName(CABIN_WINDOW)
    this._windowView = pane instanceof THREE.Mesh && pane.material instanceof THREE.ShaderMaterial ? pane.material : null
  }

  public get cabin(): THREE.Object3D | null {
    return this._cabin
  }

  private get shown(): boolean {
    for (let current = this._cabin; current != null; current = current.parent) {
      if (!current.visible) {
        return false
      }
    }
    return true
  }

  public override get empty(): boolean {
    if (this._cabin == null || this._view == null || !this.shown) {
      return true
    }
    if (this._doors.some(door => door.rotation.y !== 0)) {
      return false
    }
    this._cabin.updateWorldMatrix(true, false)
    this._view.updateWorldMatrix(true, false)
    this._cabin.worldToLocal(this._eye.setFromMatrixPosition(this._view.matrixWorld))
    return Math.hypot(this._eye.x, this._eye.z - CABIN_CENTER) > REACH || this._eye.y < -0.3 || this._eye.y > CABIN_HEIGHT + 0.3
  }

  public get texture(): THREE.Texture {
    return this._target.texture
  }

  public resize(width: number, height: number): void {
    this._target.setSize(width, height)
    this._windowTarget.setSize(width, height)
  }

  private frame(camera: THREE.PerspectiveCamera, view: THREE.PerspectiveCamera, scale: number): void {
    view.matrixWorld.decompose(camera.position, camera.quaternion, this._scale)
    camera.updateMatrixWorld(true)
    const near = NEAR * scale
    const far = FAR * scale
    camera.projectionMatrix.copy(view.projectionMatrix)
    camera.projectionMatrix.elements[10] = -(far + near) / (far - near)
    camera.projectionMatrix.elements[14] = (-2 * far * near) / (far - near)
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  }

  public render(renderer: THREE.WebGLRenderer): void {
    const cabin = this._cabin
    const view = this._view
    if (cabin == null || view == null) {
      return
    }
    view.updateWorldMatrix(true, false)
    cabin.updateWorldMatrix(true, true)
    const scale = this._scale.setFromMatrixScale(cabin.matrixWorld).x
    this.frame(this.camera, view, scale)
    this.frame(this._windowCamera, view, scale)
    const pane = this._windowView
    if (pane != null) {
      pane.uniforms.tView.value = cabinView.texture
      pane.uniforms.uViewProjection.value = cabinView.projection
      cabin.worldToLocal(pane.uniforms.uEye.value.setFromMatrixPosition(view.matrixWorld))
    }
    turnCabinLight(cabin)
    const target = renderer.getRenderTarget()
    const shadows = renderer.shadowMap.enabled
    const autoUpdate = renderer.shadowMap.autoUpdate
    const alpha = renderer.getClearAlpha()
    renderer.getClearColor(this._clearColor)
    try {
      renderer.shadowMap.enabled = true
      renderer.shadowMap.autoUpdate = true
      renderer.setClearColor(0x000000, 0)
      renderer.setRenderTarget(this._target)
      const skips = programSkips()
      skippingUnusedPrograms('scene', () => renderer.render(cabin, this.camera))
      this._window.enabled.value = pane != null
      if (pane != null) {
        renderer.shadowMap.enabled = false
        renderer.setRenderTarget(this._windowTarget)
        skippingUnusedPrograms('scene', () => renderer.render(cabin, this._windowCamera))
      }
      if (programSkips() !== skips) {
        pumpPrograms(renderer)
      }
      this._shading.configure(shading())
    } finally {
      renderer.setRenderTarget(target)
      renderer.setClearColor(this._clearColor, alpha)
      renderer.shadowMap.enabled = shadows
      renderer.shadowMap.autoUpdate = autoUpdate
    }
  }

  public override dispose(): void {
    this._target.dispose()
    this._windowTarget.dispose()
    this._depth.dispose()
    this._shading.dispose()
    super.dispose()
  }
}
