import * as THREE from 'three'
import type { World } from './world.ts'

export const DOOR_END = [0, 1.5, 3.4] as const

interface Placement {
  position: THREE.Vector3
  quaternion: THREE.Quaternion
}

export const doorViewMatrix = (portal: THREE.Object3D, spawn: Placement): THREE.Matrix4 =>
  new THREE.Matrix4()
    .makeRotationFromQuaternion(spawn.quaternion)
    .setPosition(spawn.position)
    .multiply(new THREE.Matrix4().makeRotationY(Math.PI))
    .scale(new THREE.Vector3().setScalar(1.25 / DOOR_END[1]))
    .multiply(new THREE.Matrix4().makeTranslation(0, 0, -DOOR_END[2]))
    .multiply(portal.matrixWorld.clone().invert())

export class DoorView {
  private readonly _target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
  private readonly _camera = new THREE.PerspectiveCamera()
  private readonly _projection = new THREE.Matrix4()
  private readonly _pose = new THREE.Matrix4()
  private _island: World | null = null

  public render(renderer: THREE.WebGLRenderer, source: THREE.PerspectiveCamera, portal: THREE.Object3D, island: World, width: number, height: number): THREE.Texture {
    if (this._island === island && this._pose.equals(source.matrixWorld) && this._projection.equals(source.projectionMatrix) && this._target.width === width && this._target.height === height) {
      return this._target.texture
    }
    portal.updateWorldMatrix(true, false)
    const spawn = island.boundaryManager.getObjectPlacementFromLocation('infocenterExited')
    const camera = this._camera
    doorViewMatrix(portal, spawn).multiply(source.matrixWorld).decompose(camera.position, camera.quaternion, camera.scale)
    camera.scale.setScalar(1)
    camera.fov = source.fov
    camera.aspect = source.aspect
    camera.updateProjectionMatrix()
    this._target.setSize(width, height)
    const previous = renderer.getRenderTarget()
    const building = island.scene.getObjectByName('infocen')
    const visible = building?.visible
    try {
      if (building != null) {
        building.visible = false
      }
      renderer.setRenderTarget(this._target)
      island.renderPreview(renderer, camera)
    } finally {
      renderer.setRenderTarget(previous)
      if (building != null && visible != null) {
        building.visible = visible
      }
    }
    this._island = island
    this._pose.copy(source.matrixWorld)
    this._projection.copy(source.projectionMatrix)
    return this._target.texture
  }

  public dispose(): void {
    this._target.dispose()
    this._island = null
  }
}
