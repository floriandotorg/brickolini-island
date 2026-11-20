import json
import math
import sys
from pathlib import Path
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from interior_kit import Interior, ball, bend, fillet, material, pixels, plastic, screen

interior = Interior('Race car interior', 'racecar')
root = interior.root
red = plastic('Race car red', '#c40000')
top_plate = plastic('Race car top plate', '#006c28')
side_wedge = plastic('Race car side wedges', '#006c28')
blue = plastic('Race car blue', '#003ed1')
floor_white = plastic('Race car floor white', '#f2f2f2', roughness=0.4)
yellow = plastic('Race car yellow', '#ffce00')
grey = plastic('Race car light grey', '#bdbdb7', roughness=0.32)
face_grey = plastic('Icon face grey', '#9a9a9a', roughness=0.4)
grill_grey = plastic('Grill grey', '#b4b4b4', roughness=0.25)
rim_black = material('Steering wheel black', '#050506', roughness=0.12, coat=1.0, coat_roughness=0.03)
spoke_grey = plastic('Steering spoke grey', '#383838', roughness=0.3)
silver = material('Steering hub silver', '#c8c8c8', metallic=0.85, roughness=0.22)
hub_green = plastic('Horn hub green', '#00ad00', roughness=0.3)
horn_grey = plastic('Horn icon grey', '#7b7b7b', roughness=0.3)
icon_black = material('Icon black', '#060606', roughness=0.45)
tire_black = material('Tire rubber', '#0b0b0b', roughness=0.45, coat=0.4, coat_roughness=0.2)
slot = material('Gauge black', '#050505', roughness=0.5)
speed_fill = material('Speed gauge red', '#bd0000', roughness=0.4, emission=0.4)
pump = plastic('Fuel pump blue', '#a8b8ec', roughness=0.3)
pump_outline = plastic('Fuel pump outline', '#3c4c9c', roughness=0.35)
pump_window = plastic('Fuel pump window', '#e8eeff', roughness=0.2)
wing_white = plastic('Speed wing white', '#f8f8f8', roughness=0.3)
brick_red = plastic('Speed brick red', '#f00000', roughness=0.3)
info_white = plastic('Information white ball', '#f6f6f6', roughness=0.18)
letter_green = plastic('Information green letter', '#1e9a28', roughness=0.22)
wheel_yellow = plastic('Grill wheel yellow', '#e0a400', roughness=0.3)
hand_yellow = plastic('Rider yellow hands', '#f5c800', roughness=0.34)
sleeve_white = plastic('Rider white arms', '#ececec', roughness=0.38)

floor_z = -0.5


def frame(name, center, x_axis, y_axis, size, radius, surface, parent=None):
    x_axis = Vector(x_axis).normalized()
    y_axis = (Vector(y_axis) - x_axis * Vector(y_axis).dot(x_axis)).normalized()
    value = interior.box(name, (0, 0, 0), size, radius, surface, parent)
    value.matrix_basis = Matrix.Translation(center) @ Matrix((x_axis, y_axis, x_axis.cross(y_axis))).transposed().to_4x4()
    return value


def ray_plane(x, y, origin, normal):
    direction = screen(x, y, 1.0)
    return direction * (Vector(normal).dot(Vector(origin)) / Vector(normal).dot(direction))


def decal(name, outline, origin, normal, lift, thickness, surface, parent=None, bevel=0.0):
    normal = Vector(normal).normalized()
    base = [ray_plane(x, y, origin, normal) for x, y in outline]
    count = len(base)
    vertices = [point + normal * lift for point in base] + [point + normal * (lift + thickness) for point in base]
    faces = [tuple(reversed(range(count))), tuple(range(count, 2 * count))]
    for n in range(count):
        m = (n + 1) % count
        faces.append((n, m, m + count, n + count))
    value = interior.mesh(name, vertices, faces, surface, parent, sharp=40)
    if bevel > 0:
        modifier = value.modifiers.new('Soft edges', 'BEVEL')
        modifier.width = bevel
        modifier.segments = 3
        modifier.limit_method = 'ANGLE'
        modifier.harden_normals = True
    return value


