import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { markSharedShaderHook } from '../effect/render-batches.ts'
import { captureProbe } from './probe-capture.ts'

const columns = new THREE.Vector2(18, 14)
const layerHeights = [1.2, 4, 8]
const columnCount = columns.x * columns.y
const count = columnCount * layerHeights.length
const coefficients = 9
const bounces = 2
const maximumCachedPhases = 48
const groundSamples = 3
const maximumPush = 6
const pushMargin = 1
const clearance = 1
const readyFadeStep = 0.02
const missDistance = 600
const positionRow = 2
const groundRow = 3
const directions = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, -1)]
const downward = 4
const facesPerFrame = [
  [0, 1],
  [2, 3],
  [4, 5],
]
type ProbeHit = { distance: number; backface: boolean }

const fullScreenVertex = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }'
const float = (value: number) => value.toFixed(4)

const layerFunction = `float islandProbeLayer(float height) {
${layerHeights
  .slice(1)
  .map((upper, n) => `  if (height < ${float(upper)}) {\n    return ${float(n)} + max(height - ${float(layerHeights[n])}, 0.0) / ${float(upper - layerHeights[n])};\n  }`)
  .join('\n')}
  return ${float(layerHeights.length - 1)};
}`

const sphericalHarmonics = `vec3 islandProbeIrradiance(int index, vec3 normal) {
  vec3 light = texelFetch(islandIrradiance, ivec2(index, 0), 0).rgb * 0.886227;
  light += texelFetch(islandIrradiance, ivec2(index, 1), 0).rgb * (1.023328 * normal.y);
  light += texelFetch(islandIrradiance, ivec2(index, 2), 0).rgb * (1.023328 * normal.z);
  light += texelFetch(islandIrradiance, ivec2(index, 3), 0).rgb * (1.023328 * normal.x);
  light += texelFetch(islandIrradiance, ivec2(index, 4), 0).rgb * (0.858086 * normal.x * normal.y);
  light += texelFetch(islandIrradiance, ivec2(index, 5), 0).rgb * (0.858086 * normal.y * normal.z);
  light += texelFetch(islandIrradiance, ivec2(index, 6), 0).rgb * (0.743125 * normal.z * normal.z - 0.247708);
  light += texelFetch(islandIrradiance, ivec2(index, 7), 0).rgb * (0.858086 * normal.x * normal.z);
  light += texelFetch(islandIrradiance, ivec2(index, 8), 0).rgb * (0.429043 * (normal.x * normal.x - normal.y * normal.y));
  return max(light, vec3(0.0));
}`

const declarations = `
uniform sampler2D islandIrradiance;
uniform sampler2D islandVisibility;
uniform vec2 islandProbeOrigin;
uniform vec2 islandProbeSpacing;
uniform float islandProbeReady;
${layerFunction}
${sphericalHarmonics}
vec3 islandGI(vec3 worldPosition, vec3 normal, vec3 fallback) {
  vec2 grid = clamp((worldPosition.xz - islandProbeOrigin) / islandProbeSpacing, vec2(0.0), vec2(${float(columns.x - 1.001)}, ${float(columns.y - 1.001)}));
  vec2 base = floor(grid);
  vec2 fraction = grid - base;
  vec3 result = vec3(0.0);
  float total = 0.0;
  for (int n = 0; n < 4; ++n) {
    vec2 corner = vec2(n & 1, n >> 1);
    ivec2 cell = ivec2(base + corner);
    int column = cell.x + cell.y * ${columns.x};
    float ground = texelFetch(islandVisibility, ivec2(column, ${groundRow}), 0).r;
    float layer = min(islandProbeLayer(worldPosition.y - ground), ${float(layerHeights.length - 1.001)});
    float layerBase = floor(layer);
    vec2 horizontal = mix(1.0 - fraction, fraction, corner);
    for (int level = 0; level < 2; ++level) {
      int index = column + (int(layerBase) + level) * ${columnCount};
      vec3 probe = texelFetch(islandVisibility, ivec2(index, ${positionRow}), 0).xyz;
      vec3 delta = worldPosition - probe;
      vec4 positiveDepth = texelFetch(islandVisibility, ivec2(index, 0), 0);
      vec3 negativeDepth = texelFetch(islandVisibility, ivec2(index, 1), 0).rgb;
      vec3 limit = mix(negativeDepth, positiveDepth.rgb, step(vec3(0.0), delta));
      float visibility = exp(-4.0 * max(max(abs(delta.x) - limit.x, abs(delta.y) - limit.y), max(abs(delta.z) - limit.z, 0.0)));
      float vertical = level == 0 ? 1.0 - (layer - layerBase) : layer - layerBase;
      float weight = horizontal.x * horizontal.y * vertical * max(visibility, 0.0001) * positiveDepth.a;
      result += islandProbeIrradiance(index, normal) * weight;
      total += weight;
    }
  }
  return total > 0.00001 ? result / total : fallback;
}`

