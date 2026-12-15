import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { box, cylinder, extrude, lathe, merge, roundedBox, roundedRect, transform, tube } from '../../kit/geometry.ts'
import { emissive, glass, paint, plastic } from '../../kit/materials.ts'
import { HALL_FLOOR } from './layout.ts'
import { holePath } from './parts.ts'

const STAND_HEIGHT = 1.4
const FRONT = -0.36
const FACING = -Math.PI / 2

const pedestal = (): THREE.Mesh => {
  const shape = roundedBox(1.12, STAND_HEIGHT, 0.89, 0.025)
  const positions = shape.getAttribute('position')
  for (let n = 0; n < positions.count; ++n) {
    const scale = 1 + 0.53 * (0.5 - positions.getY(n) / STAND_HEIGHT)
    positions.setX(n, positions.getX(n) * scale)
    positions.setZ(n, positions.getZ(n) * scale)
  }
  shape.computeVertexNormals()
  return mesh(shape, paint('#49484a', 0.72), { y: STAND_HEIGHT / 2 }, 'radio pedestal')
}

const cabinet = (): THREE.Group => {
  const shell = group('walnut cabinet')
  const wood = plastic('#92421c', { roughness: 0.43, clearcoat: 0.38 })
  const edge = plastic('#60260e', { roughness: 0.37 })
  const profile = new THREE.Shape()
  profile.moveTo(-0.47, 0.05)
  profile.lineTo(-0.47, 1.29)
  profile.bezierCurveTo(-0.47, 1.45, -0.23, 1.52, 0, 1.52)
  profile.bezierCurveTo(0.23, 1.52, 0.47, 1.45, 0.47, 1.29)
  profile.lineTo(0.47, 0.05)
  profile.closePath()
  for (let n = -2; n <= 2; ++n) {
    const bottom = [0.76, 0.69, 0.51][Math.abs(n)]
    const top = 1.35 - n * n * 0.012
    profile.holes.push(holePath(roundedRect(0.098, top - bottom, 0.04, n * 0.135, (top + bottom) / 2), 5))
  }
  shell.add(mesh(extrude(profile, 0.72, 0.014, 12), wood, { z: FRONT }, 'slotted speaker grille'))
  shell.add(mesh(roundedBox(0.95, 0.074, 0.73, 0.025), edge, { y: 0.037 }, 'cabinet foot'))
  shell.add(mesh(box(0.68, 0.91, 0.58), paint('#100b09', 0.98), { y: 0.92, z: 0.002 }, 'recessed speaker'))
  const wires: THREE.BufferGeometry[] = []
  for (let n = 0; n < 26; ++n) {
    wires.push(transform(box(0.66, 0.006, 0.006), { y: 0.51 + n * 0.033, z: FRONT + 0.07 }))
  }
  shell.add(mesh(merge(wires), paint('#392116', 0.8), {}, 'speaker mesh'))
  return shell
}

const tuningDial = (pressed: Map<string, THREE.Object3D>): THREE.Group => {
  const dial = group('tuning dial', { y: 0.51, z: FRONT })
  const brass = plastic('#e39a12', { roughness: 0.24, clearcoat: 0.55 })
  dial.add(mesh(cylinder(0.25, 0.039, 0.012, 48), plastic('#54230e'), { rx: FACING }, 'dial housing'))
  dial.add(mesh(tube(0.224, 0.173, 0.071, 0.015, 48), brass, { rx: FACING, z: -0.025 }, 'brass bezel'))
  const face = cylinder(0.177, 0.012, 0.003, 48)
  const off = mesh(face, paint('#d6aa52'), { rx: FACING, z: -0.039 }, 'unlit dial')
  const on = mesh(face, emissive('#ffcf50', 2.4), { rx: FACING, z: -0.039 }, 'lit dial')
  on.visible = false
  pressed.set('Radio_Ctl', on)
  pressed.set('Radio_Ctl:off', off)
  dial.add(off, on)
  const marks: THREE.BufferGeometry[] = []
  for (let n = 0; n <= 20; ++n) {
    const angle = ((n - 10) * Math.PI) / 15
    const length = n % 5 === 0 ? 0.046 : 0.025
    const radius = 0.154 - length / 2
    marks.push(transform(box(0.009, length, 0.005), { x: -Math.sin(angle) * radius, y: Math.cos(angle) * radius, z: -0.054, rz: angle }))
  }
  dial.add(mesh(merge(marks), paint('#512307'), {}, 'station marks'))
  dial.add(mesh(roundedBox(0.017, 0.174, 0.01, 0.004, 1), plastic('#aa1c08'), { x: 0.023, y: 0.04, z: -0.064, rz: -Math.PI / 6 }, 'tuning needle'))
  dial.add(mesh(cylinder(0.028, 0.016, 0.005, 20), brass, { z: -0.06, rx: FACING }, 'needle pivot'))
  const dome = new THREE.SphereGeometry(0.176, 32, 8, 0, Math.PI * 2, 0, Math.PI / 2)
  const lens = mesh(dome, glass('#ffe5a0', 0.13), { z: -0.083, rx: FACING, sy: 0.15 }, 'dial glass')
  lens.castShadow = false
  dial.add(lens)
  return dial
}

const knobs = (): THREE.Mesh => {
  const knob = lathe(
    [
      [0, 0],
      [0.105, 0],
      [0.105, 0.028],
      [0.125, 0.043],
      [0.125, 0.097],
      [0.12, 0.112],
      [0.104, 0.123],
      [0.084, 0.127],
      [0, 0.13],
    ],
    32,
  )
  const pair = [-0.31, 0.31].map(x => transform(knob.clone(), { x, y: 0.198, z: FRONT, rx: FACING }))
  return mesh(merge(pair), plastic('#ffbe0a', { roughness: 0.25, clearcoat: 0.5 }), {}, 'radio knobs')
}

export const buildRadio = (controls: Map<string, THREE.Object3D>, pressed: Map<string, THREE.Object3D>): THREE.Group => {
  const radio = group('Radio_Ctl', { y: STAND_HEIGHT, s: 0.96 }, [cabinet(), tuningDial(pressed), knobs()])
  controls.set('Radio_Ctl', radio)
  return group('radio stand', { x: 8.27, y: HALL_FLOOR, z: 1.45, ry: 0.88 }, [pedestal(), radio])
}
