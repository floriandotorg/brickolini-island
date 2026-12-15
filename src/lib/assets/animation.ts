import * as THREE from 'three'
import type { AnimationAction } from '../action-types'
import { timeSlicer } from '../time-slice.ts'
import { animationTimes, getBeforeAndAfter } from './animation-keys.ts'
import { BinaryReader } from './binary-reader'
import { getAction, getActionFileUrl } from './load'
import type { Roi3D } from './model'
import { WDB } from './wdb'

export type TimeAndFlags = { time: number; flags: number }
export type VertexKey = { timeAndFlags: TimeAndFlags; vertex: THREE.Vector3 }
export type RotationKey = { timeAndFlags: TimeAndFlags; quaternion: THREE.Quaternion }
export type MorphKey = { timeAndFlags: TimeAndFlags; visible: boolean }
export type Animation3D = Omit<WDB.Animation.Animation, 'tree'> & { tree: Animation3DNode; radius: number; center: WDB.Vertex }
export type Animation3DNode = { name: string; translationKeys: VertexKey[]; rotationKeys: RotationKey[]; scaleKeys: VertexKey[]; morphKeys: MorphKey[]; children: Animation3DNode[] }

export const findRecursively = (node: Animation3DNode, predicate: (node: Animation3DNode) => boolean): Animation3DNode[] | undefined => {
  if (predicate(node)) {
    return [node]
  }
  for (const child of node.children) {
    const foundNode = findRecursively(child, predicate)
    if (foundNode != null) {
      return [node, ...foundNode]
    }
  }
  return undefined
}

export const parse3DAnimation = (buffer: ArrayBuffer): Animation3D => {
  const reader = new BinaryReader(buffer)
  const magic = reader.readInt32()
  if (magic !== 17) {
    throw new Error('Invalid magic number')
  }
  const radius = reader.readFloat32()
  const center = reader.readVector3()
  const parseScene = reader.readInt32()
  const _val3 = reader.readInt32()
  const animation = WDB.Animation.readAnimation(reader, parseScene !== 0)
  const convertNode = (node: WDB.Animation.Node): Animation3DNode => ({
    name: node.name.toLowerCase(),
    translationKeys: node.translationKeys.map(t => ({ timeAndFlags: t.timeAndFlags, vertex: new THREE.Vector3(...t.vertex) })),
    rotationKeys: node.rotationKeys.map(t => ({ timeAndFlags: t.timeAndFlags, quaternion: new THREE.Quaternion(...t.quaternion) })),
    scaleKeys: node.scaleKeys.map(t => ({ timeAndFlags: t.timeAndFlags, vertex: new THREE.Vector3(...t.vertex) })),
    morphKeys: node.morphKeys.map(t => ({ timeAndFlags: t.timeAndFlags, visible: t.bool })),
    children: node.children.map(convertNode),
  })
  return {
    ...animation,
    tree: convertNode(animation.tree),
    radius,
    center,
  }
}

export { getBeforeAndAfter }

const animations = new Map<string, Promise<Animation3D>>()
const MAX_CACHED_ANIMATIONS = 64

export const loadAnimation = (action: AnimationAction): Promise<Animation3D> => {
  const url = getActionFileUrl(action)
  const existing = animations.get(url)
  if (existing != null) {
    return existing
  }
  const loading = getAction(action)
    .then(parse3DAnimation)
    .catch(error => {
      if (animations.get(url) === loading) {
        animations.delete(url)
      }
      throw error
    })
  animations.set(url, loading)
  const oldest = animations.keys().next()
  if (animations.size > MAX_CACHED_ANIMATIONS && !oldest.done) {
    animations.delete(oldest.value)
  }
  return loading
}

export type AnimationActor = { type: WDB.ActorType; object: THREE.Object3D; children: Map<string, THREE.Object3D>; roi: Roi3D }
export type ActorTransform = { position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 }

const getUuid = (name: string, path: string[], actors: Map<string, AnimationActor>): string | undefined => {
  let uuid: string | undefined

  for (const key of path.toReversed()) {
    const parent = actors.get(key)
    if (parent != null) {
      const actor = parent.children.get(name)
      if (actor != null) {
        uuid = actor.uuid
        break
      }
    }
  }

  if (uuid == null) {
    const actor = actors.get(name)
    if (actor != null && actor.type !== WDB.ActorType.ManagedActor) {
      uuid = actor.object.uuid
    }
  }

  return uuid
}

