import assert from 'node:assert/strict'
import test from 'node:test'
import { changeSkyLightness, cycleSkyHue, DEFAULT_SKY_HUE, DEFAULT_SKY_LIGHTNESS, fadeSkyMood, skyMood } from '../src/lib/sky-color.ts'

test('observation controls clamp night and snap bright daylight', () => {
  assert.equal(changeSkyLightness(0.89, true), 1)
  assert.equal(changeSkyLightness(0.15, false), 0.1)
  assert.equal(changeSkyLightness(1, true), 1)
  assert.equal(changeSkyLightness(0.1, false), 0.1)
  assert.equal(cycleSkyHue(1), 0.05)
})

test('the default sky is plain daylight without a tint', () => {
  assert.deepEqual(skyMood(DEFAULT_SKY_HUE, DEFAULT_SKY_LIGHTNESS), { night: 0, glare: 0, hue: 0 })
})

test('the moon button reaches full night in four presses and the sun button brings the day back', () => {
  let lightness = DEFAULT_SKY_LIGHTNESS
  const nights: number[] = []
  for (let n = 0; n < 4; ++n) {
    lightness = changeSkyLightness(lightness, false)
    nights.push(skyMood(DEFAULT_SKY_HUE, lightness).night)
  }
  assert.ok(nights.every((night, n) => n === 0 || night > nights[n - 1]))
  assert.equal(nights[3], 1)
  assert.equal(skyMood(DEFAULT_SKY_HUE, changeSkyLightness(lightness, false)).night, 1)
  for (let n = 0; n < 10; ++n) {
    lightness = changeSkyLightness(lightness, true)
  }
  assert.deepEqual(skyMood(DEFAULT_SKY_HUE, lightness), { night: 0, glare: 1, hue: 0 })
})

test('the sky colour button turns the tint the short way round the colour wheel', () => {
  const step = skyMood(cycleSkyHue(DEFAULT_SKY_HUE), DEFAULT_SKY_LIGHTNESS).hue
  assert.ok(Math.abs(step - 0.05 * Math.PI * 2) < 1e-9)
  for (let hue = 0; hue <= 1; hue += 0.05) {
    assert.ok(Math.abs(skyMood(hue, DEFAULT_SKY_LIGHTNESS).hue) <= Math.PI + 1e-9)
  }
  assert.ok(skyMood(0.06, DEFAULT_SKY_LIGHTNESS).hue < 0)
})

test('a mood fades towards its target and takes the short way for the tint', () => {
  const from = { night: 0, glare: 0, hue: 3 }
  const to = { night: 1, glare: 0, hue: -3 }
  const half = fadeSkyMood(from, to, 0.5)
  assert.equal(half.night, 0.5)
  assert.ok(Math.abs(half.hue) > 3)
  const done = fadeSkyMood(from, to, 1)
  assert.equal(done.night, 1)
  assert.ok(Math.abs(done.hue - to.hue) < 1e-9)
})
