import { engine } from './engine'
import { type GraphicsSettings, type GraphicsToggle, getSettings, graphicsToggleKeys, isPreset, setPreset, setSettings } from './settings'
import { enhanceSelect } from './win98-select'

const optionToggleKeys = ['buildingInteriors3d', 'vehicleInteriors3d', 'pauseOnBlur', 'freeRoam', 'fill'] as const
type OptionToggle = (typeof optionToggleKeys)[number]

const element = <T extends HTMLElement>(id: string, type: { new (): T; prototype: T }): T => {
  const found = document.getElementById(id)
  if (!(found instanceof type)) {
    throw new Error(`Settings element missing: ${id}`)
  }
  return found
}

const kebab = (key: string): string => key.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)

const settingsDialog = element('settings-dialog', HTMLDialogElement)
const settingsButton = element('settings-button', HTMLButtonElement)
const titleBar = element('settings-titlebar', HTMLDivElement)
const closeButtons = [element('close-settings-button', HTMLButtonElement), element('settings-x-button', HTMLButtonElement)]
const presetSelect = element('preset-select', HTMLSelectElement)
const toneMappingCheckbox = element('tone-mapping-checkbox', HTMLInputElement)
const controlSchemeSelect = element('control-scheme-select', HTMLSelectElement)
const controlSchemeHint = element('control-scheme-hint', HTMLParagraphElement)
const reloadButton = element('reload-button', HTMLButtonElement)
const assetsHint = element('assets-hint', HTMLParagraphElement)
const globalIlluminationHint = element('global-illumination-hint', HTMLParagraphElement)
const screenSpaceShadowsHint = element('screen-space-shadows-hint', HTMLParagraphElement)
const fullscreenButton = element('fullscreen-button', HTMLButtonElement)

const graphicsToggles = new Map(graphicsToggleKeys.map(key => [key, element(`${kebab(key)}-checkbox`, HTMLInputElement)]))
const graphicsToggle = (key: GraphicsToggle): HTMLInputElement => {
  const checkbox = graphicsToggles.get(key)
  if (checkbox == null) {
    throw new Error(`Graphics checkbox missing: ${key}`)
  }
  return checkbox
}
const optionToggles: Record<OptionToggle, HTMLInputElement> = {
  buildingInteriors3d: element('building-interiors-3d-checkbox', HTMLInputElement),
  vehicleInteriors3d: element('vehicle-interiors-3d-checkbox', HTMLInputElement),
  pauseOnBlur: element('pause-on-blur-checkbox', HTMLInputElement),
  freeRoam: element('free-roam-checkbox', HTMLInputElement),
  fill: element('fill-checkbox', HTMLInputElement),
}

const volumeControls = (['masterVolume', 'musicVolume'] as const).map(key => {
  const id = kebab(key)
  const slider = element(id, HTMLInputElement)
  const output = element(`${id}-value`, HTMLOutputElement)
  const showValue = () => {
    output.value = `${slider.value}%`
    slider.setAttribute('aria-valuetext', output.value)
  }
  slider.addEventListener('input', () => {
    showValue()
    setSettings({ [key]: slider.valueAsNumber / 100 })
    engine.updateVolumes()
  })
  return { key, slider, showValue }
})

const syncSelects = [presetSelect, controlSchemeSelect].map(enhanceSelect)

const tabs = ['graphics', 'effects', 'game'].map(name => ({ tab: element(`settings-tab-${name}`, HTMLButtonElement), panel: element(`settings-panel-${name}`, HTMLElement) }))

const loaded = getSettings().graphics
const assetKeys = ['hdTextures', 'pbrMaterials', 'realisticWater', 'terrainDetail'] as const
const assetsChanged = (graphics: GraphicsSettings): boolean => assetKeys.some(key => graphics[key] !== loaded[key])

const controlSchemeHints = {
  original: 'Arrow keys move. Click things in the world to interact.',
  mouseWasd: 'W/S move, A/D strafe. Click to capture the mouse. Aim with the crosshair while walking. Use the cursor indoors and in vehicles. Escape releases the mouse.',
}

const updateDerivedControls = (): void => {
  const graphics = getSettings().graphics
  controlSchemeHint.textContent = controlSchemeSelect.value === 'mouse-wasd' ? controlSchemeHints.mouseWasd : controlSchemeHints.original
  const reloadNeeded = assetsChanged(graphics)
  reloadButton.hidden = !reloadNeeded
  assetsHint.textContent = reloadNeeded ? 'Reload the game to apply the asset changes.' : 'Asset changes need a reload. Everything else applies right away.'
  graphicsToggle('globalIllumination').disabled = !loaded.pbrMaterials
  globalIlluminationHint.hidden = loaded.pbrMaterials
  graphicsToggle('screenSpaceShadows').disabled = !graphics.shadows
  screenSpaceShadowsHint.hidden = graphics.shadows
  for (const sync of syncSelects) {
    sync()
  }
}

const updateControlsFromSettings = (): void => {
  const settings = getSettings()
  for (const { key, slider, showValue } of volumeControls) {
    slider.valueAsNumber = Math.round(settings[key] * 100)
    showValue()
  }
  presetSelect.value = settings.graphics.preset
  toneMappingCheckbox.checked = settings.graphics.toneMapping === 'filmic'
  for (const key of graphicsToggleKeys) {
    graphicsToggle(key).checked = settings.graphics[key]
  }
  for (const key of optionToggleKeys) {
    optionToggles[key].checked = settings[key]
  }
  controlSchemeSelect.value = settings.mouseWasd ? 'mouse-wasd' : 'original'
  updateDerivedControls()
}