def stroke(points, width):
    left = []
    right = []
    for n, point in enumerate(points):
        previous = Vector(points[max(n - 1, 0)])
        following = Vector(points[min(n + 1, len(points) - 1)])
        tangent = (following - previous).normalized()
        offset = Vector((-tangent.y, tangent.x)) * width / 2
        left.append(tuple(Vector(point) + offset))
        right.append(tuple(Vector(point) - offset))
    return left + list(reversed(right))


def ellipse(cx, cy, rx, ry, steps=24):
    return [(cx + rx * math.cos(2 * math.pi * n / steps), cy + ry * math.sin(2 * math.pi * n / steps)) for n in range(steps)]


def vertical_cylinder(left, right, depth):
    start = math.atan(screen(left, 240, 1.0).x)
    end = math.atan(screen(right, 240, 1.0).x)
    middle = (start + end) / 2
    return depth * math.tan(middle), depth / math.cos(middle) * math.sin((end - start) / 2)


def block(name, x_range, y_range, z_range, radius, surface, parent=None):
    return interior.box(name, ((x_range[0] + x_range[1]) / 2, (y_range[0] + y_range[1]) / 2, (z_range[0] + z_range[1]) / 2), (x_range[1] - x_range[0], y_range[1] - y_range[0], z_range[1] - z_range[0]), radius, surface, parent)


block_front = 1.261
block_back = 1.53
block_top = -(112.5 / 240) * math.tan(math.radians(25)) * block_front
block_left = screen(170, 400, block_front).x
block_right = 0.52
plate_thickness = 0.006
block('Red block', (block_left, block_right), (block_front, block_back), (floor_z - 0.02, block_top - plate_thickness + 0.002), 0.008, red)
top_plate_group = interior.group('Top plate and studs', root)
top_plate_group['interiorColor'] = 'c_rcfrnty6'
block('Top plate', (block_left, block_right), (block_front, block_back), (block_top - plate_thickness, block_top), 0.003, top_plate, top_plate_group)

stud_depth = 1.3876
stud_x, stud_radius = vertical_cylinder(240, 300, stud_depth)
stud_height = 0.0535
for n, x in enumerate([stud_x, -stud_x]):
    base = Vector((x, stud_depth, block_top - 0.002))
    interior.lathe(f'Top plate stud {n}', [(0.0, 0.0), (stud_radius, 0.0), (stud_radius, stud_height + 0.002, 0.004), (0.0, stud_height + 0.002)], base, (0, 0, 1), top_plate, top_plate_group, sides=64)

blue_front = 1.095
blue_top = -(188 / 240) * math.tan(math.radians(25)) * blue_front
blue_left = screen(31, 428, blue_front).x
blue_right = screen(150, 428, blue_front).x
block('Blue block', (blue_left, blue_right), (blue_front, 1.46), (floor_z - 0.02, blue_top), 0.006, blue)

block('White floor', (-0.66, 0.66), (0.35, 1.7), (floor_z - 0.06, floor_z), 0.004, floor_white)
console_half = 0.535 * -floor_z
block('Red floor tile', (-console_half, console_half), (0.35, block_front + 0.01), (floor_z - 0.01, floor_z + 0.002), 0.002, red)

wedge_inner = screen(103, 430, blue_front).x
wedge_top = -(190 / 240) * math.tan(math.radians(25)) * blue_front
wedge_slope = 0.115
wedge_front = 0.5
wedges = interior.group('Side wedges', root)
wedges['interiorColor'] = 'c_rcedgey0'
for side in (-1, 1):
    inner = wedge_inner * -side
    outer = 1.08 * side
    rings = []
    for depth in (blue_front, wedge_front):
        top = wedge_top - wedge_slope * (blue_front - depth)
        rings.append([(inner, depth, floor_z - 0.06), (outer, depth, floor_z - 0.06), (outer, depth, top), (inner, depth, top)])
    interior.solid(f'{"Left" if side < 0 else "Right"} side wedge', rings, side_wedge, wedges, bevel=0.006)

tire_depth = 1.56
tire_radius = 0.17
tire_angle = math.atan((376 - 240) / 240 * math.tan(math.radians(25)))
tire_z = -tire_depth * math.tan(tire_angle) - tire_radius / math.cos(tire_angle)
for side in (-1, 1):
    interior.lathe(f'{"Left" if side < 0 else "Right"} front tire', [(0.0, 0.0), (tire_radius * 0.8, 0.0), (tire_radius, 0.0, 0.06), (tire_radius, 0.42, 0.06), (tire_radius * 0.8, 0.42), (0.0, 0.42)], (0.64 * side, tire_depth, tire_z), (side, 0, 0), tire_black, sides=72)

