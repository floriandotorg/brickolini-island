import * as THREE from 'three'

export const ISLAND_MAP_ASPECT = 1.5

let picture: Promise<ImageBitmap> | null = null

export const islandMap = (): THREE.Texture => {
  if (typeof document === 'undefined') {
    const texture = new THREE.DataTexture(new Uint8Array([60, 110, 60, 255]), 1, 1)
    texture.needsUpdate = true
    return texture
  }
  const texture = new THREE.Texture()
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  texture.flipY = false
  picture ??= fetch('/interiors/island-map.webp')
    .then(response => response.blob())
    .then(blob => createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
  void picture.then(bitmap => {
    texture.image = bitmap
    texture.needsUpdate = true
  })
  return texture
}
