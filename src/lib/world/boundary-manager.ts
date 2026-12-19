import * as THREE from 'three'
import type { Boundary, Edge } from '../assets/boundary'
import type { Roi3D } from '../assets/model'
import { getSpawnLocation, type SpawnLocation } from '../assets/spawn-location'
import { engine } from '../engine'
import { passedTriggers, type TriggerBoundary } from '../path-triggers.ts'
import { BoundaryRaycastIndex, nearestOutline } from './boundary-raycast.ts'
import type { World } from './world'

const flagsColor = (edge: { flags: number }): string => {
  const red = edge.flags & 0b001 ? 'ff' : '00'
  const green = edge.flags & 0b010 ? 'ff' : '00'
  const blue = edge.flags & 0b100 ? 'ff' : '00'
  return `#${red}${green}${blue}`
}

type BoundaryTrigger = { flags: number; projection: number; name: string; data: number }

export type BoundaryGraphNode = {
  boundary: Boundary
  neighbors: { node: BoundaryGraphNode; edge: Edge }[]
  cost: { parent: BoundaryGraphNode; cost: number } | null
}

export type BoundaryGraph = Map<Boundary, BoundaryGraphNode>

export class BoundaryManager {
  private _boundaries: Boundary[] = []
  private _meshToBoundary = new Map<THREE.Mesh, { boundary: Boundary; debugMesh: THREE.Mesh | null }>()
  private _wallGroup = new THREE.Group()
  private _boundaryGroup = new THREE.Group()
  private _boundaryIndex = new BoundaryRaycastIndex([])
  private readonly _triggerBoundaries = new WeakMap<Boundary, TriggerBoundary<BoundaryTrigger>>()

  private _triggerListeners: Array<(name: string, data: number, direction: 'inbound' | 'outbound', roi: Roi3D | null) => void> = []

  public onTrigger(listener: (name: string, data: number, direction: 'inbound' | 'outbound', roi: Roi3D | null) => void): void {
    this._triggerListeners.push(listener)
  }

  constructor(private readonly _world: World) {}

  public loadBoundaries(boundaries: Boundary[]): void {
    this._boundaries = boundaries
    this._outlines = null

    for (const boundary of this._boundaries) {
      const mesh = boundary.createMesh()
      this._boundaryGroup.add(mesh)
      this._meshToBoundary.set(mesh, { boundary, debugMesh: null })

      for (let n = 0; n < boundary.edges.length; ++n) {
        const edge = boundary.edges[n]

        if (!(edge.flags & 0x03)) {
          const p0 = edge.pointA.clone().sub(new THREE.Vector3(0, 1, 0))
          const p1 = edge.pointB.clone().sub(new THREE.Vector3(0, 1, 0))
          const p2 = edge.pointB.clone().add(new THREE.Vector3(0, 2, 0))
          const p3 = edge.pointA.clone().add(new THREE.Vector3(0, 2, 0))

          const geometry = new THREE.BufferGeometry()
          geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z, p0.x, p0.y, p0.z]), 3))
          geometry.computeVertexNormals()

          const material = new THREE.MeshStandardMaterial({ visible: false })
          const wall = new THREE.Mesh(geometry, material)

