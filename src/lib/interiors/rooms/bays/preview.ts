import * as THREE from 'three'
import { group } from '../../kit/bricks.ts'

const copyPart = (source: THREE.Object3D, material: THREE.Material): THREE.Object3D => {
  const part = source instanceof THREE.Mesh ? new THREE.Mesh(source.geometry, material) : new THREE.Group()
  part.userData.pickThrough = true
  part.position.copy(source.position)
  part.quaternion.copy(source.quaternion)
  part.scale.copy(source.scale)
  for (const child of source.children) {
    part.add(copyPart(child, material))
  }
  return part
}

interface AssemblyPart {
  source: THREE.Object3D
  target: THREE.Object3D
}

export const assemblyPreview = (mount: THREE.Object3D, parts: readonly AssemblyPart[], duration: number, lift = 0.48) => {
  const color: unknown = mount.userData.assembledColor
  const assembledColor = typeof color === 'number' ? color : 0xf0f3ff
  const turntable = group('turntable', { rx: -0.32 })
  const model = group('assembly')
  const steps = parts.map(({ source, target }) => {
    const material = new THREE.MeshStandardMaterial()
    const part = copyPart(source, material)
    part.position.copy(target.position)
    part.quaternion.copy(target.quaternion)
    part.scale.copy(target.scale)
    model.add(part)
    return { part, material, y: part.position.y }
  })
  const bounds = new THREE.Box3().setFromObject(model)
  const radius = Math.max(bounds.getBoundingSphere(new THREE.Sphere()).radius, 0.001)
  bounds.getCenter(model.position).negate()
  turntable.scale.setScalar(0.5 / radius)
  turntable.add(model)
  mount.add(turntable)
  const pose = (seconds: number): void => {
    const t = (seconds % duration) / duration
    turntable.rotation.y = (seconds * Math.PI) / 2
    for (const [n, { part, material, y }] of steps.entries()) {
      const progress = (t * steps.length) / 0.86 - n
      part.visible = progress >= 0
      part.position.y = y + radius * lift * (1 - THREE.MathUtils.smoothstep(progress, 0, 0.28))
      material.color.setHex(progress < 1 ? 0xe3271c : assembledColor)
      material.emissive.setHex(progress < 1 ? 0x640809 : 0x40485a)
    }
  }
  pose(0)
  return { model, pose }
}
