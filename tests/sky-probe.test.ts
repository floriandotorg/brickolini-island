import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { harmonicsFromFaces } from '../src/lib/world/sky-probe.ts'

const SIZE = 16
const FACES = 6

const strip = (paint: (face: number) => [number, number, number]): Uint8ClampedArray => {
  const pixels = new Uint8ClampedArray(SIZE * FACES * SIZE * 4)
  for (let y = 0; y < SIZE; ++y) {
    for (let face = 0; face < FACES; ++face) {
      for (let x = 0; x < SIZE; ++x) {
        pixels.set([...paint(face), 255], (y * SIZE * FACES + face * SIZE + x) * 4)
      }
    }
  }
  return pixels
}

test('a white sky lights every direction the same', () => {
  const harmonics = harmonicsFromFaces(
    strip(() => [255, 255, 255]),
    SIZE,
  )
  const radiance = new THREE.Vector3()
  for (const direction of [new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(-0.5, -0.5, 0.7).normalize()]) {
    harmonics.getAt(direction, radiance)
    assert.ok(Math.abs(radiance.x - 1) < 0.02 && Math.abs(radiance.y - 1) < 0.02 && Math.abs(radiance.z - 1) < 0.02, `${radiance.toArray()}`)
  }
})

test('a sky that is only lit from above is brightest upwards', () => {
  const harmonics = harmonicsFromFaces(
    strip(face => (face === 2 ? [255, 255, 255] : [0, 0, 0])),
    SIZE,
  )
  const up = harmonics.getIrradianceAt(new THREE.Vector3(0, 1, 0), new THREE.Vector3())
  const side = harmonics.getIrradianceAt(new THREE.Vector3(1, 0, 0), new THREE.Vector3())
  const down = harmonics.getIrradianceAt(new THREE.Vector3(0, -1, 0), new THREE.Vector3())
  assert.ok(up.x > side.x && side.x > down.x)
  assert.ok(Math.abs(harmonics.getIrradianceAt(new THREE.Vector3(0, 0, 1), new THREE.Vector3()).x - side.x) < 1e-3)
})

test('colours are read as sRGB', () => {
  const harmonics = harmonicsFromFaces(
    strip(() => [128, 0, 255]),
    SIZE,
  )
  const radiance = harmonics.getAt(new THREE.Vector3(0, 1, 0), new THREE.Vector3())
  assert.ok(Math.abs(radiance.x - 0.2158) < 0.01)
  assert.ok(Math.abs(radiance.y) < 0.01)
  assert.ok(Math.abs(radiance.z - 1) < 0.02)
})
