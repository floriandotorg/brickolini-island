import bpy
import json
import math
import sys
from pathlib import Path
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from interior_kit import Interior, ball, bend, horizontal_tangent, material, pixels, plastic, screen, vertical_tangent
from icon_parts import Decal, Icons, Plane, Sphere, grill_decal

interior = Interior('Jetski interior', 'jetski')
root = interior.root
red = plastic('Jetski red plastic', '#c00008')
front_paint = plastic('Jetski front deck', '#006626', roughness=0.25)
windshield_paint = plastic('Jetski windshield', '#006626', roughness=0.12)
grey = plastic('Jetski grey plastic', '#9c9c94', roughness=0.3)
light_grey = plastic('Jetski light grey', '#d4d4cc', roughness=0.25)
display = material('Jetski display black', '#030303', roughness=0.15, coat=0.6)
yellow = plastic('Rider yellow hands', '#f5c800', roughness=0.34)
sleeve = plastic('Rider white arms', '#ececec', roughness=0.38)
white = plastic('Information white ball', '#f6f6f6', roughness=0.18)
outline = material('Information outline', '#303030', roughness=0.5)
pod = plastic('Gauge grey', '#a4a4a4', roughness=0.3)
grill = plastic('Grill dark grey', '#5c5d60', roughness=0.3)
icons = Icons(interior)

pitch = 0.0
up = Vector((0, math.sin(pitch), math.cos(pitch)))
forward = Vector((0, math.cos(pitch), -math.sin(pitch)))
right = Vector((1, 0, 0))


def project(point):
    return 320 + point.x / (point.y * horizontal_tangent) * 320, 240 - point.z / (point.y * vertical_tangent) * 240


def on_plane(x, y, point, normal):
    direction = screen(x, y, 1.0)
    return direction * (Vector(point).dot(normal) / direction.dot(normal))


def solve(height_to_pixel, target, low=-1.0, high=1.0):
    for _ in range(60):
        middle = (low + high) / 2
        if (height_to_pixel(middle) > target) == (height_to_pixel(low) > target):
            low = middle
        else:
            high = middle
    return (low + high) / 2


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


def prism(name, outline_pixels, point, normal, height, surface, parent=None, bevel=0.004):
    top = [on_plane(x, y, point, normal) for x, y in outline_pixels]
    return interior.solid(name, [[corner - Vector(normal) * height for corner in top], top], surface, parent, bevel=bevel)


handlebar = interior.group('Handlebar', root)
bar_depth = 1.38
bar_radius = pixels(20, bar_depth)
center_left = screen(244, 311.5, bar_depth)
center_right = screen(396, 311.5, bar_depth)
reach_left = screen(100, 328, 1.26) - center_left
reach_right = screen(540, 328, 1.26) - center_right
bar = bend([center_left + reach_left * 1.62, center_left, center_right, center_right + reach_right * 1.62], 0.03)
interior.sweep('Red handlebar', bar, bar_radius, red, handlebar, start_cap=0.02, end_cap=0.02)

base_front = screen(320, 450, 1.2)
base_height = solve(lambda height: project(base_front - up * height)[1], 474, 0.0, 0.3)
deck_point = base_front - up * base_height
prism('Console base', [(216, 410), (423, 410), (442, 450), (197, 450)], base_front, up, base_height + 0.02, red, bevel=0.005)

deck = interior.group('Front deck', root)
deck['interiorColor'] = 'c_jsfrnty5'
prism('Front deck plate', [(115, 420), (525, 420), (585, 500), (55, 500)], deck_point, up, 0.03, front_paint, deck, bevel=0.006)

