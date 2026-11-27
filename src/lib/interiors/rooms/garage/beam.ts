import * as THREE from 'three'
import { canvasTexture } from '../../kit/decals.ts'

const falloff = (): THREE.Texture =>
  canvasTexture(
    16,
    256,
    (context, width, height) => {
      const gradient = context.createLinearGradient(0, 0, 0, height)
      gradient.addColorStop(0, '#000000')
      gradient.addColorStop(0.06, '#ffffff')
      gradient.addColorStop(0.35, '#8a8a8a')
      gradient.addColorStop(1, '#000000')
      context.fillStyle = gradient
      context.fillRect(0, 0, width, height)
    },
    { srgb: false },
  )

export const lightBeam = (topRadius: number, bottomRadius: number, length: number, color: THREE.ColorRepresentation, strength: number): THREE.Group => {
  const result = new THREE.Group()
  result.name = 'light beam'
  const alphaMap = falloff()
  for (const scale of [1, 0.78, 0.55]) {
    const geometry = new THREE.CylinderGeometry(topRadius * scale, bottomRadius * scale, length, 48, 1, true)
    geometry.translate(0, -length / 2, 0)
    const material = new THREE.MeshBasicMaterial({ color, alphaMap, transparent: true, opacity: strength, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false })
    const layer = new THREE.Mesh(geometry, material)
    layer.castShadow = false
    layer.receiveShadow = false
    layer.userData.pickThrough = true
    result.add(layer)
  }
  return result
}