speed_depth = 1.0
speed_center = screen(200, 412, speed_depth)
speed_outer = pixels(44, speed_depth)
speed_face = pixels(38, speed_depth)
speed_length = 0.143 * speed_depth
interior.lathe('Speed icon button', [(0.0, 0.004), (speed_face * 0.98, 0.004), (speed_face * 1.02, -0.001), (speed_outer, 0.0, 0.006), (speed_outer, speed_length), (0.0, speed_length)], speed_center, (0, 1, 0), grey, sides=72)
interior.lathe('Speed icon face', [(0.0, 0.0), (speed_face, 0.0), (speed_face, 0.006), (0.0, 0.006)], speed_center + Vector((0, 0.001, 0)), (0, 1, 0), face_grey, sides=72)
interior.lathe('Speed icon stand', [(0.0, 0.0), (0.03, 0.0), (0.03, speed_center.z - speed_outer * 0.5 - floor_z), (0.0, speed_center.z - speed_outer * 0.5 - floor_z)], (speed_center.x, speed_center.y + speed_length * 0.5, floor_z), (0, 0, 1), grey, sides=40)
speed_plane = speed_center + Vector((0, 0.001, 0))
toward = (0, -1, 0)
arrow = [(171, 416), (213, 416), (213, 410.5), (231, 419.5), (213, 428.5), (213, 423), (171, 423)]
decal('Speed arrow', arrow, speed_plane, toward, 0.0, 0.0025, icon_black)
wing = [(167, 396), (172, 392), (180, 389), (189, 387.5), (197, 389), (204, 393), (207, 399), (202, 402.5), (196, 400.5), (191, 403.5), (185, 401), (179, 402.5), (174, 399)]
decal('Speed wing outline', [(x + (x - 188) * 0.06, y + (y - 396) * 0.12) for x, y in wing], speed_plane, toward, 0.0, 0.002, icon_black)
decal('Speed wing', wing, speed_plane, toward, 0.0, 0.003, wing_white)
decal('Speed swoosh', stroke([(181, 389), (186, 385), (193, 383), (202, 382.5), (211, 384), (218, 388), (222, 393)], 1.4), speed_plane, toward, 0.0, 0.002, icon_black)
brick = [(192, 411), (196, 399.5), (209, 397.5), (225, 395), (222, 404.5), (208, 412)]
decal('Speed brick outline', [(x + (x - 208) * 0.08, y + (y - 404) * 0.12) for x, y in brick], speed_plane, toward, 0.0, 0.002, icon_black)
decal('Speed brick', brick, speed_plane, toward, 0.0, 0.004, brick_red)
for n, (x, y) in enumerate([(204, 396.5), (214.5, 395)]):
    decal(f'Speed brick stud {n}', ellipse(x, y, 3.2, 2.2, 16), speed_plane, toward, 0.003, 0.003, brick_red)

fuel_depth = 1.233
fuel_x, column_radius = vertical_cylinder(68, 140, fuel_depth)
fuel_axis = Vector((fuel_x, fuel_depth, 0))
blue_surface = blue_top
lower_radius = vertical_cylinder(58, 148, fuel_depth)[1]
flange_radius = vertical_cylinder(45, 160, fuel_depth)[1]
flange_bottom = -0.344
flange_top = -0.327
interior.lathe('Fuel tower base', [(0.0, blue_surface - 0.004), (lower_radius, blue_surface - 0.004), (lower_radius, flange_bottom, 0.004), (flange_radius, flange_bottom, 0.004), (flange_radius, flange_top, 0.004), (column_radius, flange_top), (0.0, flange_top)], (fuel_x, fuel_depth, 0), (0, 0, 1), grey, sides=72)
face_center = Vector((fuel_x, fuel_depth, -(103 / 240) * math.tan(math.radians(25)) * fuel_depth))
face_tilt = math.radians(46)
face_heading = Vector((math.sin(math.radians(50)), -math.cos(math.radians(50)), 0))
face_normal = (face_heading * math.sin(face_tilt) + Vector((0, 0, 1)) * math.cos(face_tilt)).normalized()
column_vertices = []
sides = 72
for n in range(sides):
    angle = 2 * math.pi * n / sides
    offset = Vector((math.cos(angle), math.sin(angle), 0)) * column_radius
    column_vertices.append(Vector((fuel_x, fuel_depth, flange_top - 0.004)) + offset)