const readGraphics = (): GraphicsSettings => {
  const graphics: GraphicsSettings = { ...getSettings().graphics, preset: isPreset(presetSelect.value) ? presetSelect.value : 'custom', toneMapping: toneMappingCheckbox.checked ? 'filmic' : 'none' }
  for (const key of graphicsToggleKeys) {
    graphics[key] = graphicsToggle(key).checked
  }
  return graphics
}

const saveSettings = (): void => {
  setSettings({
    graphics: readGraphics(),
    buildingInteriors3d: optionToggles.buildingInteriors3d.checked,
    vehicleInteriors3d: optionToggles.vehicleInteriors3d.checked,
    pauseOnBlur: optionToggles.pauseOnBlur.checked,
    freeRoam: optionToggles.freeRoam.checked,
    fill: optionToggles.fill.checked,
    mouseWasd: controlSchemeSelect.value === 'mouse-wasd',
  })
  updateDerivedControls()
}

const selectTab = (index: number, focus = false): void => {
  for (const [n, { tab, panel }] of tabs.entries()) {
    const selected = n === index
    tab.classList.toggle('is-active', selected)
    tab.setAttribute('aria-selected', String(selected))
    tab.tabIndex = selected ? 0 : -1
    panel.classList.toggle('is-inactive', !selected)
  }
  if (focus) {
    tabs[index].tab.focus()
  }
}

for (const [n, { tab }] of tabs.entries()) {
  tab.addEventListener('click', () => selectTab(n))
  tab.addEventListener('keydown', event => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (step !== 0) {
      event.preventDefault()
      selectTab((n + step + tabs.length) % tabs.length, true)
    }
  })
}

const clampToViewport = (): void => {
  if (!settingsDialog.classList.contains('is-dragged')) {
    return
  }
  const rect = settingsDialog.getBoundingClientRect()
  settingsDialog.style.left = `${Math.min(Math.max(rect.left, 0), Math.max(window.innerWidth - rect.width, 0))}px`
  settingsDialog.style.top = `${Math.min(Math.max(rect.top, 0), Math.max(window.innerHeight - rect.height, 0))}px`
}

const resetPosition = (): void => {
  settingsDialog.classList.remove('is-dragged')
  settingsDialog.style.left = ''
  settingsDialog.style.top = ''
}

titleBar.addEventListener('pointerdown', event => {
  if (event.pointerType === 'touch' || event.button !== 0 || !matchMedia('(pointer: fine)').matches || event.target instanceof HTMLButtonElement) {
    return
  }
  event.preventDefault()
  const rect = settingsDialog.getBoundingClientRect()
  const offsetX = event.clientX - rect.left
  const offsetY = event.clientY - rect.top
  settingsDialog.classList.add('is-dragged')
  titleBar.setPointerCapture(event.pointerId)
  const move = (moveEvent: PointerEvent): void => {
    settingsDialog.style.left = `${moveEvent.clientX - offsetX}px`
    settingsDialog.style.top = `${moveEvent.clientY - offsetY}px`
    clampToViewport()
  }
  const end = (): void => {
    titleBar.removeEventListener('pointermove', move)
    titleBar.removeEventListener('pointerup', end)
    titleBar.removeEventListener('pointercancel', end)
  }
  titleBar.addEventListener('pointermove', move)
  titleBar.addEventListener('pointerup', end)
  titleBar.addEventListener('pointercancel', end)
  move(event)
})
titleBar.addEventListener('dblclick', resetPosition)
window.addEventListener('resize', () => {
  if (matchMedia('(pointer: fine)').matches) {
    clampToViewport()
  } else {
    resetPosition()
  }
})

const openSettings = (): void => {
  updateControlsFromSettings()
  engine.setPaused(true, 'settings')
  settingsDialog.showModal()
  clampToViewport()
}

settingsButton.addEventListener('click', openSettings)

document.addEventListener('keydown', event => {
  if (event.code === 'F2' && !event.repeat) {
    event.preventDefault()
    if (!settingsDialog.open && !engine.paused) {
      openSettings()
    }
  }
})

settingsDialog.addEventListener('close', () => {
  saveSettings()
  engine.setPaused(false, 'settings')
})

for (const button of closeButtons) {
  button.addEventListener('click', () => settingsDialog.close())
}

presetSelect.addEventListener('change', () => {
  const previousFill = getSettings().fill
  setPreset(isPreset(presetSelect.value) ? presetSelect.value : 'custom')
  updateControlsFromSettings()
  if (previousFill !== getSettings().fill) {
    engine.resize()
  }
})

for (const control of [toneMappingCheckbox, ...graphicsToggleKeys.map(graphicsToggle)]) {
  control.addEventListener('change', () => {
    presetSelect.value = 'custom'
    setPreset('custom')
    saveSettings()
  })
}

for (const control of [controlSchemeSelect, ...Object.values(optionToggles)]) {
  control.addEventListener('change', saveSettings)
}

optionToggles.fill.addEventListener('change', () => engine.resize())

reloadButton.addEventListener('click', () => {
  saveSettings()
  window.location.reload()
})

fullscreenButton.disabled = !document.fullscreenEnabled
fullscreenButton.addEventListener('click', () => {
  if (document.fullscreenElement == null) {
    void document.documentElement.requestFullscreen?.().catch(() => {})
  } else {
    void document.exitFullscreen?.().catch(() => {})
  }
})
