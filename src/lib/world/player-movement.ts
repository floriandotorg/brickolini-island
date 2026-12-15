import * as THREE from 'three'
import type { Boundary } from '../assets/boundary'
import { engine } from '../engine'
import { updateRaycastMatrices } from '../matrix-cache.ts'
import { getSettings } from '../settings'
import { isTwoWheeler, type VehicleType } from '../vehicle-types.ts'
import { intersectVisible } from '../visible-raycast.ts'
import type { BoundaryManager } from './boundary-manager'
import { walkAndSlide } from './ground-movement.ts'
import { MouseLook, planarMovement } from './mouse-navigation.ts'
import { NAV_REFERENCE_TICK_HZ, NavController } from './nav-controller.ts'
import { locatePath, moveOnPath, walkOnPath } from './path-movement.ts'
import { limitClimb, MAX_CLIMB_SLOPE } from './slope-limit.ts'
import { hasRoadSteering, rollingVelocity, vehicleSteering } from './vehicle-steering.ts'
import { isWaterSurface } from './water.ts'

const CAM_HEIGHT = 1.25
const MAX_ROT_VEL = 80
const MAX_LINEAR_ACCEL = 10
const MAX_ROT_ACCEL = 30
const MAX_LINEAR_DECEL = 50
const MAX_ROT_DECEL = 50
const EPSILON = 0.0001

const VEHICLE_MAX_LINEAR_VEL: Record<VehicleType, number> = {
  ambul: 40,
  bike: 20,
  dunecar: 25,
  helicopter: 60,
  jetski: 25,
  moto: 40,
  racecar: 40,
  skate: 15,
  towtk: 40,
}

const WALK_SPEED = 6
const STEER_RESPONSE = 7
const LEAN_RESPONSE = 6

const leanRatio = (vehicleType: VehicleType | null): number | null => (vehicleType === 'bike' ? 3 : vehicleType === 'moto' ? 1.75 : vehicleType === 'skate' ? 3.5 : vehicleType === 'jetski' ? 2 : null)

export class PlayerMovement {
  public readonly navigation = new NavController()
  public get accelerationMultiplier(): number {
    return this.navigation.accelerationMultiplier
  }
  public set accelerationMultiplier(value: number) {
    this.navigation.accelerationMultiplier = value
  }
  public boundaryManager: Pick<BoundaryManager, 'boundaries'> | null = null
  public canMove: (from: THREE.Vector3, to: THREE.Vector3) => boolean = () => true
  private _boundary: Boundary | null = null
  private _linearVel = 0
  private _strafeVel = 0
  private readonly _mouseLook = new MouseLook()
  private _rotVel = 0
  private _verticalVel = 0
  private _pitchVel = 0
  private _externalVelocity = new THREE.Vector3()
  private _lookYaw = 0
  private _hasCockpit = false
  private _roadVehicle: VehicleType | null = null
  private _rollingVelocity = 0
  private _lean = 0
  private _steer = 0
  private _roll = 0
  private _slewMode = false
  private _flightMode = false
  public flightInfo: {
    takeOff: { position: THREE.Vector3; quaternion: THREE.Quaternion }
    land: { position: THREE.Vector3; quaternion: THREE.Quaternion }
  } | null = null

  private readonly _camera: THREE.PerspectiveCamera
  private readonly _groundGroup: THREE.Object3D[]
  private readonly _getBoundaryWalls: () => THREE.Object3D
  private readonly _getFreeRoamObstacles: () => readonly THREE.Object3D[]

  constructor(camera: THREE.PerspectiveCamera, groundGroup: THREE.Object3D[], getBoundaryWalls: () => THREE.Object3D, getFreeRoamObstacles: () => readonly THREE.Object3D[]) {
    this._camera = camera
    this._groundGroup = groundGroup
    this._getBoundaryWalls = getBoundaryWalls
    this._getFreeRoamObstacles = getFreeRoamObstacles
  }

  get slewMode(): boolean {
    return this._slewMode
  }

  set slewMode(value: boolean) {
    this._slewMode = value
  }

