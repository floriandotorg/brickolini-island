import bpy
import json
import math
import sys
from pathlib import Path
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from interior_kit import Interior, bend, material, pixels, plastic, screen
from icon_parts import Decal, Icons, Plane, Sphere, grill_decal

interior = Interior('Dune buggy interior', 'dunecar')
root = interior.root
red = plastic('Dune buggy red plastic', '#c00008')
fender = plastic('Dune buggy front fender', '#1e7d26', roughness=0.2)
white = plastic('Dune buggy white plastic', '#eef2f6', roughness=0.22)
grey = plastic('Dune buggy grey plastic', '#b4b5b2', roughness=0.3)
foot = plastic('Dune buggy grey hinge', '#8e8f8e', roughness=0.35)
rubber = material('Dune buggy tire rubber', '#0b0b0c', roughness=0.55, coat=0.2, coat_roughness=0.4)
yellow = plastic('Rider yellow hands', '#f5c800', roughness=0.34)
sleeve = plastic('Rider white arms', '#ececec', roughness=0.38)
horn_red = plastic('Horn red disc', '#c8101c', roughness=0.3)
info_white = plastic('Information white disc', '#f6f6f6', roughness=0.18)
outline = material('Information outline', '#303030', roughness=0.5)
pod = plastic('Gauge grey', '#9a9a9a', roughness=0.3)
grill = plastic('Grill dark grey', '#5c5d60', roughness=0.3)
icons = Icons(interior)


def on_plane(x, y, point, normal):
    direction = screen(x, y, 1.0)
    return direction * (Vector(point).dot(normal) / direction.dot(normal))


def panel(name, outline_pixels, point, normal, along, thickness, surface, parent=None, bevel=0.0012, meter=None, lift=0.0):
    point = Vector(point)
    normal = Vector(normal).normalized()
    u = (Vector(along) - normal * Vector(along).dot(normal)).normalized()
    v = normal.cross(u)
    shape = []
    for corner in outline_pixels:
        hit = on_plane(corner[0], corner[1], point, normal) - point
        shape.append((hit.dot(u), hit.dot(v), *[pixels(radius, point.y) for radius in corner[2:]]))
    return interior.extrude(name, shape, thickness, point - normal * (thickness - lift), u, v, surface, parent, bevel, meter)


handlebar = interior.group('Handlebar', root)
bar_depth = 1.38
bar_radius = pixels(20, bar_depth)
center_left = screen(244, 311, bar_depth)
center_right = screen(396, 311, bar_depth)
reach_left = screen(100, 328.5, 1.26) - center_left
reach_right = screen(540, 327.5, 1.26) - center_right
bar = bend([center_left + reach_left * 1.62, center_left, center_right, center_right + reach_right * 1.62], 0.03)
interior.sweep('Red handlebar', bar, bar_radius, red, handlebar, start_cap=0.02, end_cap=0.02)

front = Vector((0, -1, 0))
leg_depth = 1.34
leg_bottom = screen(0, 401, leg_depth).z
bridge_depth = 1.4
bridge_top = center_left.z
bridge_bottom = screen(0, 352, bridge_depth).z
interior.box('Handlebar clamp bridge', (0, bridge_depth + 0.04, (bridge_top + bridge_bottom) / 2), (2 * screen(380, 0, bridge_depth).x, 0.08, bridge_top - bridge_bottom), 0.008, red, handlebar)
for side in (-1, 1):
    inner = abs(screen(296, 0, leg_depth).x)
    outer = abs(screen(262, 0, leg_depth).x)
    top = center_left.z
    interior.box(f'Handlebar clamp leg {"left" if side < 0 else "right"}', (side * (inner + outer) / 2, leg_depth + 0.04, (top + leg_bottom) / 2), (outer - inner, 0.08, top - leg_bottom), 0.012, red, handlebar)

column_depth = 1.3
column_top = screen(0, 352, column_depth).z
block_top = leg_bottom
block_depth = screen(0, 417, 1.0).z
block_depth = block_top / block_depth
column_half = abs(screen(296, 0, column_depth).x)
interior.box('Steering column', (0, column_depth + 0.045, (column_top + block_top - 0.02) / 2), (2 * column_half, 0.09, column_top - block_top + 0.02), 0.006, white)

