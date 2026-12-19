import type { IsleParam } from '../worlds/isle-base'
import { getSpawnLocation } from './assets/spawn-location'
import { setCursor } from './cursor.ts'
import { engine } from './engine'
import { seamlessSwitch } from './info-transition.ts'
import { roomWorld } from './interiors/rooms/index.ts'
import { persistently } from './net/network.ts'
import { PreloadQueue } from './preload-queue.ts'
import { radio } from './radio.ts'
import { onSessionReset } from './session-state.ts'
import { getSettings } from './settings.ts'
import { quietly, urgently } from './warm-up.ts'
import type { ElevatorEntrance, NormalWorld, World, WorldName, WorldSpawn } from './world/world'

const worlds = new Map<WorldName, World>()

let lastWorld: WorldSpawnInner | null = null
let currentWorld: WorldSpawnInner | null = null
let savedPreviousWorld: WorldSpawnInner | null = null
let staleActiveWorld: World | null = null

type WorldSpawnInner =
  | {
      name: NormalWorld
    }
  | {
      name: 'elevride'
      floor: ElevatorEntrance
    }
  | {
      name: 'act1'
      spawn: IsleParam
    }
  | {
      name: 'infomain'
      ending: 'bad' | 'good' | null
    }

export const getPreviousWorldName = (): WorldName | null => lastWorld?.name ?? null
export const rememberPreviousWorld = (): void => {
  savedPreviousWorld = lastWorld
}
export const restorePreviousWorld = (): void => {
  if (savedPreviousWorld != null) {
    lastWorld = savedPreviousWorld
  }
}

export const discardWorld = (name: WorldName): void => {
  const world = worlds.get(name)
  if (world == null) {
    return
  }
  if (currentWorld?.name === name) {
    throw new Error('Cannot discard the active world')
  }
  world.dispose()
  if (staleActiveWorld === world) {
    staleActiveWorld = null
  }
  worlds.delete(name)
}

export const discardCachedWorlds = (except?: WorldName): void => {
  for (const name of worlds.keys()) {
    if (name !== except && name !== currentWorld?.name) {
      discardWorld(name)
    }
  }
  lastWorld = null
  savedPreviousWorld = null
}

onSessionReset(() => {
  staleActiveWorld = currentWorld == null ? null : (worlds.get(currentWorld.name) ?? null)
  const previous = savedPreviousWorld
  const returningFromBook = staleActiveWorld?.name === 'regbook' && staleActiveWorld.interiorPreference === true
  discardCachedWorlds(returningFromBook ? 'infomain' : undefined)
  savedPreviousWorld = previous
})

export type WorldTransition = 'mosaic' | 'seamless'

export interface SwitchOptions {
  transition?: WorldTransition
}

const normalize = (spawn: WorldSpawn | NormalWorld): WorldSpawnInner => {
  if (typeof spawn === 'string') {
    const name = getSettings().buildingInteriors3d ? roomWorld(spawn) : spawn
    if (name === 'elevride' || name === 'act1' || name === 'infomain') {
      throw new Error(`World ${name} needs a spawn`)
    }
    return { name }
  }
  if ('world' in spawn) {
    return normalize(spawn.world)
  }
  if ('floor' in spawn) {
    return { name: 'elevride', floor: spawn.floor }
  }
  if ('spawn' in spawn) {
    return { name: 'act1', spawn: getSpawnLocation(spawn.spawn) }
  }
  if ('ending' in spawn) {
    return { name: 'infomain', ending: spawn.ending }
  }
  const _exhaustiveCheck: never = spawn
  throw new Error(`Unknown world spawn ${spawn}`)
}

export const switchWorld = async (spawn: WorldSpawn | NormalWorld, options: SwitchOptions = {}) => {
  radio.stop()
  if (engine.hasWorld) {
    engine.currentWorld.skipAllRunningAnimations(true)
  }

  lastWorld = currentWorld
  return await switchWorldInner(normalize(spawn), options)
}

let switching = false

const switchWorldInner = async (normalizedSpawn: WorldSpawnInner, options: SwitchOptions = {}) => {
  if (switching) {
    return
  }
  switching = true
  setCursor('busy')
  try {
    await urgently(() => loadWorld(normalizedSpawn, options))
  } catch (error) {
    engine.finishTransition()
    throw error
  } finally {
    switching = false
  }
}

const startTransition = (mode: 'mosaic' | 'seamless'): Promise<void> => {
  if (mode === 'seamless') {
    engine.holdInput()
    return Promise.resolve()
  }
  return engine.transition()
}

const creating = new Map<WorldName, Promise<World>>()
const initializing = new Map<WorldName, Promise<void>>()

const ensureWorld = (normalizedSpawn: WorldSpawnInner, previousName: WorldName | null): Promise<World> => persistently(() => ensureWorldOnce(normalizedSpawn, previousName))

