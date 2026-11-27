import * as THREE from 'three'

export const ISLAND_MAP_ASPECT = 1.5

export const islandMap = (): THREE.Texture => {
  if (typeof document === 'undefined') {
    const texture = new THREE.DataTexture(new Uint8Array([60, 110, 60, 255]), 1, 1)
    texture.needsUpdate = true
    return texture
  }
  const texture = new THREE.TextureLoader().load('/interiors/island-map.webp')
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}
