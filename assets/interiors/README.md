# 3D interiors

The optional `interiors3d` setting is independent of graphics presets and defaults to off. Its UI label is **3D interiors**. It covers every vehicle (bike, motorcycle, ambulance, tow truck, dune buggy, jetski, race car, helicopter in act 1 and act 3, skateboard) and the building interiors (hospital, garage, police station, information center). Changes take effect on the next vehicle or building entry.

## Fidelity rule

The interiors are the original dashboards rebuilt in 3D, not reinterpretations. Every part comes from the original bitmaps (bike: `public/org/isle/11.png`, `260.png`, `261.png`, `264.png`; motorcycle: `151.png`, `257.png`, `258.png`, `154.png`, `155.png`). Parts are placed by back-projecting measured pixel positions through the game camera (50° vertical FOV, 640x480), so a 4:3 render lines up with the original overlay. Parts that the original cut off at the 640x480 frame edge, such as the rider's arms and the handlebar ends, continue naturally for widescreen.

## Files

- Shared generator kit: `assets/interiors/interior_kit.py` (`screen(x, y, depth)` back-projection, lathe/sweep/extrude helpers, screen-traced flat decals for printed stickers and meter slots, the embossed Information button, minifig clamp hands with wrist pegs and arms, export and previews)
- Bike: `build-bike.py`, `bike.blend`, `bike-preview.png` (4:3), `bike-wide-preview.png` (16:9), runtime `public/models/interiors/bike.glb`
- Motorcycle: `build-moto.py`, `moto.blend`, `moto-preview.png`, `moto-wide-preview.png`, runtime `public/models/interiors/moto.glb`
- Enlarged original hand reference: `original-bike-hand.png`

Rebuild from a fresh Blender session:

```sh
blender --background --python assets/interiors/build-bike.py
blender --background --python assets/interiors/build-moto.py
```

For layout work, `INTERIOR_DRAFT=/tmp/draft.png` renders a fast 640x480 Workbench draft without exporting. `INTERIOR_DRAFT_WIDTH=853` renders the widescreen framing. Compare the draft against the original by compositing the bitmaps at their action locations (bike dashboard at y 330, arms at y 341, horn at 289,281, info at 296,388; motorcycle dashboard at y 292, arms at y 298, info at 291,402).

GLB export includes only the model hierarchy, with modifiers applied. Preview cameras and lights are not exported.

## Runtime metadata

Vehicle cockpits (`src/lib/interiors/vehicle-interior.ts`) read these glTF extras:

- `interiorAction` on a group: `exit`, `horn`, `info`, `takeoff`, `land`, `pizza`, `donut`. Pressed buttons move slightly away from the camera. Hidden groups (inactive variants) cannot be picked; act 3 disables `exit`.
- `interiorMeter` on a fill mesh: `speed` or `fuel`. The fill grows along its local X axis and is revealed with a clipping plane.
- `interiorVariant` on a group: shown only when the variant is active (`act1` / `act3` helicopter, `empty` / `pizza` skateboard).
- `interiorColor` on a mesh or group: save-game color key (`c_dbfrfny4`, `c_jsfrnty5`, `c_jswnshy5`, `c_rcfrnty6`, `c_rcedgey0`). The player's color replaces the base color, using colors measured from the original dashboards.
- `interiorIndicator` on a mesh: lit when the act 3 target counter is at least this number.
- `interiorSteer` on an Empty: maximum angle in degrees. The Empty rotates about its local Blender Z axis with the steering input; positive input turns left.
- `interiorBend` on a sleeve group: JSON `{ steer, from, to }` in Blender coordinates. Sleeve vertices follow the named steer group with a smoothstep weight from `from` (fixed shoulder) to `to` (wrist), so the arms bend while the hands stay on the wheel, handlebar or stick.

Building rooms (`src/lib/interiors/building-interior.ts`, built with `building_kit.py` from the original camera in `building-cameras.json`) read:

