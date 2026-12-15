import * as THREE from 'three'
import { brickGeometry, group, mesh } from '../../kit/bricks.ts'
import { box, cylinder, extrude, polygon, roundedBox, sweep } from '../../kit/geometry.ts'
import { plastic } from '../../kit/materials.ts'

const smooth = THREE.MathUtils.smoothstep
const oval = (x: number, y: number, z: number) => new THREE.SphereGeometry(1, 24, 16).scale(x, y, z)
const fin = (points: [number, number][]) => extrude(polygon(points), 0.045, 0.012).translate(0, 0, -0.0225)

const shark = (scale: number, depth: number, height: number, speed: number, start: number) => {
  const skin = plastic('#526f89')
  const body = group('shark', { s: scale, z: depth })
  body.add(mesh(oval(0.78, 0.235, 0.24), skin))
  body.add(mesh(oval(0.67, 0.137, 0.215), plastic('#b7d9de'), { x: -0.07, y: -0.112 }))
  body.add(
    mesh(
      fin([
        [-0.18, 0.18],
        [0.14, 0.55],
        [0.12, 0.33],
        [0.25, 0.16],
      ]),
      skin,
    ),
  )
  const tail = group('tail', { x: 0.5 })
  tail.add(mesh(oval(0.35, 0.115, 0.12), skin, { x: 0.22 }))
  tail.add(
    mesh(
      fin([
        [0.38, 0],
        [0.8, 0.39],
        [0.67, 0.03],
        [0.78, -0.245],
      ]),
      skin,
    ),
  )
  body.add(tail)
  const jaw = group('jaw', { x: -0.34, y: -0.12 })
  jaw.add(mesh(oval(0.203, 0.06, 0.164), plastic('#d9edf0'), { x: -0.16 }))
  jaw.add(mesh(oval(0.195, 0.035, 0.155), plastic('#501b32'), { x: -0.16, y: 0.04 }))
  body.add(jaw)
  for (const sign of [-1, 1]) {
    body.add(
      mesh(
        fin([
          [-0.2, 0],
          [0.26, 0.42],
          [0.17, 0],
        ]),
        skin,
        { z: sign * 0.17, y: -0.08, rx: sign * 1.94 },
      ),
    )
    body.add(mesh(oval(0.046, 0.046, 0.032), plastic('black'), { x: -0.52, y: 0.045, z: sign * 0.177 }))
    for (let n = 0; n < 3; ++n) {
      body.add(mesh(box(0.014, 0.105, 0.013), plastic('#19384c'), { x: -0.32 + n * 0.044, z: sign * (0.218 + n * 0.006), rz: 0.2 }))
      jaw.add(mesh(new THREE.ConeGeometry(0.023, 0.058, 6), plastic('white'), { x: -0.26 + 0.065 * n, y: 0.075, z: sign * 0.13 }))
    }
  }
  const pose = (t: number): void => {
    body.position.x = start - speed * t
    body.position.y = height + Math.sin(t * 3) * 0.085
    body.rotation.y = Math.sin(t * 6) * 0.14
    tail.rotation.y = 0.65 * Math.sin(t * 6 - 1)
    jaw.rotation.z = 0.24 + 0.21 * Math.sin(t * 5)
  }
  return { body, pose }
}

const swimmer = () => {
  const skin = plastic('#f4ba22')
  const hair = plastic('#172131')
  const suit = plastic('#ad7139')
  const body = group('swimmer')
  body.add(
    mesh(
      extrude(
        polygon([
          [-0.22, 0],
          [0.22, 0],
          [0.165, 0.41],
          [-0.165, 0.41],
        ]),
        0.25,
        0.02,
      ),
      skin,
      { z: -0.125 },
    ),
  )
  body.add(mesh(roundedBox(0.42, 0.095, 0.27, 0.018), suit, { y: -0.05 }))
  const head = group('head', { y: 0.42 })
  head.add(mesh(cylinder(0.16, 0.32, 0.034), skin))
  head.add(mesh(oval(0.187, 0.13, 0.19), hair, { y: 0.29, z: -0.02 }))
  head.add(mesh(roundedBox(0.334, 0.2, 0.16, 0.05), hair, { y: 0.19, z: -0.092 }))
  head.add(mesh(new THREE.TorusGeometry(0.046, 0.009, 8, 20, Math.PI), hair, { y: 0.099, z: 0.157, rz: Math.PI }))
  body.add(head)
  const limbs = [-1, 1].map(sign => {
    head.add(mesh(oval(0.015, 0.021, 0.012), hair, { x: sign * 0.059, y: 0.167, z: 0.148 }))
    const arm = group('arm', { x: sign * 0.235, y: 0.33 })
    arm.add(mesh(roundedBox(0.13, 0.39, 0.155, 0.055), skin, { y: -0.132, z: 0.04, rx: -0.24 }))
    arm.add(mesh(new THREE.TorusGeometry(0.064, 0.029, 10, 24, 4.6), skin, { y: -0.37, z: 0.114, ry: Math.PI / 2, rz: -0.6 }))
    const leg = group('leg', { x: 0.107 * sign, y: -0.1 })
    leg.add(mesh(roundedBox(0.201, 0.38, 0.23, 0.023), suit, { y: -0.17 }))
    leg.add(mesh(roundedBox(0.201, 0.105, 0.31, 0.013), suit, { y: -0.33, z: 0.04 }))
    body.add(arm, leg)
    return { arm, leg, sign }
  })
  const pose = (t: number): void => {
    const dive = smooth(t, 1.1, 3.35)
    const ascent = smooth(t, 4.85, 6.35)
    const swim = 1 - dive + ascent
    body.position.set(-0.2 * Math.sin(t * 2), 0.49 + 3.5 * swim, -2.52 + 0.25 * dive)
    body.rotation.set(2.84 * (1 - smooth(t, 1.92, 3.36)) - 0.3 * ascent, -0.6 + 3.6 * smooth(t, 3.4, 5.2), 0.25 * Math.sin(4 * t) * swim)
    head.rotation.y = Math.sin(t * 5) * 0.54
    for (const { arm, leg, sign } of limbs) {
      arm.rotation.x = -swim * 2.85 + sign * Math.sin(7 * t) * 0.45
      leg.rotation.x = sign * Math.cos(9 * t) * (0.19 + swim * 0.46)
    }
  }
  return { body, pose }
}