  get flightMode(): boolean {
    return this._flightMode
  }

  set flightMode(value: boolean) {
    if (this.flightInfo == null) {
      throw new Error('Unable to enter flight mode without flight position defined')
    }
    const { position, quaternion } = value ? this.flightInfo.takeOff : this.flightInfo.land

    this._camera.position.copy(position).add(new THREE.Vector3(0, value ? 0 : CAM_HEIGHT, 0))
    this._camera.quaternion.copy(quaternion)
    this.resetVelocities()
    this._flightMode = value
  }

  set linearVelocity(value: number) {
    this._linearVel = value
    this.navigation.linearVelocity = value
  }

  get linearVelocity(): number {
    return this._linearVel
  }

  get wheelVelocity(): number {
    return this._roadVehicle == null ? this._linearVel : this._rollingVelocity
  }

  private roadTurn(distance: number, delta: number): number {
    if (this._roadVehicle == null) {
      return 0
    }
    this._rollingVelocity = rollingVelocity(this._linearVel, distance, delta)
    const { lean, yawRate } = vehicleSteering(this._roadVehicle, this.turn, this._rollingVelocity)
    this._lean = lean
    return THREE.MathUtils.degToRad(yawRate * delta)
  }

  get turn(): number {
    if (this._roadVehicle != null) {
      return this.navigation.rotationalVelocity / 20
    }
    return this._linearVel > 0 ? (this.navigation.rotationalVelocity / 20) * Math.min(1, this._linearVel / this.navigation.maximumSpeed) : 0
  }

  resetVelocities(): void {
    this.navigation.reset()
    this._externalVelocity.set(0, 0, 0)
    this._boundary = null
    this._linearVel = 0
    this._strafeVel = 0
    this._rotVel = 0
    this._verticalVel = 0
    this._pitchVel = 0
    this._steer = 0
    this._rollingVelocity = 0
    this._lean = 0
    this._roll = 0
  }

  private _updateRoll(vehicleType: VehicleType | null, maximumSpeed: number, delta: number): number {
    if (this._hasCockpit && !isTwoWheeler(vehicleType)) {
      this._roll = 0
      return 0
    }
    const ratio = leanRatio(vehicleType)
    if (this._roadVehicle != null && ratio != null) {
      this._roll = THREE.MathUtils.damp(this._roll, THREE.MathUtils.degToRad((20 * this._lean) / ratio), LEAN_RESPONSE, delta)
      return this._roll
    }
    const target = ratio == null || this._linearVel <= 0 ? 0 : (-this.navigation.rotationalVelocity * this._linearVel) / (maximumSpeed * ratio)
    if (!engine.input.vehicleMode) {
      this._roll = THREE.MathUtils.degToRad(Math.trunc(target))
      return this._roll
    }
    this._roll = THREE.MathUtils.damp(this._roll, THREE.MathUtils.degToRad(-target), LEAN_RESPONSE, delta)
    return this._roll
  }

  public applyExternalVelocity(velocity: THREE.Vector3): void {
    this._externalVelocity.add(velocity)
  }

  public constrainDisplacement(position: THREE.Vector3, displacement: THREE.Vector3, walking = true): THREE.Vector3 {
    if (this._slewMode) {
      return position.clone().add(displacement)
    }
    if (this.boundaryManager == null || getSettings().freeRoam) {
      return walking && !this._flightMode ? this._walkFree(position, displacement, false) : position.clone().add(displacement)
    }
    const feet = position.clone()
    feet.y -= this.eyeHeight
    const start = locatePath(this.boundaryManager.boundaries, this._boundary, feet, this._flightMode)
    if (start == null) {
      return position.clone()
    }
    const step = displacement.clone().projectOnPlane(start.boundary.normal)
    const result = walking && !this._flightMode ? walkAndSlide(start, step, walkOnPath, this._groundProbe()) : moveOnPath(start, step)
    result.position.y += this.eyeHeight
    return result.position
  }

  private get eyeHeight(): number {
    return this._flightMode || engine.isPresenting ? 0 : CAM_HEIGHT
  }

