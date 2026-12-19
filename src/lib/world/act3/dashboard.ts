import type * as THREE from 'three'
import * as actions from '../../../actions/act3'
import { type ActionBase, isImageAction } from '../../action-types'
import { createImageSprite } from '../../assets/canvas-sprite'
import { ControlsCollection } from '../../assets/control'
import { type Composer, Render2D, type Render3D } from '../../effect/composer'
import type { NormalizedMouseEvent } from '../../engine'
import { InteriorRender } from '../../interiors/interior-render.ts'
import { getSettings } from '../../settings.ts'
import { paintInterior } from '../dashboard.ts'

export class Act3Dashboard {
  private readonly _render = new Render2D()
  private readonly _controls = new ControlsCollection(this._render)
  private readonly _interior = new InteriorRender()
  private readonly _dots: THREE.Sprite[] = []
  private _visible = true
  private _dotCount = 0
  public onPizza = () => {}
  public onDonut = () => {}
  public onInfo = () => {}

  public async init(): Promise<void> {
    this._render.letterbox = true
    this._render.letterboxAnchor = 'bottom'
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
    if (await this._interior.show('helicopter', getSettings().vehicleInteriors3d, { variants: ['act3'], disabledActions: ['exit'], paint: paintInterior })) {
      this._render.scene.visible = false
    }
  }

  private get has3D(): boolean {
    return this._interior.interior.model != null
  }

  public set visible(value: boolean) {
    this._visible = value
    this._render.scene.visible = value && !this.has3D
    this._interior.scene.visible = value
  }

  public setDotCount(count: number): void {
    this._dotCount = count
    for (let n = 0; n < this._dots.length; ++n) {
      this._dots[n].visible = n < count
    }
    this._interior.interior.setIndicators(count)
  }

  public update(turn: number, delta: number): void {
    this._interior.interior.drive(turn, delta)
  }

  public activate(composer: Composer, world?: Render3D): void {
    if (world != null) {
      this._interior.setWorld(world)
    }
    if (this.has3D) {
      composer.add(this._interior)
    } else {
      composer.add(this._render)
    }
    this.visible = this._visible
    this.setDotCount(this._dotCount)
    this._controls.pointerUp()
  }

  public test(event: NormalizedMouseEvent): boolean {
    if (this.has3D) {
      return this._visible && this._interior.interior.pick(this._interior.camera, event.ndcX, event.ndcY) != null
    }
    const [x, y] = this._render.contentNDC(event.ndcX, event.ndcY)
    return this._controls.test(x, y)
  }

  public pointerDown(event: NormalizedMouseEvent): boolean {
    if (this.has3D) {
      const action = this._visible ? this._interior.interior.pick(this._interior.camera, event.ndcX, event.ndcY) : null
      if (action == null) {
        return false
      }
      this._interior.interior.press(action)
      if (action === 'pizza') {
        this.onPizza()
      } else if (action === 'donut') {
        this.onDonut()
      } else if (action === 'info') {
        this.onInfo()
      }
      return true
    }
    const [x, y] = this._render.contentNDC(event.ndcX, event.ndcY)
    return this._controls.pointerDown(x, y)
  }

  public fire(kind: 'pizza' | 'donut'): boolean {
    if (!this.has3D) {
      return this._controls.press(kind === 'pizza' ? 'Helicopter_Pizza_Ctl' : 'Helicopter_Donut_Ctl', 1)
    }
    this._interior.interior.press(kind)
    if (kind === 'pizza') {
      this.onPizza()
    } else {
      this.onDonut()
    }
    return true
  }

  public pointerUp(): void {
    this._interior.interior.release()
    this._controls.pointerUp()
  }

  public dispose(): void {
    this._interior.dispose()
    this._render.dispose()
  }
}
