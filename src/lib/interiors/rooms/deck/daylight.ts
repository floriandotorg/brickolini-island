import * as THREE from 'three'
import { spot } from '../../kit/room.ts'
import { DECK_ORIGIN, DECK_ROOF } from './layout.ts'
import { drawSkyScreen, SKY_SCREEN } from './sky-screen.ts'

export const LAMPS: readonly (readonly [number, number])[] = [
  [-2.1, -1.2],
  [2.1, -1.2],
  [0, 1.3],
]
export const LAMP_GLASS = 'lamp'
export const CEILING = 'ceiling'

const SKY_LIGHT = 'deck sky light'
const LAMP_LIGHTS = 'deck lamp lights'
const DAY_FILL = 0.62
const NIGHT_FILL = 0.45
const FULL_DAYLIGHT = 0.6
const LAMP_POWER = 34
const GROUND_BOUNCE = new THREE.Color('#6d7890')

export interface DeckSky {
  night: number
  ambient: THREE.Color
  hue: number
  lightness: number
}

export const deckLighting = (): THREE.Group => {
  const result = new THREE.Group()
  result.name = 'deck lighting'
  const sky = new THREE.HemisphereLight('#eaf3ff', GROUND_BOUNCE, DAY_FILL)
  sky.name = SKY_LIGHT
  result.add(sky)
  const lamps = new THREE.Group()
  lamps.name = LAMP_LIGHTS
  for (const [x, z] of LAMPS) {
    const from = { x: DECK_ORIGIN.x + x, y: DECK_ORIGIN.y + DECK_ROOF - 0.12, z: DECK_ORIGIN.z + z }
    lamps.add(spot('#ffe2b4', 0, from, { x: from.x, y: DECK_ORIGIN.y, z: from.z }, { angle: 60, penumbra: 0.9, shadow: true, mapSize: 1024, bias: -0.0012, radius: 4, far: 9 }))
  }
  lamps.traverse(object => {
    if (object instanceof THREE.SpotLight) {
      object.shadow.normalBias = 0.035
    }
  })
  result.add(lamps)
  return result
}

export const deckDaylight = (room: THREE.Object3D): ((sky: DeckSky) => void) => {
  const skyLight = room.getObjectByName(SKY_LIGHT)
  const screen = room.getObjectByName(SKY_SCREEN)
  const lampLights: THREE.SpotLight[] = []
  const glowing: { material: THREE.MeshStandardMaterial; day: number; night: number }[] = []
  room.traverse(object => {
    if (object instanceof THREE.SpotLight && object.parent?.parent?.name === LAMP_LIGHTS) {
      lampLights.push(object)
    }
    if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshStandardMaterial && (object.name === LAMP_GLASS || object.name === CEILING)) {
      glowing.push({ material: object.material, day: object.material.emissiveIntensity, night: object.name === CEILING ? 0.14 : 3.4 })
    }
  })
  const tone = new THREE.Color()
  let shown = ''
  return sky => {
    const lamps = THREE.MathUtils.smoothstep(sky.night, 0.2, 0.75)
    if (skyLight instanceof THREE.HemisphereLight) {
      const brightness = Math.max(sky.ambient.r, sky.ambient.g, sky.ambient.b, 0.0001)
      const daylight = Math.min(1, brightness / FULL_DAYLIGHT)
      tone.copy(sky.ambient).multiplyScalar(1 / brightness)
      skyLight.color.setRGB(1, 1, 1).lerp(tone, 0.45)
      skyLight.groundColor.copy(GROUND_BOUNCE).lerp(tone, 0.2)
      skyLight.intensity = THREE.MathUtils.lerp(NIGHT_FILL, DAY_FILL, daylight) * Math.min(1, daylight + 0.12)
    }
    for (const light of lampLights) {
      light.visible = lamps > 0.001
      light.intensity = LAMP_POWER * lamps
    }
    for (const { material, day, night } of glowing) {
      material.emissiveIntensity = THREE.MathUtils.lerp(day, night, lamps)
    }
    const state = `${sky.hue}:${sky.lightness}`
    if (state !== shown && screen instanceof THREE.Mesh && screen.material instanceof THREE.MeshStandardMaterial && screen.material.map != null) {
      shown = state
      drawSkyScreen(screen.material.map, sky.hue, sky.lightness)
    }
  }
}
