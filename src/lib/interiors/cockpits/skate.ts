import * as THREE from 'three'
import { group, mesh } from '../kit/bricks.ts'
import { canvasTexture, circle } from '../kit/decals.ts'
import { cylinder } from '../kit/geometry.ts'
import { plastic, printed } from '../kit/materials.ts'
import { inParts } from '../kit/steps.ts'
import { minifigArm } from './parts/minifig-arm.ts'
import { pixelSpan, placeOnPlane, screenPoint } from './parts/screen-space.ts'

const CRUST = '#f5b800'
const SLICES = 10
const PIZZA_TURN = THREE.MathUtils.degToRad(46)

const seeded = (seed: number): (() => number) => {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

const pizzaTexture = (): THREE.Texture =>
  canvasTexture(1024, 1024, (context, size) => {
    const r = size / 2
    const random = seeded(7)
    circle(context, r, r, r, CRUST)
    circle(context, r, r, r * 0.95, '#f0a000')
    const sauce = context.createRadialGradient(r * 0.8, r * 0.7, r * 0.1, r, r, r * 0.84)
    sauce.addColorStop(0, '#f2241c')
    sauce.addColorStop(1, '#d40f0f')
    circle(context, r, r, r * 0.91, undefined)
    context.fillStyle = sauce
    context.fill()
    context.save()
    context.beginPath()
    context.arc(r, r, r * 0.91, 0, Math.PI * 2)
    context.clip()
    for (let n = 0; n < 260; ++n) {
      const angle = random() * Math.PI * 2
      const distance = Math.sqrt(random()) * r * 0.9
      context.save()
      context.translate(r + Math.cos(angle) * distance, r + Math.sin(angle) * distance)
      context.rotate(random() * Math.PI)
      context.fillStyle = random() > 0.3 ? '#f7a21b' : '#ffd23a'
      context.beginPath()
      context.roundRect(-size * 0.012, -size * 0.005, size * 0.024 + random() * size * 0.012, size * 0.01, size * 0.004)
      context.fill()
      context.restore()
    }
    for (let n = 0; n < 34; ++n) {
      const angle = random() * Math.PI * 2
      const distance = (0.15 + Math.sqrt(random()) * 0.62) * r
      const x = r + Math.cos(angle) * distance
      const y = r + Math.sin(angle) * distance
      const radius = size * (0.016 + random() * 0.008)
      circle(context, x, y, radius, '#0d4f1c')
      circle(context, x - radius * 0.25, y - radius * 0.25, radius * 0.6, '#1f8a32')
    }
    context.restore()
    context.strokeStyle = '#f7b31a'
    context.lineWidth = size * 0.014
    context.lineCap = 'round'
    for (let n = 0; n < SLICES; ++n) {
      const angle = (n / SLICES) * Math.PI * 2 + 0.2
      context.beginPath()
      context.moveTo(r, r)
      context.lineTo(r + Math.cos(angle) * r * 0.92, r + Math.sin(angle) * r * 0.92)
      context.stroke()
    }
  })

const pizza = (): THREE.Group => {
  const depth = 0.78
  const center = screenPoint(102, 391, depth)
  const radius = pixelSpan(84, depth)
  const thickness = radius * 0.22
  const side = mesh(cylinder(radius, thickness, thickness * 0.35, 96), plastic(CRUST, { roughness: 0.55, clearcoat: 0.1 }), { y: -thickness }, 'pizza crust')
  const top = mesh(new THREE.CircleGeometry(radius * 0.985, 96).rotateX(-Math.PI / 2), printed(pizzaTexture(), { roughness: 0.6, clearcoat: 0.05, emissive: 0.25 }), { y: 0.0005 }, 'pizza top')
  top.castShadow = false
  const towardCamera = center.clone().negate().normalize()
  const right = new THREE.Vector3(0, 1, 0).cross(towardCamera).normalize()
  const normal = towardCamera.multiplyScalar(Math.cos(PIZZA_TURN)).addScaledVector(right, Math.sin(PIZZA_TURN))
  const result = placeOnPlane(group('pizza', {}, [side, top]), center, normal, 0.3)
  result.userData.variant = 'pizza'
  return result
}

const arm = (): THREE.Group => {
  const grip = screenPoint(52, 438, 0.64)
  const armEnd = screenPoint(-22, 490, 0.56)
  return minifigArm({
    grip,
    axis: new THREE.Vector3(0.8, -0.32, -0.5),
    radius: 0.05,
    innerRadius: 0.034,
    length: 0.1,
    opening: new THREE.Vector3(0.2, 0.7, -0.6),
    armEnd,
    armRadius: 0.056,
    shoulder: [armEnd.clone().add(new THREE.Vector3(-0.06, -0.08, 0.06)), new THREE.Vector3(-0.32, -0.42, -0.2), new THREE.Vector3(-0.26, -0.48, -0.04)],
  })
}

export const buildSkate = async (): Promise<THREE.Group> => group('skate cockpit', {}, await inParts<THREE.Object3D>([arm, pizza]))
