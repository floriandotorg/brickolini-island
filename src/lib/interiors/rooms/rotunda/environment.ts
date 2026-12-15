import * as THREE from 'three'
import { hallToView, viewToHall } from './layout.ts'
import type { RotundaView } from './view-camera.ts'

interface HallCapture {
  target: Promise<THREE.WebGLRenderTarget | null>
  view: RotundaView
  users: number
}

const captures = new Map<number, HallCapture>()

export const shareHallEnvironment = (act: number, view: RotundaView, capture: () => HallCapture['target']) => {
  const entry = captures.get(act) ?? { view, target: capture(), users: 0 }
  captures.set(act, entry)
  ++entry.users
  const transform = hallToView(view).multiply(viewToHall(entry.view))
  const rotation = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().extractRotation(transform))
  const release = (): void => {
    if (--entry.users === 0) {
      captures.delete(act)
      void entry.target.then(
        target => target?.dispose(),
        () => {},
      )
    }
  }
  return { target: entry.target, rotation, release }
}