- `interiorControl` on a group: the original control name, optionally scoped by view (`infodoor:LeftArrow_Ctl`). Children tagged `interiorState` `up` / `down` mirror the pressed or toggled state. Without states the group dips while pressed. Clicks still use the original pixel masks, and the 2D button bitmaps are hidden.
- `interiorImage` / `interiorImageHidden` on a group: shown / hidden while the original 2D image (`<siFile>.<id>`) is visible, for blinking LEDs and the act 2 and act 3 red alarm light in the information center.
- `interiorLight` on an Empty: JSON light description (`point`, `spot`, `directional`, `hemisphere`, `ambient`) created as a Three.js light at runtime. Spots point along the Empty's local -Z (Blender).

In 3D mode buildings keep the original vertical field of view and widen horizontally, so widescreen shows more of the room, and 2D overlays (map hotspots, portraits, movies) still line up with the 4:3 center.

The four information center views (main, score, door, elevator) share one rotunda model (`infocenter.glb`), placed per view by `src/lib/interiors/infocenter-views.ts`. The arrows turn the camera to the neighboring view inside the rotunda with a motion blur (`src/lib/interiors/infocenter-turn.ts`, `src/lib/effect/motion-blur.ts`) and then cut to the next view.

`src/lib/interiors/interior-render.ts` renders the cockpit into a transparent, multisampled layer after the island and before the 2D HUD. The interior camera copies the island camera's world transform each frame, and the cockpit is parented to it, so lighting works in world space. It uses the island's environment map (or a generated sky environment when the preset has none), the island's active sun direction and colour, a hemisphere fill and a 1024-pixel self-shadow map. With PBR materials the cockpit also samples the island irradiance grid. Interior shadows and local clipping are enabled only for this pass, and renderer state is restored afterward.

When island shadows are enabled, the cockpit samples the island's cascaded shadow maps in world space. Riding under a bridge or through a tunnel reduces direct sunlight on the cockpit.

Framing keeps the original 50° vertical field of view and the bottom anchor. The camera widens the view only when needed so that both `curved hand` meshes (plus a 4% margin) fit on screen. In 4:3 the hands and grips are complete instead of cut off; wider screens show more of the island around an unchanged cockpit.

When turning, the cockpit rolls up to 2.5° into the turn around a pivot near the ground, damped so it eases in and out. This comes on top of the camera lean.

## Manual browser check

1. Open Settings, enable **Interiors > 3D interiors**, then enter the bike and the motorcycle.
2. Compare with the original dashboards in 4:3. Both hands should be fully visible. In widescreen, the arms should continue toward the lower corners.
3. Ride and turn. The cockpit should lean slightly into the turn, and the motorcycle speed and fuel gauges should fill. Ride under a bridge: the cockpit should darken and recover smoothly.
4. Click the bell, click a hand to dismount, re-enter, and click the information button.
5. Disable the setting and re-enter. The original overlay should return.

## Building views and authoring

Hospital, garage, police station and the information center use Blender models. Each has a matching `build-<name>.py` generator, editable blend file and two preview renders in this directory. Rebuild a model from the repository root, for example with `blender -b --python-exit-code 1 -P assets/interiors/build-infocenter.py`. The information center generator and the camera turn read the same view transforms from `building-cameras.json`.

The four vehicle assembly bays, the garage and police entrances, the elevator cabin and upper deck views, the jukebox and the two open books use fixed perspective views. `src/lib/interiors/room-shell.ts` defines their floor and wall geometry, raised fixtures and side extensions. The original artwork supplies the surface detail and window openings. Controls, score and registration text, elevator movies, and assembled vehicle parts keep their original layers.

Enable **3D interiors** and the screen fill option to see the wider framing. At the information desk, follow the arrows through the score display, revolving door and elevator, then turn back. In later acts the desk uses the red alarm lighting.
