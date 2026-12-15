import * as THREE from 'three'
import { doorGlassAt, doorProjection, doorUniforms } from '../interiors/rooms/rotunda/door-glass.ts'
import type { World } from './world.ts'

export const DOOR_END = [0, 1.5, 3.4] as const

const HOLD = 0.56
export const advanceDoorExit = (progress: number, step: number, ready: boolean): number => Math.min(ready ? 1 : HOLD, progress + step)
export const islandBlend = (progress: number): number => THREE.MathUtils.smoothstep(progress, HOLD, 0.77)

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
  private readonly _surface = new THREE.Mesh(
    new THREE.BoxGeometry(2.24, 1.76, 4),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: doorUniforms(),
      vertexShader: `
        varying vec4 clip;
        varying vec3 ray;
        void main() {
          ray = (modelMatrix * vec4(position, 1.)).xyz - cameraPosition;
          clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = clip;
        }
      `,
      fragmentShader: `
        ${doorProjection}
        varying vec4 clip;
        varying vec3 ray;
        void main() {
          vec3 farView = texture2D(preview, projectView(normalize(ray))).rgb;
          vec3 liveView = texture2D(island, clip.xy / clip.w * 0.5 + 0.5).rgb;
          gl_FragColor = vec4(mix(farView, liveView, blend), 1.);
        }
      `,
    }),
  )
  private readonly _camera = new THREE.PerspectiveCamera()

  public attach(portal: THREE.Object3D, scene?: THREE.Scene): void {
    portal.getWorldDirection(this._surface.material.uniforms.outward.value)
    const pane = doorGlassAt(portal)
    if (pane != null) {
      const uniforms = pane.uniforms
      Object.assign(uniforms, this._surface.material.uniforms)
      if (scene?.environment instanceof THREE.CubeTexture) {
        uniforms.hall.value = scene.environment
        uniforms.toHall.value.setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(scene.environmentRotation)).transpose()
      }
    }
    this._surface.name = 'island through revolving door'
    this._surface.renderOrder = 1
    this._surface.userData.pickThrough = true
    this._surface.position.set(0, 0.905, 3.14)
    if (this._surface.parent !== portal) {
      portal.add(this._surface)
    }
  }

  public render(renderer: THREE.WebGLRenderer, source: THREE.PerspectiveCamera, portal: THREE.Object3D, island: World, width: number, height: number, blend: number): void {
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
    const building = island.findRoi('infocen')?.model ?? island.scene.getObjectByName('infocen')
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
    this._surface.material.uniforms.island.value = this._target.texture
    this._surface.material.uniforms.blend.value = blend
  }

  public reset(): void {
    this._surface.material.uniforms.blend.value = 0
    this._surface.material.uniforms.island.value = null
    this._target.dispose()
  }

  public dispose(): void {
    this._surface.removeFromParent()
    this._surface.geometry.dispose()
    this._surface.material.dispose()
    this._target.dispose()
  }
}
