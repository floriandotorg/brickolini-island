import * as THREE from 'three'

const KINDS = ['window', 'pane', 'beam', 'lamp'] as const
type Kind = (typeof KINDS)[number]

const GLOWING: Record<string, Kind> = {
  'windo blue': 'window',
  'lego yel clr flt': 'pane',
  'lego ylw clr flt': 'pane',
  'lego yellow clr': 'pane',
  'lego white clr': 'beam',
  'lego wht clr fla': 'beam',
  'lego yelo fl cl': 'lamp',
}

const TINTS: Record<Kind, readonly (readonly [THREE.ColorRepresentation, number])[]> = {
  window: [
    ['#a87a3c', 0.7],
    ['#96774c', 0.58],
    ['#b08240', 0.64],
    ['#7c806e', 0.5],
  ],
  pane: [['#ffb23e', 1.2]],
  beam: [['#eef4ff', 1.1]],
  lamp: [['#ffdfa2', 6.4]],
}

const LAMP_LIGHT = '#ffd49a'
const LAMP_POWER = 34
const LAMP_REACH = 22
const LAMP_DROP = 0.35
const POOL_RADIUS = 7.5
const POOL_STRENGTH = 1
const SPILL_LIGHT = '#ffb866'
const SPILL_STRENGTH = 0.12
const SPILL_MARGIN = 2.5
const POOLED_LIGHTS = 3
const LIGHT_FADE_START = 45
const LIGHT_FADE_END = 65
const RESCAN_SECONDS = 1
const DUSK = 0.25
const DARK = 0.8

interface Glow {
  source: THREE.Mesh
  overlay: THREE.Mesh
  lamp: { head: THREE.Vector3; pool: THREE.Mesh } | null
  shown: boolean
}

const instances = new Set<CityLights>()

export const suspendCityLights = (): (() => void) => {
  const resume = [...instances].map(lights => lights.suspend())
  return () => {
    for (const restore of resume) {
      restore()
    }
  }
}

export const cityGlow = (night: number): number => THREE.MathUtils.smoothstep(night, DUSK, DARK)

