import * as THREE from 'three'

export interface MonkeyRoute {
  curve: THREE.CatmullRomCurve3
  length: number
  heightAt: (distance: number) => number
}

const LAP_RADIUS = 1
const LANDING = 0.8
const LAP_MIN_X = -1.4
const LAP_MAX_X_FROM_LANDING = 1.5
const LAP_MIN_Z = -1.2
const LAP_MAX_Z = 1.4
const HOP = 0.11

export const monkeyRoute = (den: THREE.Vector3, sill: THREE.Vector3, visitor: { x: number; z: number }): MonkeyRoute => {
  const flat = (x: number, z: number): THREE.Vector3 => new THREE.Vector3(x, 0, z)
  const landing = flat(sill.x - LANDING, sill.z + 0.1)
  const center = flat(THREE.MathUtils.clamp(visitor.x, LAP_MIN_X, landing.x - LAP_MAX_X_FROM_LANDING), THREE.MathUtils.clamp(visitor.z, LAP_MIN_Z, LAP_MAX_Z))
  const distance = Math.hypot(landing.x - center.x, landing.z - center.z)
  const toward = Math.atan2(landing.z - center.z, landing.x - center.x)
  const tangent = Math.acos(LAP_RADIUS / distance)
  const turn = Math.sin(toward) < 0 ? -1 : 1
  const span = Math.PI * 2 - tangent * 2
  const steps = Math.ceil(span / (Math.PI / 7))
  const lap: THREE.Vector3[] = []
  for (let n = 0; n <= steps; ++n) {
    const angle = toward + turn * (tangent + (span * n) / steps)
    lap.push(flat(center.x + Math.cos(angle) * LAP_RADIUS, center.z + Math.sin(angle) * LAP_RADIUS))
  }
  const start = flat(den.x, den.z)
  const threshold = flat(sill.x, sill.z)
  const curve = new THREE.CatmullRomCurve3([start, threshold, landing, ...lap, landing.clone(), threshold.clone(), start.clone()], false, 'centripetal')
  curve.arcLengthDivisions = 600
  const length = curve.getLength()
  const sillAt = Math.hypot(threshold.x - start.x, threshold.z - start.z)
  const landingAt = sillAt + Math.hypot(landing.x - threshold.x, landing.z - threshold.z)
  const heightAt = (travelled: number): number => {
    const fromEnd = Math.min(travelled, length - travelled)
    if (fromEnd <= sillAt) {
      return den.y
    }
    if (fromEnd >= landingAt) {
      return 0
    }
    const progress = (fromEnd - sillAt) / (landingAt - sillAt)
    return den.y * (1 - progress) + Math.sin(progress * Math.PI) * HOP
  }
  return { curve, length, heightAt }
}