for side in (-1, 1):
    inner = abs(screen(296, 0, leg_depth).x)
    outer = abs(screen(262, 0, leg_depth).x)
    interior.box(f'Clamp hinge plate {"left" if side < 0 else "right"}', (side * (inner + outer) / 2, (block_depth + leg_depth + 0.06) / 2, block_top + 0.003), (outer - inner + 0.004, leg_depth + 0.06 - block_depth, 0.008), 0.003, foot)

base_top = screen(0, 458, block_depth).z
base_depth = block_depth + 0.002
block_half = abs(screen(258, 0, block_depth).x)
interior.box('Console upper block', (0, block_depth + 0.15, (block_top + base_top - 0.4) / 2), (2 * block_half, 0.3, block_top - base_top + 0.4), 0.006, white)
base_half = abs(screen(200, 0, base_depth).x)
interior.box('Console base', (0, base_depth + 0.15, base_top - 0.2), (2 * base_half, 0.3, 0.4), 0.006, white)

horn = interior.group('Horn', root, 'horn')
horn_center = screen(320, 385, column_depth - 0.002)
horn_radius = pixels(21, column_depth)
interior.lathe('Horn red disc', [(0.0, 0.0), (horn_radius, 0.0), (horn_radius, 0.008, 0.002), (0.0, 0.008)], horn_center, front, horn_red, horn, sides=64)
icons.horn(Decal(((0.692461, 0.00176374, 97.7366), (-0.00346856, 0.766311, 50.3125), (0, 0, 1)), Plane(horn_center + front * 0.008, front)), horn)

info_depth = block_depth - 0.001
panel('Information housing', [(210, 459, 2), (258, 459, 2), (258, 399, 24), (210, 399, 24)], screen(0, 0, info_depth), front, (1, 0, 0), 0.05, grey, bevel=0.005)
info = interior.group('Information', root, 'info')
info_radius = pixels(17, info_depth)
info_center = screen(232.5, 433, info_depth - 0.003)
cap_sphere = info_radius * 1.6
cap_height = cap_sphere - math.sqrt(cap_sphere ** 2 - info_radius ** 2)
cap_profile = [(cap_sphere * math.sin(math.asin(info_radius / cap_sphere) * (1 - n / 16)), cap_sphere * math.cos(math.asin(info_radius / cap_sphere) * (1 - n / 16)) - cap_sphere + cap_height) for n in range(17)]
interior.lathe('Information white disc', [(0.0, 0.0), *cap_profile], info_center, front, info_white, info, sides=64)
interior.lathe('Information outline ring', [(info_radius * 0.98, -0.002), (info_radius * 1.06, -0.002, 0.001), (info_radius * 1.06, 0.002, 0.001), (info_radius * 0.98, 0.002)], info_center, front, outline, info, closed=True)
icons.information((232.5, 433), 18.5, Sphere(info_center + front * (cap_height - cap_sphere), cap_sphere), info)

panel('Grill housing', [(382, 462, 12), (432, 462, 12), (432, 400, 25), (382, 400, 25)], screen(0, 0, info_depth), front, (1, 0, 0), 0.05, grey, bevel=0.006)
grill_point = screen(0, 0, info_depth - 0.002)
panel('Grill recess', [(388, 457, 8), (426, 457, 8), (427, 411, 19), (387, 411, 19)], grill_point, front, (1, 0, 0), 0.002, grill, bevel=0)
icons.grill(grill_decal((407.5, 434), 1.09, Plane(grill_point, front)), lift=0.5)

gauge_tilt = Vector((0, -math.cos(math.radians(8)), math.sin(math.radians(8))))
gauge_radius = pixels(23, block_depth)
for label, x in [('Fuel', 289.3), ('Speed', 351.4)]:
    interior.lathe(f'{label} gauge disc', [(0.0, -0.01), (gauge_radius, -0.01), (gauge_radius, 0.008, 0.002), (0.0, 0.008)], screen(x, 447.3, block_depth), gauge_tilt, pod, sides=64)
icons.fuel(Decal(((0.83601, -0.0165974, 230.005), (0.00046423, 0.841486, 72.513), (0, 0, 1)), Plane(screen(289.3, 447.3, block_depth) + gauge_tilt * 0.008, gauge_tilt)))
icons.speed(Decal(((0.638142, -0.0124827, 228.629), (-0.00169893, 0.649536, 183.603), (-1.77062e-06, -5.02832e-07, 1)), Plane(screen(351.4, 447.3, block_depth) + gauge_tilt * 0.008, gauge_tilt)))

