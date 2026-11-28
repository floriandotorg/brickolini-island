import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { CSMShader } from 'three/addons/csm/CSMShader.js'
import { withoutRoomLamps } from '../src/lib/world/room-lamps.ts'

test('island surfaces drop the room lamp loop and its shadow and cookie samplers', () => {
  for (const lights of [THREE.ShaderChunk.lights_fragment_begin, CSMShader.lights_fragment_begin]) {
    const outdoor = withoutRoomLamps(lights)
    assert.notEqual(outdoor, lights)
    const disabled = outdoor.slice(outdoor.indexOf('#if 0'))
    const lamps = disabled.slice(0, disabled.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )'))
    assert.ok(lamps.includes('spotShadowMap'))
    assert.ok(lamps.includes('spotLightMap'))
    assert.ok(!outdoor.slice(0, outdoor.indexOf('#if 0')).includes('spotShadowMap'))
    assert.ok(!outdoor.slice(outdoor.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )')).includes('spotShadowMap'))
  }
})
