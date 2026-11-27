import * as THREE from 'three'
import { group } from '../../kit/bricks.ts'
import { merge } from '../../kit/geometry.ts'
import { spot } from '../../kit/room.ts'

export const SUN_DIRECTION = new THREE.Vector3(1, 0.42, -0.95).normalize()

export interface SunSetup {
  center: THREE.Vector3
  floor: number
  intensity: number
  window: number
  sill: number
  top: number
}

const shadowOnly = (): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })

const shadowMesh = (geometry: THREE.BufferGeometry, name: string): THREE.Mesh => {
  const result = new THREE.Mesh(geometry, shadowOnly())
  result.name = name
  result.castShadow = true
  result.receiveShadow = false
  result.userData.pickThrough = true
  return result
}

const windowGrille = (width: number, sill: number, top: number, mullion: number): THREE.BufferGeometry => {
  const parts: THREE.BufferGeometry[] = []
  const columns = Math.round(width / mullion)
  for (let n = 0; n <= columns; ++n) {
    const x = -width / 2 + (n * width) / columns
    parts.push(new THREE.PlaneGeometry(0.09, top - sill).translate(x, (sill + top) / 2, 0))
  }
  parts.push(new THREE.PlaneGeometry(width, 0.1).translate(0, sill, 0))
  parts.push(new THREE.PlaneGeometry(width, 0.08).translate(0, sill + (top - sill) * 0.55, 0))
  parts.push(new THREE.PlaneGeometry(width, 0.3).translate(0, top + 0.15, 0))
  return merge(parts)
}

export const sunThroughWindows = (setup: SunSetup): THREE.Group => {
  const result = group('sunlight')
  const target = setup.center.clone().setY(setup.floor)
  const from = target.clone().addScaledVector(SUN_DIRECTION, 12)
  result.add(spot('#ffe7b8', setup.intensity, from, target, { angle: 24, penumbra: 0.25, shadow: true, mapSize: 2048, radius: 2.5, far: 30 }))
  const roof = new THREE.CircleGeometry(setup.window + 0.6, 64)
  roof.rotateX(Math.PI / 2)
  roof.translate(setup.center.x, setup.floor + setup.top + 0.3, setup.center.z)
  result.add(shadowMesh(roof, 'deck roof'))
  const horizontal = new THREE.Vector3(SUN_DIRECTION.x, 0, SUN_DIRECTION.z).normalize()
  const grille = shadowMesh(windowGrille(7, setup.sill, setup.top, 1.15), 'window grille')
  grille.position.copy(setup.center).setY(setup.floor).addScaledVector(horizontal, setup.window)
  grille.lookAt(grille.position.clone().add(horizontal))
  result.add(grille)
  return result
}
