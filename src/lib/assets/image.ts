import type { ImageAction } from '../action-types'
import { getActionFileUrl, manager } from './load'
import { downloadImage, retrying } from './retrying-loaders.ts'

export const getImage = async (action: ImageAction): Promise<HTMLImageElement> => {
  const url = getActionFileUrl(action)
  return await retrying(manager, url, () => downloadImage(url))
}