for n in range(sides):
    angle = 2 * math.pi * n / sides
    offset = Vector((math.cos(angle), math.sin(angle), 0)) * column_radius
    column_vertices.append(face_center + offset + Vector((0, 0, -math.tan(face_tilt) * offset.dot(face_heading))))
column_faces = [tuple(reversed(range(sides))), tuple(range(sides, 2 * sides))] + [(n, (n + 1) % sides, (n + 1) % sides + sides, n + sides) for n in range(sides)]
column = interior.mesh('Fuel icon column', column_vertices, column_faces, grey, sharp=40)
column_bevel = column.modifiers.new('Soft edges', 'BEVEL')
column_bevel.width = 0.003
column_bevel.segments = 3
column_bevel.limit_method = 'ANGLE'
fuel_plane = face_center + face_normal * 0.0005
decal('Fuel gauge slot', [(111, 321), (116, 320), (130, 360), (124.5, 361)], fuel_plane, face_normal, 0.0, 0.0015, icon_black)
decal('Fuel pump head outline', [(78, 320), (105, 319), (107, 334), (79, 335)], fuel_plane, face_normal, 0.0, 0.0015, pump_outline)
decal('Fuel pump head', [(80, 321.5), (103.5, 320.5), (105, 332.5), (81, 333.5)], fuel_plane, face_normal, 0.0, 0.0025, pump)
decal('Fuel pump window', [(88.5, 325), (99, 324.5), (99.5, 328.5), (89, 329)], fuel_plane, face_normal, 0.0, 0.0032, pump_window)
decal('Fuel pump body outline', [(87, 332), (107, 332), (109.5, 358), (90, 359)], fuel_plane, face_normal, 0.0, 0.0015, pump_outline)
decal('Fuel pump body', [(89, 333), (105.5, 333), (107.5, 357), (91.5, 357.5)], fuel_plane, face_normal, 0.0, 0.0025, pump)
decal('Fuel pump base outline', [(89, 356), (117, 355), (120, 366), (90, 367)], fuel_plane, face_normal, 0.0, 0.0015, pump_outline)
decal('Fuel pump base', [(91, 357.5), (115.5, 356.5), (118, 364.5), (92, 365.5)], fuel_plane, face_normal, 0.0, 0.0025, pump)
decal('Fuel pump stripe', stroke([(96, 340), (97.5, 352)], 1.6), fuel_plane, face_normal, 0.0, 0.0032, pump_outline)
decal('Fuel pump hose', stroke([(81, 333), (77.5, 340), (78.5, 348), (82, 353), (88, 354)], 2.0), fuel_plane, face_normal, 0.0, 0.0028, pump_outline)

pole_depth = 1.213
pole_x, shaft_radius = vertical_cylinder(522, 568, pole_depth)
base_radius = vertical_cylinder(499, 584, pole_depth)[1]
cap_radius = vertical_cylinder(513, 583, pole_depth)[1]
cap_top = -(68 / 240) * math.tan(math.radians(25)) * (pole_depth + cap_radius)
cap_bottom = -0.2225
interior.lathe('Information pole', [(0.0, floor_z - 0.01), (base_radius, floor_z - 0.01), (base_radius, -0.44, 0.03), (base_radius * 0.72, -0.392, 0.025), (shaft_radius, -0.385, 0.006), (shaft_radius, cap_bottom - 0.004), (cap_radius, cap_bottom, 0.006), (cap_radius, cap_top, 0.006), (0.0, cap_top)], (pole_x, pole_depth, 0), (0, 0, 1), yellow, sides=72)