const poolTexture = (): THREE.Texture => {
  const size = 64
  const data = new Uint8Array(size * size * 4)
  for (let n = 0; n < size * size; ++n) {
    const distance = Math.hypot((n % size) + 0.5 - size / 2, Math.floor(n / size) + 0.5 - size / 2) / (size / 2)
    const value = Math.round(255 * Math.max(0, 1 - distance) ** 2.2)
    data.set([value, value, value, 255], n * 4)
  }
  const texture = new THREE.DataTexture(data, size, size)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

const overlayMaterial = (map: THREE.Texture | null = null): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({
    map,
    color: '#000000',
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    transparent: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    visible: false,
  })

const hash = (text: string): number => {
  let value = 0
  for (let n = 0; n < text.length; ++n) {
    value = (value * 31 + text.charCodeAt(n)) >>> 0
  }
  return value
}

export class CityLights {
  private readonly _glows = new Map<THREE.Mesh, Glow>()
  private readonly _materials: { material: THREE.MeshBasicMaterial; color: THREE.Color; strength: number; curtain: boolean }[] = []
  private readonly _byKind = new Map<Kind, THREE.MeshBasicMaterial[]>()
  private readonly _poolTexture = poolTexture()
  private readonly _poolMaterial = overlayMaterial(this._poolTexture)
  private readonly _poolGeometry = new THREE.CircleGeometry(POOL_RADIUS, 32).rotateX(-Math.PI / 2)
  private readonly _spillMaterial = overlayMaterial(this._poolTexture)
  private readonly _spills = new Map<THREE.Object3D, THREE.Mesh>()
  private readonly _lights: THREE.PointLight[] = []
  private readonly _box = new THREE.Box3()
  private _sinceScan = RESCAN_SECONDS
  private _glow = 0

  private readonly _scene: THREE.Scene
  private readonly _roots: () => THREE.Object3D[]

  public constructor(scene: THREE.Scene, roots: () => THREE.Object3D[]) {
    this._scene = scene
    this._roots = roots
    for (const kind of KINDS) {
      this._byKind.set(
        kind,
        TINTS[kind].map(([color, strength]) => {
          const material = overlayMaterial()
          const curtain = kind === 'window'
          if (curtain) {
            material.blending = THREE.NormalBlending
            material.color.set(color)
          }
          this._materials.push({ material, color: new THREE.Color(color), strength, curtain })
          return material
        }),
      )
    }
    this._materials.push({ material: this._poolMaterial, color: new THREE.Color(LAMP_LIGHT), strength: POOL_STRENGTH, curtain: false })
    this._materials.push({ material: this._spillMaterial, color: new THREE.Color(SPILL_LIGHT), strength: SPILL_STRENGTH, curtain: false })
    for (let n = 0; n < POOLED_LIGHTS; ++n) {
      const light = new THREE.PointLight(LAMP_LIGHT, 0, LAMP_REACH, 2)
      light.name = 'street lamp light'
      this._lights.push(light)
      this._scene.add(light)
    }
    instances.add(this)
  }

  public update(delta: number, night: number, camera: THREE.Camera): void {
    this._glow = cityGlow(night)
    const lit = this._glow > 0.001
    for (const { material, color, strength, curtain } of this._materials) {
      material.visible = lit
      if (curtain) {
        material.opacity = strength * this._glow
      } else {
        material.color.copy(color).multiplyScalar(strength * this._glow)
      }
    }
    if (!lit) {
      for (const light of this._lights) {
        light.intensity = 0
      }
      return
    }
    this._sinceScan += delta
    if (this._sinceScan >= RESCAN_SECONDS) {
      this._sinceScan = 0
      this.scan()
    }
    const lamps = [...this._glows.values()].flatMap(glow => (glow.lamp != null && glow.shown ? [{ head: glow.lamp.head, distance: glow.lamp.head.distanceTo(camera.position) }] : [])).sort((a, b) => a.distance - b.distance)
    for (const [n, light] of this._lights.entries()) {
      const lamp = lamps.at(n)
      if (lamp == null) {
        light.intensity = 0
        continue
      }
      light.position.copy(lamp.head).setY(lamp.head.y - LAMP_DROP)
      light.intensity = LAMP_POWER * this._glow * (1 - THREE.MathUtils.smoothstep(lamp.distance, LIGHT_FADE_START, LIGHT_FADE_END))
    }
  }

  public suspend(): () => void {
    const visible = this._materials.map(({ material }) => material.visible)
    const intensities = this._lights.map(light => light.intensity)
    for (const { material } of this._materials) {
      material.visible = false
    }
    for (const light of this._lights) {
      light.intensity = 0
    }
    return () => {
      for (const [n, { material }] of this._materials.entries()) {
        material.visible = visible[n]
      }
      for (const [n, light] of this._lights.entries()) {
        light.intensity = intensities[n]
      }
    }
  }

  private pool(material: THREE.Material): THREE.Mesh {
    const pool = new THREE.Mesh(this._poolGeometry, material)
    pool.name = 'city light pool'
    pool.userData.cityLight = true
    pool.renderOrder = 3
    pool.raycast = () => {}
    this._scene.add(pool)
    return pool
  }

  private scan(): void {
    const roots = this._roots()
    const lit = new Set<THREE.Object3D>()
    for (const [source, glow] of this._glows) {
      let top: THREE.Object3D = source
      let building: THREE.Object3D = source
      let shown = source.visible
      while (top.parent != null && !roots.includes(top)) {
        building = top
        top = top.parent
        shown &&= top.visible
      }
      if (!roots.includes(top) || !(source.material instanceof THREE.Material) || GLOWING[source.material.name] == null) {
        glow.overlay.removeFromParent()
        glow.lamp?.pool.removeFromParent()
        this._glows.delete(source)
        continue
      }
      glow.shown = shown
      if (glow.lamp != null) {
        glow.lamp.pool.visible = shown
        this.placeLamp(source, glow.lamp)
      } else if (shown && GLOWING[source.material.name] === 'window') {
        lit.add(building)
      }
    }
    for (const [building, spill] of this._spills) {
      if (!lit.has(building)) {
        spill.removeFromParent()
        this._spills.delete(building)
      }
    }
    for (const building of lit) {
      const spill = this._spills.get(building) ?? this.pool(this._spillMaterial)
      this._spills.set(building, spill)
      this._box.setFromObject(building)
      const reach = Math.max(this._box.max.x - this._box.min.x, this._box.max.z - this._box.min.z) / 2 + SPILL_MARGIN
      spill.position.set((this._box.min.x + this._box.max.x) / 2, this._box.min.y + 0.08, (this._box.min.z + this._box.max.z) / 2)
      spill.scale.setScalar(reach / POOL_RADIUS)
    }
    for (const root of roots) {
      root.traverse(object => {
        if (!(object instanceof THREE.Mesh) || this._glows.has(object) || object.userData.cityLight === true || !(object.material instanceof THREE.Material)) {
          return
        }
        const kind = GLOWING[object.material.name]
        const materials = kind == null ? null : this._byKind.get(kind)
        if (kind == null || materials == null) {
          return
        }
        const overlay = new THREE.Mesh(object.geometry, materials[hash(object.parent?.name ?? object.name) % materials.length])
        overlay.name = 'city light'
        overlay.userData.cityLight = true
        overlay.castShadow = false
        overlay.receiveShadow = false
        overlay.renderOrder = 3
        overlay.raycast = () => {}
        object.add(overlay)
        const glow: Glow = { source: object, overlay, lamp: null, shown: true }
        if (kind === 'lamp') {
          glow.lamp = { head: new THREE.Vector3(), pool: this.pool(this._poolMaterial) }
          this.placeLamp(object, glow.lamp)
        }
        this._glows.set(object, glow)
      })
    }
  }

  private placeLamp(source: THREE.Mesh, lamp: { head: THREE.Vector3; pool: THREE.Mesh }): void {
    source.updateWorldMatrix(true, false)
    this._box.setFromObject(source).getCenter(lamp.head)
    const ground = source.parent == null ? lamp.head.y : this._box.setFromObject(source.parent).min.y
    lamp.pool.position.set(lamp.head.x, ground + 0.06, lamp.head.z)
  }

  public dispose(): void {
    instances.delete(this)
    for (const glow of this._glows.values()) {
      glow.overlay.removeFromParent()
      glow.lamp?.pool.removeFromParent()
    }
    this._glows.clear()
    for (const spill of this._spills.values()) {
      spill.removeFromParent()
    }
    this._spills.clear()
    for (const light of this._lights) {
      light.removeFromParent()
      light.dispose()
    }
    for (const { material } of this._materials) {
      material.dispose()
    }
    this._poolTexture.dispose()
    this._poolGeometry.dispose()
  }
}
