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
        setSettings({ music: false })
      })
      assert.equal(getSettings().music, false)
    })
    assert.equal(getSettings().mouseWasd, true)
    setSettings({ mouseWasd: true })
    assert.equal(storage.get('settings.mouseWasd'), 'true')
    assert.equal(getSettings().mouseWasd, true)
    setSettings({ mouseWasd: false })
    assert.equal(getSettings().mouseWasd, false)
    storage.set('settings.music', 'true')
    withSettingsSnapshot(() => assert.equal(getSettings().music, true))
    assert.throws(
      () =>
        withSettingsSnapshot(() => {
          throw new Error('frame failed')
        }),
      /frame failed/,
    )
    storage.set('settings.music', 'false')
    assert.equal(getSettings().music, false)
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
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } })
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
    assert.equal(settings.interiors3d, true)
    assert.equal(settings.mouseWasd, true)
    assert.equal(settings.freeRoam, false)
    setSettings({ mouseWasd: false, interiors3d: false })
    assert.equal(getSettings().mouseWasd, false)
    assert.equal(getSettings().interiors3d, false)
  })
})

test('next-gen enables every graphics and effects option', () => {
  withFreshDevice(true, () => {
    setPreset('original')
    setSettings({ fill: false, interiors3d: false })
    setPreset('next-gen')
    const settings = getSettings()
    assert.equal(settings.fill, true)
    assert.equal(settings.interiors3d, true)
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
    assert.equal(settings.interiors3d, true)
    assert.equal(settings.mouseWasd, false)
    assert.equal(settings.freeRoam, false)
  })
})