leg_front = on_plane(278, 426, base_front, up).y
bridge_depth = leg_front + 0.06
bridge_bottom = screen(0, 352, bridge_depth).z
interior.box('Handlebar clamp bridge', (0, bridge_depth + 0.04, (center_left.z + bridge_bottom) / 2), (2 * screen(380, 0, bridge_depth).x, 0.08, center_left.z - bridge_bottom), 0.008, red, handlebar)
for side in (-1, 1):
    inner = abs(screen(296, 0, leg_front).x)
    outer = abs(screen(262, 0, leg_front).x)
    bottom = on_plane(278, 426, base_front, up).z
    interior.box(f'Handlebar clamp leg {"left" if side < 0 else "right"}', (side * (inner + outer) / 2, leg_front + 0.04, (center_left.z + bottom) / 2), (outer - inner, 0.08, center_left.z - bottom), 0.012, red, handlebar)

column_depth = leg_front - 0.04
column_top = screen(0, 352, column_depth).z
column_bottom = on_plane(320, 440, base_front, up).z
column_half = abs(screen(296, 0, column_depth).x)
interior.box('Steering column', (0, column_depth + 0.045, (column_top + column_bottom) / 2), (2 * column_half, 0.09, column_top - column_bottom), 0.006, red)

info = interior.group('Information', root, 'info')
ball_depth = column_depth - 0.02
ball_radius = pixels(23.75, ball_depth)
ball_center = screen(320, 395.5, ball_depth)
ball_axis = (-ball_center).normalized()
interior.lathe('Information socket', [(0.0, -0.02), (ball_radius * 1.12, -0.02), (ball_radius * 1.12, 0.0, 0.004), (ball_radius * 1.05, 0.004, 0.002), (0.0, 0.004)], ball_center + ball_axis * 0.004, ball_axis, red, sides=64)
interior.lathe('Information white face', ball(ball_radius, 32), ball_center, ball_axis, white, info, sides=64)
interior.lathe('Information outline ring', [(ball_radius * 0.99, -0.004), (ball_radius * 1.04, -0.004, 0.002), (ball_radius * 1.04, 0.002, 0.002), (ball_radius * 0.99, 0.002)], ball_center, ball_axis, outline, info, closed=True)
icons.information((320, 395), 23.5, Sphere(ball_center, ball_radius), info)

grill_point = screen(320, 450, 1.19)
panel('Grill housing', [(298, 471, 10), (345, 471, 10), (345, 420, 23), (298, 420, 23)], grill_point, -forward, right, 0.04, light_grey, bevel=0.005)
grill_face = grill_point - forward * 0.001
panel('Grill recess', [(303, 466, 6), (340, 466, 6), (340, 432, 15), (303, 432, 15)], grill_face, -forward, right, 0.002, grill, bevel=0)
icons.grill(grill_decal((320.5, 449), 0.9, Plane(grill_face, -forward)), lift=0.5)

windshield = interior.group('Windshield', root)
windshield['interiorColor'] = 'c_jswnshy5'
lean = math.radians(18)
windshield_normal = Vector((0, -math.cos(lean), math.sin(lean)))
panel('Windshield screen', [(217, 412), (422, 412), (422, 334, 14), (217, 334, 14)], on_plane(320, 410, base_front, up), windshield_normal, right, 0.012, windshield_paint, windshield, bevel=0.003)

along_bar = reach_right.normalized()
bar_at_display = min((center_right + reach_right * (n / 200) for n in range(201)), key=lambda point: abs(project(point)[0] - 477))
toward_camera = -bar_at_display.normalized()
display_normal = (toward_camera - along_bar * toward_camera.dot(along_bar)).normalized()
display_normal = (display_normal + Vector((0, 0, 0.2))).normalized()
display_point = bar_at_display + display_normal * (bar_radius + 0.004)
panel('Display frame', [(393.5, 310.5), (559.5, 325.5), (560, 350.5), (395, 331.5)], display_point, display_normal, along_bar, 0.016, light_grey, handlebar, bevel=0.001)
panel('Display window', [(397, 314), (556.5, 329), (557, 347), (398, 328)], display_point, display_normal, along_bar, 0.002, display, handlebar, bevel=0, lift=0.0015)
visor_normal = (Vector((0, 0, 1)) + toward_camera * 0.9).normalized()
visor_normal = (visor_normal - along_bar * visor_normal.dot(along_bar)).normalized()
panel('Display visor', [(398, 284), (561.5, 297), (561.5, 316), (398, 300.5)], bar_at_display + visor_normal * (bar_radius + 0.004), visor_normal, along_bar, 0.012, grey, handlebar, bevel=0.0015)

