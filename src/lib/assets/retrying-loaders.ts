import * as THREE from 'three'
import { downloadBytes, persistently } from '../net/network.ts'

const RETRY_ROUNDS = 4

export const retrying = async <T>(manager: THREE.LoadingManager, key: string, task: () => Promise<T>): Promise<T> => {
  const item = `retry:${key}`
  manager.itemStart(item)
  try {
    return await persistently(task, RETRY_ROUNDS)
  } catch (error) {
    manager.itemError(item)
    throw error
  } finally {
    manager.itemEnd(item)
  }
}

const imageType = (url: string): string => (url.endsWith('.avif') ? 'image/avif' : url.endsWith('.webp') ? 'image/webp' : url.endsWith('.gif') ? 'image/gif' : 'image/png')

export const downloadImage = async (url: string): Promise<HTMLImageElement> => {
  const bytes = await downloadBytes(url)
  const source = URL.createObjectURL(new Blob([bytes], { type: imageType(url) }))
  try {
    const image = new Image()
    image.src = source
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(source)
  }
}

export const downloadAudio = async (url: string): Promise<AudioBuffer> => {
  const context: unknown = THREE.AudioContext.getContext()
  if (!(context instanceof BaseAudioContext)) {
    throw new Error('No audio context')
  }
  return await context.decodeAudioData(await downloadBytes(url))
}

export class RetryingTextureLoader extends THREE.TextureLoader {
  public override load(url: string, onLoad?: (texture: THREE.Texture<HTMLImageElement>) => void, _onProgress?: (event: ProgressEvent) => void, onError?: (error: unknown) => void): THREE.Texture<HTMLImageElement> {
    const texture = new THREE.Texture<HTMLImageElement>()
    const path = `${this.path}${url}`
    retrying(this.manager, path, () => downloadImage(path)).then(
      image => {
        texture.image = image
        texture.needsUpdate = true
        onLoad?.(texture)
      },
      error => onError?.(error),
    )
    return texture
  }
}