const ensureWorldOnce = async (normalizedSpawn: WorldSpawnInner, previousName: WorldName | null): Promise<World> => {
  if (staleActiveWorld != null && worlds.get(normalizedSpawn.name) === staleActiveWorld) {
    worlds.delete(normalizedSpawn.name)
  }
  const cached = worlds.get(normalizedSpawn.name)
  if (cached?.interiorPreference != null && cached.interiorPreference !== getSettings().buildingInteriors3d && previousName !== normalizedSpawn.name && initializing.get(normalizedSpawn.name) == null) {
    discardWorld(normalizedSpawn.name)
  }
  if (!worlds.has(normalizedSpawn.name)) {
    const pending = creating.get(normalizedSpawn.name) ?? createWorld(normalizedSpawn)
    creating.set(normalizedSpawn.name, pending)
    try {
      const created = await pending
      if (!worlds.has(normalizedSpawn.name)) {
        worlds.set(normalizedSpawn.name, created)
      }
    } finally {
      creating.delete(normalizedSpawn.name)
    }
  }
  const world = worlds.get(normalizedSpawn.name)
  if (world == null) {
    throw new Error(`World ${normalizedSpawn.name} not found`)
  }
  const running = initializing.get(normalizedSpawn.name)
  if (running != null) {
    await running
  } else if (!world.initialized) {
    const init = world.init()
    initializing.set(normalizedSpawn.name, init)
    try {
      await init
    } catch (error) {
      worlds.delete(normalizedSpawn.name)
      world.dispose()
      throw error
    } finally {
      initializing.delete(normalizedSpawn.name)
    }
  }
  return world
}

export const cachedWorld = (name: WorldName): World | null => {
  const world = worlds.get(name)
  return world?.initialized === true && initializing.get(name) == null ? world : null
}

const PRELOAD_POLL_MS = 40
const precompiled = new WeakSet<World>()
const warmedUp = new WeakSet<World>()

export const isWarmedUp = (name: WorldName): boolean => {
  const world = cachedWorld(name)
  return world != null && warmedUp.has(world)
}

const idle = (): Promise<void> => new Promise(resolve => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => resolve(), { timeout: 300 }) : setTimeout(resolve, 16)))

const preloading = new PreloadQueue<WorldName>()
const compiling = new WeakMap<World, { done: Promise<void>; warmHidden: boolean }>()

const compileWorld = (world: World, seamless = false): Promise<void> => {
  const pending = compiling.get(world)
  if (pending != null) {
    if (seamless) {
      pending.warmHidden = false
    }
    return pending.done
  }
  const task = { done: Promise.resolve(), warmHidden: !seamless }
  task.done = world
    .precompile(() => task.warmHidden)
    .then(() => {
      precompiled.add(world)
    })
    .finally(() => compiling.delete(world))
  compiling.set(world, task)
  return task.done
}

export const prepareDestination = (spawn: WorldSpawn | NormalWorld): Promise<World> =>
  urgently(async () => {
    const world = await ensureWorld(normalize(spawn), currentWorld?.name ?? null)
    if (!precompiled.has(world)) {
      await compileWorld(world, true)
    }
    return world
  })

export const whenPreloaded = async (spawn: WorldSpawn | NormalWorld, timeoutMs: number): Promise<boolean> => {
  const name = normalize(spawn).name
  const deadline = performance.now() + timeoutMs
  const ready = (): boolean => {
    const world = cachedWorld(name)
    return world != null && precompiled.has(world)
  }
  while (!ready() && performance.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, PRELOAD_POLL_MS))
  }
  return ready()
}

export const preloadWorld = (spawn: WorldSpawn | NormalWorld, priority = false): void => {
  const normalizedSpawn = normalize(spawn)
  const { name } = normalizedSpawn
  void preloading.add(
    name,
    () =>
      quietly(async () => {
        try {
          if (currentWorld?.name === name) {
            return
          }
          const cached = cachedWorld(name)
          if (cached != null && warmedUp.has(cached) && (cached.interiorPreference == null || cached.interiorPreference === getSettings().buildingInteriors3d)) {
            return
          }
          await idle()
          if (currentWorld?.name === name) {
            return
          }
          const world = await ensureWorld(normalizedSpawn, engine.hasWorld ? engine.currentWorld.name : null)
          const wanted = (): boolean => worlds.get(name) === world && currentWorld?.name !== name && !warmedUp.has(world)
          if (!wanted()) {
            return
          }
          if (!precompiled.has(world)) {
            await compileWorld(world)
          }
          await idle()
          const stillIdle = (): boolean => wanted() && !switching
          if (stillIdle()) {
            await world.warmUp(stillIdle)
            if (stillIdle()) {
              warmedUp.add(world)
            }
          }
        } catch (error) {
          console.warn(`Preloading ${name} failed`, error)
        }
      }),
    priority,
  )
}

