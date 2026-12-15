import * as THREE from 'three'
import { group, mesh } from '../../kit/bricks.ts'
import { cone, cylinder, extrude, lathe, merge, polygon, reusedGeometry, roundedBox, sweep, tube } from '../../kit/geometry.ts'
import { plastic } from '../../kit/materials.ts'

type Tool = 'screwdriver' | 'hammer' | 'ring wrench' | 'open wrench' | 'drill' | 'oil can'

export const wrenchJaw = (): THREE.BufferGeometry =>
  reusedGeometry('wrench jaw', () => {
    const jaw = new THREE.Shape()
    jaw.moveTo(-0.027, -0.15)
    jaw.bezierCurveTo(-0.027, -0.1, -0.115, -0.097, -0.115, 0)
    jaw.quadraticCurveTo(-0.115, 0.058, -0.065, 0.094)
    jaw.lineTo(-0.065, -0.026)
    jaw.lineTo(0, -0.064)
    jaw.lineTo(0.065, -0.026)
    jaw.lineTo(0.065, 0.094)
    jaw.quadraticCurveTo(0.115, 0.058, 0.115, 0)
    jaw.bezierCurveTo(0.115, -0.097, 0.027, -0.1, 0.027, -0.15)
    jaw.closePath()
    return extrude(jaw, 0.054, 0.008, 8).translate(0, 0, -0.027)
  })

const handTool = (name: Exclude<Tool, 'drill' | 'oil can'>): THREE.BufferGeometry =>
  reusedGeometry(name, () => {
    const parts = [cylinder(0.044, 0.31, 0.01, 16).translate(0, -0.235, 0), cone(0.044, 0.023, 0.04, 0.004, 16).translate(0, 0.07, 0)]
    for (const y of [-0.235, -0.17, -0.12, 0.055]) {
      parts.push(cylinder(0.049, 0.023, 0.004, 16).translate(0, y, 0))
    }
    if (name === 'screwdriver') {
      parts.push(cylinder(0.018, 0.225, 0.003, 12).translate(0, 0.1, 0), roundedBox(0.055, 0.075, 0.022, 0.006, 1).translate(0, 0.34, 0))
    } else if (name === 'hammer') {
      const head = polygon([
        [-0.145, -0.015],
        [-0.076, 0.034],
        [0.128, 0.034],
        [0.128, -0.034],
        [-0.076, -0.034],
      ])
      parts.push(cylinder(0.023, 0.23, 0.003, 12).translate(0, 0.1, 0), extrude(head, 0.074, 0.007).translate(0, 0.334, -0.037), roundedBox(0.044, 0.086, 0.09, 0.01, 1).translate(0.114, 0.334, 0))
    } else if (name === 'ring wrench') {
      parts.push(
        cone(0.023, 0.036, 0.078, 0.005, 16).translate(0, 0.1, 0),
        tube(0.116, 0.076, 0.054, 0.008, 28)
          .rotateX(Math.PI / 2)
          .translate(0, 0.26, -0.027),
      )
    } else {
      parts.push(cylinder(0.023, 0.085, 0.004, 12).translate(0, 0.1, 0), wrenchJaw().rotateZ(-0.25).translate(0.035, 0.282, 0))
    }
    return merge(parts)
  })

const drill = (): THREE.Group => {
  const result = group('drill')
  const body = plastic('#48494b')
  const steel = plastic('#94989b')
  const grip = polygon([
    [-0.115, 0.18],
    [0.064, 0.18],
    [0.064, -0.135],
    [-0.052, -0.135],
    [-0.052, 0.09],
  ])
  result.add(mesh(extrude(grip, 0.105, 0.014), body, { z: -0.0525 }))
  const barrel = group('barrel', { x: 0.012, y: 0.212, rz: -0.22 })
  barrel.add(mesh(roundedBox(0.42, 0.17, 0.15, 0.036, 2), body, { x: -0.16 }))
  barrel.add(mesh(cone(0.064, 0.032, 0.085, 0.008, 16), body, { x: -0.355, rz: Math.PI / 2 }))
  barrel.add(mesh(cylinder(0.014, 0.235, 0.004, 10), steel, { x: -0.436, rz: Math.PI / 2 }))
  for (const side of [-1, 1]) {
    barrel.add(mesh(roundedBox(0.078, 0.03, 0.01, 0.004, 1), steel, { x: -0.19, z: side * 0.075 }))
  }
  result.add(barrel)
  return result
}

export const oilCan = (color: string): THREE.Group => {
  const result = group('oil can')
  const metal = plastic(color, { roughness: 0.35 })
  const body = reusedGeometry('oil can', () => {
    const tank = lathe(
      [
        [0, 0],
        [0.095, 0],
        [0.095, 0.047],
        [0.122, 0.054],
        [0.122, 0.078],
        [0.067, 0.26],
        [0.063, 0.29],
        [0, 0.29],
      ],
      32,
    )
    const handle = polygon([
      [-0.27, 0.056],
      [-0.235, 0.313],
      [-0.02, 0.313],
      [-0.02, 0.258],
      [-0.18, 0.258],
      [-0.203, 0.056],
    ])
    const lever = polygon([
      [-0.024, 0.296],
      [-0.096, 0.348],
      [-0.25, 0.348],
      [-0.25, 0.375],
      [-0.084, 0.375],
      [0.023, 0.303],
    ])
    const spout = sweep([new THREE.Vector3(0, 0.294, 0), new THREE.Vector3(0.276, 0.348, 0), new THREE.Vector3(0.34, 0.35, 0), new THREE.Vector3(0.39, 0.315, 0)], 0.015, 20, 10)
    return merge([tank, extrude(handle, 0.07, 0.008).translate(0, 0, -0.035), extrude(lever, 0.05, 0.006).translate(0, 0, -0.025), cylinder(0.079, 0.056, 0.009, 20).translate(0, 0.267, 0), spout])
  })
  result.add(mesh(body, metal))
  return result
}

export const toolRail = (tools: Tool[]): THREE.Group => {
  const result = group('tool rail')
  const width = tools.length * 0.28
  const steel = plastic('#444548', { roughness: 0.44 })
  result.add(mesh(roundedBox(width, 0.11, 0.084, 0.012, 1), plastic('#f4b400'), { z: 0.042 }))
  for (const [n, name] of tools.entries()) {
    const x = (n + 0.5) * 0.28 - width / 2
    result.add(mesh(roundedBox(0.105, 0.12, 0.077, 0.014, 1), steel, { x, z: 0.104 }))
    if (name === 'oil can') {
      const can = oilCan('#494b4e')
      can.position.set(x + 0.224, -0.208, 0.17)
      result.add(can)
    } else if (name === 'drill') {
      const tool = drill()
      tool.position.set(x, 0, 0.182)
      result.add(tool)
    } else {
      result.add(mesh(handTool(name), steel, { x, z: 0.169 }, name))
    }
  }
  return result
}

export const toolRack = (): THREE.Group => {
  const result = group('tool rack')
  const top = toolRail(['screwdriver', 'hammer', 'ring wrench'])
  top.position.y = 0.65
  result.add(top, toolRail(['drill', 'open wrench', 'oil can']))
  return result
}