export const reef = () => {
  const root = group('second floor reef')
  const water = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 vUv; void main(){gl_FragColor=vec4(mix(vec3(.004,.027,.087),vec3(.06,.57,.76),smoothstep(.15,.83,vUv.y)),1.);}',
  })
  root.add(mesh(new THREE.PlaneGeometry(19, 16), water, { z: -8.5, y: 1.3 }))
  root.add(mesh(box(16, 0.2, 7.5), plastic('#958d6b'), { y: -0.13, z: -4.8 }))
  for (const sign of [-1, 1]) {
    root.add(mesh(brickGeometry(6, 9, 1, { scale: 0.79 }), plastic('#bfb883'), { x: sign * 1.65, y: -0.095, z: -2.83 }))
    for (let n = 0; n < 8; ++n) {
      const rock = mesh(new THREE.DodecahedronGeometry(0.38 + n * 0.058), plastic(n % 2 ? '#38566a' : '#406473'), { x: sign * (1.6 + 0.43 * Math.cos(n)), z: -2.8 - n * 0.53, ry: n })
      rock.scale.y = 1.35 + Math.sin(n)
      root.add(rock)
      const blade = [0, 1, 2, 3, 4].map(step => new THREE.Vector3(Math.sin(n + step * 1.65) * 0.082, step * (0.09 + n * 0.018), 0))
      root.add(mesh(sweep(blade, 0.037, 24, 6), plastic(n % 2 ? '#167f69' : '#31ac81'), { x: sign * (0.83 + 0.19 * Math.sin(n)), z: -2.1 - n * 0.6 }))
    }
  }
  const cast = [shark(0.96, -1.68, 0.55, 1.68, 9.3), shark(0.72, -4.1, 1.7, 0.91, 3.3), shark(0.59, -5.3, 1.17, 0.77, 1.5), swimmer()]
  root.add(...cast.map(actor => actor.body))
  const rays = [0, 1].map(n => {
    const ray = group('ray', { z: -3.2 - n * 2 })
    const skin = plastic('#253853')
    ray.add(mesh(oval(0.32, 0.09, 0.17), skin), mesh(oval(0.39, 0.024, 0.025), skin, { x: -0.55 }))
    const wings = [-1, 1].map(sign =>
      mesh(
        fin([
          [-0.25, 0],
          [0.27, 0],
          [-0.18, 0.54],
        ]),
        skin,
        { z: sign * 0.08 },
      ),
    )
    ray.add(...wings)
    root.add(ray)
    return (t: number): void => {
      ray.position.set(t * 1.25 - 3 - n * 2.3, 0.72 + n * 1.42 + Math.sin(t * 3) * 0.14, ray.position.z)
      wings[0].rotation.x = 1.57 + Math.sin(t * 5) * 0.44
      wings[1].rotation.x = -wings[0].rotation.x
    }
  })
  const bubbles = new THREE.InstancedMesh(oval(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#b0eeff', transparent: true, opacity: 0.42, depthWrite: false }), 48)
  bubbles.frustumCulled = false
  root.add(bubbles)
  const matrix = new THREE.Matrix4()
  const pose = (t: number): void => {
    for (const actor of cast) {
      actor.pose(t)
    }
    for (const move of rays) {
      move(t)
    }
    for (let n = 0; n < bubbles.count; ++n) {
      const radius = 0.009 + (n % 5) * 0.005
      bubbles.setMatrixAt(n, matrix.makeScale(radius, radius, radius).setPosition(1.1 * Math.sin(n * 7) + 0.12 * Math.cos(t * 4 + n), (t * 0.81 + n * 1.39) % 4, -2 - (n % 4)))
    }
    bubbles.instanceMatrix.needsUpdate = true
  }
  return { root, pose }
}
