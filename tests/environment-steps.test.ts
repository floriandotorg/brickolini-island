import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { recordFilter, reserveEnvironment } from '../src/lib/effect/environment.ts'

const calls: string[] = []

const fakeRenderer = (): THREE.WebGLRenderer => {
  const renderer: unknown = new Proxy<Record<string | symbol, unknown>>(
    { xr: { enabled: false }, autoClear: true, toneMapping: THREE.NoToneMapping, coordinateSystem: THREE.WebGLCoordinateSystem },
    {
      get: (target, key) =>
        key in target
          ? target[key]
          : (): null => {
              calls.push(String(key))
              return null
            },
      getPrototypeOf: () => THREE.WebGLRenderer.prototype,
    },
  )
  assert.ok(renderer instanceof THREE.WebGLRenderer)
  return renderer
}

const withoutWarnings = <T>(work: () => T): T => {
  const warn = console.warn
  const warnings: unknown[] = []
  console.warn = (...message: unknown[]) => warnings.push(message)
  try {
    return work()
  } finally {
    console.warn = warn
    assert.deepEqual(warnings, [])
  }
}

test('the installed three.js exposes the PMREM members the stepped filter replays', () => {
  const generator = new THREE.PMREMGenerator(fakeRenderer())
  for (const member of ['_renderCube', '_setSize', '_allocateTarget']) {
    assert.equal(typeof Reflect.get(generator, member), 'function', member)
  }
  assert.ok(Reflect.get(generator, '_boxMesh') instanceof THREE.Mesh)
  assert.ok(Reflect.get(generator, '_cubeCamera') instanceof THREE.CubeCamera)
  assert.ok(Reflect.has(generator, '_sourceTarget'))
})

test('filtering a cubemap is recorded as cube passes instead of being rendered', () => {
  const generator = new THREE.PMREMGenerator(fakeRenderer())
  calls.length = 0
  const recording = withoutWarnings(() => recordFilter(generator, () => generator.fromCubemap(new THREE.CubeTexture())))
  assert.ok(recording != null)
  assert.ok(recording.passes.length > 1)
  assert.ok(recording.passes.some(pass => pass.values.some(([name, value]) => name === 'roughness' && typeof value === 'number' && value > 0)))
  assert.ok(recording.passes.every(pass => pass.target instanceof THREE.WebGLCubeRenderTarget && 'envMap' in pass.material.uniforms))
  assert.ok(recording.filtered.texture.mipmaps.length > 1)
  assert.ok(!calls.includes('render'))
  assert.equal(Reflect.getOwnPropertyDescriptor(generator, '_renderCube'), undefined)
})

test('filtering a scene records its passes and leaves the source target to render into', () => {
  const generator = new THREE.PMREMGenerator(fakeRenderer())
  const recording = withoutWarnings(() => recordFilter(generator, () => generator.fromScene(new THREE.Scene(), 0.04, 0.1, 10, { size: 256 })))
  assert.ok(recording != null)
  const source: unknown = Reflect.get(generator, '_sourceTarget')
  assert.ok(source instanceof THREE.WebGLCubeRenderTarget)
  assert.equal(source.width, 256)
})

test('an environment is reserved without rendering', () => {
  const renderer = fakeRenderer()
  calls.length = 0
  const reserved = withoutWarnings(() => reserveEnvironment(renderer, 256))
  assert.ok(reserved instanceof THREE.WebGLCubeRenderTarget)
  assert.equal(reserved.width, 256)
  assert.deepEqual(calls, ['initRenderTarget'])
})