const computeNodeTransform = (animation: Animation3DNode, time: number, result: Map<string, ActorTransform>, name: string, parent: THREE.Matrix4, actors: Map<string, AnimationActor>, path: string[] = []): void => {
  const t = (before: { timeAndFlags: { time: number } }, after: { timeAndFlags: { time: number } }) => (time - before.timeAndFlags.time) / (after.timeAndFlags.time - before.timeAndFlags.time)

  const translateBy = (mat: THREE.Matrix4, vertex: THREE.Vector3) => {
    mat.elements[12] += vertex.x
    mat.elements[13] += vertex.y
    mat.elements[14] += vertex.z
  }

  const getRotation = (): THREE.Matrix4 => {
    const { before, after } = getBeforeAndAfter(animation.rotationKeys, time)
    if (after == null) {
      if (before.timeAndFlags.flags & 1) {
        return new THREE.Matrix4().makeRotationFromQuaternion(before.quaternion)
      }
    } else if (before.timeAndFlags.flags & 1 || after.timeAndFlags.flags & 1) {
      if (after.timeAndFlags.flags & 4) {
        return new THREE.Matrix4().makeRotationFromQuaternion(before.quaternion)
      }

      const afterQuat = after.timeAndFlags.flags & 2 ? new THREE.Quaternion(-after.quaternion.x, -after.quaternion.y, -after.quaternion.z, -after.quaternion.w) : after.quaternion
      return new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().slerpQuaternions(before.quaternion, afterQuat, t(before, after)))
    }

    return new THREE.Matrix4()
  }

  let mat = new THREE.Matrix4()

  if (animation.scaleKeys.length > 0) {
    const { before, after } = getBeforeAndAfter(animation.scaleKeys, time)
    if (after == null) {
      mat.scale(before.vertex)
    } else {
      const scale = new THREE.Vector3().lerpVectors(before.vertex, after.vertex, t(before, after))
      mat.scale(scale)
    }

    if (animation.rotationKeys.length > 0) {
      mat = getRotation().multiply(mat)
    }
  } else if (animation.rotationKeys.length > 0) {
    mat = getRotation()
  }

  if (animation.translationKeys.length > 0) {
    const { before, after } = getBeforeAndAfter(animation.translationKeys, time)
    if (after == null) {
      if (before.timeAndFlags.flags & 1) {
        translateBy(mat, before.vertex)
      }
    } else if (before.timeAndFlags.flags & 1 || after.timeAndFlags.flags & 1) {
      translateBy(mat, new THREE.Vector3().lerpVectors(before.vertex, after.vertex, t(before, after)))
    }
  }

  mat = parent.clone().multiply(mat)

  const uuid = getUuid(name, path, actors)

  if (uuid != null) {
    const position = new THREE.Vector3()
    const quaternion = new THREE.Quaternion()
    const scale = new THREE.Vector3()
    mat.decompose(position, quaternion, scale)
    if (Math.abs(scale.x) < 1e-8 || Math.abs(scale.y) < 1e-8 || Math.abs(scale.z) < 1e-8) {
      quaternion.copy(new THREE.Quaternion())
    }
    if (import.meta.env.DEV && (Number.isNaN(position.x) || Number.isNaN(position.y) || Number.isNaN(position.z) || Number.isNaN(quaternion.x) || Number.isNaN(quaternion.y) || Number.isNaN(quaternion.z) || Number.isNaN(quaternion.w) || Number.isNaN(scale.x) || Number.isNaN(scale.y) || Number.isNaN(scale.z))) {
      throw new Error('NaN in transform')
    }
    result.set(uuid, { position, quaternion, scale })
  }

  for (const child of animation.children) {
    computeNodeTransform(child, time, result, child.name, mat, actors, [...path, name])
  }
}

export const getTransformsAtTime = (animation: Animation3DNode, actors: Map<string, AnimationActor>, baseTransform: THREE.Matrix4, time: number): Map<string, ActorTransform> => {
  const result = new Map<string, ActorTransform>()
  computeNodeTransform(animation, time, result, animation.name, baseTransform, actors)
  return result
}

export const getChildTransformsAtTime = (animation: Animation3DNode, actors: Map<string, AnimationActor>, baseTransform: THREE.Matrix4, time: number): Map<string, ActorTransform> => {
  const result = new Map<string, ActorTransform>()
  for (const child of animation.children) {
    computeNodeTransform(child, time, result, child.name, baseTransform, actors, [animation.name])
  }
  return result
}

