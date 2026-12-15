import { isTwoWheeler, type VehicleType } from '../vehicle-types.ts'

export const hasRoadSteering = (type: VehicleType | null): boolean => isTwoWheeler(type) || type === 'ambul' || type === 'dunecar' || type === 'racecar' || type === 'towtk'

export const rollingVelocity = (velocity: number, distance: number, delta: number): number => {
  if (delta <= 0 || distance === 0) {
    return 0
  }
  return Math.sign(velocity) * Math.min(Math.abs(velocity), distance / delta)
}

export const vehicleSteering = (type: VehicleType, input: number, velocity: number) => {
  const bike = isTwoWheeler(type)
  const speed = Math.abs(velocity)
  const lock = Math.max(-1, Math.min(1, input))
  const radius = type === 'bike' ? 1.6 : bike ? 2.4 : 4
  const maxYawRate = 80
  const turnSpeed = (radius * maxYawRate * Math.PI) / 180
  const scale = Math.hypot(turnSpeed, speed)
  const reduction = turnSpeed / scale
  const yawRate = (lock * maxYawRate * velocity) / scale
  const steer = bike ? lock * reduction : lock
  const lean = bike ? lock * Math.min(1, speed / (type === 'bike' ? 20 : 40)) : 0
  return { steer, lean, yawRate }
}