bar_depth = 1.22
bar_roll = math.atan(0.085)
bar_axis = Vector((math.cos(bar_roll), 0, -math.sin(bar_roll)))
bar_up = Vector((math.sin(bar_roll), 0, math.cos(bar_roll)))
bar_left = screen(361, 336.5, bar_depth)
bar_radius = pixels(16, bar_depth)
bar_length = (pole_x - bar_left.x) / bar_axis.x
interior.lathe('Gauge bar', [(0.0, 0.0), (bar_radius, 0.0, bar_radius * 0.7), (bar_radius, bar_length), (0.0, bar_length)], bar_left, bar_axis, yellow, sides=48)
frame_plane = Vector((0, bar_depth - bar_radius - 0.006, 0))
decal('Gauge frame', [(362, 333), (507.5, 345.5), (507.5, 364.5), (362, 353.5)], frame_plane, (0, -1, 0), -0.025, 0.025, grey, bevel=0.0015)
slot_corners = [ray_plane(x, y, frame_plane + Vector((0, -0.0005, 0)), (0, -1, 0)) for x, y in [(365.5, 349.5), (503.5, 361), (503.5, 348), (365.5, 336.5)]]
slot_u = slot_corners[1] - slot_corners[0]
slot_v = slot_corners[3] - slot_corners[0]
slot_length = slot_u.length
slot_height = slot_v.dot(bar_up)
slot_outline = [(0.0, 0.0), (slot_length, 0.0), (slot_length, slot_height), (0.0, slot_height)]
interior.extrude('Speed gauge slot', slot_outline, 0.0015, slot_corners[0], slot_u, bar_up, slot, bevel=0)
interior.extrude('Speed gauge fill', slot_outline, 0.003, slot_corners[0], slot_u, bar_up, speed_fill, bevel=0, meter='speed')
panel_depth = 1.285
panel_left = screen(368, 320, panel_depth)
panel_top = screen(368, 308, panel_depth)
panel_height = panel_top.z - block_top + 0.004
panel_length = (pole_x - panel_left.x) / bar_axis.x
panel_center = Vector((panel_left.x, panel_depth + 0.012, block_top - 0.004)) + bar_axis * (panel_length / 2) + bar_up * (panel_height / 2)
frame('Gauge back panel', panel_center, bar_axis, bar_up, (panel_length, panel_height, 0.024), 0.003, grey)

info = interior.group('Information', root, 'info')
info_direction = screen(541, 377, 1.0)
t = pole_depth - 0.3
for n in range(40):
    point = info_direction * t
    distance = math.hypot(point.x - pole_x, point.y - pole_depth) - shaft_radius
    t += distance
info_surface = info_direction * t
info_radius = pixels(18, info_surface.y)
info_axis = (-info_surface).normalized()
info_center = info_surface - info_axis * info_radius * 0.15
interior.lathe('Information collar', [(0.0, -0.03), (info_radius * 1.28, -0.03), (info_radius * 1.28, info_radius * 0.12, 0.006), (0.0, info_radius * 0.12)], info_center, info_axis, yellow, sides=64)
interior.lathe('Information white face', ball(info_radius, 32), info_center, info_axis, info_white, info, sides=64)
letter = [(-0.36, -0.86, 0.38, -0.6), (-0.2, -0.6, 0.22, 0.28), (-0.44, 0.04, -0.2, 0.28)]
interior.sphere_letter('Information letter stem', [tuple(value * info_radius for value in rectangle) for rectangle in letter], info_center, info_axis, (0, 0, 1), info_radius, info_radius * 0.07, letter_green, info)
dot = (info_axis * math.sqrt(1 - 0.66 ** 2 - 0.1 ** 2) + Vector((0, 0, 1)) * 0.66 + Vector((1, 0, 0)).cross(info_axis).cross(info_axis).normalized() * 0.0).normalized()
interior.lathe('Information letter dot', ball(info_radius * 0.27, 12), info_center + dot * info_radius * 0.97, dot, letter_green, info, sides=32)

grill_front = 1.17
grill_outline = [(456.5, 384), (468, 386), (478, 392), (485, 401), (489, 412), (489.5, 424), (487, 436), (482, 447), (475, 454), (456.5, 456), (438, 454), (431, 447), (426, 436), (423.5, 424), (424, 412), (428, 401), (435, 392), (445, 386)]
grill_plane = Vector((0, grill_front, 0))
decal('Grill body', grill_outline, grill_plane, (0, -1, 0), -0.05, 0.05, grill_grey, bevel=0.016)
for n, (left, right, top) in enumerate([(447, 471, 411), (443, 475, 417), (439, 479, 423), (442, 475.5, 430), (447, 471, 436)]):
    decal(f'Grill slot {n}', [(left, top), (right, top), (right, top + 3.5), (left, top + 3.5)], grill_plane, (0, -1, 0), 0.0, 0.002, icon_black)