const createWorld = (normalizedSpawn: WorldSpawnInner): Promise<World> =>
  (() => {
    switch (normalizedSpawn.name) {
      case 'act1':
        return import('../worlds/act1').then(m => new m.Act1())
      case 'hospital':
        return import('../worlds/hospital').then(m => new m.Hospital())
      case 'garage':
        return import('../worlds/garage').then(m => new m.Garage())
      case 'infomain':
        return import('../worlds/infomain').then(m => new m.InfoMain())
      case 'regbook':
        return import('../worlds/regbook').then(m => new m.RegBook())
      case 'police':
        return import('../worlds/police').then(m => new m.Police())
      case 'elevbott':
        return import('../worlds/elevbott').then(m => new m.ElevBott())
      case 'infodoor':
        return import('../worlds/infodoor').then(m => new m.InfoDoor())
      case 'credits':
        return import('../worlds/credits').then(m => new m.Credits())
      case 'histbook':
        return import('../worlds/histbook').then(m => new m.HistBook())
      case 'infoscor':
        return import('../worlds/infoscor').then(m => new m.InfoScor())
      case 'polidoor':
        return import('../worlds/polidoor').then(m => new m.PoliDoor())
      case 'garadoor':
        return import('../worlds/garadoor').then(m => new m.GarDoor())
      case 'copter':
        return import('../worlds/build/copter').then(m => new m.Copter())
      case 'dunecar':
        return import('../worlds/build/dunecar').then(m => new m.Dunecar())
      case 'jetski':
        return import('../worlds/build/jetski').then(m => new m.Jetski())
      case 'racecar':
        return import('../worlds/build/racecar').then(m => new m.Racecar())
      case 'elevride':
        return import('../worlds/elevator/index').then(m => new m.Elevator())
      case 'elevopen':
        return import('../worlds/elevator/elevopen').then(m => new m.ElevOpen())
      case 'seaview':
        return import('../worlds/elevator/seaview').then(m => new m.SeaView())
      case 'observe':
        return import('../worlds/elevator/observe').then(m => new m.Observe())
      case 'elevdown':
        return import('../worlds/elevator/elevdown').then(m => new m.ElevDown())
      case 'jetrace':
        return import('../worlds/jetrace').then(m => new m.JetRace())
      case 'carrace':
        return import('../worlds/carrace').then(m => new m.CarRace())
      case 'act3':
        return import('../worlds/act3').then(m => new m.Act3())
      case 'act2':
        return import('../worlds/act2').then(m => new m.Act2())
      case 'jukeboxw':
        return import('../worlds/jukeboxw').then(m => new m.JukeBox())
      default: {
        const _exhaustiveCheck: never = normalizedSpawn
        throw new Error(`Unhandled world: ${(normalizedSpawn as { name: string }).name}`)
      }
    }
  })()

const loadWorld = async (normalizedSpawn: WorldSpawnInner, options: SwitchOptions) => {
  const previousName = engine.hasWorld ? engine.currentWorld.name : null
  const seamless = previousName != null && seamlessSwitch(previousName, normalizedSpawn.name, getSettings().buildingInteriors3d, options.transition === 'seamless', cachedWorld(normalizedSpawn.name) != null)
  const transition = engine.hasWorld ? startTransition(seamless ? 'seamless' : 'mosaic') : Promise.resolve()
  const world = await ensureWorld(normalizedSpawn, previousName)
  currentWorld = normalizedSpawn

  if (!seamless || !precompiled.has(world)) {
    await Promise.all([transition, compileWorld(world, seamless)])
  }

  const param = (() => {
    switch (normalizedSpawn.name) {
      case 'infomain':
        return normalizedSpawn.ending
      case 'elevride':
        return normalizedSpawn.floor
      case 'act1':
        return normalizedSpawn.spawn
      default:
        return undefined
    }
  })()

  await engine.setWorld(world, param, seamless)
  warmedUp.add(world)
  if (staleActiveWorld != null && staleActiveWorld !== world) {
    const stale = staleActiveWorld
    staleActiveWorld = null
    if (worlds.get(stale.name) === stale) {
      worlds.delete(stale.name)
    }
    stale.dispose()
  }
  if (
    previousName != null &&
    previousName !== normalizedSpawn.name &&
    (['carrace', 'jetrace', 'copter', 'dunecar', 'jetski', 'racecar'].includes(previousName) || (previousName === 'act1' && normalizedSpawn.name === 'act2') || (previousName === 'act2' && normalizedSpawn.name === 'copter') || (previousName === 'act3' && engine.currentSaveGame.act === 1))
  ) {
    discardWorld(previousName)
  }
}

const invalidPreviousWorlds: WorldName[] = ['histbook', 'elevbott', 'elevride', 'elevopen', 'seaview', 'observe', 'elevdown'] as const

export const switchToPreviousWorld = (): Promise<void> => {
  if (lastWorld != null && !invalidPreviousWorlds.includes(lastWorld.name)) {
    return switchWorldInner(lastWorld)
  }
  return Promise.resolve()
}