lip_depth = 1.45
slope = math.radians(60)
lip_top = screen(0, 410, lip_depth).z
slope_normal = Vector((0, -math.sin(slope), math.cos(slope)))
slope_point = Vector((0, lip_depth, lip_top))


def fender_ring(left_pixels, depth):
    lip_bottom = screen(left_pixels[0], 425, depth)
    lip_upper = screen(left_pixels[1], 410, depth)
    crest = on_plane(left_pixels[2], 318, slope_point, slope_normal)
    return [lip_bottom, lip_upper, crest, Vector((lip_bottom.x, crest.y + 0.02, crest.z)), Vector((lip_bottom.x, crest.y + 0.02, lip_bottom.z))]


fender_parts = interior.group('Front fender', root)
fender_parts['interiorColor'] = 'c_dbfrfny4'
left_ring = fender_ring((109, 110, 124), lip_depth)
right_ring = fender_ring((530.5, 529.5, 516), lip_depth)
right_ring = [Vector((point.x, point.y, point.z)) for point in right_ring]
interior.solid('Fender slope', [left_ring, right_ring], fender, fender_parts, bevel=0.004)

center_lip = 1.465
center_top = screen(0, 386, center_lip).z
center_bottom = screen(0, 400, center_lip).z
center_point = Vector((0, center_lip, center_top))


def center_ring(x):
    bottom = screen(x, 400, center_lip)
    upper = screen(x, 386, center_lip)
    crest = on_plane(x, 318, center_point, slope_normal)
    return [bottom, upper, crest, Vector((bottom.x, crest.y + 0.02, crest.z)), Vector((bottom.x, crest.y + 0.02, bottom.z))]


interior.solid('Fender center step', [center_ring(218), center_ring(421)], fender, fender_parts, bevel=0.003)
panel('Fender white cap', [(218.5, 385.5), (420.5, 385.5), (420.5, 318), (218.5, 318)], center_point + slope_normal * 0.0005, slope_normal, (1, 0, 0), 0.004, white, bevel=0.0015)

tire_top_depth = 1.75
tire_radius = 0.3
tire_top = screen(0, 371, tire_top_depth).z
tire_half = abs(screen(88, 0, tire_top_depth).x)
shoulder = 0.06
interior.lathe('Front tire', [(0.0, -tire_half), (tire_radius - shoulder, -tire_half), (tire_radius, -tire_half + shoulder, shoulder), (tire_radius, tire_half - shoulder, shoulder), (tire_radius - shoulder, tire_half), (0.0, tire_half)], (0, tire_top_depth, tire_top - tire_radius), (1, 0, 0), rubber, sides=96)

hand_outer = pixels(36, 1.24)
bends = []
for side, name, center, reach in [(-1, 'LeftHand', center_left, reach_left), (1, 'RightHand', center_right, reach_right)]:
    grip_start = center + reach * (1.22 if side < 0 else 1.18)
    grip_end = center + reach * (1.7 if side < 0 else 1.66)
    cuff = screen(320 + side * 332, 362, 1.12)
    arm = [cuff, cuff + Vector((side * 0.015, -0.09, -0.12)), Vector((side * 0.95, 0.8, -0.95)), Vector((side * 1.02, 0.5, -1.15))]
    group = interior.hand(name, 'exit', grip_start, grip_end, hand_outer, (grip_end - grip_start).length, yellow, sleeve, side, arm, bar_radius, 0.08)
    group.parent = handlebar
    arm_group = interior.group(f'{name[:-4]}Arm', root, 'exit')
    bpy.data.objects[f'{name} sleeve'].parent = arm_group
    bends.append((arm_group, arm[-1], arm[0]))

pivot = Matrix.Translation((0, bar_depth, center_left.z))
for child in handlebar.children:
    child.matrix_basis = pivot.inverted() @ child.matrix_basis
handlebar.matrix_basis = pivot
handlebar['interiorSteer'] = 12.0
for arm_group, fixed, wrist in bends:
    arm_group['interiorBend'] = json.dumps({'steer': handlebar.name, 'from': [round(value, 5) for value in fixed], 'to': [round(value, 5) for value in wrist]})

interior.finish()