export const getVisibilityAtTime = (node: Animation3DNode, actors: Map<string, AnimationActor>, time: number): Map<string, boolean> => {
  const result = new Map<string, boolean>()
  const visit = (node: Animation3DNode, parent: boolean, path: string[]): void => {
    const visible = node.morphKeys.length === 0 ? parent : getBeforeAndAfter(node.morphKeys, time).before.visible
    const uuid = getUuid(node.name, path, actors)
    if (uuid != null) {
      result.set(uuid, visible)
    }
    for (const child of node.children) {
      visit(child, visible, [...path, node.name])
    }
  }
  visit(node, true, [])
  return result
}

export const animationToTracks = async (animation: Animation3DNode, actors: Map<string, AnimationActor>, baseTransform = new THREE.Matrix4()): Promise<THREE.KeyframeTrack[]> => {
  const { transforms: times, visibility: morphTimes } = animationTimes(animation)
  const skipRoot = !actors.has(animation.name)
  const sample = skipRoot ? getChildTransformsAtTime : getTransformsAtTime
  const values = new Map<string, { position: Float32Array; quaternion: Float32Array; scale: Float32Array }>()
  const yieldIfNeeded = timeSlicer(4)
  for (let n = 0; n < times.length; ++n) {
    if (n > 0 && n % 16 === 0) {
      await yieldIfNeeded()
    }
    for (const [uuid, transform] of sample(animation, actors, baseTransform, times[n])) {
      let tracks = values.get(uuid)
      if (tracks == null) {
        tracks = { position: new Float32Array(times.length * 3), quaternion: new Float32Array(times.length * 4), scale: new Float32Array(times.length * 3) }
        values.set(uuid, tracks)
      }
      transform.position.toArray(tracks.position, n * 3)
      transform.quaternion.toArray(tracks.quaternion, n * 4)
      transform.scale.toArray(tracks.scale, n * 3)
    }
  }

  const timesSec = Float32Array.from(times, time => time / 1_000)
  const result: THREE.KeyframeTrack[] = []
  for (const [uuid, tracks] of values) {
    result.push(new THREE.VectorKeyframeTrack(`${uuid}.position`, timesSec, tracks.position), new THREE.QuaternionKeyframeTrack(`${uuid}.quaternion`, timesSec, tracks.quaternion), new THREE.VectorKeyframeTrack(`${uuid}.scale`, timesSec, tracks.scale))
  }

  const getMorph = (animation: Animation3DNode, time: number, valueMap: Map<string, boolean[]>, name: string, parent: boolean, path: string[] = []): void => {
    const push = (key: string, value: boolean) => {
      const existing = valueMap.get(key)
      if (existing == null) {
        valueMap.set(key, [value])
      } else {
        existing.push(value)
      }
    }

    const first = animation.morphKeys[0]
    const visible = first == null ? parent : first.timeAndFlags.time > time || getBeforeAndAfter(animation.morphKeys, time).before.visible

    const uuid = getUuid(name, path, actors)
    if (uuid != null) {
      push(`${uuid}.visible`, visible)
    }

    for (const child of animation.children) {
      getMorph(child, time, valueMap, child.name, visible, [...path, name])
    }
  }

  const morphValueMap = new Map<string, boolean[]>()
  for (let n = 0; n < morphTimes.length; ++n) {
    if (n > 0 && n % 16 === 0) {
      await yieldIfNeeded()
    }
    const time = morphTimes[n]
    if (skipRoot) {
      for (const child of animation.children) {
        getMorph(child, time, morphValueMap, child.name, true, [animation.name])
      }
    } else {
      getMorph(animation, time, morphValueMap, animation.name, true)
    }
  }

  const morphSeconds = Float32Array.from(morphTimes, time => time / 1_000)
  for (const [name, values] of morphValueMap) {
    result.push(new THREE.BooleanKeyframeTrack(name, morphSeconds, values))
  }
  return result
}

export const getAnimation = async (action: AnimationAction, actors: Map<string, AnimationActor>): Promise<THREE.AnimationClip> => {
  const animation = await loadAnimation(action)
  return new THREE.AnimationClip(action.name, -1, await animationToTracks(animation.tree, actors))
}
