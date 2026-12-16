import * as THREE from 'three'
import { group, mesh, studs } from '../../kit/bricks.ts'
import { cylinder, merge, roundedBox } from '../../kit/geometry.ts'
import { plastic } from '../../kit/materials.ts'
import { decalTiles, tileTexture, visibleWithControl } from './common.ts'

export class DecalBook extends THREE.Group {
  private readonly cover = group('decal cover', { ry: Math.PI })
  private readonly spreads: THREE.Group[] = []
  private progress = 0

  constructor() {
    super()
    this.name = 'decal book'
    const yellow = plastic('#ffce00', { roughness: 0.32 })
    const blue = plastic('#1839bc')
    const paper = plastic('#fffae8', { roughness: 0.8, clearcoat: 0 })
    this.add(mesh(cylinder(0.055, 1.04, 0.012), blue, { y: -0.52 }, 'spine'), this.cover)
    this.cover.add(mesh(merge(studs(2, 3, 0.15, { scale: 1.04 })), yellow, { x: 0.4, rx: Math.PI / 2 }))
    for (const side of [-1, 1]) {
      const page = group('page', { x: side * 0.4 })
      page.add(mesh(roundedBox(0.76, 1.05, 0.05, 0.016), yellow, { z: 0.125 }))
      page.add(mesh(roundedBox(0.735, 1.03, 0.055, 0.01), paper, { z: 0.073 }))
      page.add(mesh(roundedBox(0.715, 0.995, 0.008, 0.003), blue, { z: 0.047 }))
      const states = side === 1 ? [1, 3] : [2, 4]
      for (const [control, first] of [
        ['Decals_Ctl', 97],
        ['Decals_Ctl1', 112],
        ['Decals_Ctl2', 127],
      ] as const) {
        const textures = states.map(state => tileTexture(`/org/copter/${first + (state - 1) * 3}.png`, { aspect: 2, flipY: true, pad: 0.04 }))
        const tiles = visibleWithControl(decalTiles({ control, states, textures, tileWidth: 0.66, tileHeight: 0.42, columns: 1, gap: 0.055 }), control)
        tiles.position.z = 0.013
        page.add(tiles)
        this.spreads.push(tiles)
      }
      const binding = side === 1 ? this.cover : this
      binding.add(page)
    }
  }

  public update(delta: number): void {
    const opening = this.spreads.some(tiles => tiles.visible)
    this.progress = THREE.MathUtils.clamp(this.progress + (opening ? delta : -delta) / 0.35, 0, 1)
    this.cover.rotation.y = THREE.MathUtils.lerp(Math.PI, 0.08, THREE.MathUtils.smoothstep(this.progress, 0, 1))
  }
}