          this._wallGroup.add(wall)
        }
      }
    }
    this._boundaryIndex = new BoundaryRaycastIndex(this._boundaryGroup.children.filter(child => child instanceof THREE.Mesh))
    this._world.whenDebugging(() => {
      for (const [mesh, entry] of this._meshToBoundary) {
        const debugMesh = mesh.clone()
        debugMesh.position.y += 0.01
        this._world.debugDrawDebugMesh(debugMesh, flagsColor(entry.boundary))
        entry.debugMesh = debugMesh
        this._world.debugDrawText(entry.boundary.edges[0].pointA.clone().add(new THREE.Vector3(1, 1, 1)), entry.boundary.name, 'white')
        for (const edge of entry.boundary.edges) {
          this._world.debugDrawArrow(edge.pointA, edge.pointB, flagsColor(edge))
        }
      }
    })
  }

  public get boundaries(): readonly Boundary[] {
    return this._boundaries
  }

  public get walls(): THREE.Group {
    return this._wallGroup
  }

  public generateGraph(): BoundaryGraph {
    const graph: BoundaryGraph = new Map()

    for (const boundary of this._boundaries) {
      graph.set(boundary, { boundary, neighbors: [], cost: null })
    }

    for (const boundary of this._boundaries) {
      const node = graph.get(boundary)
      if (node == null) {
        continue
      }
      for (const edge of boundary.edges) {
        if (edge.faceA != null && edge.faceB != null) {
          const neighbor = edge.faceA === boundary ? edge.faceB : edge.faceA
          const neighborNode = graph.get(neighbor)
          if (neighborNode != null && !node.neighbors.some(n => n.node === neighborNode)) {
            node.neighbors.push({ node: neighborNode, edge })
          }
        }
      }
    }

    return graph
  }

  public getBoundary(boundaryName: string): Boundary | null {
    return this._boundaries.find(b => b.name?.toLowerCase() === boundaryName.toLowerCase()) ?? null
  }

  public getObjectPlacementFromLocation(location: SpawnLocation): {
    position: THREE.Vector3
    quaternion: THREE.Quaternion
    boundary: Boundary
    destinationEdge: Edge
  } {
    const locationPosition = getSpawnLocation(location).position
    return this.getObjectPlacement(locationPosition.boundaryName, locationPosition.source, locationPosition.sourceScale, locationPosition.destination, locationPosition.destinationScale)
  }

  public getObjectPlacement(
    boundaryName: string,
    src: number,
    srcScale: number,
    dst: number,
    dstScale: number,
  ): {
    position: THREE.Vector3
    quaternion: THREE.Quaternion
    boundary: Boundary
    destinationEdge: Edge
  } {
    const boundary = this.getBoundary(boundaryName)
    if (boundary == null) {
      throw new Error(`Boundary ${boundaryName} not found`)
    }
    const { matrix, destinationEdge } = boundary.getActorPlacement(src, srcScale, dst, dstScale)
    const position = new THREE.Vector3()
    const quaternion = new THREE.Quaternion()
    const scale = new THREE.Vector3()
    matrix.decompose(position, quaternion, scale)
    if (scale.x > 1.001 || scale.x < 0.9999 || scale.y > 1.001 || scale.y < 0.9999 || scale.z > 1.001 || scale.z < 0.9999) {
      throw new Error('Object scale must be 1')
    }
    return { position, quaternion, boundary, destinationEdge }
  }

  public getBoundaryFromPosition(position: THREE.Vector3): Boundary | null {
    const downRay = new THREE.Raycaster(position, new THREE.Vector3(0, -1, 0), 0, 1000)
    const hit = this._boundaryIndex.intersect(downRay)[0]
    if (hit == null || !(hit.object instanceof THREE.Mesh)) {
      return null
    }
    return this._meshToBoundary.get(hit.object)?.boundary ?? null
  }

  public getNearestBoundary(position: THREE.Vector3, reach: number): Boundary | null {
    const below = this.getBoundaryFromPosition(position)
    if (below != null) {
      return below
    }
    this._outlines ??= this._boundaries.map(boundary => ({ boundary, points: boundary.edges.map(edge => edge.getCWVertex(boundary)) }))
    return nearestOutline(this._outlines, position, reach)?.boundary ?? null
  }

  private _outlines: { boundary: Boundary; points: THREE.Vector3[] }[] | null = null

  public ignoreTriggerDirection = false

  private _boundaryBelow(position: THREE.Vector3): { boundary: Boundary; debugMesh: THREE.Mesh | null } | null {
    const downRay = new THREE.Raycaster(position.clone().add(new THREE.Vector3(0, 0.01, 0)), new THREE.Vector3(0, -1, 0), 0, 1000)
    const hit = this._boundaryIndex.intersect(downRay)[0]
    return hit?.object instanceof THREE.Mesh ? (this._meshToBoundary.get(hit.object) ?? null) : null
  }

  private _triggerBoundary(boundary: Boundary): TriggerBoundary<BoundaryTrigger> {
    const cached = this._triggerBoundaries.get(boundary)
    if (cached != null) {
      return cached
    }
    const created = {
      origin: boundary.edges[0].getCCWVertex(boundary),
      direction: boundary.direction ?? null,
      triggers: boundary.triggers.map(trigger => ({ flags: trigger.struct.flags, projection: trigger.triggerProjection, name: trigger.struct.name, data: trigger.data })),
    }
    this._triggerBoundaries.set(boundary, created)
    return created
  }

  public update(fromPos: THREE.Vector3, toPos: THREE.Vector3, roi: Roi3D | null): void {
    const below = this._boundaryBelow(fromPos)
    if (engine.debugMode && below?.debugMesh != null) {
      for (const other of this._meshToBoundary.values()) {
        if (other.debugMesh != null) {
          other.debugMesh.visible = false
        }
      }
      below.debugMesh.visible = true
    }
    const boundaries = [below?.boundary, fromPos.distanceToSquared(toPos) > 0 ? this._boundaryBelow(toPos)?.boundary : null].filter((boundary): boundary is Boundary => boundary != null && boundary.triggers.length > 0)
    for (const { trigger, direction } of passedTriggers(
      boundaries.map(boundary => this._triggerBoundary(boundary)),
      fromPos,
      toPos,
      roi == null,
      this.ignoreTriggerDirection,
    )) {
      for (const listener of this._triggerListeners) {
        listener(trigger.name, trigger.data, direction, roi)
      }
    }
  }
}