const projectionShader = `
uniform samplerCube cube;
uniform float column;
out vec4 outColor;
float basis(int coefficient, vec3 direction) {
  if (coefficient == 0) return 0.282095;
  if (coefficient == 1) return 0.488603 * direction.y;
  if (coefficient == 2) return 0.488603 * direction.z;
  if (coefficient == 3) return 0.488603 * direction.x;
  if (coefficient == 4) return 1.092548 * direction.x * direction.y;
  if (coefficient == 5) return 1.092548 * direction.y * direction.z;
  if (coefficient == 6) return 0.315392 * (3.0 * direction.z * direction.z - 1.0);
  if (coefficient == 7) return 1.092548 * direction.x * direction.z;
  return 0.546274 * (direction.x * direction.x - direction.y * direction.y);
}
void main() {
  if (abs(gl_FragCoord.x - 0.5 - column) > 0.25) {
    discard;
  }
  int coefficient = int(gl_FragCoord.y);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int face = 0; face < 6; ++face) {
    for (int y = 0; y < 16; ++y) {
      for (int x = 0; x < 16; ++x) {
        vec2 plane = (vec2(x, y) + 0.5) / 8.0 - 1.0;
        vec3 direction = face == 0 ? vec3(1.0, plane.y, -plane.x) : face == 1 ? vec3(-1.0, plane.y, plane.x) : face == 2 ? vec3(plane.x, 1.0, -plane.y) : face == 3 ? vec3(plane.x, -1.0, plane.y) : face == 4 ? vec3(plane.x, plane.y, 1.0) : vec3(-plane.x, plane.y, -1.0);
        float weight = 1.0 / pow(dot(direction, direction), 1.5);
        direction = normalize(direction);
        sum += texture(cube, direction).rgb * basis(coefficient, direction) * weight;
        total += weight;
      }
    }
  }
  outColor = vec4(sum * (4.0 * 3.14159265 / total), 1.0);
}`

const blendShader = `
uniform sampler2D current;
uniform sampler2D target;
uniform float amount;
out vec4 outColor;
void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  outColor = mix(texelFetch(current, pixel, 0), texelFetch(target, pixel, 0), amount);
}`

const DEBUG_LAYER = 7

const debugVertex = `
uniform sampler2D islandVisibility;
flat out int vProbe;
out vec3 vNormal;
void main() {
  vProbe = gl_InstanceID;
  vNormal = normal;
  vec4 probe = texelFetch(islandVisibility, ivec2(gl_InstanceID, ${positionRow}), 0);
  gl_Position = probe.w < 0.0 ? vec4(0.0, 0.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(probe.xyz + position, 1.0);
}`

const debugFragment = `
uniform sampler2D islandIrradiance;
uniform sampler2D islandVisibility;
flat in int vProbe;
in vec3 vNormal;
out vec4 outColor;
${sphericalHarmonics}
void main() {
  if (texelFetch(islandVisibility, ivec2(vProbe, ${positionRow}), 0).w == 0.0) {
    outColor = vec4(0.9, 0.1, 0.0, 1.0);
    return;
  }
  if (texelFetch(islandVisibility, ivec2(vProbe, 0), 0).a == 0.0) {
    outColor = vec4(0.6, 0.0, 0.6, 1.0);
    return;
  }
  outColor = vec4(islandProbeIrradiance(vProbe, normalize(vNormal)) * (0.8 / 3.14159265), 1.0);
}`

