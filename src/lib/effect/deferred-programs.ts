import type * as THREE from 'three'

const PENDING = Symbol('program-pending')

export type SkipKind = 'scene' | 'pass' | 'shadow'

let kind: SkipKind | null = null
const skipped: Record<SkipKind, Set<THREE.WebGLProgram>> = { scene: new Set(), pass: new Set(), shadow: new Set() }
const installed = new WeakSet<THREE.WebGLRenderer>()
let skips = 0
let shadowPass = false

const defer = (program: THREE.WebGLProgram): void => {
  ++program.usedTimes
  const getUniforms = program.getUniforms.bind(program)
  let used = false
  program.getUniforms = () => {
    if (!used) {
      if (kind != null) {
        skipped[shadowPass ? 'shadow' : kind].add(program)
        ++skips
        throw PENDING
      }
      used = true
    }
    return getUniforms()
  }
}

export const deferProgramUse = (renderer: THREE.WebGLRenderer): void => {
  const programs = renderer.info.programs
  if (installed.has(renderer) || programs == null || !renderer.extensions.has('KHR_parallel_shader_compile')) {
    return
  }
  installed.add(renderer)
  for (const program of programs) {
    defer(program)
  }
  const push = programs.push.bind(programs)
  programs.push = (...added) => {
    for (const program of added) {
      defer(program)
    }
    return push(...added)
  }
  const draw = renderer.renderBufferDirect.bind(renderer)
  renderer.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
    if (kind == null) {
      draw(camera, scene, geometry, material, object, group)
      return
    }
    const outer = shadowPass
    shadowPass = scene == null
    try {
      draw(camera, scene, geometry, material, object, group)
    } catch (error) {
      if (error !== PENDING) {
        throw error
      }
    } finally {
      shadowPass = outer
    }
  }
}

const withKind = <T>(next: SkipKind | null, render: () => T): T => {
  const previous = kind
  kind = next
  try {
    return render()
  } finally {
    kind = previous
  }
}

let waiting = 0

export const skippingUnusedPrograms = <T>(next: SkipKind, render: () => T): T => (waiting > 0 ? render() : withKind(next, render))

export const waitingForPrograms = <T>(render: () => T): T => {
  ++waiting
  try {
    return withKind(null, render)
  } finally {
    --waiting
  }
}

export const withoutLinkWaits = <T>(render: () => T): T => skippingUnusedPrograms('pass', render)

export const resetSkippedPrograms = (): void => {
  skipped.scene.clear()
  skipped.pass.clear()
  skipped.shadow.clear()
}

export const awaitedPrograms = (): THREE.WebGLProgram[] => [...skipped.scene, ...skipped.pass, ...skipped.shadow]

export const skippedPrograms = (which: SkipKind): number => skipped[which].size

export const programSkips = (): number => skips
