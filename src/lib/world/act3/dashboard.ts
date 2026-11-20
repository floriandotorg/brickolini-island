import type * as THREE from 'three'
import * as actions from '../../../actions/act3'
import { type ActionBase, isImageAction } from '../../action-types'
import { createImageSprite } from '../../assets/canvas-sprite'
import { ControlsCollection } from '../../assets/control'
import { type Composer, Render2D, type Render3D } from '../../effect/composer'
import type { NormalizedMouseEvent } from '../../engine'
import { InteriorRender } from '../../interiors/interior-render.ts'
import { getSettings } from '../../settings.ts'

export class Act3Dashboard {
  private readonly _render = new Render2D()
  private readonly _interior = new InteriorRender()
  private readonly _controls = new ControlsCollection(this._render)
  private readonly _dots: THREE.Sprite[] = []
  private _preference: boolean | null = null
  private _dotCount = 0
  public onPizza = () => {}
  public onDonut = () => {}
  public onInfo = () => {}

  public async init(world: Render3D): Promise<void> {
    this._interior.setWorld(world)
    const enabled = getSettings().interiors3d
    if (this._preference === enabled) {
      return
    }
    this._preference = enabled
    this._render.letterbox = true
    this._render.letterboxAnchor = 'bottom'
    try {
      if (await this._interior.show('helicopter', enabled, { variants: ['act3'], disabledActions: ['exit'] })) {
        this._render.scene.visible = false
        return
      }
    } catch (error) {
      console.warn('Could not load the 3D helicopter interior; using the original dashboard.', error)
    }
    this._render.scene.visible = true
    if (this._dots.length > 0) {
      return
    }
    this._render.scene.add(createImageSprite(actions.HelicopterDashboard_Bitmap))
    await Promise.all([actions.Helicopter_Pizza_Ctl, actions.Helicopter_Donut_Ctl, actions.Helicopter_Info_Ctl].map(action => this._controls.addControl(action)))
    this._controls.onButtonClicked = name => {
      if (name === 'Helicopter_Pizza_Ctl') {
        this.onPizza()
        return true
      }
      if (name === 'Helicopter_Donut_Ctl') {
        this.onDonut()
        return true
      }
      if (name === 'Helicopter_Info_Ctl') {
        this.onInfo()
        return true
      }
      return false
    }
    const allActions: ActionBase[] = Object.values(actions)
    const dots = allActions
      .filter(isImageAction)
      .filter(action => /^HelicopterDotOn\d+_Bitmap$/.test(action.name))
      .toSorted((a, b) => a.id - b.id)
    for (const action of dots) {
      const sprite = createImageSprite(action)
      this._dots.push(sprite)
      this._render.scene.add(sprite)
    }
    this.setDotCount(this._dotCount)
  }

  private get _is3d(): boolean {
    return this._interior.interior.model != null
  }

  public set visible(value: boolean) {
    this._render.scene.visible = value && !this._is3d
    this._interior.scene.visible = value
  }

  public setDotCount(count: number): void {
    this._dotCount = count
    this._interior.interior.setIndicators(count)
    for (let n = 0; n < this._dots.length; ++n) {
      this._dots[n].visible = n < count
    }
  }

  public update(turn: number, delta: number): void {
    this._interior.interior.lean(turn, delta)
  }

  public activate(composer: Composer): void {
    composer.add(this._interior)
    composer.add(this._render)
    this.pointerUp()
  }

  public test(event: NormalizedMouseEvent): boolean {
    if (this._is3d) {
      return this._interior.scene.visible && this._interior.interior.pick(this._interior.camera, event.ndcX, event.ndcY) != null
    }
    const [x, y] = this._render.contentNDC(event.ndcX, event.ndcY)
    return this._controls.test(x, y)
  }

  public pointerDown(event: NormalizedMouseEvent): boolean {
    if (this._is3d) {
      const action = this._interior.scene.visible ? this._interior.interior.pick(this._interior.camera, event.ndcX, event.ndcY) : null
      if (action == null) {
        return false
      }
      this._interior.interior.press(action)
      switch (action) {
        case 'pizza':
          this.onPizza()
          break
        case 'donut':
          this.onDonut()
          break
        case 'info':
          this.onInfo()
          break
      }
      return true
    }
    const [x, y] = this._render.contentNDC(event.ndcX, event.ndcY)
    return this._controls.pointerDown(x, y)
  }

  public dispose(): void {
    this._interior.dispose()
    this._render.dispose()
  }

  public pointerUp(): void {
    this._interior.interior.release()
    this._controls.pointerUp()
  }
}
