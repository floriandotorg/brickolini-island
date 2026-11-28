import * as THREE from 'three'

export interface ViewPose {
  position: THREE.Vector3
  quaternion: THREE.Quaternion
  fov: number
}

export interface RoomView {
  position: [number, number, number]
  target: [number, number, number]
  fov: number
  roll?: number
}

export type PivotMain = 'police' | 'garage'
export type PivotDoor = 'polidoor' | 'garadoor'
export type PivotView = 'main' | 'door'
export type TurnSide = 'left' | 'right'

export interface PivotLayout {
  mainView: ViewPose
  doorView: ViewPose
  frameToDoor: THREE.Matrix4
  frameToMain: THREE.Matrix4
}

interface LayoutOptions {
  mainView: ViewPose
  mainFloor: number
  doorView: ViewPose
  frameToDoor: THREE.Matrix4
  frameFloor: number
  scale: number
}

const UP = new THREE.Vector3(0, 1, 0)

const aboutUp = (angle: number): THREE.Quaternion => new THREE.Quaternion().setFromAxisAngle(UP, angle)

const rotationOf = (matrix: THREE.Matrix4): THREE.Quaternion => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(matrix))

const fromHorizontal = (horizontalFov: number): number => THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(horizontalFov / 2)) / (4 / 3)))

export const yawOf = (quaternion: THREE.Quaternion): number => {
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion)
  return Math.atan2(-forward.x, -forward.z)
}

export const roomViewPose = (view: RoomView): ViewPose => {
  const position = new THREE.Vector3(...view.position)
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(position, new THREE.Vector3(...view.target), UP))
  quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), view.roll ?? 0))
  return { position, quaternion, fov: view.fov }
}

export const transformPose = (matrix: THREE.Matrix4, pose: ViewPose): ViewPose => ({
  position: pose.position.clone().applyMatrix4(matrix),
  quaternion: rotationOf(matrix).multiply(pose.quaternion),
  fov: pose.fov,
})

export const createLayout = (options: LayoutOptions): PivotLayout => {
  const standpoint = options.doorView.position.clone().applyMatrix4(options.frameToDoor.clone().invert())
  const eye = options.frameFloor + (options.mainView.position.y - options.mainFloor) * options.scale
  const mainToFrame = new THREE.Matrix4()
    .makeTranslation(standpoint.x, eye, standpoint.z)
    .multiply(new THREE.Matrix4().makeScale(options.scale, options.scale, options.scale))
    .multiply(new THREE.Matrix4().makeTranslation(-options.mainView.position.x, -options.mainView.position.y, -options.mainView.position.z))
  return { mainView: options.mainView, doorView: options.doorView, frameToDoor: options.frameToDoor.clone(), frameToMain: mainToFrame.invert() }
}

export const frameToWorld = (layout: PivotLayout, view: PivotView): THREE.Matrix4 => (view === 'main' ? layout.frameToMain.clone() : layout.frameToDoor.clone())

export const worldToFrame = (layout: PivotLayout, view: PivotView): THREE.Matrix4 => frameToWorld(layout, view).invert()

export const framePose = (layout: PivotLayout, view: PivotView): ViewPose => transformPose(worldToFrame(layout, view), view === 'main' ? layout.mainView : layout.doorView)

export const turnSweep = (layout: PivotLayout, from: PivotView, to: PivotView, side: TurnSide): number => {
  if (from === to) {
    return 0
  }
  const turn = THREE.MathUtils.euclideanModulo(yawOf(framePose(layout, to).quaternion) - yawOf(framePose(layout, from).quaternion), Math.PI * 2)
  return side === 'left' ? turn : turn - Math.PI * 2
}

export const turnPose = (layout: PivotLayout, from: PivotView, to: PivotView = from, side: TurnSide = 'left', progress = 0): ViewPose => {
  const start = framePose(layout, from)
  if (from === to) {
    return start
  }
  const end = framePose(layout, to)
  const startYaw = yawOf(start.quaternion)
  const startTilt = aboutUp(-startYaw).multiply(start.quaternion)
  const endTilt = aboutUp(-yawOf(end.quaternion)).multiply(end.quaternion)
  return {
    position: start.position.clone().lerp(end.position, progress),
    quaternion: aboutUp(startYaw + turnSweep(layout, from, to, side) * progress).multiply(startTilt.slerp(endTilt, progress)),
    fov: THREE.MathUtils.lerp(start.fov, end.fov, progress),
  }
}

const POLICE_LOBBY = {
  position: [-73.7014, 2.25, -88.9132],
  yaw: THREE.MathUtils.degToRad(16),
  pitch: THREE.MathUtils.degToRad(-0.31),
  roll: THREE.MathUtils.degToRad(-2.565),
  fov: 38.25,
  corner: [-62.9, 1.19, -86.59],
  turn: (-3 * Math.PI) / 4,
  floor: 0.08,
} as const