for n, x in enumerate([449.5, 467]):
    center = ray_plane(x, 447, grill_plane, (0, -1, 0))
    interior.lathe(f'Grill wheel {n}', [(0.0, 0.0), (pixels(5.5, grill_front), 0.0), (pixels(5.5, grill_front), -0.006, 0.0015), (0.0, -0.006)], center, (0, 1, 0), wheel_yellow, sides=32)
    interior.lathe(f'Grill wheel hub {n}', [(0.0, 0.0), (pixels(1.6, grill_front), 0.0), (pixels(1.6, grill_front), -0.0075), (0.0, -0.0075)], center, (0, 1, 0), icon_black, sides=16)

wheel_depth = 0.85
wheel_tilt = math.radians(7.6)
wheel_normal = Vector((0, -math.cos(wheel_tilt), math.sin(wheel_tilt)))
wheel_up = Vector((0, math.sin(wheel_tilt), math.cos(wheel_tilt)))
wheel_right = Vector((1, 0, 0))
wheel_center = screen(320.5, 441.5, wheel_depth)
rim_radius = pixels(78.75, wheel_depth)
tube_radius = pixels(10.75, wheel_depth)
steer = interior.group('Steering wheel', root)
interior.lathe('Steering column', [(0.0, 0.0), (0.022, 0.0), (0.022, 0.5), (0.0, 0.5)], wheel_center, -wheel_normal, spoke_grey, sides=32)
interior.lathe('Steering rim', [(rim_radius + tube_radius * math.cos(2 * math.pi * n / 24), tube_radius * math.sin(2 * math.pi * n / 24)) for n in range(24)], wheel_center, wheel_normal, rim_black, steer, sides=96, closed=True, segments=0)


def in_wheel(angle, radius, height=0.0):
    return wheel_center + (wheel_right * math.cos(math.radians(angle)) + wheel_up * math.sin(math.radians(angle))) * radius + wheel_normal * height


hub_radius = pixels(39.5, wheel_depth)
for n, angle in enumerate([147, 33]):
    direction = wheel_right * math.cos(math.radians(angle)) + wheel_up * math.sin(math.radians(angle))
    start = hub_radius * 0.6
    frame(f'Steering spoke {n}', in_wheel(angle, (start + rim_radius) / 2, -0.004), direction, wheel_normal.cross(direction), (rim_radius - start, pixels(18, wheel_depth), pixels(7, wheel_depth)), 0.002, spoke_grey, steer)
frame('Steering lower spoke', in_wheel(270, (hub_radius * 0.5 + rim_radius) / 2, -0.006), wheel_up, wheel_right, (rim_radius - hub_radius * 0.5, pixels(76, wheel_depth), pixels(8, wheel_depth)), 0.004, rim_black, steer)
interior.lathe('Steering hub', [(0.0, -0.012), (hub_radius, -0.012), (hub_radius, 0.008, 0.006), (pixels(30, wheel_depth), 0.01), (0.0, 0.01)], wheel_center, wheel_normal, rim_black, steer, sides=72)
interior.lathe('Steering hub ring', [(pixels(33, wheel_depth), 0.004), (pixels(35, wheel_depth), 0.004), (pixels(35, wheel_depth), 0.009, 0.0008), (pixels(33, wheel_depth), 0.009, 0.0008)], wheel_center, wheel_normal, silver, steer, sides=72, closed=True)
interior.lathe('Horn hub', [(0.0, 0.0), (pixels(27, wheel_depth), 0.0), (pixels(27, wheel_depth), 0.013, 0.002), (0.0, 0.013)], wheel_center, wheel_normal, hub_green, steer, sides=72)
horn_plane = wheel_center + wheel_normal * 0.013
decal('Horn icon trumpet', [(301, 431), (305, 433.5), (310, 437), (329, 438.5), (329, 443.5), (310, 444.5), (305, 447), (301, 449.5)], horn_plane, wheel_normal, 0.0, 0.0018, horn_grey, steer)
decal('Horn icon handle', stroke([(316, 444), (314.5, 448), (318, 451.5), (324, 451.5), (328, 448), (327, 443.5)], 1.5), horn_plane, wheel_normal, 0.0, 0.0016, icon_black, steer)
bulb_center = ray_plane(335.5, 440.5, horn_plane, wheel_normal)
interior.lathe('Horn icon bulb', ball(pixels(6.2, wheel_depth), 12), bulb_center, wheel_normal, rim_black, steer, sides=32)


