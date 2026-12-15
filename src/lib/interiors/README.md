# 3D interiors

With the **3D interiors** setting (`interiors3d`), every building interior and every vehicle dashboard is a real 3D model instead of the original pre-rendered 640x480 bitmap. The models are built procedurally in TypeScript and matched to the original backgrounds through the original cameras, so at 4:3 they line up with the original artwork. Wider screens reveal more of the room (hor+), narrower screens more floor and ceiling (vert+). Movies and other 2D pictures that sit on a surface are projected onto that surface in 3D.

## Rooms (`rooms/`, `building-interior.ts`, `overlay-surfaces.ts`)

`rooms/index.ts` maps each building world to a builder. Builders return a `THREE.Group` in world coordinates (or `null` for the 2D fallback). `Building` (`src/lib/world/building.ts`) adds the room to the world scene, uses the original camera with `World.setReferenceFov` (the vertical FOV at 4:3), hides the 2D background and draws the remaining 2D layer letterboxed on top.

Tags (`tags.ts`):

| Tag                                                | Meaning                                                                                                                                                        |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tagControl(object, name, state?, motion)`         | Stands for the original control. A click calls `ControlsCollection.press(name, state)`. While pressed the object moves by `motion.offset` / `motion.rotation`. |
| `tagPressed(child, true \| false)`                 | Child shown only while the control is pressed / released.                                                                                                      |
| `tagHiddenWhenDisabled(object)`                    | Object hidden while the 2D control is hidden.                                                                                                                  |
| `tagImage(object, 'siFile.id', visibleWhenShown?)` | Visibility follows the original image sprite (LEDs, highlights, act 2/3 variants).                                                                             |
| `tagSurface(mesh, [left, top, right, bottom])`     | 2D sprites inside that 640x480 rect are rendered onto the mesh.                                                                                                |
| root `userData.camera`                             | `{ position, target, fov }` camera for worlds without an original 3D camera (jukebox, history book).                                                           |
| root `userData.island`                             | Room inside the island world: island lights and environment are kept.                                                                                          |
| root `userData.hide`                               | Island ROIs hidden while the room is shown.                                                                                                                    |
| root `userData.fixedExposure`                      | The room is rendered without auto exposure, so its light levels are the authored ones (info center and its books, police station, garage).                     |
| root `userData.environmentCenter`                  | The room materials get an environment map captured from the room alone at this point (police station, garage).                                                 |
| root `userData.footprint`                          | Outline on the island; plants and grass inside it are removed.                                                                                                 |

## Info center (`rooms/rotunda/`, `src/lib/world/rotunda-walker.ts`)

The four info center views (`infomain`, `infoscor`, `infodoor`, `elevbott`) share one room built in the hall frame (the `infomain` frame). `layout.ts` places every view so that its original camera lands on the same standpoint with the same eye height, rotated in 90° steps and scaled about the camera (`viewToHall`). Each world shows the hall through `hallToView`, so its original 3D content still lines up, and spot/point lights are compensated for the scale.

The original pictures do not describe one consistent hall, so everything a single view owns is fitted to that view and scaled with it (`railings.ts`, `ring.ts`): its arrow signs, the railing ends with their base plate (the original plants stand on them), its floor emblem and the low ceiling over the door and the elevator. A railing that runs from one view to the next changes its height, bar spacing and width on the way (`railing` in `parts.ts` blends two styles along the path). Only the emblem of the view the camera looks at is shown; `RotundaWalker` fades the emblems by the camera heading during a turn.

`RotundaWalker` drives the camera in those worlds. There is no free movement, the camera only follows scripted moves:

- Arrow signs turn the camera 90° (with motion blur) to the next view and then switch worlds with the `seamless` transition. The views reuse one environment capture per act, rotated to match each camera. The score view preloads first and poses the cube before the hall copies it. The cube and infoman appear as static copies during turns. Each view places all six interactive plants in the shared hall and refreshes their appearance on activation.
- Clicking a control of another view turns to that view and presses it there.
- `leaveThrough('door')` walks through the revolving door (the wings follow the camera) before the island takes over. `leaveThrough('elevator')` opens the cabin doors and walks to the panel before the ride takes over. Boarding queues the ride, which then prepares the deck. The doors start opening as soon as the walk begins.
- `arriveThrough('door' | 'elevator')` (`arrivals.ts`) makes the next info center world start inside the door or the cabin and walk to its standpoint. The island sets it when the info center is clicked, the elevator when it reaches the ground floor.

On the score wall, the cartons use prints sampled from the original room artwork. Clicking a carton spills its pieces onto the green plate and builds a miniature. The history book opens as it flies toward the camera. Both animations run in the score wing's local coordinates (`rooms/rotunda/score-show.ts`).

The interactive registration book flies from the desk and back in the registration world (`rooms/books/flight.ts`). It shares the main hall’s environment and dims the room only while open. Selecting a player keeps the 3D main hall loaded for the return.

## Elevator (`rooms/elevator/cabin.ts`, `rooms/elevator.ts`, `cabin-render.ts`)

One cabin model (round walls, sliding doors, the panel with gauge, window and buttons) is used in the info center, in the ride world and on the deck. Its frame is the ride view: the camera stands at `(0, CABIN_EYE, 0)` and looks along +z at the panel. The ride itself is an eased camera move in `worlds/elevator/index.ts`; the gauge needle and floor lamps follow the camera height (`showCabinHeight`).

The inside of the cabin looks the same in all three worlds, because it never passes through the pipeline of the world around it:

- **Own pass** (`CabinRender`): the inside (walls, panel, floor, ceiling, the inner side of the doors) and its lamps live on `CABIN_LAYER`, so the world pass neither draws nor lights them. `CabinRender` draws that subtree with the camera of the world into its own target, with its own lamps, one shared environment map (`captureCabinLight`, turned with the cabin by `turnCabinLight`), fixed exposure and no screen space shading, and the composer puts it over the world. The outside (shell, outer side of the doors) stays in the world and is lit by it; copies of it that only write depth (`CABIN_HOLDOUT`) keep the inside from showing through the shell. The pass is skipped while the doors are closed and the camera is outside.
- **Window**: in the ride and on the deck the window is a hole in that layer and shows the island of the world. The info center has no island, so its window shows the picture of the ride world (`rooms/elevator/view.ts`): `captureCabinView` renders the preloaded ride world from the ground floor into a texture, and the window pane looks it up by view direction, so it matches the ride exactly once the camera stands at the panel. The ride saves a snapshot from its warmup render for boarding and refreshes it on the return to the ground floor.
- **Second floor** opens onto a reef on the cabin layer (`rooms/elevator/reef.ts`). The swimmer, sharks, rays and bubbles follow the original audio timeline. Clicking closes the doors early.
- **Deck**: both worlds have their own island, so `World.continueView` hands the exposure and the water phase from one to the other.

With that the pose, the cabin and the window are the same before and after the switch, and the three elevator switches are `seamless`.

## Observation deck (`rooms/deck.ts`, `rooms/deck/`, `src/lib/world/deck-walker.ts`)

The four original deck views are one real deck in the `observe` world; `roomWorld` redirects `elevopen`, `seaview` and `elevdown` to it. `deck/layout.ts` holds the plan (size, cabinet, elevator, furniture) and `isWalkable`. `DeckWalker` walks with the arrow keys or WASD (Q/E strafe), looks around by dragging, steps out of the cabin on arrival and walks back into it when the elevator is clicked. With the mouse and WASD control scheme it works like on the island: the mouse looks, W/S walk, A/D strafe, and a click acts on what the crosshair points at.

- **Cabinet** (`deck/cabinet.ts`): built from the original bitmap through its camera (`deck/view.ts`), so every control sits where the original has it. The screen on the sky console (`deck/sky-screen.ts`) is redrawn with the current sky colour and time of day.
- **Monkey** (`deck/monkey.ts`, `deck/monkey-route.ts`): the left door opens, the monkey peeks out, runs a lap around the visitor and hops back in. `monkeyRoute` plans the lap on the free floor; `MonkeyAct` drives the door, the gait and the head, which keeps looking at the visitor. Without 3D interiors the original movie plays.
- **Light** (`deck/daylight.ts`): the deck is lit by the island sun and its shadow cascades (`isolateMaterials = 'probes'` only keeps it out of the island light probes). `deckDaylight` follows the sky: the fill light takes the sky colour and the ceiling lamps come on at night.

## Sky (`src/lib/sky-color.ts`, `src/lib/world/island-sky.ts`)

The sun, moon and sky colour buttons change the saved sky colour (hue and lightness). `skyMood` turns it into `night`, `glare` and a hue shift, and `IsleBase` fades towards it, so the change is visible on the whole island:

- With the **sun** setting, `enhanceSky` extends the sky shader with the tint, a night sky with stars and a moon in place of the sun, and `moodLight` scales the sun, the environment, the fog and the water. Light probes are always captured in neutral daylight (`captureProbe`) and scaled by `worldLight` when shading, so day and night switch without a recapture.
- Without it, the sky is the plain saved colour and tints the original lights, as in the original game.

At night `CityLights` (`src/lib/world/city-lights.ts`) lights the town. Windows, clear yellow and white parts and the heads of the street lamps (the bush plants) get a glowing overlay. Twelve reusable point lights illuminate nearby surfaces from below the lamp heads and just outside windowed walls. They follow their sources every frame and fade with inverse-square falloff and a smooth range cutoff. Plants and buildings are rescanned once a second, so a plant that is turned into a lamp starts to shine. Light probes are captured without the city lights.

## Transitions

The only visible transition is the original mosaic (`src/lib/transition.ts`, `src/lib/effect/mosaic.ts`). `switchWorld(spawn, { transition })` takes `mosaic` (the default) or `seamless`. `seamless` shows no effect at all, the last frame stays on screen until the next world has been activated, so both worlds have to show the same picture at the switch. With 3D interiors enabled, switches into, out of and within the info center stay seamless even while a destination loads. Other seamless switches fall back to mosaic if the destination is uncached. `preloadWorld` loads, compiles and renders a world once off screen (`World.warmUp`) so that the switch costs a few milliseconds.

With 3D interiors on, doors and turns need no transition:

- **Entering** (`EnterableBuilding`, `IsleBase.approach`): a building preloads its interior when the player comes near. A click walks to the spot its exit spawn uses and on to the door until the door fills the picture, then the interior takes over. The room starts a few steps back and walks to its standpoint (`Building`, `arriveWalking`); the info center starts in its revolving door. From far away or from behind the building the camera first cuts to a run-up in front of the door. Buildings other than the info center use a mosaic for this cut and when the interior is still loading after a short wait at the door.
- **Leaving** (`Building.leaveThroughDoor`): the camera walks to the door of the room, then the island takes over at the exit spawn. The info center walks through its revolving door first. The glass and the doorway sample a small texture rendered from the island exit. Each pane bends the view in its own local coordinates and reflects the shared hall cubemap. Clicking the door starts island loading alongside the walk. The camera can pause behind the glass until the island is ready. DoorView blends the preview into the live island during the turn of the door. The last camera pose matches the island exit spawn.
- **Elevator**: the cabin is drawn the same way in the info center, in the ride and on the deck and its window shows the same island, see above.
- **Police station and garage arrows** (`rooms/pivot.ts`, `rooms/pivot-room.ts`, `src/lib/world/view-pivot.ts`): the two views of a building are one room around a shared standpoint, see below.

The 3D info center includes the books, elevator and observation deck. Classic interiors retain the mosaic.

`Garage` plays its animations with `ignoreCamera: true` so the room keeps its configured camera even when a clip contains multiple camera keys.

## Police station and garage (`rooms/pivot.ts`, `rooms/pivot-room.ts`, `rooms/police-station.ts`, `rooms/gas-station.ts`)

Each building is one rectangular room. The door view (`polidoor`, `garadoor`) looks into one corner, the main view (`police`, `garage`) into the opposite one, and both stand on the same spot.

- **Layout** (`pivot.ts`): the room frame is the frame of the door half (the lobby corner, the gas station site). `createLayout` places the main half in it with its walls parallel to the door half, its floor on the same floor and its camera above the door camera. The main half is scaled so that both halves have the same size (stripe height in the police station, props and bricks in the garage), which makes the main camera stand higher than the door camera. `frameToDoor` and `frameToMain` bring the room into each world, so every view still matches its original artwork through its original camera.
- **Halves** (`police.ts` + `polidoor.ts`, `garage.ts` + `garadoor.ts`): each half builds its own corner with two walls and takes the size of the room from the layout. The door half owns the ceiling, the lobby also the floor, the workshop the garage floor. Walls, stripe, floor and ceiling run through without a seam. `pivotRoom` puts both halves into the world of one view, untags the controls of the other half and scales its lights (`compensateLightScale`).
- **Light** (`kit/indoor.ts`): `keepIndoors` removes the sun, the ambient light, the light probes and the fog of the island from the room materials, and `lightFromOwnWalls` gives them an environment map captured from the room alone (`userData.environmentCenter`). Together with `fixedExposure` the room looks the same in the island world and in the main world. On the island, room pixels get no atmospheric haze and no sun contact shadows (`scene.userData.indoorReach`), and the main world takes over the day phase of the island for the colour grading. The island materials have few texture units left, so in the door world the lamps of the main half cast no shadows; in the main world their shadows fade in during the second half of the turn (`LightShadow.intensity`).
- **Turn** (`ViewPivot`): an arrow turns the camera about the standpoint to the other view (left arrow to the left, right arrow to the right) with eased motion and motion blur, while the eye height, the tilt and the field of view move to those of the other view. The duration follows the angle. In the middle of the turn, when the windows are out of the picture, the world switches with the `seamless` transition; both worlds show the same frame there. The other view is preloaded right after the arrival. An arrow that is pressed earlier starts the turn at once; the turn slows down before the middle and waits there until the other world is warmed up (`isWarmedUp`), so nothing is loaded in one go. The fill lights of the two halves are cross-faded with the turn. The objects of the main world (characters) are mirrored into the door world as static copies.
- **Island** (`src/lib/world/room-footprint.ts`): `userData.hide` and `userData.footprint` remove the building, the plants and the grass that would stand inside the room (`clearRoomFootprint`). `FootprintGuard` hides walkers and vehicles while they are inside the footprint and shows them again when they leave it.
- **Side walls**: the long walls between the two corners carry lockers, notice boards, benches and a water cooler in the police station, and shelves, tool cabinets, tool racks, tires and crates in the garage. They stand outside both 4:3 views, so no control is covered.

## Vehicle assembly previews

Each bay has a mount named `vehicle preview`. The preview copies the shelf geometry into the assembled positions from the build animation. It spins and highlights each incoming part in red while the music is enabled. The preview has its own materials and leaves the playable parts untouched.

## Cockpits (`cockpits/`, `vehicle-interior.ts`, `interior-render.ts`)

`cockpits/index.ts` maps each vehicle to a builder. The cockpit hangs under a camera with a 50° vertical FOV at 4:3, anchored to the bottom of a 640x480 frame, rendered in its own pass over the island and lit by the island sun and its shadow cascades. Tags in `userData`: `action` (`exit`, `horn`, `info`, `takeoff`, `land`, `pizza`, `donut`), `press`, `meter` + `meterAxis`, `steer` + `steerAxis` (positive turn is left), `stretch` (`{ anchor, target }`: a unit-length mesh stretched from an anchor that moves with the steering to a fixed point, used for forearms), `variant` (`act1`, `act3`, `pizza`, `empty`), `paint` (save-game color key or `sleeve`), `indicator` (act 3 target dots), `frame` (always on screen).

A cockpit is built and warmed before it is needed: every vehicle prepares its cockpit when the player comes near (`Vehicle.prepareWhenNear`, `Dashboard.prepare`). `InteriorRender.prepare` builds it part by part (`inParts`), uploads its textures and draws a few meshes per frame into a small target with the lights of the cockpit pass, so its geometry and programs are ready. `VehicleInterior` keeps prepared and left cockpits as spares and takes a matching one (same paint) when the vehicle is entered; variants are switched on the spare. A cockpit that was not prepared is warmed the same way behind the mosaic.

## Kit (`kit/`)

Geometry (bevelled boxes, lathes, extrusions), brick parts at minifig scale (`STUD = 0.32`), PBR plastic and paint materials, canvas-drawn decals, lights with shadows, and `island-map.ts`, a top-down render of the real island (`public/interiors/island-map.webp`) used for every island map.

Building and preloading a room must not stall a frame:

- **Steps** (`steps.ts`): the rooms (police station, garage, hospital, build bays, deck, jukebox) are a list of steps run by `inSteps`, the cockpits a list of parts run by `inParts`. While a room is preloaded in the background the build waits for the next frame between steps, behind the mosaic it only yields to the event loop. Rooms are built one at a time (`oneAtATime`) and each stepped build has its own material cache, so a cockpit built in between shares nothing with it.
- **Geometry** (`geometry.ts`, `bricks.ts`): bricks, slopes, tires, wall blocks and peg boards are kept as prototypes (`reusedGeometry`) and copied. `merge` keeps the shared vertices of smooth parts indexed, and `transform`, `smoothNormals` and `merge` work on the typed arrays. `tests/interior-geometry.test.ts` checks them against the three.js results.
- **Textures** (`decals.ts`): a `canvasTexture` with a `key` is drawn once and reused by the next room that asks for it.
- **Upload and capture** (`src/lib/warm-up.ts`, `src/lib/effect/environment.ts`): textures are uploaded a few per frame (`warmTextures`), a big one in a frame of its own, and the island map is decoded off the main thread as an `ImageBitmap`. Programs are only read back (`warmProgramsBeforeFrame`) while the GPU is idle; every background render sets a fence (`markGpuWork`) that has to pass first. `tests/environment-steps.test.ts` fails when the installed three.js no longer has the `PMREMGenerator` members the stepped filter replays. before a room captures its environment, its textures, geometry and programs are warmed a few meshes per frame (`warmInSlices`). The capture renders one cube face per frame with the shadows of the first face, and the filter runs one pass or tile per frame (`environmentInSteps`). The island environment is filtered the same way (`prefilterInSteps`).
- **Lamps**: the cascaded shadow shader replaces the light loop of three.js, `installLightCulling` (`src/lib/effect/light-culling.ts`) puts the test back that skips lamps facing away from a fragment. Without it a room with sixteen lamps costs many times the GPU time.

## Development

- `?ref=0.5` draws the original background over a 3D room at that opacity.
- `?interiors=0|1` overrides the setting without touching local storage.
- `?mute=1` silences all audio.
- `cockpit-lab.html?vehicle=moto&ref=0.5&steer=0.5&speed=0.5&fuel=0.8` renders a cockpit with its original dashboard overlaid.
- `window.__dev` exposes `engine`, `switchWorld` and `THREE`.
- `tests/interiors.test.ts` checks that every original control of every room and every cockpit action is a clickable 3D object at 4:3, 16:9, 21:9 and portrait.