pod_parts = {}
for label, pod_x, disc_x, disc_y, tilt_x, tilt_z, tilt, disc_pixels in [('Fuel', 150.5, 150.8, 383.4, 0.805, 0.594, 36.6, 40.1), ('Speed', 488.5, 488.2, 383.6, -0.774, 0.634, 35.8, 39.6)]:
    def base_front(row):
        center = on_plane(pod_x, row, deck_point, up)
        return center - forward * pixels(44.5, center.y)

    axis_base = on_plane(pod_x, solve(lambda row: project(base_front(row))[1], 468, 380.0, 480.0), deck_point, up)
    lower_radius = pixels(44.5, axis_base.y)
    flange_radius = pixels(57.5, axis_base.y)
    post_radius = pixels(33.5, axis_base.y)
    flange_bottom = solve(lambda height: project(axis_base + up * height - forward * flange_radius)[1], 449, 0.0, 0.4)
    flange_top = solve(lambda height: project(axis_base + up * height - forward * flange_radius)[1], 437, 0.0, 0.4)
    disc_center = screen(disc_x, disc_y, axis_base.y - post_radius * 1.5)
    toward = (-disc_center).normalized()
    tilt_direction = Vector((tilt_x, 0, tilt_z))
    tilt_direction = (tilt_direction - toward * tilt_direction.dot(toward)).normalized()
    disc_normal = toward * math.cos(math.radians(tilt)) + tilt_direction * math.sin(math.radians(tilt))
    disc_radius = pixels(disc_pixels, disc_center.y)
    interior.lathe(f'{label} pod base', [(0.0, -0.01), (lower_radius, -0.01), (lower_radius, flange_bottom), (0.0, flange_bottom)], axis_base, up, red, sides=72)
    interior.lathe(f'{label} pod flange', [(0.0, flange_bottom), (flange_radius, flange_bottom, 0.003), (flange_radius, flange_top, 0.004), (0.0, flange_top)], axis_base, up, red, sides=72)
    interior.lathe(f'{label} pod post', [(0.0, flange_top - 0.002), (post_radius, flange_top - 0.002), (post_radius, disc_center.z - axis_base.z, 0.004), (0.0, disc_center.z - axis_base.z)], axis_base, up, red, sides=72)
    interior.lathe(f'{label} gauge disc', [(0.0, -0.006), (disc_radius, -0.006), (disc_radius, 0.004, 0.002), (0.0, 0.004)], disc_center, disc_normal, pod, sides=72)
    pod_parts[label] = (disc_center + disc_normal * 0.004, disc_normal)


icons.fuel(Decal(((0.805564, 0.0380778, 1.5429), (0.408613, 0.265297, 57.5376), (0.00128167, -0.00123839, 1)), Plane(*pod_parts['Fuel'])))
icons.speed(Decal(((0.224449, -0.554055, 473.189), (-0.149285, 0.383901, 100.459), (-0.000626681, -0.000680197, 1)), Plane(*pod_parts['Speed'])))

hand_outer = pixels(36, 1.24)
bends = []
for side, name, center, reach in [(-1, 'LeftHand', center_left, reach_left), (1, 'RightHand', center_right, reach_right)]:
    grip_start = center + reach * (1.24 if side < 0 else 1.2)
    grip_end = center + reach * (1.72 if side < 0 else 1.68)
    cuff = screen(320 + side * 334, 362, 1.12)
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
