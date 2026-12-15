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

const LAMP = { color: new THREE.Color('#ffd49a'), power: 34, reach: 18 }
const WINDOW = { color: new THREE.Color('#ffbb78'), power: 2.4, reach: 7 }
const LIGHT_COUNT = 12
const LIGHT_FADE_START = 45
const LIGHT_FADE_END = 65
const RESCAN_SECONDS = 1
const DUSK = 0.25
const DARK = 0.8

interface Emitter {
  offset: THREE.Vector3
  position: THREE.Vector3
  light: typeof LAMP
  distance: number
}

interface Glow {
  overlay: THREE.Mesh
  kind: Kind
  emitters: Emitter[]
}

const emitter = (offset: THREE.Vector3, light: typeof LAMP): Emitter => ({ offset, position: new THREE.Vector3(), light, distance: 0 })

const emittersFor = (geometry: THREE.BufferGeometry, kind: Kind): Emitter[] => {
  if (kind === 'lamp') {
    geometry.computeBoundingBox()
    const head = geometry.boundingBox?.getCenter(new THREE.Vector3())
    if (head == null) {
      return []
    }
    head.y -= 0.35
    return [emitter(head, LAMP)]
  }
  if (kind !== 'window') {
    return []
  }

  const positions = geometry.getAttribute('position')
  const normals = geometry.getAttribute('normal')
  const point = new THREE.Vector3()
  const windows: Emitter[] = []
  for (const axis of ['x', 'z'] as const) {
    for (const sign of [-1, 1]) {
      const bounds = new THREE.Box3()
      for (let n = 0; n < positions.count; ++n) {
        if (sign * point.fromBufferAttribute(normals, n)[axis] > Math.SQRT1_2) {
          bounds.expandByPoint(point.fromBufferAttribute(positions, n))
        }
      }
      if (!bounds.isEmpty()) {
        const center = bounds.getCenter(new THREE.Vector3())
        center[axis] = (sign > 0 ? bounds.max : bounds.min)[axis] + sign * 0.85
        windows.push(emitter(center, WINDOW))
      }
    }
  }
  return windows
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

const overlayMaterial = (): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({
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
  private readonly _lights: THREE.PointLight[] = []
  private readonly _nearby: Emitter[] = []
  private readonly _eye = new THREE.Vector3()
  private _sinceScan = RESCAN_SECONDS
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
    for (let n = 0; n < LIGHT_COUNT; ++n) {
      const light = new THREE.PointLight(LAMP.color, 0, LAMP.reach, 2)
      light.name = 'city light'
      this._lights.push(light)
      scene.add(light)
    }
    instances.add(this)
  }

  public update(delta: number, night: number, camera: THREE.Camera): void {
    const brightness = cityGlow(night)
    const lit = brightness > 0.001
    for (const { material, color, strength, curtain } of this._materials) {
      material.visible = lit
      if (curtain) {
        material.opacity = strength * brightness
      } else {
        material.color.copy(color).multiplyScalar(strength * brightness)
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
    camera.getWorldPosition(this._eye)
    this._nearby.length = 0
    for (const [source, glow] of this._glows) {
      if (glow.emitters.length === 0 || !this.shown(source)) {
        continue
      }
      source.updateWorldMatrix(true, false)
      for (const emitter of glow.emitters) {
        emitter.position.copy(emitter.offset).applyMatrix4(source.matrixWorld)
        emitter.distance = emitter.position.distanceTo(this._eye) * (LAMP.reach / emitter.light.reach)
        if (emitter.distance < LIGHT_FADE_END) {
          this._nearby.push(emitter)
        }
      }
    }
    this._nearby.sort((a, b) => a.distance - b.distance)
    const end = this._nearby.at(LIGHT_COUNT)?.distance ?? LIGHT_FADE_END
    const start = Math.min(LIGHT_FADE_START, end * 0.8)
    for (const [n, light] of this._lights.entries()) {
      const emitter = this._nearby.at(n)
      if (emitter == null) {
        light.intensity = 0
        continue
      }
      light.position.copy(emitter.position)
      light.color.copy(emitter.light.color)
      light.distance = emitter.light.reach
      light.intensity = emitter.light.power * brightness * (1 - THREE.MathUtils.smoothstep(emitter.distance, start, end))
    }
  }

  private shown(source: THREE.Mesh): boolean {
    let object: THREE.Object3D | null = source
    while (object !== this._scene) {
      if (object == null || !object.visible) {
        return false
      }
      object = object.parent
    }
    return true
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

  private scan(): void {
    const roots = this._roots()
    for (const [source, glow] of this._glows) {
      let top: THREE.Object3D = source
      while (top.parent != null && !roots.includes(top)) {
        top = top.parent
      }
      if (!roots.includes(top) || !(source.material instanceof THREE.Material) || GLOWING[source.material.name] !== glow.kind || source.geometry !== glow.overlay.geometry) {
        glow.overlay.removeFromParent()
        this._glows.delete(source)
      }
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
        this._glows.set(object, { overlay, kind, emitters: emittersFor(object.geometry, kind) })
      })
    }
  }

  public dispose(): void {
    instances.delete(this)
    for (const glow of this._glows.values()) {
      glow.overlay.removeFromParent()
    }
    this._glows.clear()
    this._nearby.length = 0
    for (const light of this._lights) {
      light.removeFromParent()
      light.dispose()
    }
    for (const { material } of this._materials) {
      material.dispose()
    }
  }
}