const createAtlas = () => new THREE.WebGLRenderTarget(count, coefficients, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false })

const createPass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: fullScreenVertex, fragmentShader, uniforms, depthTest: false, depthWrite: false })

export class IrradianceGrid {
  private readonly _visibilityPixels = new Float32Array(count * 4 * 4)
  private readonly _visibility = new THREE.DataTexture(this._visibilityPixels, count, 4, THREE.RGBAFormat, THREE.FloatType)
  private readonly _measured = new Uint8Array(count)
  private readonly _pending = createAtlas()
  private _target = createAtlas()
  private _display = [createAtlas(), createAtlas()]
  private readonly _bounds = new THREE.Box3()
  private readonly _origin = new THREE.Vector2()
  private readonly _spacing = new THREE.Vector2()
  private readonly _ready = { value: 0 }
  private readonly _irradiance = { value: this._display[0].texture }
  private readonly _materials = new WeakSet<THREE.Material>()
  private readonly _cube = new THREE.WebGLCubeRenderTarget(32, { type: THREE.HalfFloatType })
  private readonly _camera = new THREE.CubeCamera(0.1, 600, this._cube)
  private readonly _ray = new THREE.Raycaster()
  private readonly _cache = new Map<number, THREE.WebGLRenderTarget>()
  private readonly _quad = new FullScreenQuad()
  private readonly _column = { value: 0 }
  private readonly _projection = createPass(projectionShader, { cube: { value: this._cube.texture }, column: this._column })
  private readonly _blendAmount = { value: 1 }
  private readonly _blend = createPass(blendShader, { current: { value: null }, target: { value: null }, amount: this._blendAmount })
  private _index = 0
  private _surfaces: THREE.Mesh[] = []
  private _face = 0
  private _bounce = 0
  private _sun = Number.NaN
  private _lit = false
  private _debug: THREE.InstancedMesh | null = null
  private _relocated = 0

  public constructor() {
    this._visibility.needsUpdate = true
  }

  public get status(): string {
    const ready = this._ready.value > 0 ? 'on' : 'waiting'
    return this._bounds.isEmpty()
      ? 'no pbr surfaces'
      : `${ready}, bounce ${Math.min(this._bounce + 1, bounces)}/${bounces}, probe ${this._index}/${count}, ${Math.round(this.progress * 100)}%, ${this._cache.size} cached sun phases, ${this._probeCount(1)} valid (${this._relocated} pushed out) ${this._probeCount(0)} blocked ${this._probeCount(-1)} off-island, ${columns.x}x${columns.y} columns at ${this._spacing.x.toFixed(0)}x${this._spacing.y.toFixed(0)}, layers +${layerHeights.join('/+')}`
  }

