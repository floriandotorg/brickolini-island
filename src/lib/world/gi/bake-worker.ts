import { type BakeInput, bakeScene } from './bake.ts'

self.onmessage = (event: MessageEvent<{ id: number; input: BakeInput }>) => {
  const result = bakeScene(event.data.input)
  self.postMessage({ id: event.data.id, result }, { transfer: [result.positions.buffer, result.surface.buffer, result.indices.buffer, result.nodes.buffer, result.triangles.buffer, result.dataPixels.buffer, result.slotPixels.buffer] })
}
