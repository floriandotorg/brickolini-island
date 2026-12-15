import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getSettings, graphicsToggleKeys, setPreset, setSettings, withSettingsSnapshot } from '../src/lib/settings.ts'

test('frame settings share one read and refresh after writes or the next frame', () => {
  const storage = new Map<string, string>([['settings.graphics.preset', 'next-gen']])
  let reads = 0
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => {
        ++reads
        return storage.get(key) ?? null
      },
      setItem: (key: string, value: string) => storage.set(key, value),
    },
  })
  try {
    withSettingsSnapshot(() => {
      const first = getSettings()
      const count = reads
      assert.equal(getSettings(), first)
      assert.equal(reads, count)
      withSettingsSnapshot(() => {
        assert.equal(getSettings(), first)
        setSettings({ masterVolume: 0 })
      })
      assert.equal(getSettings().masterVolume, 0)
    })
    assert.equal(getSettings().mouseWasd, true)
    setSettings({ mouseWasd: true })
    assert.equal(storage.get('settings.mouseWasd'), 'true')
    assert.equal(getSettings().mouseWasd, true)
    setSettings({ mouseWasd: false })
    assert.equal(getSettings().mouseWasd, false)
    storage.set('settings.volume.master', '1')
    withSettingsSnapshot(() => assert.equal(getSettings().masterVolume, 1))
    assert.throws(
      () =>
        withSettingsSnapshot(() => {
          throw new Error('frame failed')
        }),
      /frame failed/,
    )
    storage.set('settings.volume.master', '0')
    assert.equal(getSettings().masterVolume, 0)
  } finally {
    if (previous != null) {
      Object.defineProperty(globalThis, 'localStorage', previous)
    } else {
      Reflect.deleteProperty(globalThis, 'localStorage')
    }
  }
})

const withFreshDevice = (coarsePointer: boolean, callback: () => void): void => {
  const storage = new Map<string, string>()
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const previousMatchMedia = Object.getOwnPropertyDescriptor(globalThis, 'matchMedia')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) } })
  Object.defineProperty(globalThis, 'matchMedia', { configurable: true, value: (query: string) => ({ matches: coarsePointer && query === '(any-pointer: coarse)' }) })
  try {
    callback()
  } finally {
    for (const [name, previous] of [
      ['localStorage', previousStorage],
      ['matchMedia', previousMatchMedia],
    ] as const) {
      if (previous != null) {
        Object.defineProperty(globalThis, name, previous)
      } else {
        Reflect.deleteProperty(globalThis, name)
      }
    }
  }
}

test('new desktop players start with next-gen graphics, 3D interiors and mouse look', () => {
  withFreshDevice(false, () => {
    const settings = getSettings()
    assert.equal(settings.graphics.preset, 'next-gen')
    assert.equal(settings.graphics.globalIllumination, true)
    assert.equal(settings.buildingInteriors3d, true)
    assert.equal(settings.vehicleInteriors3d, true)
    assert.equal(settings.mouseWasd, true)
    assert.equal(settings.freeRoam, false)
    setSettings({ mouseWasd: false, buildingInteriors3d: false, vehicleInteriors3d: false })
    assert.equal(getSettings().mouseWasd, false)
    assert.equal(getSettings().buildingInteriors3d, false)
    assert.equal(getSettings().vehicleInteriors3d, false)
  })
})

test('next-gen enables every graphics and effects option', () => {
  withFreshDevice(true, () => {
    setPreset('original')
    setSettings({ fill: false, buildingInteriors3d: false, vehicleInteriors3d: false })
    setPreset('next-gen')
    const settings = getSettings()
    assert.equal(settings.fill, true)
    assert.equal(settings.buildingInteriors3d, true)
    assert.equal(settings.vehicleInteriors3d, true)
    localStorage.setItem('settings.graphics.toneMapping', 'none')
    localStorage.setItem('settings.graphics.shadows', 'false')
    const { graphics } = getSettings()
    assert.equal(graphics.toneMapping, 'filmic')
    for (const key of graphicsToggleKeys) {
      assert.equal(graphics[key], true, key)
    }
    setPreset('custom')
    assert.deepEqual(getSettings().graphics, { ...graphics, preset: 'custom' })
  })
})

test('new touch players start with original graphics and original controls', () => {
  withFreshDevice(true, () => {
    const settings = getSettings()
    assert.equal(settings.graphics.preset, 'original')
    assert.equal(settings.buildingInteriors3d, true)
    assert.equal(settings.vehicleInteriors3d, true)
    assert.equal(settings.mouseWasd, false)
    assert.equal(settings.freeRoam, false)
  })
})

test('volume settings preserve the old music mute until music is adjusted', () => {
  withFreshDevice(false, () => {
    assert.equal(getSettings().masterVolume, 1)
    assert.equal(getSettings().musicVolume, 1)
    setSettings({ musicVolume: 0.6 })
    assert.equal(getSettings().musicVolume, 0.6)
    localStorage.setItem('settings.music', 'false')
    setSettings({ masterVolume: 0.4 })
    assert.equal(getSettings().musicVolume, 0)
    setSettings({ musicVolume: 0.8 })
    assert.equal(getSettings().masterVolume, 0.4)
    assert.equal(getSettings().musicVolume, 0.8)
  })
})

test('free roam stays off by default and restores only an explicit opt-in', () => {
  withFreshDevice(false, () => {
    assert.equal(getSettings().freeRoam, false)
    setSettings({ freeRoam: true })
    withSettingsSnapshot(() => assert.equal(getSettings().freeRoam, true))
    setSettings({ freeRoam: false })
    assert.equal(localStorage.getItem('settings.freeRoam'), 'false')
    withSettingsSnapshot(() => assert.equal(getSettings().freeRoam, false))
  })
})

test('both interior settings inherit the old preference and save independently', () => {
  withFreshDevice(false, () => {
    setPreset('original')
    localStorage.setItem('settings.interiors3d', 'false')
    assert.equal(getSettings().buildingInteriors3d, false)
    assert.equal(getSettings().vehicleInteriors3d, false)
    setSettings({ buildingInteriors3d: true })
    assert.equal(getSettings().vehicleInteriors3d, false)
    setSettings({ vehicleInteriors3d: true, buildingInteriors3d: false })
    assert.equal(getSettings().buildingInteriors3d, false)
    assert.equal(getSettings().vehicleInteriors3d, true)
  })
})
