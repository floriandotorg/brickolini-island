import type { IsleParam } from '../worlds/isle-base'
import { getSpawnLocation } from './assets/spawn-location'
import { setCursor } from './cursor.ts'
import { engine } from './engine'
import { radio } from './radio.ts'
import { onSessionReset } from './session-state.ts'
import { getSettings } from './settings.ts'
import type { TransitionOptions } from './transition.ts'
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
  discardCachedWorlds()
  savedPreviousWorld = previous
})

export const switchWorld = async (spawn: WorldSpawn | NormalWorld, transition?: TransitionOptions) => {
  radio.stop()
  if (engine.hasWorld) {
    engine.currentWorld.skipAllRunningAnimations(true)
  }

  lastWorld = currentWorld

  if (typeof spawn === 'string') {
    return await switchWorldInner({ name: spawn }, transition)
  }
  if ('world' in spawn) {
    return await switchWorldInner({ name: spawn.world }, transition)
  }
  if ('floor' in spawn) {
    return await switchWorldInner({ name: 'elevride', floor: spawn.floor }, transition)
  }
  if ('spawn' in spawn) {
    return await switchWorldInner({ name: 'act1', spawn: getSpawnLocation(spawn.spawn) }, transition)
  }
  if ('ending' in spawn) {
    return await switchWorldInner({ name: 'infomain', ending: spawn.ending }, transition)
  }
  const _exhaustiveCheck: never = spawn
  throw new Error(`Unknown world spawn ${spawn}`)
}

let switching = false

const switchWorldInner = async (normalizedSpawn: WorldSpawnInner, transition?: TransitionOptions) => {
  if (switching) {
    return
  }
  switching = true
  setCursor('busy')
  try {
    await loadWorld(normalizedSpawn, transition)
  } catch (error) {
    engine.finishTransition()
    throw error
  } finally {
    switching = false
  }
}

const loadWorld = async (normalizedSpawn: WorldSpawnInner, transitionOptions?: TransitionOptions) => {
  const previousName = engine.hasWorld ? engine.currentWorld.name : null
  const transition = engine.hasWorld ? engine.transition(transitionOptions) : Promise.resolve()

  if (staleActiveWorld != null && worlds.get(normalizedSpawn.name) === staleActiveWorld) {
    worlds.delete(normalizedSpawn.name)
  }
  const cached = worlds.get(normalizedSpawn.name)
  if (cached?.buildingInteriorPreference != null && cached.buildingInteriorPreference !== getSettings().interiors3d && previousName !== normalizedSpawn.name) {
    discardWorld(normalizedSpawn.name)
  }
  if (!worlds.has(normalizedSpawn.name)) {
    const newWorld = await (() => {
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
    worlds.set(normalizedSpawn.name, newWorld)
  }

  const world = worlds.get(normalizedSpawn.name)
  if (world == null) {
    throw new Error(`World ${normalizedSpawn.name} not found`)
  }

  currentWorld = normalizedSpawn

  if (!world.initialized) {
    try {
      await world.init()
    } catch (error) {
      worlds.delete(normalizedSpawn.name)
      world.dispose()
      throw error
    }
  }

  await Promise.all([transition, world.precompile()])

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

  await engine.setWorld(world, param)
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
