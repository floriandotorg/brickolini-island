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

## Info center (`rooms/rotunda/`, `src/lib/world/rotunda-walker.ts`)

The four info center views (`infomain`, `infoscor`, `infodoor`, `elevbott`) share one room built in the hall frame (the `infomain` frame). `layout.ts` places every view so that its original camera lands on the same standpoint with the same eye height, rotated in 90° steps and scaled about the camera (`viewToHall`). Each world shows the hall through `hallToView`, so its original 3D content still lines up, and spot/point lights are compensated for the scale.

`RotundaWalker` drives the camera in those worlds. There is no free movement, the camera only follows scripted moves:

- Arrow signs turn the camera 90° (with motion blur) to the next view and then switch worlds with the `seamless` transition. Neighbouring views are preloaded, and their original objects (score cube, infoman, plants) are mirrored as static proxies so nothing pops in.
- Clicking a control of another view turns to that view and presses it there.
- `leaveThrough('door')` walks through the revolving door (the wings follow the camera) before the island fades in. `leaveThrough('elevator')` opens the cabin doors and walks to the panel before the ride takes over.
- `arriveThrough('door' | 'elevator')` (`arrivals.ts`) makes the next info center world start inside the door or the cabin and walk to its standpoint. The island sets it when the info center is clicked, the elevator when it reaches the ground floor.

The registration book flies from the desk and opens (`rooms/books/flight.ts`); the registration world dims the room behind it, and closes the book and flies it back before returning.

## Elevator (`rooms/elevator/cabin.ts`, `rooms/elevator.ts`)

One cabin model (round walls, sliding doors, the panel with gauge, window and buttons) is used in the info center, in the ride world and on the deck. Its frame is the ride view: the camera stands at `(0, CABIN_EYE, 0)` and looks along +z at the panel, so the same pose shows the same picture in all three places and the world switch is a plain fade. The ride itself is an eased camera move in `worlds/elevator/index.ts`; the gauge needle and floor lamps follow the camera height.

## Observation deck (`rooms/deck.ts`, `rooms/deck/`, `src/lib/world/deck-walker.ts`)

The four original deck views are one real deck in the `observe` world; `roomWorld` redirects `elevopen`, `seaview` and `elevdown` to it. `deck/layout.ts` holds the plan (size, cabinet, elevator, furniture) and `isWalkable`. `DeckWalker` walks with the arrow keys or WASD (Q/E strafe), looks around by dragging, steps out of the cabin on arrival and walks back into it when the elevator is clicked. With the mouse and WASD control scheme it works like on the island: the mouse looks, W/S walk, A/D strafe, and a click acts on what the crosshair points at.

- **Cabinet** (`deck/cabinet.ts`): built from the original bitmap through its camera (`deck/view.ts`), so every control sits where the original has it. The screen on the sky console (`deck/sky-screen.ts`) is redrawn with the current sky colour and time of day.
- **Monkey** (`deck/monkey.ts`, `deck/monkey-route.ts`): the left door opens, the monkey peeks out, runs a lap around the visitor and hops back in. `monkeyRoute` plans the lap on the free floor; `MonkeyAct` drives the door, the gait and the head, which keeps looking at the visitor. Without 3D interiors the original movie plays.
- **Light** (`deck/daylight.ts`): the deck is lit by the island sun and its shadow cascades (`isolateMaterials = 'probes'` only keeps it out of the island light probes). `deckDaylight` follows the sky: the fill light takes the sky colour and the ceiling lamps come on at night.

## Sky (`src/lib/sky-color.ts`, `src/lib/world/island-sky.ts`)

The sun, moon and sky colour buttons change the saved sky colour (hue and lightness). `skyMood` turns it into `night`, `glare` and a hue shift, and `IsleBase` fades towards it, so the change is visible on the whole island:

- With the **sun** setting, `enhanceSky` extends the sky shader with the tint, a night sky with stars and a moon in place of the sun, and `moodLight` scales the sun, the environment, the fog and the water. Light probes are always captured in neutral daylight (`captureProbe`) and scaled by `worldLight` when shading, so day and night switch without a recapture.
- Without it, the sky is the plain saved colour and tints the original lights, as in the original game.

At night `CityLights` (`src/lib/world/city-lights.ts`) lights the town. Windows, clear yellow and white parts and the heads of the street lamps (the bush plants) get a glowing overlay, lit houses and lamps throw a pool of light on the ground, and the lamps nearest to the camera carry a real point light. Plants and buildings are rescanned once a second, so a plant that is turned into a lamp starts to shine. Light probes are captured without the city lights.

## Transitions

`switchWorld(spawn, { transition })` takes `mosaic`, `fade` (snapshot crossfade) or `seamless` (no transition). With 3D interiors on, every switch from or to a world with a 3D room defaults to `fade`. Clicking a building on the island walks to the spot its exit spawn uses (`IsleBase.approach`); from far away or from behind the building the camera first cuts to a run-up in front of the door. With 3D interiors off everything uses the original mosaic.

## Cockpits (`cockpits/`, `vehicle-interior.ts`, `interior-render.ts`)

`cockpits/index.ts` maps each vehicle to a builder. The cockpit hangs under a camera with a 50° vertical FOV at 4:3, anchored to the bottom of a 640x480 frame, rendered in its own pass over the island and lit by the island sun and its shadow cascades. Tags in `userData`: `action` (`exit`, `horn`, `info`, `takeoff`, `land`, `pizza`, `donut`), `press`, `meter` + `meterAxis`, `steer` + `steerAxis` (positive turn is left), `stretch` (`{ anchor, target }`: a unit-length mesh stretched from an anchor that moves with the steering to a fixed point, used for forearms), `variant` (`act1`, `act3`, `pizza`, `empty`), `paint` (save-game color key or `sleeve`), `indicator` (act 3 target dots), `frame` (always on screen).

## Kit (`kit/`)

Geometry (bevelled boxes, lathes, extrusions), brick parts at minifig scale (`STUD = 0.32`), PBR plastic and paint materials, canvas-drawn decals, lights with shadows, and `island-map.ts`, a top-down render of the real island (`public/interiors/island-map.webp`) used for every island map.

## Development

- `?ref=0.5` draws the original background over a 3D room at that opacity.
- `?interiors=0|1` overrides the setting without touching local storage.
- `?mute=1` silences all audio.
- `cockpit-lab.html?vehicle=moto&ref=0.5&steer=0.5&speed=0.5&fuel=0.8` renders a cockpit with its original dashboard overlaid.
- `window.__dev` exposes `engine`, `switchWorld` and `THREE`.
- `tests/interiors.test.ts` checks that every original control of every room and every cockpit action is a clickable 3D object at 4:3, 16:9, 21:9 and portrait.