  toggleSlewMode(): void {
    this._slewMode = !this._slewMode

    if (!this._slewMode) {
      this.resetVelocities()
      const currentPos = this._camera.position.clone()
      const groundPos = this._tryGetGroundPosition(currentPos) ?? this._tryGetGroundPosition(currentPos.clone().setY(100))
      if (groundPos != null) {
        this._camera.position.copy(groundPos)
      }
    }
  }

  private _groundProbe(height = 1, far = 1000) {
    updateRaycastMatrices(this._groundGroup)
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, far)
    return (position: THREE.Vector3): THREE.Intersection | undefined => {
      ray.ray.origin.copy(position).y += height
      return ray.intersectObjects(this._groundGroup)[0]
    }
  }

  private _groundHitAt(position: THREE.Vector3, height = 1, far = 1000): THREE.Intersection | undefined {
    return this._groundProbe(height, far)(position)
  }

  private _tryGetGroundPosition(position: THREE.Vector3, offset = new THREE.Vector3(0, CAM_HEIGHT, 0)): THREE.Vector3 | null {
    return this._groundHitAt(position)?.point.add(offset) ?? null
  }

  private _walkFree(position: THREE.Vector3, displacement: THREE.Vector3, collide: boolean): THREE.Vector3 {
    const eye = new THREE.Vector3(0, this.eyeHeight, 0)
    const start = { position: position.clone().sub(eye) }
    const move = (from: typeof start, step: THREE.Vector3) => ({ position: from.position.clone().add(collide ? this._collideAndSlide(position, step) : step) })
    const result = walkAndSlide(start, displacement, move, this._groundProbe(1 + this.eyeHeight))
    return result.position.add(eye)
  }

  private _groundNormalAt(position: THREE.Vector3): THREE.Vector3 | null {
    const hit = this._groundHitAt(position, 3)
    return hit?.face == null ? null : hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
  }

  private _calculateNewVel = (targetVel: number, currentVel: number, accel: number, delta: number): number => {
    if (Math.abs(targetVel - currentVel) <= EPSILON) {
      return targetVel
    }
    return targetVel > currentVel ? Math.min(targetVel, currentVel + accel * delta) : Math.max(targetVel, currentVel - accel * delta)
  }

  private _collideAndSlide(startPos: THREE.Vector3, moveVec: THREE.Vector3): THREE.Vector3 {
    const totalMove = new THREE.Vector3()
    const remaining = moveVec.clone()
    const pos = startPos.clone()
    const MAX_ITERATIONS = 5
    const COLLISION_BUFFER = 0.5
    const obstacles = getSettings().freeRoam ? this._getFreeRoamObstacles() : []

    for (let n = 0; n < MAX_ITERATIONS && remaining.length() > EPSILON; ++n) {
      const dir = remaining.clone().normalize()
      const ray = new THREE.Raycaster(pos.clone(), dir, 0, remaining.length() + COLLISION_BUFFER)
      let hit = obstacles.length > 0 ? intersectVisible(ray, obstacles)[0] : ray.intersectObject(this._getBoundaryWalls())[0]
      if (obstacles.length > 0 && this.eyeHeight > 0) {
        ray.ray.origin.y -= this.eyeHeight * 0.5
        ray.far = hit?.distance ?? ray.far
        const lower = intersectVisible(ray, obstacles).find(contact => contact.face != null && Math.abs(contact.face.normal.clone().transformDirection(contact.object.matrixWorld).y) < Math.cos(MAX_CLIMB_SLOPE))
        if (lower != null) {
          hit = lower
        }
      }

      if (!hit) {
        totalMove.add(remaining)
        break
      }

      const dist = Math.max(hit.distance - COLLISION_BUFFER, 0)
      const moveAllowed = dir.clone().multiplyScalar(dist)
      totalMove.add(moveAllowed)
      pos.add(moveAllowed)

      const m3 = new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)
      const normal = hit.face?.normal.clone().applyMatrix3(m3).normalize() ?? new THREE.Vector3()

      remaining.sub(moveAllowed)
      const projection = remaining.clone().sub(normal.multiplyScalar(remaining.dot(normal)))
      remaining.copy(projection)
    }

    return totalMove
  }

  private _calculateSlopeTilt(): number {
    if (this._flightMode) {
      return -(Math.PI / 6)
    }

    const hit = this._groundHitAt(this._camera.position, 1, 10)

    if (hit?.face != null) {
      const worldNormal = hit.face.normal.clone()
      worldNormal.transformDirection(hit.object.matrixWorld)

      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this._camera.quaternion)
      forward.y = 0
      forward.normalize()

      const slopeAngle = Math.atan2(worldNormal.dot(forward), worldNormal.y)
      return -slopeAngle
    }

    return 0
  }

  getGroundPosition(position: THREE.Vector3, offset = new THREE.Vector3(0, CAM_HEIGHT, 0)): THREE.Vector3 {
    const ground = this._tryGetGroundPosition(position, offset)
    if (ground == null) {
      throw new Error('No ground hit')
    }
    return ground
  }

  placeOnGround(object: THREE.Object3D, offset = new THREE.Vector3(0, CAM_HEIGHT, 0)): void {
    object.position.copy(this.getGroundPosition(object.position, offset))
  }

  getDebugInfo(): { position: THREE.Vector3; direction: THREE.Vector3; slewMode: boolean } {
    return {
      position: this._camera.position,
      direction: new THREE.Vector3(0, 0, 1).applyEuler(this._camera.rotation),
      slewMode: this._slewMode,
    }
  }

  private navigateBoundary = (delta: number, vehicleType: VehicleType | null, normalizedSpeed: number): { fromPos: THREE.Vector3; toPos: THREE.Vector3; normalizedSpeed: number } | null => {
    if (this.boundaryManager == null || this._slewMode || getSettings().freeRoam) {
      this._boundary = null
      return null
    }
    const fromPos = this._camera.position.clone()
    const feet = fromPos.clone()
    feet.y -= this.eyeHeight
    const start = locatePath(this.boundaryManager.boundaries, this._boundary, feet, this._flightMode)
    if (start == null) {
      return { fromPos, toPos: fromPos.clone(), normalizedSpeed: 0 }
    }
    const oldUp = start.boundary.normal
    const direction = (engine.isPresenting ? (engine.xrHeadCamera ?? this._camera) : this._camera).getWorldDirection(new THREE.Vector3()).projectOnPlane(oldUp).normalize()
    direction.applyAxisAngle(oldUp, THREE.MathUtils.degToRad(this._rotVel * delta))
    const displacement = engine.input.mouseWasd ? planarMovement(direction, oldUp, this._linearVel, this._strafeVel, this.navigation.maximumSpeed).multiplyScalar(delta) : direction.clone().multiplyScalar(this._linearVel * delta)
    let result = vehicleType == null && !this._flightMode && displacement.lengthSq() > 0 ? walkAndSlide(start, displacement, walkOnPath, this._groundProbe()) : moveOnPath(start, displacement)
    if (!this.canMove(start.position, result.position)) {
      result = start
    }
    const { boundary, position: target } = result
    if (this._roadVehicle != null) {
      direction.applyAxisAngle(oldUp, this.roadTurn(start.position.distanceTo(target), delta))
    }
    const up = boundary.normal
    direction.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(oldUp, up)).normalize()
    const right = direction.clone().cross(up).normalize()
    const matrix = new THREE.Matrix4().makeBasis(right, up, direction.clone().negate())
    if (!engine.isPresenting) {
      this._camera.quaternion.setFromRotationMatrix(matrix)
    }
    this._camera.position.copy(target)
    this._camera.position.y += this.eyeHeight
    const roll = this._updateRoll(vehicleType, this.navigation.maximumSpeed, delta)
    if (roll !== 0) {
      this._camera.rotateZ(roll)
    }
    if (this._flightMode) {
      this._camera.rotateX(-Math.PI / 6)
    }
    this._boundary = boundary
    this._camera.rotateY(this._lookYaw)
    this._mouseLook.apply(this._camera)
    return { fromPos, toPos: this._camera.position.clone(), normalizedSpeed }
  }

  update(delta: number, vehicleType: VehicleType | null, hasCockpit = false, maximumSpeed?: number): { fromPos: THREE.Vector3; toPos: THREE.Vector3; normalizedSpeed: number } {
    this._hasCockpit = hasCockpit
    this._roadVehicle = hasCockpit && !this._slewMode && hasRoadSteering(vehicleType) ? vehicleType : null
    this._rollingVelocity = 0
    if (this._externalVelocity.lengthSq() > 0.0001) {
      const pushed = this.constrainDisplacement(this._camera.position, this._externalVelocity.clone().multiplyScalar(delta), vehicleType == null)
      this._camera.position.copy(pushed)
      this._externalVelocity.multiplyScalar(Math.max(0, 1 - delta * 4))
    }
    const mouseWasd = engine.input.mouseWasd && !engine.isPresenting
    this._mouseLook.begin(this._camera, engine.input.consumeMouseLook(), mouseWasd && !engine.input.vehicleMode)
    this._camera.rotateY(-this._lookYaw)
    if (mouseWasd || !engine.input.dragging) {
      this.navigation.setTargets(320, 240, false)
    }
    if (mouseWasd) {
      this._lookYaw = 0
    }
    const speedMultiplier = this._slewMode ? 4 : 1
    const maxLinearVel = maximumSpeed ?? (vehicleType != null ? VEHICLE_MAX_LINEAR_VEL[vehicleType] : WALK_SPEED)

    const flags = engine.input.getNavigationFlags()
    if (engine.isPresenting) {
      flags.up = engine.xrWalking
      flags.down = false
      flags.left = false
      flags.right = false
      this.navigation.setTargets(320, 240, false)
    }
    const pad = engine.input.getGamepad(navigator.getGamepads?.() ?? [])
    if (!mouseWasd && pad?.pov != null) {
      this._lookYaw = -THREE.MathUtils.degToRad(pad.pov)
    }
    const targetLinearVel = (flags.up ? maxLinearVel : flags.down ? -maxLinearVel : pad != null ? ((50 - pad.y) / 50) * maxLinearVel : 0) * speedMultiplier
    const targetRotVel = flags.left ? MAX_ROT_VEL : flags.right ? -MAX_ROT_VEL : pad != null ? ((50 - pad.x) / 50) * MAX_ROT_VEL : 0
    const targetVerticalVel = this._slewMode ? (engine.isKeyDown('q') ? maxLinearVel * speedMultiplier : engine.isKeyDown('e') ? -maxLinearVel * speedMultiplier : 0) : 0
    const targetPitchVel = this._slewMode && !mouseWasd ? (engine.isKeyDown('w') ? MAX_ROT_VEL : engine.isKeyDown('s') ? -MAX_ROT_VEL : 0) : 0

    const linearAccel = targetLinearVel !== 0 ? MAX_LINEAR_ACCEL * (flags.ctrl ? 4 : 1) : MAX_LINEAR_DECEL
    const pitchAccel = (targetPitchVel !== 0 ? MAX_ROT_ACCEL * (flags.ctrl ? 2 : 1) : MAX_ROT_DECEL) * 40

    if (this._slewMode) {
      this._linearVel = targetLinearVel
      this._rotVel = targetRotVel
      this._verticalVel = targetVerticalVel
      this._pitchVel = targetPitchVel
    } else {
      this.navigation.maximumSpeed = maxLinearVel
      this.navigation.update(delta, flags, pad)
      if (engine.input.vehicleMode || this._roadVehicle != null) {
        this._steer = THREE.MathUtils.damp(this._steer, this.navigation.rotationalVelocity, STEER_RESPONSE, delta)
        this.navigation.rotationalVelocity = Math.abs(this._steer) < 0.01 ? 0 : this._steer
      } else {
        this._steer = this.navigation.rotationalVelocity
      }
      this._linearVel = this.navigation.linearVelocity
      this._rotVel = this._roadVehicle != null ? 0 : this.navigation.rotationalVelocity * 0.4 * NAV_REFERENCE_TICK_HZ
      this._verticalVel = this._calculateNewVel(targetVerticalVel, this._verticalVel, linearAccel, delta)
      this._pitchVel = this._calculateNewVel(targetPitchVel, this._pitchVel, pitchAccel, delta)
    }

    const strafe = mouseWasd ? engine.input.strafe : 0
    const targetStrafeVel = strafe * maxLinearVel * speedMultiplier
    this._strafeVel = mouseWasd ? this._calculateNewVel(targetStrafeVel, this._strafeVel, (strafe === 0 ? 50 : flags.ctrl ? 15 : 3.75) * this.accelerationMultiplier, delta) : 0
    const vel = Math.hypot(this._linearVel, this._strafeVel)
    const maxVelCurrent = maxLinearVel * speedMultiplier
    const normalizedSpeed = mouseWasd ? Math.min(1, vel / maxVelCurrent) : vel / maxVelCurrent

    const bounded = this.navigateBoundary(delta, vehicleType, normalizedSpeed)
    if (bounded != null) {
      return bounded
    }
    this._camera.rotation.y += THREE.MathUtils.degToRad(this._rotVel * delta)

    if (this._slewMode) {
      this._camera.rotation.x += THREE.MathUtils.degToRad(this._pitchVel * delta)
      if (this._camera.rotation.x > Math.PI / 2) {
        this._camera.rotation.x = Math.PI / 2
      }
      if (this._camera.rotation.x < -Math.PI / 2) {
        this._camera.rotation.x = -Math.PI / 2
      }
    } else {
      this._camera.rotation.x = this._calculateSlopeTilt()
    }
    if (this._roadVehicle == null) {
      this._camera.rotation.z = this._updateRoll(vehicleType, maxLinearVel, delta)
    }

    const forward = new THREE.Vector3()
    ;(engine.isPresenting ? (engine.xrHeadCamera ?? this._camera) : this._camera).getWorldDirection(forward)
    if (this._slewMode || this._flightMode || engine.isPresenting) {
      forward.y = 0
      forward.normalize()
    }

    const fromPos = this._camera.position.clone()
    const moveVec = (mouseWasd ? planarMovement(forward, new THREE.Vector3(0, 1, 0), this._linearVel, this._strafeVel, maxVelCurrent) : forward.clone().multiplyScalar(this._linearVel)).multiplyScalar(delta)
    moveVec.y += this._verticalVel * delta

    if (!this._slewMode && !this._flightMode && moveVec.lengthSq() > 0) {
      const groundNormal = this._groundNormalAt(fromPos.clone().add(moveVec))
      if (groundNormal != null) {
        moveVec.copy(limitClimb(moveVec, groundNormal))
      }
    }

    if (this._slewMode) {
      this._camera.position.add(moveVec)
    } else if (vehicleType == null && !this._flightMode && moveVec.lengthSq() > 0) {
      this._camera.position.copy(this._walkFree(fromPos, moveVec, true))
    } else {
      const toPos = fromPos.clone().add(this._collideAndSlide(fromPos, moveVec))
      if (this._flightMode) {
        this._camera.position.copy(toPos)
      } else {
        const hit = this._groundHitAt(toPos)
        if (hit != null && (vehicleType != null || !isWaterSurface(hit.object))) {
          this._camera.position.copy(hit.point)
          this._camera.position.y += this.eyeHeight
        }
      }
    }

    if (this._roadVehicle != null) {
      this._camera.rotation.y += this.roadTurn(fromPos.distanceTo(this._camera.position), delta)
      this._camera.rotation.z = this._updateRoll(vehicleType, maxLinearVel, delta)
    }
    this._camera.rotateY(this._lookYaw)
    this._mouseLook.apply(this._camera)
    return { fromPos, toPos: this._camera.position.clone(), normalizedSpeed }
  }
}