  public showDebug(scene: THREE.Scene, camera: THREE.Camera, visible: boolean): void {
    if (visible && this._debug == null && !this._bounds.isEmpty()) {
      const material = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: debugVertex, fragmentShader: debugFragment, uniforms: { islandIrradiance: this._irradiance, islandVisibility: { value: this._visibility } } })
      this._debug = new THREE.InstancedMesh(new THREE.SphereGeometry(0.45, 16, 12), material, count)
      this._debug.frustumCulled = false
      this._debug.name = 'irradiance-probes'
      this._debug.layers.set(DEBUG_LAYER)
    }
    if (this._debug == null) {
      return
    }
    if (visible && this._debug.parent !== scene) {
      scene.add(this._debug)
    } else if (!visible && this._debug.parent != null) {
      this._debug.removeFromParent()
    }
    if (visible) {
      camera.layers.enable(DEBUG_LAYER)
    } else {
      camera.layers.disable(DEBUG_LAYER)
    }
  }

  public get progress(): number {
    return Math.min(1, (this._bounce * count + this._index) / (bounces * count))
  }

  public suspend(): void {
    this._ready.value = 0
  }

  public prepare(scene: THREE.Scene): void {
    if (this._bounds.isEmpty()) {
      this._measureBounds(scene)
    }
    if (!this._bounds.isEmpty() && this._bounce < bounces && this._measured[this._index] === 0) {
      this._measureVisibility(scene, this._index)
    }
  }

  public update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sun: number): void {
    if (this._bounds.isEmpty()) {
      return
    }
    const target = renderer.getRenderTarget()
    if (sun !== this._sun && (Number.isNaN(this._sun) || this._bounce >= bounces)) {
      this._sun = sun
      this._index = 0
      this._face = 0
      const cached = this._cache.get(sun)
      if (cached != null) {
        this._cache.delete(sun)
        this._cache.set(sun, cached)
        this._target = cached
        this._bounce = bounces
      } else {
        this._bounce = 0
        if ([...this._cache.values()].includes(this._target)) {
          const previous = this._target
          this._target = createAtlas()
          this._copy(renderer, previous, this._target)
        }
      }
    }
    const xr = renderer.xr.enabled
    renderer.xr.enabled = false
    try {
      while (this._bounce < bounces && this._measured[this._index] === 1 && this._probeState(this._index) <= 0) {
        this._advance(renderer)
      }
      if (this._bounce < bounces && this._measured[this._index] === 1) {
        this._capture(renderer, scene)
      }
      if (this._lit) {
        this._blendDisplay(renderer)
        this._ready.value = Math.min(1, this._ready.value + readyFadeStep)
      }
    } finally {
      renderer.xr.enabled = xr
      renderer.setRenderTarget(target)
    }
  }

  public dispose(): void {
    this._debug?.removeFromParent()
    this._debug?.geometry.dispose()
    if (this._debug?.material instanceof THREE.Material) {
      this._debug.material.dispose()
    }
    this._visibility.dispose()
    this._pending.dispose()
    for (const atlas of this._display) {
      atlas.dispose()
    }
    for (const atlas of this._cache.values()) {
      atlas.dispose()
    }
    if (![...this._cache.values()].includes(this._target)) {
      this._target.dispose()
    }
    this._cache.clear()
    this._cube.dispose()
    this._projection.dispose()
    this._blend.dispose()
    this._quad.dispose()
  }

  public hook(material: THREE.MeshStandardMaterial): void {
    if (this._materials.has(material)) {
      return
    }
    this._materials.add(material)
    const previous = material.onBeforeCompile
    const key = material.customProgramCacheKey()
    material.onBeforeCompile = (shader, renderer) => {
      previous.call(material, shader, renderer)
      Object.assign(shader.uniforms, {
        islandIrradiance: this._irradiance,
        islandVisibility: { value: this._visibility },
        islandProbeOrigin: { value: this._origin },
        islandProbeSpacing: { value: this._spacing },
        islandProbeReady: this._ready,
      })
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${declarations}`).replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>\nif (islandProbeReady > 0.0) {
          vec3 probeWorld = cameraPosition + transpose(mat3(viewMatrix)) * -vViewPosition;
          vec3 probeNormal = transformNormalByInverseViewMatrix(geometryNormal, viewMatrix);
          iblIrradiance = mix(iblIrradiance, islandGI(probeWorld + probeNormal * 0.15, probeNormal, iblIrradiance), islandProbeReady);
        }`,
      )
    }
    material.customProgramCacheKey = () => `${key}:island-grid-v3`
    material.needsUpdate = true
    markSharedShaderHook(material)
  }

  private _collectSurfaces(scene: THREE.Scene): void {
    this._surfaces = []
    scene.traverse(object => {
      if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshStandardMaterial && object.layers.mask !== 0) {
        this._surfaces.push(object)
      }
    })
  }

  private _measureBounds(scene: THREE.Scene): void {
    this._collectSurfaces(scene)
    if (this._surfaces.length === 0) {
      return
    }
    scene.updateMatrixWorld(true)
    const grounds = this._surfaces.map(surface => ({ surface, box: new THREE.Box3().setFromObject(surface) })).filter(({ box }) => !box.isEmpty() && box.getSize(new THREE.Vector3()).length() < 1500)
    for (const { box } of grounds) {
      this._bounds.union(box)
    }
    if (this._bounds.isEmpty()) {
      return
    }
    this._bounds.expandByScalar(2)
    this._origin.set(this._bounds.min.x, this._bounds.min.z)
    this._spacing.set((this._bounds.max.x - this._bounds.min.x) / (columns.x - 1), (this._bounds.max.z - this._bounds.min.z) / (columns.y - 1))
    const footprint = new THREE.Box3()
    const down = directions[downward]
    for (let column = 0; column < columnCount; ++column) {
      const center = new THREE.Vector3(this._origin.x + (column % columns.x) * this._spacing.x, this._bounds.max.y + 1, this._origin.y + Math.floor(column / columns.x) * this._spacing.y)
      footprint.min.set(center.x - this._spacing.x / 2, Number.NEGATIVE_INFINITY, center.z - this._spacing.y / 2)
      footprint.max.set(center.x + this._spacing.x / 2, Number.POSITIVE_INFINITY, center.z + this._spacing.y / 2)
      const candidates = grounds.filter(({ box }) => box.intersectsBox(footprint)).map(({ surface }) => surface)
      const heights: number[] = []
      for (let n = 0; n < groundSamples * groundSamples; ++n) {
        const offset = new THREE.Vector3(((n % groundSamples) / (groundSamples - 1) - 0.5) * this._spacing.x * 0.7, 0, (Math.floor(n / groundSamples) / (groundSamples - 1) - 0.5) * this._spacing.y * 0.7)
        this._ray.set(center.clone().add(offset), down)
        this._ray.far = this._bounds.max.y - this._bounds.min.y + 2
        const hit = this._ray.intersectObjects(candidates, false)[0]
        if (hit != null) {
          heights.push(hit.point.y)
        }
      }
      heights.sort((a, b) => a - b)
      const onIsland = heights.length >= 2
      const ground = onIsland ? heights[Math.floor((heights.length - 1) / 4)] : this._bounds.min.y
      this._visibilityPixels[(groundRow * count + column) * 4] = ground
      for (let layer = 0; layer < layerHeights.length; ++layer) {
        const index = column + layer * columnCount
        this._setProbe(index, center.setY(ground + layerHeights[layer]), onIsland ? 1 : -1)
        this._measured[index] = onIsland ? 0 : 1
      }
    }
    this._visibility.needsUpdate = true
  }

  private _setProbe(index: number, position: THREE.Vector3, state: number): void {
    this._visibilityPixels.set([position.x, position.y, position.z, state], (positionRow * count + index) * 4)
    this._visibility.needsUpdate = true
  }

  private _probeState(index: number): number {
    return this._visibilityPixels[(positionRow * count + index) * 4 + 3]
  }

  private _probeCount(state: number): number {
    let total = 0
    for (let n = 0; n < count; ++n) {
      if (this._measured[n] === 1 && this._probeState(n) === state) {
        ++total
      }
    }
    return total
  }

  private _probePosition(index: number): THREE.Vector3 {
    return new THREE.Vector3().fromArray(this._visibilityPixels, (positionRow * count + index) * 4)
  }

  private _castProbeRays(position: THREE.Vector3, surfaces: THREE.Mesh[]): ProbeHit[] {
    return directions.map(direction => {
      this._ray.set(position, direction)
      this._ray.far = missDistance
      const hit = this._ray.intersectObjects(surfaces, false)[0]
      if (hit?.face == null) {
        return { distance: hit?.distance ?? missDistance, backface: false }
      }
      const facing = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).dot(direction) * Math.sign(hit.object.matrixWorld.determinant())
      return { distance: hit.distance, backface: facing > 0 }
    })
  }

  private _keepClear(position: THREE.Vector3, hits: ProbeHit[]): boolean {
    const shiftAway = (near: ProbeHit, far: ProbeHit) => (near.backface || near.distance >= clearance ? 0 : Math.max(0, Math.min(clearance - near.distance, (far.distance - near.distance) / 2)))
    let moved = false
    for (let axis = 0; axis < 3; ++axis) {
      const offset = shiftAway(hits[axis + 3], hits[axis]) - shiftAway(hits[axis], hits[axis + 3])
      if (offset !== 0) {
        position.setComponent(axis, position.getComponent(axis) + offset)
        moved = true
      }
    }
    return moved
  }

  private _measureVisibility(scene: THREE.Scene, index: number): void {
    if (index === 0 || this._surfaces.length === 0) {
      this._collectSurfaces(scene)
    }
    const surfaces = this._surfaces.filter(surface => surface.parent != null)
    const sides = new Map<THREE.Material, THREE.Side>()
    for (const surface of surfaces) {
      if (surface.material instanceof THREE.Material && !sides.has(surface.material)) {
        sides.set(surface.material, surface.material.side)
        surface.material.side = THREE.DoubleSide
      }
    }
    try {
      const position = this._probePosition(index)
      this._measured[index] = 1
      for (let attempt = 0; attempt < 3; ++attempt) {
        const hits = this._castProbeRays(position, surfaces)
        if (hits.filter(hit => hit.backface).length < 3) {
          const settled = this._keepClear(position, hits) ? this._castProbeRays(position, surfaces) : hits
          for (let n = 0; n < 6; ++n) {
            this._visibilityPixels[(Math.floor(n / 3) * count + index) * 4 + (n % 3)] = settled[n].distance
          }
          this._setProbe(index, position, 1)
          this._relocated += attempt > 0 ? 1 : 0
          return
        }
        const exits = hits.map((hit, n) => ({ ...hit, n })).filter(hit => hit.n !== downward && hit.backface && hit.distance < maximumPush)
        const exit = exits.sort((a, b) => a.distance - b.distance)[0]
        if (exit == null) {
          break
        }
        position.addScaledVector(directions[exit.n], exit.distance + pushMargin)
      }
      this._setProbe(index, this._probePosition(index), 0)
    } finally {
      for (const [material, side] of sides) {
        material.side = side
      }
    }
  }

  private _capture(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    const index = this._index
    if (this._face === 0) {
      this._camera.position.copy(this._probePosition(index))
    }
    captureProbe(renderer, scene, this._camera, facesPerFrame[this._face / 2])
    this._face += 2
    if (this._face < 6) {
      return
    }
    this._face = 0
    const atlas = this._lit ? this._pending : this._target
    atlas.viewport.set(0, 0, count, coefficients)
    atlas.scissor.set(index, 0, 1, coefficients)
    atlas.scissorTest = true
    this._column.value = index
    renderer.setRenderTarget(atlas)
    this._quad.material = this._projection
    this._quad.render(renderer)
    atlas.scissorTest = false
    if (this._visibilityPixels[index * 4 + 3] === 0) {
      this._visibilityPixels[index * 4 + 3] = 1
      this._visibility.needsUpdate = true
    }
    this._advance(renderer)
  }

  private _advance(renderer: THREE.WebGLRenderer): void {
    ++this._index
    if (this._index < count) {
      return
    }
    this._index = 0
    ++this._bounce
    if (this._lit) {
      this._copy(renderer, this._pending, this._target)
    }
    this._lit = true
    if (this._bounce === bounces) {
      const snapshot = createAtlas()
      this._copy(renderer, this._target, snapshot)
      this._cache.set(this._sun, snapshot)
      this._target = snapshot
      while (this._cache.size > maximumCachedPhases) {
        const [phase, oldest] = this._cache.entries().next().value ?? []
        if (phase == null || oldest == null) {
          break
        }
        this._cache.delete(phase)
        oldest.dispose()
      }
    }
  }

  private _copy(renderer: THREE.WebGLRenderer, source: THREE.WebGLRenderTarget, destination: THREE.WebGLRenderTarget): void {
    this._blend.uniforms.current.value = source.texture
    this._blend.uniforms.target.value = source.texture
    this._blendAmount.value = 1
    renderer.setRenderTarget(destination)
    this._quad.material = this._blend
    this._quad.render(renderer)
  }

  private _blendDisplay(renderer: THREE.WebGLRenderer): void {
    const [current, next] = this._display
    this._blend.uniforms.current.value = current.texture
    this._blend.uniforms.target.value = this._target.texture
    this._blendAmount.value = this._ready.value < 1 ? 1 : 0.04
    renderer.setRenderTarget(next)
    this._quad.material = this._blend
    this._quad.render(renderer)
    this._display = [next, current]
    this._irradiance.value = next.texture
  }
}
