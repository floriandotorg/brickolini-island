import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import type { Render3D } from '../../../effect/composer.ts'

const blank = new THREE.DataTexture(new Uint8Array([126, 190, 232, 255]), 1, 1)
blank.colorSpace = THREE.SRGBColorSpace
blank.needsUpdate = true

const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false })
const quad = new FullScreenQuad()
const quadGeometry = new THREE.PlaneGeometry(2, 2)

export type CabinViewState = 'none' | 'settling' | 'settled'

let source: (() => boolean) | null = null
let shader: { render: Render3D; revision: number; material: THREE.ShaderMaterial; ready: boolean } | null = null
const compileCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)

export const cabinView: { texture: THREE.Texture; readonly projection: THREE.Matrix4 } = { texture: blank, projection: new THREE.Matrix4().makePerspective(-1, 1, 1, -1, 1, 10) }

export const offerCabinView = (render: (() => boolean) | null): void => {
  source = render
}

export const refreshCabinView = (): CabinViewState => {
  if (source == null) {
    return 'none'
  }
  return source() ? 'settled' : 'settling'
}

const shaderOf = (renderer: THREE.WebGLRenderer, render: Render3D): THREE.ShaderMaterial | null => {
  if (shader?.render !== render || shader.revision !== render.effectsRevision) {
    shader?.material.dispose()
    const uniforms: Record<string, THREE.IUniform> = { tDiffuse: { value: render.texture }, uTime: { value: 0 } }
    for (const effect of render.effects) {
      Object.assign(uniforms, effect.uniforms)
    }
    const fragmentShader = render.shader.replace('fragColor = outputColor;', 'fragColor = vec4(outputColor.rgb * outputColor.a, 1.0);')
    const created = { render, revision: render.effectsRevision, material: new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, fragmentShader, uniforms, depthTest: false, depthWrite: false }), ready: false }
    shader = created
    const previous = renderer.getRenderTarget()
    renderer.setRenderTarget(target)
    const compiled = renderer.compileAsync(new THREE.Mesh(quadGeometry, created.material), compileCamera)
    renderer.setRenderTarget(previous)
    void compiled.then(() => {
      created.ready = true
    })
  }
  return shader.ready ? shader.material : null
}

export const captureCabinView = (renderer: THREE.WebGLRenderer, render: Render3D, time: number, fresh: boolean): boolean => {
  const previous = renderer.getRenderTarget()
  if (fresh) {
    render.render(renderer)
  }
  const material = shaderOf(renderer, render)
  if (material == null) {
    renderer.setRenderTarget(previous)
    return false
  }
  material.uniforms.tDiffuse.value = render.texture
  material.uniforms.uTime.value = time
  const size = renderer.getDrawingBufferSize(new THREE.Vector2())
  if (target.width !== size.x || target.height !== size.y) {
    target.setSize(size.x, size.y)
  }
  renderer.setRenderTarget(target)
  quad.material = material
  quad.render(renderer)
  renderer.setRenderTarget(previous)
  cabinView.texture = target.texture
  cabinView.projection.copy(render.camera.projectionMatrix)
  return true
}
