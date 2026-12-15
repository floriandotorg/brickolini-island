import * as THREE from 'three'
import { _StartUp, HistBook_Bmp, HistBook_Flc, iicc31in_PlayWav, LegoBox1_Flc, LegoBox2_Flc, LegoBox3_Flc, nin001pr_RunAnim } from '../actions/infoscor'
import { InformationCenter_Music } from '../actions/jukebox'
import type { Audio } from '../lib/assets/audio'
import { createImageSprite } from '../lib/assets/canvas-sprite'
import { MovieSprite } from '../lib/assets/movie-sprite'
import { preloadAction } from '../lib/assets/preload'
import type { Composer } from '../lib/effect/composer'
import { engine, type NormalizedMouseEvent } from '../lib/engine'
import { scoreShow } from '../lib/interiors/rooms/rotunda/score-show.ts'
import { createScoreCube } from '../lib/score-cube.ts'
import { scoreState } from '../lib/session-state.ts'
import { preloadWorld, switchWorld } from '../lib/switch-world'
import { Building } from '../lib/world/building'
import { RotundaWalker } from '../lib/world/rotunda-walker'
import { World } from '../lib/world/world'

export class InfoScor extends World {
  private readonly _building = new Building()
  private readonly _walker = new RotundaWalker(this, 'infoscor')
  private _tutorial: Audio | null = null
  private _visit = 0
  private _leaving = false
  private _bookStill: THREE.Sprite | null = null
  private _book: MovieSprite | null = null
  private _box: MovieSprite | null = null
  private _show: ReturnType<typeof scoreShow> | null = null
  private _boxRequest = 0
  private _cube: Awaited<ReturnType<typeof createScoreCube>> | null = null
  private _cubeClip: THREE.AnimationClip | null = null

  constructor() {
    super('infoscor')
  }

  public override escape(): boolean {
    this.stopTutorial()
    return true
  }

  public override async init(): Promise<void> {
    preloadAction(nin001pr_RunAnim)
    if (scoreState.playCubeTutorial) {
      preloadAction(iicc31in_PlayWav)
    }
    await super.init()
    await this._building.init({ world: this, startUpAction: _StartUp })
    const [cube, animation] = await Promise.all([createScoreCube(this.worldGroup), this.buildAnimation(nin001pr_RunAnim)])
    this._cube = cube
    this.onDispose(cube.dispose)
    cube.update(engine.currentSaveGame)
    this._cubeClip = new THREE.AnimationClip(animation.animation.tree.name, -1, animation.tracks)
    const pose = new THREE.AnimationMixer(this.worldGroup)
    pose.clipAction(this._cubeClip).play()
    pose.setTime(0)
    const wing = this._building.interior.model?.getObjectByName('score wing')
    if (wing != null) {
      this._show = scoreShow(wing)
    }
    await this._walker.enable(this._building.interior.model)
    this._walker.onPress = (name, state) => this._building.pressControl(name, state)
    this._walker.onRelease = () => this._building.pointerUp()
    this.motionBlurAlways = this._walker.enabled
    this._building.onButtonClicked = (buttonName, event) => {
      if (this._leaving) {
        return true
      }
      if (buttonName === 'LegoBox_Ctl') {
        void this.playBox(event.state)
        return true
      }
      if (event.state !== 1) {
        return false
      }
      switch (buttonName) {
        case 'LeftArrow_Ctl':
          this.stopTutorial()
          this._leaving = true
          if (!this._walker.turnTo('infomain')) {
            void switchWorld({ ending: null })
          }
          return true
        case 'RightArrow_Ctl':
          this.stopTutorial()
          this._leaving = true
          if (!this._walker.turnTo('infodoor')) {
            void switchWorld('infodoor')
          }
          return true
        case 'Book_Ctl':
          void this.openBook()
          return true
      }
      return false
    }
  }

  private playBox = async (state: number): Promise<void> => {
    const action = [LegoBox1_Flc, LegoBox2_Flc, LegoBox3_Flc][state - 1]
    if (action == null) {
      return
    }
    if (this._show != null) {
      this._show.start(state, action.duration / 1000)
      return
    }
    const request = ++this._boxRequest
    this._box?.stop()
    this._box?.removeFromParent()
    const movie = await MovieSprite.create(action, -0.2)
    if (request !== this._boxRequest || this._leaving) {
      return
    }
    this._box = movie
    movie.hideAfterFinish = true
    await movie.play(this._building.scene)
  }

  private openBook = async (): Promise<void> => {
    this._leaving = true
    this.stopTutorial()
    const visit = this._visit
    if (this._show != null) {
      this._show.start(0, HistBook_Flc.duration / 1000)
      return
    }
    this._bookStill = createImageSprite(HistBook_Bmp)
    this._building.scene.add(this._bookStill)
    const movie = await MovieSprite.create(HistBook_Flc, -0.1)
    if (visit !== this._visit) {
      return
    }
    this._book = movie
    await movie.play(this._building.scene)
    if (visit === this._visit) {
      void switchWorld('histbook')
    }
  }

  public override activate(composer: Composer): void {
    if (this._cube == null || this._cubeClip == null) {
      throw new Error('Score cube not initialized')
    }
    this._building.activate(composer)
    super.activate(composer)
    this._leaving = false
    this._walker.activate()
    if (this._building.hasInterior) {
      preloadWorld('histbook')
    }
    const visit = ++this._visit
    this._cube.update(engine.currentSaveGame)
    void this.playAnimationClip(this.worldGroup, this._cubeClip, { loop: THREE.LoopRepeat })
    if (!scoreState.playCubeTutorial) {
      void engine.switchBackgroundMusic(InformationCenter_Music)
      return
    }
    engine.stopBackgroundMusic()
    void this.playTutorial(visit).catch(() => {
      if (visit === this._visit) {
        this.stopTutorial()
      }
    })
  }

  private async playTutorial(visit: number): Promise<void> {
    const audio = await engine.getAudio(iicc31in_PlayWav, 'speech')
    if (visit !== this._visit || !scoreState.playCubeTutorial) {
      return
    }
    this._tutorial = audio
    audio.play()
    audio.onEnded = () => {
      if (visit === this._visit) {
        this.stopTutorial()
      }
    }
  }

  private stopTutorial = (): void => {
    this._tutorial?.stop()
    this._tutorial = null
    if (scoreState.playCubeTutorial) {
      scoreState.playCubeTutorial = false
      void engine.switchBackgroundMusic(InformationCenter_Music)
    }
  }

  public override deactivate(): void {
    this._show?.stop()
    this._walker.deactivate()
    ++this._visit
    ++this._boxRequest
    this._tutorial?.stop()
    this._tutorial = null
    this._book?.stop()
    this._book?.removeFromParent()
    this._book = null
    this._box?.stop()
    this._box?.removeFromParent()
    this._box = null
    this._bookStill?.removeFromParent()
    this._bookStill = null
    this.skipAllRunningAnimations(true)
    super.deactivate()
  }

  public override async pointerDown(event: NormalizedMouseEvent): Promise<void> {
    if (this._leaving || this._walker.busy || this._building.pointerDown(event) || this._walker.pointerDown(event)) {
      return
    }
    await super.pointerDown(event)
  }

  public override pointerUp(_event: NormalizedMouseEvent): void {
    this._building.pointerUp()
  }

  protected override update(delta: number): void {
    super.update(delta)
    this._walker.update(delta)
    if (this._show?.update(delta)) {
      void switchWorld('histbook')
    }
  }

  public override keyPressed(key: string): void {
    if (key === 'Space') {
      this.stopTutorial()
    }
  }
}