export const policeLobbyView = (): RoomView => {
  const { position, yaw, pitch, roll, fov } = POLICE_LOBBY
  const direction = new THREE.Vector3(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch))
  return { position: [...position], target: new THREE.Vector3(...position).add(direction.multiplyScalar(10)).toArray(), fov, roll }
}

export const POLICE_DESK = { floor: -1.44, leftWall: 3.15, end: 7 } as const
export const POLICE_LOBBY_ROOM = { floor: POLICE_LOBBY.floor, ceiling: 4.4 } as const

const GAS_STATION = {
  camera: new THREE.Vector3(-31.6944, 1.25, -2.814),
  yaw: -2.87842,
  pitch: 0.02421,
  roll: 0.02856,
  fov: 31.2,
  floor: 0.12,
  lift: 0.7,
  scale: 0.7,
  origin: new THREE.Vector3(-24.517, 0.12, 14.251),
  wallAngle: 0.56333,
} as const

const gasStationDirection = (): THREE.Vector3 => new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(GAS_STATION.pitch, GAS_STATION.yaw, 0, 'YXZ'))

const gasStationSite = (): THREE.Matrix4 => {
  const { camera, floor, lift, scale, origin, wallAngle, roll } = GAS_STATION
  const normal = new THREE.Vector3(Math.cos(wallAngle), 0, Math.sin(wallAngle))
  const tangent = new THREE.Vector3(-normal.z, 0, normal.x)
  const site = new THREE.Matrix4().makeBasis(tangent, UP, normal.negate()).setPosition(origin)
  const unroll = new THREE.Matrix4()
    .makeTranslation(camera.x, camera.y, camera.z)
    .multiply(new THREE.Matrix4().makeRotationAxis(gasStationDirection(), -roll))
    .multiply(new THREE.Matrix4().makeTranslation(-camera.x, -camera.y, -camera.z))
  const shrink = new THREE.Matrix4()
    .makeTranslation(camera.x, floor, camera.z)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale))
    .multiply(new THREE.Matrix4().makeTranslation(-camera.x, -floor, -camera.z))
  return new THREE.Matrix4().makeTranslation(0, lift, 0).multiply(shrink).multiply(unroll).multiply(site)
}

export const gasStationView = (): RoomView => {
  const { camera, floor, lift, scale, fov } = GAS_STATION
  const position = new THREE.Vector3(camera.x, floor + lift + (camera.y - floor) * scale, camera.z)
  return { position: position.toArray(), target: position.clone().add(gasStationDirection().multiplyScalar(20)).toArray(), fov }
}

export const WORKSHOP = { floor: -2.68, back: 6.75 } as const
export const GAS_STATION_ROOM = { ceiling: 7.38, corner: 10.1, left: -25.2 } as const

const definitions: Record<PivotMain, { door: PivotDoor; layout: () => PivotLayout }> = {
  police: {
    door: 'polidoor',
    layout: () =>
      createLayout({
        mainView: { position: new THREE.Vector3(-5.6094, 0.7397, -7.8326), quaternion: new THREE.Quaternion(0.01764, 0.948, 0.05338, -0.31326).normalize(), fov: fromHorizontal(41) },
        mainFloor: POLICE_DESK.floor,
        doorView: roomViewPose(policeLobbyView()),
        frameToDoor: new THREE.Matrix4().makeTranslation(...POLICE_LOBBY.corner).multiply(new THREE.Matrix4().makeRotationY(POLICE_LOBBY.turn)),
        frameFloor: POLICE_LOBBY.floor,
        scale: 0.9,
      }),
  },
  garage: {
    door: 'garadoor',
    layout: () =>
      createLayout({
        mainView: { position: new THREE.Vector3(2, -0.125, -8.0625), quaternion: new THREE.Quaternion(-0.00133, 0.99867, 0.03787, 0.03504).normalize(), fov: fromHorizontal(46) },
        mainFloor: WORKSHOP.floor,
        doorView: roomViewPose(gasStationView()),
        frameToDoor: gasStationSite(),
        frameFloor: 0,
        scale: 0.8,
      }),
  },
}

const layouts = new Map<PivotMain, PivotLayout>()

export const pivotLayout = (main: PivotMain): PivotLayout => {
  const cached = layouts.get(main)
  if (cached != null) {
    return cached
  }
  const layout = definitions[main].layout()
  layouts.set(main, layout)
  return layout
}

export const pivotDoor = (main: PivotMain): PivotDoor => definitions[main].door

export const mainToFrame = (main: PivotMain): THREE.Matrix4 => pivotLayout(main).frameToMain.clone().invert()

export const frameToMainPoint = (main: PivotMain, x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z).applyMatrix4(pivotLayout(main).frameToMain)

export const mainToFramePoint = (main: PivotMain, x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z).applyMatrix4(mainToFrame(main))