def clip(name, center, axis, opening, outer, inner, length, surface, parent, gap=62):
    axis = axis.normalized()
    opening = (opening - axis * opening.dot(axis)).normalized()
    side = axis.cross(opening)
    edge = min(0.008, (outer - inner) * 0.3)
    profile = fillet([(inner, -length / 2, edge * 0.6), (outer, -length / 2, edge), (outer, length / 2, edge), (inner, length / 2, edge * 0.6)], True, 5)
    steps = 72
    vertices = []
    faces = []
    for n in range(steps + 1):
        angle = math.radians(gap / 2 + (360 - gap) * n / steps)
        radial = opening * math.cos(angle) + side * math.sin(angle)
        for radius, offset in profile:
            vertices.append(center + axis * offset + radial * radius)
    ring = len(profile)
    for n in range(steps):
        for m in range(ring):
            a = n * ring + m
            b = n * ring + (m + 1) % ring
            faces.append((a, b, b + ring, a + ring))
    faces.append(tuple(range(ring)))
    faces.append(tuple(reversed(range(steps * ring, (steps + 1) * ring))))
    value = interior.mesh(name, vertices, faces, surface, parent, sharp=50)
    modifier = value.modifiers.new('Rounded slot edges', 'BEVEL')
    modifier.width = edge * 0.5
    modifier.segments = 4
    modifier.limit_method = 'ANGLE'
    modifier.harden_normals = True
    return value


hand_angle = 14
hand_outer = pixels(32.5, wheel_depth)
hand_inner = hand_outer * 0.6
hand_length = pixels(52, wheel_depth)
arm_radius = 0.037
bends = []
for side, name in [(-1, 'LeftHand'), (1, 'RightHand')]:
    group = interior.group(name, steer, 'exit')
    angle = 180 + hand_angle if side < 0 else -hand_angle
    center = in_wheel(angle, rim_radius)
    clip(f'{name} curved hand', center, wheel_up, Vector((0, 1, 0)), hand_outer, hand_inner, hand_length, hand_yellow, group)
    wrist_direction = Vector((side * 0.4, -1.0, -0.17)).normalized()
    wrist_start = center + wrist_direction * hand_outer * 0.7
    wrist_length = 0.022
    interior.lathe(f'{name} wrist', [(0.0, 0.0), (hand_outer * 0.55, 0.0), (hand_outer * 0.5, wrist_length * 0.4, 0.004), (hand_outer * 0.5, wrist_length), (0.0, wrist_length)], wrist_start, wrist_direction, hand_yellow, group, sides=40)
    cuff = wrist_start + wrist_direction * wrist_length
    path = [cuff, cuff + wrist_direction * 0.05 + Vector((0, 0, -0.025)), Vector((side * 0.55, 0.45, -0.72)), Vector((side * 0.68, 0.2, -1.0))]
    arm = interior.group(f'{name[:-4]}Arm', root, 'exit')
    interior.sweep(f'{name} sleeve', bend(path, 0.06, spacing=0.02), lambda t: arm_radius * (1 + 0.4 * t), sleeve_white, arm, start_cap=arm_radius * 0.6, sides=48)
    bends.append((arm, path[-1], cuff))

pivot = Matrix.Translation(wheel_center) @ Matrix((wheel_right, wheel_up, wheel_normal)).transposed().to_4x4()
for child in steer.children:
    child.matrix_basis = pivot.inverted() @ child.matrix_basis
steer.matrix_basis = pivot
steer['interiorSteer'] = 25.0
for arm, fixed, wrist in bends:
    arm['interiorBend'] = json.dumps({'steer': steer.name, 'from': [round(value, 5) for value in fixed], 'to': [round(value, 5) for value in wrist]})

interior.finish()
