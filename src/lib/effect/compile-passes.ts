import * as THREE from 'three'

const camera = new THREE.OrthographicCamera()

export const compilePasses = (renderer: THREE.WebGLRenderer, output: THREE.WebGLRenderTarget, passes: readonly THREE.Material[]): void => {
  const target = renderer.getRenderTarget()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2))
  const surface = new THREE.Mesh(geometry)
  renderer.setRenderTarget(output)
  try {
    for (const pass of passes) {
      surface.material = pass
      renderer.compile(surface, camera)
    }
  } finally {
    renderer.setRenderTarget(target)
    geometry.dispose()
  }
}
