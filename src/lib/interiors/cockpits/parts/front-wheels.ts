import type * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { cylinder, merge, roundedBox, tube } from '../../kit/geometry.ts'
import { plastic, rubber } from '../../kit/materials.ts'

interface WheelLayout {
  track: number
  height: number
  depth: number
  radius: number
  width: number
  rollingRadius: number
  paint?: string
}

export const frontWheels = ({ track, height, depth, radius, width, rollingRadius, paint }: WheelLayout): THREE.Group[] => {
  const axial = (geometry: THREE.BufferGeometry, length: number) => geometry.translate(0, -length / 2, 0).rotateZ(Math.PI / 2)
  const tread = [axial(tube(radius * 0.94, radius * 0.49, width, radius * 0.13, 64), width)]
  for (let n = 0; n < 20; ++n) {
    for (const side of [-1, 1]) {
      tread.push(
        roundedBox(width * 0.48, radius * 0.12, radius * 0.17, radius * 0.024, 1)
          .rotateY(side * 0.26)
          .translate(side * width * 0.24, radius * 0.94, 0)
          .rotateX((n * Math.PI) / 10),
      )
    }
  }
  const tire = merge(tread)
  const rim = merge([axial(tube(radius * 0.52, radius * 0.39, width, radius * 0.025), width), axial(cylinder(radius * 0.41, width * 0.79), width * 0.79), axial(tube(radius * 0.21, radius * 0.1, width * 1.05), width * 1.05)])
  const black = rubber('#19191b', 0.68)
  const white = plastic('#f4f4ef', { roughness: 0.3, clearcoat: 0.4 })
  return [-1, 1].map(side => {
    const hub = mesh(rim, white, {}, 'wheel rim')
    hub.userData.paint = paint
    const wheel = group('rolling wheel', {}, [mesh(tire, black, {}, 'tire'), hub])
    wheel.userData.rollingRadius = rollingRadius
    const pivot = group('front wheel', { x: (side * track) / 2, y: height, z: -depth }, [wheel])
    pivot.userData.steer = 0.32
    return pivot
  })
}
