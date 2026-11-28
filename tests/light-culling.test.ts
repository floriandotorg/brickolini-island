import assert from 'node:assert/strict'
import test from 'node:test'
import { ShaderChunk } from 'three'
import { CSMShader } from 'three/addons/csm/CSMShader.js'
import { installLightCulling } from '../src/lib/effect/light-culling.ts'

const SHADE = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );'

const unguarded = (source: string): number => source.split(SHADE).length - 1 - (source.split(`if ( LIGHT_REACHES( directLight ) ) { ${SHADE} }`).length - 1)

test('lights that do not reach a fragment are skipped', () => {
  assert.ok(ShaderChunk.lights_fragment_begin.includes('LIGHT_REACHES'))
  assert.equal(unguarded(ShaderChunk.lights_fragment_begin), 0)
  assert.equal(ShaderChunk.lights_fragment_begin.includes('( directLight.visible && receiveShadow )'), false)
})

test('the culling survives the cascaded shadow shader replacing the light loop', () => {
  ShaderChunk.lights_fragment_begin = CSMShader.lights_fragment_begin
  assert.ok(unguarded(ShaderChunk.lights_fragment_begin) > 0)
  installLightCulling()
  assert.ok(ShaderChunk.lights_fragment_begin.includes('CSM_CASCADES'))
  assert.equal(unguarded(ShaderChunk.lights_fragment_begin), 0)
  assert.equal(ShaderChunk.lights_fragment_begin.includes('( directLight.visible && receiveShadow )'), false)
  const installed = ShaderChunk.lights_fragment_begin
  installLightCulling()
  assert.equal(ShaderChunk.lights_fragment_begin, installed)
})
