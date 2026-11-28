import * as THREE from 'three'

const FACES = 6
const coord = new THREE.Vector3()
const direction = new THREE.Vector3()
const color = new THREE.Color()
const basis = [0, 0, 0, 0, 0, 0, 0, 0, 0]

const faceDirection = (face: number, column: number, row: number): THREE.Vector3 => {
  switch (face) {
    case 0:
      return coord.set(-1, row, -column)
    case 1:
      return coord.set(1, row, column)
    case 2:
      return coord.set(-column, 1, -row)
    case 3:
      return coord.set(-column, -1, row)
    case 4:
      return coord.set(-column, row, 1)
    default:
      return coord.set(column, row, -1)
  }
}

export const harmonicsFromFaces = (pixels: Uint8ClampedArray, size: number): THREE.SphericalHarmonics3 => {
  const harmonics = new THREE.SphericalHarmonics3()
  const coefficients = harmonics.coefficients
  const pixelSize = 2 / size
  let totalWeight = 0
  for (let face = 0; face < FACES; ++face) {
    for (let y = 0; y < size; ++y) {
      for (let x = 0; x < size; ++x) {
        const offset = (y * size * FACES + face * size + x) * 4
        color.setRGB(pixels[offset] / 255, pixels[offset + 1] / 255, pixels[offset + 2] / 255, THREE.SRGBColorSpace)
        faceDirection(face, -1 + (x + 0.5) * pixelSize, 1 - (y + 0.5) * pixelSize)
        const lengthSq = coord.lengthSq()
        const weight = 4 / (Math.sqrt(lengthSq) * lengthSq)
        totalWeight += weight
        THREE.SphericalHarmonics3.getBasisAt(direction.copy(coord).normalize(), basis)
        for (let n = 0; n < basis.length; ++n) {
          coefficients[n].x += basis[n] * color.r * weight
          coefficients[n].y += basis[n] * color.g * weight
          coefficients[n].z += basis[n] * color.b * weight
        }
      }
    }
  }
  return harmonics.scale((4 * Math.PI) / totalWeight)
}

export const lightProbeFromFaces = (faces: readonly CanvasImageSource[], size: number): THREE.LightProbe => {
  const canvas = document.createElement('canvas')
  canvas.width = size * FACES
  canvas.height = size
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (context == null) {
    throw new Error('No 2D context for the sky probe')
  }
  faces.forEach((face, n) => {
    context.drawImage(face, n * size, 0, size, size)
  })
  return new THREE.LightProbe(harmonicsFromFaces(context.getImageData(0, 0, canvas.width, canvas.height).data, size))
}
