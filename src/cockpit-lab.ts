import * as THREE from 'three'
import { RaceCarDashboard11_Bitmap } from './actions/carrace'
import { AmbulanceDashboard_Bitmap, BikeDashboard_Bitmap, DuneCarDashboard1_Bitmap, HelicopterDashboard_Bitmap, JetskiDashboard11_Bitmap, MotoBikeDashboard_Bitmap, SkatePizza_Bitmap, TowTrackDashboard_Bitmap } from './actions/isle'
import type { ImageAction } from './lib/action-types'
import { getActionFileUrl } from './lib/assets/load'
import { COCKPIT_FOV, configureInteriorCamera, VehicleInterior } from './lib/interiors/vehicle-interior.ts'
import { isVehicleType, type VehicleType } from './lib/vehicle-types.ts'

const references: Record<VehicleType, ImageAction> = {
  bike: BikeDashboard_Bitmap,
  moto: MotoBikeDashboard_Bitmap,
  skate: SkatePizza_Bitmap,
  ambul: AmbulanceDashboard_Bitmap,
  towtk: TowTrackDashboard_Bitmap,
  helicopter: HelicopterDashboard_Bitmap,
  dunecar: DuneCarDashboard1_Bitmap,
  jetski: JetskiDashboard11_Bitmap,
  racecar: RaceCarDashboard11_Bitmap,
}

const params = new URLSearchParams(location.search)
const typeParam = params.get('vehicle') ?? 'bike'
const type: VehicleType = isVehicleType(typeParam) ? typeParam : 'bike'
const width = Number(params.get('w') ?? 1280)
const height = Number(params.get('h') ?? 960)
const reference = Number(params.get('ref') ?? 0)

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(1)
renderer.setSize(width, height)
renderer.localClippingEnabled = true
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.1
document.body.append(renderer.domElement)

const scene = new THREE.Scene()
scene.background = new THREE.Color('#8fb8de')
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: '#5d7f3c', roughness: 1 }))
ground.rotation.x = -Math.PI / 2
ground.position.y = -2
scene.add(ground)
const sun = new THREE.DirectionalLight('#fff4df', 2.6)
sun.position.set(-3, 5, 2)
sun.castShadow = true
sun.shadow.mapSize.setScalar(2048)
sun.shadow.camera.left = -2
sun.shadow.camera.right = 2
sun.shadow.camera.top = 2
sun.shadow.camera.bottom = -2
scene.add(sun, new THREE.HemisphereLight('#cddfff', '#716052', 0.6))
const camera = new THREE.PerspectiveCamera(COCKPIT_FOV, width / height, 0.01, 500)
scene.add(camera)
const pmrem = new THREE.PMREMGenerator(renderer)
scene.environment = pmrem.fromScene(scene, 0.04).texture
scene.environmentIntensity = 0.5

const interior = new VehicleInterior()
const variants = (params.get('variant') ?? (type === 'helicopter' ? 'act1' : type === 'skate' ? 'pizza' : '')).split(',')
const paints = new Map([...params.entries()].filter(([key]) => key.startsWith('c_')))
await interior.show(type, true, { variants, paint: key => paints.get(key) ?? (key === 'sleeve' ? '#eeeeea' : null) })
if (interior.model != null) {
  camera.add(interior.model)
}
configureInteriorCamera(camera, width, height, interior.frameWidth)
interior.setMeters(Number(params.get('speed') ?? 0.6), Number(params.get('fuel') ?? 0.8))
const steer = Number(params.get('steer') ?? 0)
for (let n = 0; n < 60; ++n) {
  interior.drive(steer, 0.05)
}

if (reference > 0) {
  const action = references[type]
  const image = document.createElement('img')
  image.src = getActionFileUrl(action)
  const viewWidth = Math.max(interior.frameWidth, (480 * width) / height)
  const scale = width / viewWidth
  const left = (width - 640 * scale) / 2 + action.location[0] * scale
  const top = height - (480 - action.location[1]) * scale
  image.style.cssText = `position:fixed;left:${left}px;top:${top}px;width:${action.dimensions.width * scale}px;opacity:${reference};pointer-events:none;image-rendering:pixelated`
  document.body.append(image)
}

const pointer = new THREE.Vector2()
renderer.domElement.addEventListener('pointerdown', event => {
  pointer.set((event.offsetX / width) * 2 - 1, -(event.offsetY / height) * 2 + 1)
  const action = interior.pick(camera, pointer.x, pointer.y)
  document.title = `picked ${action ?? 'none'}`
  if (action != null) {
    interior.press(action)
  }
})
renderer.domElement.addEventListener('pointerup', () => interior.release())

const loop = () => {
  interior.updateMeters()
  renderer.render(scene, camera)
  requestAnimationFrame(loop)
}
loop()
