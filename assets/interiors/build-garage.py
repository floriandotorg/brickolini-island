import bpy
import math
import os
import sys
from pathlib import Path
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from building_kit import Room
from interior_kit import bend, material, plastic, root_path

room = Room('Garage interior', 'garage', 'garage')
root = room.root
textures = root_path / 'assets/interiors/textures'

FLOOR = -2.67
WALL = -6.74
DESK_TOP = -1.835
DESK_FRONT = -3.5
BENCH_TOP = -1.94
BENCH_FRONT = -0.06
BENCH_BLUE_TOP = -2.298
SLOPE_BACK = -1.9
POST_FRONT = -6.2
BEAM_TOP = 2.72
BEAM_BOTTOM = 2.22
BRICK_ROW = 0.3755
BRICK_LENGTH = 1.25
STUD_PITCH = 0.3125
STUD_RADIUS = 0.094
STUD_HEIGHT = 0.06
LEFT_BENCH = (3.89, 4.52)
RIGHT_BENCH = (-1.72, -1.085)

red = plastic('Brick red', '#b80000')
dark_red = plastic('Trolley red', '#c00808')
blue = plastic('Brick blue', '#0a36b0')
yellow = plastic('Brick yellow', '#f0ae00')
white = plastic('Brick white', '#f2f0ea', roughness=0.25)
black = plastic('Brick black', '#101010', roughness=0.35)
tool_grey = plastic('Tool dark grey', '#3a3a3c', roughness=0.4)
light_grey = plastic('Light grey', '#b8bcc0', roughness=0.3)
silver = material('Wire silver', '#d8dadc', metallic=0.8, roughness=0.25)
gold = material('Radio gold', '#c08a20', metallic=0.7, roughness=0.45)
nut_gold = material('Nut gold', '#e0b030', metallic=0.85, roughness=0.25)
nut_glow = material('Nut glowing', '#ffd040', roughness=0.3, emission=3.0)
grey_blue = plastic('Sign base grey blue', '#4f7fa8')
desk_white = plastic('Desk top cream', '#ece0c8', roughness=0.3)
wall_beige = plastic('Wall brick beige', '#d8c49e', roughness=0.6)
mortar = plastic('Wall mortar', '#bca884', roughness=0.8)
floor_grey = plastic('Floor dark grey', '#4c4c4c', roughness=0.55)
frame_brown = plastic('Map frame brown', '#6a4414', roughness=0.4)
lamp_yellow = plastic('Lamp yellow', '#f2c218', roughness=0.25)
lamp_lens = material('Lamp lens', '#fff4b0', roughness=0.2, emission=4.0)
sign_red = plastic('Sign red', '#e01010')
sign_green = material('Sign green pressed', '#40b020', roughness=0.3, emission=0.6)
ring_grey = plastic('Badge ring grey', '#5a5a5c', roughness=0.3)
door_blue = plastic('Door blue', '#1446d0')
mat_red = plastic('Mat red', '#e01818', roughness=0.5)
mat_green = plastic('Mat green', '#16641e', roughness=0.5)
mat_silver = material('Mat silver', '#c8ccd0', metallic=0.6, roughness=0.3)
chair_blue = plastic('Chair blue', '#0438c8')
mug_cream = plastic('Mug cream', '#f0e8d0', roughness=0.25)
toolbox_brown = plastic('Toolbox brown', '#8c4a28', roughness=0.45)
tire_black = plastic('Tire black', '#141414', roughness=0.6)
hub_grey = plastic('Hub grey', '#9a9a9a', roughness=0.35)
glass = material('Door glass', '#a8c0d8', roughness=0.05)
glass.node_tree.nodes.get('Principled BSDF').inputs['Alpha'].default_value = 0.18
glass.surface_render_method = 'BLENDED'
glass.diffuse_color = (*glass.diffuse_color[:3], 0.18)


def beam_material():
    value = material('Light beam haze', '#fff6d6', roughness=1.0, emission=0.6)
    nodes = value.node_tree.nodes
    node = nodes.new('ShaderNodeTexImage')
    node.image = bpy.data.images.load(str(textures / 'garage-beam.png'))
    shader = nodes.get('Principled BSDF')
    value.node_tree.links.new(node.outputs['Color'], shader.inputs['Base Color'])
    value.node_tree.links.new(node.outputs['Color'], shader.inputs['Emission Color'])
    value.node_tree.links.new(node.outputs['Alpha'], shader.inputs['Alpha'])
    value.surface_render_method = 'BLENDED'
    value.diffuse_color = (1, 0.95, 0.8, 0.15)
    return value


beam_haze = beam_material()


def on_plane(x, y, point, normal):
    return room.screen_on_plane(x, y, point, normal)


def on_wall(x, y, offset=0.0):
    return on_plane(x, y, (0, WALL + offset, 0), (0, 1, 0))


def on_depth(x, y, depth):
    return on_plane(x, y, (0, depth, 0), (0, 1, 0))


def on_height(x, y, height):
    return room.screen_at_height(x, y, height)


def block(name, x0, x1, y0, y1, z0, z1, surface, parent=None, bevel=0.0):
    a, b = sorted((x0, x1))
    c, d = sorted((y0, y1))
    rings = [[(a, c, z), (b, c, z), (b, d, z), (a, d, z)] for z in sorted((z0, z1))]
    return room.solid(name, rings, surface, parent, bevel=bevel)


def prism(name, outline, y0, y1, surface, parent=None, bevel=0.0):
    rings = [[(x, y, z) for x, z in outline] for y in (y0, y1)]
    return room.solid(name, rings, surface, parent, bevel=bevel)


def quads(name, rectangles, surface, parent=None):
    vertices = []
    faces = []
    for corners in rectangles:
        faces.append(tuple(range(len(vertices), len(vertices) + 4)))
        vertices.extend(corners)
    return room.mesh(name, vertices, faces, surface, parent, recalc=False)


def cylinders(name, centers, radius, height, surface, parent=None, axis=(0, 0, 1), sides=16):
    axis = Vector(axis).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    vertices = []
    faces = []
    for center in centers:
        base = len(vertices)
        for level in (0.0, height):
            for n in range(sides):
                angle = 2 * math.pi * n / sides
                vertices.append(Vector(center) + axis * level + radius * (math.cos(angle) * u + math.sin(angle) * v))
        for n in range(sides):
            m = (n + 1) % sides
            faces.append((base + n, base + m, base + sides + m, base + sides + n))
        faces.append(tuple(base + n for n in reversed(range(sides))))
        faces.append(tuple(base + sides + n for n in range(sides)))
    return room.mesh(name, vertices, faces, surface, parent, sharp=40)


def studs(name, centers, surface, parent=None, axis=(0, 0, 1)):
    return cylinders(name, centers, STUD_RADIUS, STUD_HEIGHT, surface, parent, axis)


def textured(name, file_name, average, roughness=0.5, unlit=False, emission=0.0):
    value = material(name, average, roughness=roughness)
    image = bpy.data.images.load(str(textures / file_name))
    nodes = value.node_tree.nodes
    node = nodes.new('ShaderNodeTexImage')
    node.image = image
    shader = nodes.get('Principled BSDF')
    if unlit:
        shader.inputs['Base Color'].default_value = (0, 0, 0, 1)
        value.node_tree.links.new(node.outputs['Color'], shader.inputs['Emission Color'])
        shader.inputs['Emission Strength'].default_value = 1.0
    else:
        value.node_tree.links.new(node.outputs['Color'], shader.inputs['Base Color'])
        if emission > 0:
            value.node_tree.links.new(node.outputs['Color'], shader.inputs['Emission Color'])
            shader.inputs['Emission Strength'].default_value = emission
    return value


def uv_mesh(name, vertices, faces, uvs, surface, parent=None):
    value = room.mesh(name, vertices, faces, surface, parent, recalc=False)
    layer = value.data.uv_layers.new(name='UVMap')
    for face in value.data.polygons:
        for loop_index in face.loop_indices:
            layer.data[loop_index].uv = uvs[value.data.loops[loop_index].vertex_index]
    return value


def wall_picture(name, x_range, z_range, depth, surface, parent=None):
    left, right = x_range
    bottom, top = z_range
    vertices = [Vector((left, depth, bottom)), Vector((right, depth, bottom)), Vector((right, depth, top)), Vector((left, depth, top))]
    return uv_mesh(name, vertices, [(0, 1, 2, 3)], [(0, 0), (1, 0), (1, 1), (0, 1)], surface, parent)


def wall_disc(name, center, radius, depth, surface, parent=None, uv_radius=0.5, sides=40):
    vertices = [Vector((center[0], depth, center[1]))]
    uvs = [(0.5, 0.5)]
    for n in range(sides):
        angle = 2 * math.pi * n / sides
        vertices.append(Vector((center[0] - radius * math.cos(angle), depth, center[1] + radius * math.sin(angle))))
        uvs.append((0.5 + uv_radius * math.cos(angle), 0.5 + uv_radius * math.sin(angle)))
    faces = [(0, n + 1, (n + 1) % sides + 1) for n in range(sides)]
    return uv_mesh(name, vertices, faces, uvs, surface, parent)


def facing(name, outline, center, depth, thickness, surface, parent=None, bevel=0.003):
    return room.extrude(name, outline, thickness, Vector((center[0], depth, center[1])), (-1, 0, 0), (0, 0, 1), surface, parent, bevel=bevel)


def subtract(rectangle, hole):
    x0, x1, z0, z1 = rectangle
    a0, a1, b0, b1 = hole
    if a1 <= x0 or a0 >= x1 or b1 <= z0 or b0 >= z1:
        return [rectangle]
    pieces = [(x0, a0, z0, z1), (a1, x1, z0, z1), (max(x0, a0), min(x1, a1), b1, z1), (max(x0, a0), min(x1, a1), z0, b0)]
    return [piece for piece in pieces if piece[1] - piece[0] > 0.01 and piece[3] - piece[2] > 0.01]


def wall_quad(x0, x1, z0, z1, depth, inset=0.0):
    return [Vector((x1 - inset, depth, z0 + inset)), Vector((x0 + inset, depth, z0 + inset)), Vector((x0 + inset, depth, z1 - inset)), Vector((x1 - inset, depth, z1 - inset))]


def build_room(opening):
    group = room.group('Room shell', root)
    bricks = []
    for row in range(19):
        z0 = FLOOR + row * BRICK_ROW
        x = 5.01 + (0.0 if row % 2 == 1 else BRICK_LENGTH / 2)
        x -= BRICK_LENGTH * math.ceil((x + 16) / BRICK_LENGTH)
        while x < 18:
            for piece in subtract((max(x, -16), min(x + BRICK_LENGTH, 18), z0, z0 + BRICK_ROW), opening):
                bricks.append(wall_quad(*piece, WALL, 0.006))
            x += BRICK_LENGTH
    quads('Wall bricks', bricks, wall_beige, group)
    quads('Wall mortar', [wall_quad(*piece, WALL - 0.01) for piece in subtract((-16, 18, FLOOR, FLOOR + 19 * BRICK_ROW), opening)], mortar, group)
    x0, x1, z0, z1 = opening
    quads('Door reveal', [[Vector((x0, WALL, z0)), Vector((x0, WALL - 0.4, z0)), Vector((x0, WALL - 0.4, z1)), Vector((x0, WALL, z1))], [Vector((x1, WALL - 0.4, z0)), Vector((x1, WALL, z0)), Vector((x1, WALL, z1)), Vector((x1, WALL - 0.4, z1))], [Vector((x1, WALL, z1)), Vector((x0, WALL, z1)), Vector((x0, WALL - 0.4, z1)), Vector((x1, WALL - 0.4, z1))]], wall_beige, group)
    quads('Floor', [[Vector((-16, WALL - 0.02, FLOOR)), Vector((18, WALL - 0.02, FLOOR)), Vector((18, 9, FLOOR)), Vector((-16, 9, FLOOR))]], floor_grey, group)
    block('Ceiling soffit', -16, 18, WALL - 0.1, WALL + 0.96, 3.8, 4.0, wall_beige, group)


def build_bench(name, inner, outer, door_pixels, sign_pixel, arrow, control):
    group = room.group(name, root)
    low, high = sorted((inner, outer))
    for surface, z0, z1 in [(black, FLOOR, FLOOR + 0.066), (yellow, FLOOR + 0.066, FLOOR + 0.132), (blue, FLOOR + 0.132, BENCH_BLUE_TOP)]:
        block(f'{name} {surface.name.split()[-1]} layer', low, high, WALL, BENCH_FRONT, z0, z1, surface, group)
    rings = [[(low, BENCH_FRONT, BENCH_BLUE_TOP), (high, BENCH_FRONT, BENCH_BLUE_TOP), (high, BENCH_FRONT, BENCH_BLUE_TOP + 0.01), (low, BENCH_FRONT, BENCH_BLUE_TOP + 0.01)], [(low, SLOPE_BACK, BENCH_BLUE_TOP), (high, SLOPE_BACK, BENCH_BLUE_TOP), (high, SLOPE_BACK, BENCH_TOP), (low, SLOPE_BACK, BENCH_TOP)]]
    room.solid(f'{name} front slope', rings, red, group)
    block(f'{name} red top', low, high, WALL, SLOPE_BACK, BENCH_BLUE_TOP, BENCH_TOP, red, group)
    centers = [((low + high) / 2 + side * STUD_PITCH / 2, SLOPE_BACK - STUD_PITCH * (n + 0.5), BENCH_TOP) for n in range(int((SLOPE_BACK - DESK_FRONT) / STUD_PITCH) + 1) for side in (-1, 1)]
    studs(f'{name} studs', centers, red, group)
    plane_point = (inner, 0, 0)
    side = 1 if inner < outer else -1
    block(f'{name} raised top', low, high, DESK_FRONT, -2.55, BENCH_TOP - 0.01, -1.80, red, group)
    corners = [on_plane(x, y, plane_point, (1, 0, 0)) for x, y in door_pixels]
    room.solid(f'{name} white door', [[(level, point.y, point.z) for point in corners] for level in (inner - side * 0.025, inner + side * 0.01)], white, group, bevel=0.006)
    back = min(corners, key=lambda point: point.y)
    handle_z = (corners[0].z + corners[3].z) / 2 + 0.05
    block(f'{name} door handle', inner - side * 0.05, inner, back.y + 0.03, back.y + 0.1, handle_z - 0.07, handle_z + 0.07, light_grey, group, bevel=0.01)
    center_x = (low + high) / 2
    disc = sign_pixel
    sign_depth = solve_depth(disc[0], center_x, disc[1])
    base_center = Vector((center_x, sign_depth, BENCH_TOP))
    room.lathe(f'{name} sign base', [(0.0, 0.0), (0.15, 0.0), (0.15, 0.13, 0.02), (0.11, 0.15), (0.11, 0.22, 0.01), (0.0, 0.22)], base_center, (0, 0, 1), grey_blue, group, sides=32)
    disc_center = on_depth(disc[0], disc[1], sign_depth)
    room.lathe(f'{name} sign post', [(0.0, 0.0), (0.055, 0.0), (0.055, disc_center.z - BENCH_TOP - 0.2), (0.0, disc_center.z - BENCH_TOP - 0.2)], base_center + Vector((0, 0, 0.2)), (0, 0, 1), white, group, sides=20)
    radius = (on_depth(disc[0] + disc[2], disc[1], sign_depth) - disc_center).length
    room.lathe(f'{name} sign disc', [(0.0, -0.025), (radius, -0.025), (radius, 0.025), (0.0, 0.025)], disc_center, (0, 1, 0), white, group, sides=40, sharp=50)
    sign = room.group(control, group)
    sign['interiorControl'] = control
    sign_point = (disc_center.x, disc_center.z)
    shape = [(-0.71, 0.23), (0.12, 0.23), (0.12, 0.56), (0.71, -0.03), (0.12, -0.56), (0.12, -0.23), (-0.71, -0.23)]
    outline = [(arrow * u * radius, v * radius) for u, v in shape]
    if arrow < 0:
        outline.reverse()
    for state, surface in [('up', sign_red), ('down', sign_green)]:
        value = facing(f'{control} {state} arrow', outline, sign_point, sign_depth + 0.025, 0.012 if state == 'up' else 0.016, surface, sign, bevel=0.002)
        value['interiorState'] = state
    return group


def solve_depth(pixel_x, world_x, pixel_y):
    direction = room.screen_ray(pixel_x, pixel_y)
    return (room.eye + direction * ((world_x - room.eye.x) / direction.x)).y


def build_desk():
    group = room.group('Desk', root)
    block('Desk top', -1.68, 4.54, WALL, DESK_FRONT, DESK_TOP - 0.07, DESK_TOP, desk_white, group, bevel=0.012)
    legs = [(2.55, -3.85), (-0.08, -3.85), (2.4, -6.3), (-0.1, -6.3)]
    for n, (x, y) in enumerate(legs):
        room.lathe(f'Desk leg {n}', [(0.0, 0.0), (0.035, 0.0), (0.035, DESK_TOP - 0.12 - FLOOR), (0.09, DESK_TOP - 0.07 - FLOOR), (0.0, DESK_TOP - 0.07 - FLOOR)], (x, y, FLOOR), (0, 0, 1), light_grey, group, sides=16)
    return group


def build_gantry():
    group = room.group('Gantry', root)
    left_outer = on_depth(129, 150, POST_FRONT).x
    left_inner = on_depth(160, 150, POST_FRONT).x
    right_outer = on_depth(462, 150, POST_FRONT).x
    right_inner = on_depth(428, 150, POST_FRONT).x
    left_corner = on_depth(174, 40, POST_FRONT).x
    right_corner = on_depth(420, 40, POST_FRONT).x
    block('Gantry left post', left_inner, left_outer, WALL, POST_FRONT, DESK_TOP, BEAM_BOTTOM, red, group, bevel=0.01)
    block('Gantry right post', right_outer, right_inner, WALL, POST_FRONT, DESK_TOP, BEAM_BOTTOM, red, group, bevel=0.01)
    block('Gantry beam', right_corner, left_corner, WALL, POST_FRONT, BEAM_BOTTOM, BEAM_TOP, red, group, bevel=0.01)
    for label, outer, inner, chamfer_x, chamfer_y in [('left', left_outer, left_corner, 157, 47), ('right', right_outer, right_corner, 437, 50)]:
        chamfer_top = on_depth(chamfer_x, 30, POST_FRONT).x
        chamfer_side = on_depth(129 if label == 'left' else 462, chamfer_y, POST_FRONT).z
        outline = [(outer, BEAM_BOTTOM), (inner, BEAM_BOTTOM), (inner, BEAM_TOP), (chamfer_top, BEAM_TOP), (outer, chamfer_side)]
        if label == 'right':
            outline.reverse()
        prism(f'Gantry {label} white corner', outline, WALL, POST_FRONT, white, group, bevel=0.01)
    bracket = room.group('Gantry blue bracket', group)
    bracket_depth = POST_FRONT + 0.3
    tube_depth = POST_FRONT + 0.13
    body_left = on_depth(294, 40, bracket_depth).x
    body_right = on_depth(311, 40, bracket_depth).x
    body_bottom = on_depth(300, 53.5, bracket_depth).z
    body_shoulder = on_depth(300, 31, bracket_depth).z
    body_peak = on_depth(302, 25.6, bracket_depth).z
    middle = (body_left + body_right) / 2
    prism('Bracket body', [(body_left, body_bottom), (body_right, body_bottom), (body_right, body_shoulder), (middle, body_peak), (body_left, body_shoulder)][::-1], POST_FRONT - 0.05, POST_FRONT + 0.3, blue, bracket, bevel=0.008)
    tube_center = on_depth(302, 38.5, tube_depth)
    tube_left = on_depth(278, 38.5, tube_depth).x
    tube_right = on_depth(328, 38.5, tube_depth).x
    big = (on_depth(302, 30, tube_depth).z - on_depth(302, 47, tube_depth).z) / 2
    small = big * 0.62
    for label, end in [('left', tube_left), ('right', tube_right)]:
        start = Vector((middle, tube_center.y, tube_center.z))
        length = abs(end - middle)
        room.lathe(f'Bracket {label} cone', [(0.0, 0.0), (small, 0.0), (big, length, 0.01), (0.0, length)], start, (end - middle, 0, 0), blue, bracket, sides=24)
    for n, pixel_x in enumerate([218.5, 300, 388]):
        lamp = room.group(f'Gantry lamp {n}', group)
        center = on_depth(pixel_x, 70, POST_FRONT - 0.27)
        mount_half = (on_depth(pixel_x + 10.5, 60, POST_FRONT - 0.27).x - center.x)
        block(f'Lamp {n} black mount', center.x - mount_half, center.x + mount_half, POST_FRONT - 0.42, POST_FRONT - 0.12, BEAM_BOTTOM - 0.11, BEAM_BOTTOM, black, lamp, bevel=0.01)
        top = BEAM_BOTTOM - 0.11
        bottom = on_depth(pixel_x, 78, POST_FRONT - 0.27).z
        half_top = abs(on_depth(pixel_x + 7.5, 64, POST_FRONT - 0.27).x - center.x)
        half_bottom = abs(on_depth(pixel_x + 8.5, 78, POST_FRONT - 0.27).x - center.x)
        room.lathe(f'Lamp {n} shade', [(0.0, 0.0), (half_top, 0.0), (half_bottom, top - bottom, 0.01), (half_bottom * 0.8, top - bottom + 0.005), (0.0, top - bottom + 0.005)], (center.x, POST_FRONT - 0.27, top), (0, 0, -1), lamp_yellow, lamp, sides=24)
        room.lathe(f'Lamp {n} lens', [(0.0, 0.0), (half_bottom * 0.78, 0.0), (half_bottom * 0.7, 0.03), (0.0, 0.035)], (center.x, POST_FRONT - 0.27, bottom - 0.002), (0, 0, -1), lamp_lens, lamp, sides=24)
        build_beam(f'Lamp {n} light beam', Vector((center.x, POST_FRONT - 0.27, bottom - 0.01)), Vector((0, 0.08, -1)).normalized(), bottom - DESK_TOP, math.radians(14), lamp)
        room.light(f'Lamp {n} spot', (center.x, POST_FRONT - 0.27, bottom - 0.06), {'type': 'spot', 'color': '#fff2c0', 'intensity': 45, 'distance': 9, 'decay': 2, 'angle': 20, 'penumbra': 0.6}, target=(center.x, POST_FRONT - 0.05, DESK_TOP))
    return group


def build_beam(name, apex, axis, length, angle, parent, sides=32):
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    vertices = []
    uvs = []
    for level, radius, height in [(0, 0.07, 1.0), (1, 0.07 + length * math.tan(angle), 0.0)]:
        for n in range(sides + 1):
            turn = 2 * math.pi * n / sides
            vertices.append(apex + axis * (length * level) + radius * (math.cos(turn) * u + math.sin(turn) * v))
            uvs.append((n / sides, height))
    faces = [(n, n + 1, sides + 2 + n, sides + 1 + n) for n in range(sides)]
    value = uv_mesh(name, vertices, faces, uvs, beam_haze, parent)
    value['interiorNoShadow'] = True
    return value


def build_map():
    group = room.group('Island map', root)
    outer = [on_wall(x, y, 0.08) for x, y in [(180, 165), (411, 165), (296, 101), (296, 229)]]
    inner = [on_wall(x, y, 0.08) for x, y in [(189, 165), (404, 165), (296, 109), (296, 224)]]
    left, right, top, bottom = outer[0].x, outer[1].x, outer[2].z, outer[3].z
    in_left, in_right, in_top, in_bottom = inner[0].x, inner[1].x, inner[2].z, inner[3].z
    pieces = {
        'top': [(left, top), (right, top), (in_right, in_top), (in_left, in_top)],
        'bottom': [(in_left, in_bottom), (in_right, in_bottom), (right, bottom), (left, bottom)],
        'left': [(left, bottom), (in_left, in_bottom), (in_left, in_top), (left, top)],
        'right': [(in_right, in_bottom), (right, bottom), (right, top), (in_right, in_top)],
    }
    for label, outline in pieces.items():
        prism(f'Map frame {label}', outline, WALL, WALL + 0.08, frame_brown, group)
    board = textured('Island map print', 'garage-map.png', '#e8f0e0', roughness=0.6)
    wall_picture('Island map board', (3.4993, -0.6977), (-0.9322, 1.3019), WALL + 0.03, board, group)
    led = room.group('Track LED', group)
    led['interiorImage'] = 'garage.8'
    led_center = on_wall(299, 149, 0.035)
    led_radius = (on_wall(305, 149, 0.035) - led_center).length
    wall_disc('Track LED glow', (led_center.x, led_center.z), led_radius, WALL + 0.036, textured('Track LED lit', 'garage-led.png', '#ff3020', emission=1.5), led, sides=24)
    return group



def build_info_sign():
    group = room.group('Information sign', root)
    front = POST_FRONT + 0.3
    left = on_depth(133, 250, front).x
    right = on_depth(184, 250, front).x
    top = on_depth(158, 229, front).z
    bottom = on_depth(158, 271, front).z
    block('Information brick', right, left, front - 0.3, front, bottom, top, white, group, bevel=0.012)
    studs('Information brick stud', [(on_depth(174, 229, front - 0.15).x, front - 0.15, top)], white, group)
    center = on_depth(159, 250, front + 0.004)
    unit = (on_depth(160, 250, front).x - on_depth(159, 250, front).x) * -1
    room.lathe('Information ring', [(14 * unit, -0.004), (15.5 * unit, -0.004), (15.5 * unit, 0.004), (14 * unit, 0.004)], (center.x, front, center.z), (0, 1, 0), tool_grey, group, sides=48, closed=True)
    control = room.group('Info_Ctl', group)
    control['interiorControl'] = 'Info_Ctl'
    stem = [(-4.5, -9.5), (4.5, -9.5), (4.5, -7), (2.8, -6.5), (2.8, 4), (-4, 4), (-4, 1.5), (-2.2, 1), (-2.2, -6.5), (-4.5, -7)]
    for state, surface in [('up', sign_red), ('down', sign_green)]:
        letter = room.group(f'Info letter {state}', control)
        letter['interiorState'] = state
        lift = 0.006 if state == 'up' else 0.009
        facing(f'Info {state} stem', [(u * unit, v * unit) for u, v in stem], (center.x, center.z), front, lift, surface, letter, bevel=0.001)
        room.lathe(f'Info {state} dot', [(0.0, 0.0), (3.8 * unit, 0.0), (3.8 * unit, lift, 0.002), (0.0, lift)], (center.x, front, center.z + 8.5 * unit), (0, 1, 0), surface, letter, sides=24)
    return group


def build_radio():
    group = room.group('Radio', root)
    front = on_height(400, 284, DESK_TOP).y
    left = on_depth(343, 250, front).x
    right = on_depth(457, 250, front).x
    top = on_depth(400, 219, front).z
    block('Radio box', right, left, front - 0.55, front, DESK_TOP, top, red, group, bevel=0.02)

    def face(x, y, lift=0.0):
        point = on_depth(x, y, front + lift)
        return Vector((point.x, front + lift, point.z))

    a, b = face(356, 225, 0.004), face(398, 264, 0.004)
    block('Radio gold grille', a.x, b.x, front - 0.01, front + 0.012, b.z, a.z, gold, group)
    unit = abs(face(1, 0).x - face(0, 0).x)
    for n in range(4):
        path = [face(418, 229 + 5 * n, 0.03), face(368 + 5 * n, 229 + 5 * n, 0.03), face(368 + 5 * n, 284, 0.03)]
        room.sweep(f'Radio wire {n}', [path[0], path[1] + (path[0] - path[1]).normalized() * 0.02, path[1] + (path[2] - path[1]).normalized() * 0.02, path[2]], 0.75 * unit, silver, group, sides=8)
    corners = [face(354, 224, 0.012), face(399, 224, 0.012), face(399, 265, 0.012), face(354, 265, 0.012)]
    for n in range(4):
        room.sweep(f'Radio grille frame {n}', [corners[n], corners[(n + 1) % 4]], 0.8 * unit, silver, group, sides=8, start_cap=0.004, end_cap=0.004)
    room.sweep('Radio wire top', [face(365, 216, 0.03), face(365, 229, 0.03)], 0.75 * unit, silver, group, sides=8)
    for n in range(3):
        room.sweep(f'Radio bar {n}', [face(438, 230 + 5 * n, 0.012), face(453, 230 + 5 * n, 0.012)], 0.9 * unit, silver, group, sides=8)
    nut_center = face(425, 237)
    control = room.group('Radio_Ctl', group)
    control['interiorControl'] = 'Radio_Ctl'
    for state, surface in [('up', nut_gold), ('down', nut_glow)]:
        nut = room.lathe(f'Radio nut {state}', [(4.5 * unit, 0.0), (10.5 * unit, 0.0), (10.5 * unit, 0.07), (4.5 * unit, 0.07)], nut_center, (0, 1, 0), surface, control, sides=6, closed=True, sharp=20)
        for vertex in nut.data.vertices:
            vertex.co.z = nut_center.z + (vertex.co.z - nut_center.z) * 1.2
        nut['interiorState'] = state
    for label, pixels in [('up', [(393, 275), (418, 275), (405.5, 265)]), ('down', [(425, 264), (450, 264), (437.5, 275)])]:
        points = [face(x, y) for x, y in pixels]
        tip = sum(points, Vector()) / 3 + Vector((0, 0.05, 0))
        vertices = points + [tip]
        room.mesh(f'Radio {label} triangle', vertices, [(0, 1, 2), (0, 1, 3), (1, 2, 3), (2, 0, 3)], yellow, group, sharp=20)
    return group


def build_chair():
    group = room.group('Office chair', root)
    floor_point = on_height(213, 358, FLOOR)
    seat_bottom = on_depth(213, 331, floor_point.y).z
    room.lathe('Chair stem', [(0.0, 0.0), (0.16, 0.0), (0.16, seat_bottom - FLOOR, 0.01), (0.0, seat_bottom - FLOOR)], floor_point, (0, 0, 1), black, group, sides=24)
    pivot = Vector((floor_point.x, floor_point.y, seat_bottom))
    seat = room.group('Chair seat', group)
    seat.location = pivot
    seat.rotation_euler = (0, 0, math.radians(-35))
    block('Chair seat plate', -0.42, 0.42, -0.38, 0.38, 0.0, 0.12, chair_blue, seat, bevel=0.02)
    studs('Chair seat studs', [(x, y, 0.12) for x in (-0.16, 0.16) for y in (-0.12, 0.2)], chair_blue, seat)
    back = room.group('Chair back', seat)
    back.location = (0.42, 0.0, 0.1)
    back.rotation_euler = (0, math.radians(-8), 0)
    block('Chair backrest', -0.08, 0.0, -0.36, 0.36, 0.0, 0.68, chair_blue, back, bevel=0.02)
    return group


def build_mug():
    group = room.group('Mug', root)
    center = on_height(298, 284, DESK_TOP)
    center.y -= 0.12
    room.lathe('Mug body', [(0.0, 0.0), (0.15, 0.0), (0.16, 0.36, 0.01), (0.14, 0.36), (0.14, 0.04), (0.0, 0.04)], center, (0, 0, 1), mug_cream, group, sides=32)
    handle = [center + Vector((-0.14, 0, 0.29)), center + Vector((-0.27, 0, 0.27)), center + Vector((-0.27, 0, 0.1)), center + Vector((-0.14, 0, 0.08))]
    room.sweep('Mug handle', bend(handle, 0.05, spacing=0.02), 0.03, mug_cream, group, sides=12)
    return group


def build_toolbox():
    group = room.group('Toolbox', root)
    front = on_height(291, 340, FLOOR).y
    left = on_depth(252, 320, front).x
    right = on_depth(330, 320, front).x
    top = on_depth(291, 297, front).z
    block('Toolbox body', right, left, front - 0.45, front, FLOOR, top - 0.06, toolbox_brown, group, bevel=0.015)
    block('Toolbox lid', right - 0.01, left + 0.01, front - 0.46, front + 0.01, top - 0.055, top, toolbox_brown, group, bevel=0.015)
    for pixel in (280, 305):
        x = on_depth(pixel, 320, front).x
        block(f'Toolbox seam {pixel}', x - 0.008, x + 0.008, front, front + 0.006, FLOOR + 0.05, top - 0.1, black, group)
    lock = on_depth(292, 309, front)
    block('Toolbox lock', lock.x - 0.04, lock.x + 0.04, front, front + 0.02, lock.z - 0.05, lock.z + 0.05, gold, group, bevel=0.005)
    rod_z = on_depth(291, 307, front - 0.05).z
    rod_left = on_depth(243, 307, front - 0.05).x
    rod_right = on_depth(340, 307, front - 0.05).x
    room.sweep('Toolbox carry rod', [Vector((rod_left, front - 0.05, rod_z)), Vector((rod_right, front - 0.05, rod_z))], 0.025, toolbox_brown, group, sides=12, start_cap=0.02, end_cap=0.02)
    for x in (rod_left, rod_right):
        room.lathe(f'Toolbox rod knob {x:.2f}', [(0.0, -0.04), (0.05, -0.04), (0.05, 0.04, 0.02), (0.0, 0.04)], (x, front - 0.05, rod_z), (1, 0, 0), toolbox_brown, group, sides=16)
    return group


def build_trolley():
    group = room.group('Trolley', root)
    wheel_front = on_height(361, 337, FLOOR)
    radius = 0.15
    for n, offset in enumerate([Vector((0, 0, 0)), Vector((-0.42, -0.25, 0))]):
        center = wheel_front + offset + Vector((0, 0, radius))
        room.lathe(f'Trolley wheel {n}', [(0.0, -0.06), (radius * 0.9, -0.06), (radius, -0.03), (radius, 0.03), (radius * 0.9, 0.06), (0.0, 0.06)], center, (0.3, 1, 0), black, group, sides=24)
        room.lathe(f'Trolley hub {n}', [(0.0, 0.0), (0.05, 0.0), (0.05, 0.065), (0.0, 0.065)], center, (0.3, 1, 0), light_grey, group, sides=12)
    axle = wheel_front + Vector((-0.21, -0.25, radius))
    base = room.group('Trolley frame', group)
    base.location = axle
    base.rotation_euler = (0, 0, math.radians(-18))
    block('Trolley chassis', -0.3, 0.3, -0.2, 0.2, -0.04, 0.06, dark_red, base, bevel=0.01)
    for side in (-0.18, 0.18):
        block(f'Trolley fork {side}', -1.15, -0.25, side - 0.06, side + 0.06, 0.0, 0.05, dark_red, base, bevel=0.008)
        block(f'Trolley upright {side}', 0.18, 0.26, side - 0.04, side + 0.04, 0.0, 0.62, dark_red, base, bevel=0.008)
    block('Trolley handle bar', 0.18, 0.26, -0.24, 0.24, 0.56, 0.64, dark_red, base, bevel=0.008)
    block('Trolley fork bridge', -1.05, -0.95, -0.24, 0.24, -0.03, 0.05, dark_red, base, bevel=0.008)
    block('Trolley stand', -1.05, -0.95, -0.03, 0.03, -radius, 0.0, dark_red, base, bevel=0.006)
    return group


def build_calendar():
    group = room.group('Calendar', root)
    wall_picture('Calendar page', (6.6636, 5.2764), (1.4409, 3.0419), WALL + 0.02, textured('Calendar print', 'garage-calendar.png', '#d8e0e8', roughness=0.7), group)
    return group


def build_tool_rack():
    group = room.group('Tool rack', root)
    depth = WALL + 0.06

    def at(x, y, lift=0.0):
        point = on_wall(x, y, 0.06 + lift)
        return Vector((point.x, WALL + 0.06 + lift, point.z))

    unit = abs(at(1, 0).x - at(0, 0).x)
    a, b = at(42.5, 137), at(93, 157)
    block('Tool rack backing', b.x, a.x, WALL, WALL + 0.03, b.z, a.z, light_grey, group, bevel=0.005)
    for row, (top, bottom, gaps) in enumerate([(142.5, 150, [(45.8, 50.8), (59.2, 62.5), (62.5, 67.5), (76.7, 85)]), (182.5, 189, [(47, 51), (59, 64), (73, 77), (83, 87)])]):
        edges = [42.5] + [value for gap in gaps for value in gap] + [93]
        for n in range(0, len(edges), 2):
            if edges[n + 1] - edges[n] < 1:
                continue
            p, q = at(edges[n], top), at(edges[n + 1], bottom)
            block(f'Tool clip {row} {n}', q.x, p.x, WALL, depth + 0.06, q.z, p.z, yellow, group, bevel=0.006)
    radius = 1.3 * unit
    room.sweep('Screwdriver shaft', [at(48, 124, 0.08), at(48, 150, 0.08)], radius * 0.7, tool_grey, group, sides=10)
    room.sweep('Screwdriver handle', [at(48, 147, 0.08), at(48, 161, 0.08)], radius * 1.6, tool_grey, group, sides=12, start_cap=0.01, end_cap=0.02)
    room.sweep('Hammer handle', [at(66, 126, 0.08), at(66, 161, 0.08)], radius * 1.1, tool_grey, group, sides=10, end_cap=0.02)
    p, q = at(57.5, 123.5, 0.08), at(73.5, 128.5, 0.08)
    block('Hammer head', q.x, p.x, p.y - 0.04, p.y + 0.04, q.z, p.z, tool_grey, group, bevel=0.01)
    ring = at(82.5, 130, 0.08)
    room.lathe('Ring wrench eye', [(5.0 * unit, -0.025), (7.0 * unit, -0.025), (7.0 * unit, 0.025), (5.0 * unit, 0.025)], ring, (0, 1, 0), tool_grey, group, sides=24, closed=True)
    room.sweep('Ring wrench handle', [at(82.5, 137, 0.08), at(82.5, 161, 0.08)], radius * 1.1, tool_grey, group, sides=10, end_cap=0.02)
    fork = at(66.5, 170, 0.08)
    room.sweep('Open wrench jaw', [fork + Vector((6 * unit, 0, 6 * unit)), fork + Vector((6 * unit, 0, 0)), fork + Vector((3 * unit, 0, -4 * unit)), fork + Vector((-3 * unit, 0, -4 * unit)), fork + Vector((-6 * unit, 0, 0)), fork + Vector((-6 * unit, 0, 6 * unit))], radius * 1.1, tool_grey, group, sides=10, start_cap=0.01, end_cap=0.01)
    room.sweep('Open wrench handle', [at(66.5, 174, 0.08), at(66.5, 200, 0.08)], radius * 1.1, tool_grey, group, sides=10, end_cap=0.02)
    room.sweep('Drill bit', [at(12, 165, 0.1), at(27, 169, 0.1)], radius * 0.45, light_grey, group, sides=8, start_cap=0.005)
    room.sweep('Drill chuck', [at(25, 168.5, 0.1), at(32, 170.5, 0.1)], radius * 1.6, tool_grey, group, sides=12)
    room.sweep('Drill body', [at(31, 171, 0.1), at(52, 177, 0.1)], radius * 4.2, tool_grey, group, sides=16, start_cap=0.02, end_cap=0.05)
    room.sweep('Drill grip', [at(47, 177, 0.1), at(52, 195, 0.1)], radius * 3.4, tool_grey, group, sides=14, end_cap=0.03)
    p, q = at(86, 177, 0.1), at(104, 196, 0.1)
    block('Fuel nozzle body', q.x, p.x, p.y - 0.06, p.y + 0.06, q.z, p.z, tool_grey, group, bevel=0.03)
    room.sweep('Fuel nozzle spout', [at(88, 178, 0.1), at(76, 177, 0.1)], radius * 0.9, tool_grey, group, sides=10, end_cap=0.01)
    room.sweep('Fuel hose', bend([at(104, 180, 0.1), at(112, 181, 0.1), at(117, 177, 0.1), at(124, 178, 0.1)], 0.05, spacing=0.03), radius * 0.6, tool_grey, group, sides=8, end_cap=0.01)
    return group


def build_tire(name, center, radius, width, parent, knobs=18):
    group = room.group(name, parent)
    room.lathe(f'{name} carcass', [(radius * 0.55, -width / 2), (radius * 0.86, -width / 2, 0.03), (radius * 0.86, width / 2, 0.03), (radius * 0.55, width / 2), (radius * 0.55, -width / 2)][:-1], center, (0, 1, 0), tire_black, group, sides=36, closed=True)
    room.lathe(f'{name} hub', [(0.0, -width * 0.25), (radius * 0.56, -width * 0.25), (radius * 0.56, width * 0.25), (0.0, width * 0.25)], center, (0, 1, 0), hub_grey, group, sides=28)
    tread = []
    faces = []
    for n in range(knobs):
        for side in (-1, 1):
            angle = 2 * math.pi * (n + (0.5 if side > 0 else 0)) / knobs
            direction = Vector((math.cos(angle), 0, math.sin(angle)))
            tangent = Vector((-math.sin(angle), 0, math.cos(angle)))
            base = len(tread)
            for r in (radius * 0.84, radius):
                for t in (-0.09, 0.09):
                    for y in (side * width * 0.02, side * width * 0.5):
                        tread.append(Vector(center) + direction * r + tangent * t * radius * (1 if r < radius else 0.8) + Vector((0, y, 0)))
            faces.extend([(base, base + 1, base + 3, base + 2), (base + 4, base + 6, base + 7, base + 5), (base, base + 4, base + 5, base + 1), (base + 2, base + 3, base + 7, base + 6), (base, base + 2, base + 6, base + 4), (base + 1, base + 5, base + 7, base + 3)])
    room.mesh(f'{name} knobs', tread, faces, tire_black, group, sharp=30)
    return group


def build_tires():
    group = room.group('Spare tires', root)
    for n, pixel_x in enumerate([18, 61, 108]):
        center = on_wall(pixel_x, 293, 0.3)
        build_tire(f'Spare tire {n}', (center.x, WALL + 0.3, FLOOR + 0.37), 0.37, 0.4, group)
    return group


def build_badge():
    group = room.group('Buggy badge', root)
    center = on_wall(556, 78, 0.07)
    unit = abs(on_wall(557, 78, 0.07).x - center.x)
    room.lathe('Badge ring', [(26 * unit, 0.0), (30.5 * unit, 0.0), (30.5 * unit, 0.07, 0.01), (26 * unit, 0.07, 0.01)], (center.x, WALL, center.z), (0, 1, 0), ring_grey, group, sides=48, closed=True)
    control = room.group('Buggy_Ctl', group)
    control['interiorControl'] = 'Buggy_Ctl'
    picture = wall_disc('Badge picture', (center.x, center.z), 26.5 * unit, WALL + 0.05, textured('Badge print', 'garage-badge.png', '#202020', roughness=0.4), control, uv_radius=26.5 / 64 * 0.98)
    picture['interiorState'] = 'up'
    glow = wall_disc('Badge glow', (center.x, center.z), 30.5 * unit, WALL + 0.075, textured('Badge glow print', 'garage-badge-glow.png', '#a01010', roughness=0.4, emission=1.2), control, uv_radius=30.5 / 64 * 0.98)
    glow['interiorState'] = 'down'
    return group


def build_door():
    group = room.group('Glass door', root)
    depth = 0.1

    def at(x, y):
        point = on_wall(x, y, depth)
        return point.x, point.z

    ol, ot = at(494, 123)
    orr, ob = at(614, 308)
    il, it = at(504, 135.5)
    ir, ib = at(602, 297)
    ob = FLOOR
    pieces = {
        'top': [(ol, ot), (orr, ot), (ir, it), (il, it)],
        'bottom': [(il, ib), (ir, ib), (orr, ob), (ol, ob)],
        'left': [(ol, ob), (il, ib), (il, it), (ol, ot)],
        'right': [(ir, ib), (orr, ob), (orr, ot), (ir, it)],
    }
    for label, outline in pieces.items():
        prism(f'Door frame {label}', outline, WALL - 0.05, WALL + depth, door_blue, group, bevel=0.012)
    hx0, hz0 = at(587, 210)
    hx1, hz1 = at(600, 228)
    block('Door handle', hx1, hx0, WALL, WALL + depth + 0.05, hz1, hz0, door_blue, group, bevel=0.012)
    quads('Door glass', [[Vector((ir, WALL - 0.02, ib)), Vector((il, WALL - 0.02, ib)), Vector((il, WALL - 0.02, it)), Vector((ir, WALL - 0.02, it))][::-1]], glass, group)
    outside = textured('Outside view', 'garage-outside.png', '#707890', unlit=True)
    wall_picture('Outside view backdrop', (-2.7378, -5.0681), (-2.6052, 0.9936), WALL - 0.4, outside, group)
    return group


def build_mat():
    group = room.group('Floor mat', root)
    center = Vector((1.36, 0.39, FLOOR))
    radius = 1.946
    room.lathe('Mat rim', [(0.0, 0.0), (radius, 0.0), (radius, 0.012, 0.006), (0.0, 0.012)], center, (0, 0, 1), black, group, sides=96)
    room.lathe('Mat silver base', [(0.0, 0.0), (radius - 0.035, 0.0), (radius - 0.035, 0.022, 0.008), (0.0, 0.022)], center, (0, 0, 1), mat_silver, group, sides=96)
    steps = 24
    end_angle = math.radians(-57)
    rim = radius - 0.12

    def s_curve(t):
        a = Vector((math.cos(end_angle), math.sin(end_angle), 0)) * rim
        control_a = a + Vector((-0.5, 0.33, 0))
        control_b = Vector((0.0, -0.75, 0))
        b = Vector((0.0, 0.0, 0))
        u = 1 - t
        return a * u ** 3 + control_a * 3 * u * u * t + control_b * 3 * u * t * t + b * t ** 3

    half = [s_curve(n / steps) for n in range(steps + 1)]
    spine = half + [-point for point in reversed(half[:-1])]
    band = 0.11
    for label, side, surface in [('red', 1, mat_red), ('green', -1, mat_green)]:
        offset = []
        for n, point in enumerate(spine):
            tangent = (spine[min(n + 1, len(spine) - 1)] - spine[max(n - 1, 0)]).normalized()
            normal = Vector((-tangent.y, tangent.x, 0)) * side
            offset.append(point + normal * band)
        start_angle = math.atan2(offset[-1].y, offset[-1].x)
        finish_angle = math.atan2(offset[0].y, offset[0].x)
        sweep = (finish_angle - start_angle) % (2 * math.pi) if side > 0 else -((start_angle - finish_angle) % (2 * math.pi))
        arc = [Vector((math.cos(start_angle + sweep * n / 48), math.sin(start_angle + sweep * n / 48), 0)) * (radius - 0.17) for n in range(1, 48)]
        outline = [point for point in offset + arc if point.length < radius - 0.16]
        for level, grow, lift, value in [('outline', 0.05, 0.03, black), ('pad', 0.0, 0.04, surface)]:
            shape = outline if grow == 0 else [point * (1 + grow / point.length) if point.length > 0.01 else point for point in outline]
            room.extrude(f'Mat {label} {level}', [(point.x, point.y) for point in shape], lift - 0.02, center + Vector((0, 0, 0.02)), (1, 0, 0), (0, 1, 0), value, group, bevel=0.006)
    return group


def build_lights():
    direction = Vector((-0.478, -0.507, -0.718)).normalized()
    focus = Vector((1.5, -4.0, 0.0))
    room.light('Key light', focus - direction * 20, {'type': 'directional', 'color': '#fff4e2', 'intensity': 3.0, 'castShadow': True, 'shadowRadius': 4}, target=focus)
    room.light('Front fill', room.eye + Vector((0, 0, 2.5)), {'type': 'directional', 'color': '#e8eeff', 'intensity': 1.0}, target=room.eye + Vector((0, 0, 2.5)) + (room.target - room.eye).normalized() * 10 + Vector((0, 0, -2.5)))
    room.light('Room fill', (1.5, 0, 3), {'type': 'hemisphere', 'color': '#9eb0d0', 'groundColor': '#4a4438', 'intensity': 0.3})

def build_tool_cabinet(name, x, width, height, parent):
    group = room.group(name, parent)
    depth = 0.75
    front = WALL + depth
    block(f'{name} body', x - width / 2, x + width / 2, WALL + 0.02, front, FLOOR + 0.12, FLOOR + height, red, group, bevel=0.015)
    block(f'{name} top plate', x - width / 2 - 0.03, x + width / 2 + 0.03, WALL + 0.0, front + 0.03, FLOOR + height, FLOOR + height + 0.07, yellow, group, bevel=0.01)
    studs(f'{name} studs', [(x + (m - 1.5) * STUD_PITCH, WALL + 0.2 + k * STUD_PITCH, FLOOR + height + 0.07) for m in range(4) for k in range(2)], yellow, group)
    drawers = 5
    for n in range(drawers):
        bottom = FLOOR + 0.18 + n * (height - 0.24) / drawers
        top = bottom + (height - 0.24) / drawers - 0.04
        block(f'{name} drawer {n}', x - width / 2 + 0.05, x + width / 2 - 0.05, front, front + 0.025, bottom, top, red, group, bevel=0.008)
        block(f'{name} drawer handle {n}', x - 0.18, x + 0.18, front + 0.025, front + 0.06, top - 0.09, top - 0.05, white, group, bevel=0.01)
    for side in (-1, 1):
        for y in (WALL + 0.15, front - 0.12):
            room.lathe(f'{name} castor {side} {y:.1f}', [(0.0, -0.035), (0.06, -0.035), (0.06, 0.035), (0.0, 0.035)], (x + side * (width / 2 - 0.1), y, FLOOR + 0.06), (1, 0, 0), black, group, sides=16)
    return group


def build_oil_drum(name, center, parent):
    group = room.group(name, parent)
    radius = 0.36
    height = 1.05
    room.lathe(f'{name} body', [(0.0, 0.0), (radius, 0.0, 0.02), (radius, height, 0.02), (radius * 0.92, height), (radius * 0.92, height - 0.03), (0.0, height - 0.03)], center, (0, 0, 1), blue, group, sides=40)
    for level in (0.3, 0.7):
        room.lathe(f'{name} hoop {level}', [(radius - 0.005, height * level - 0.04), (radius + 0.025, height * level - 0.03), (radius + 0.025, height * level + 0.03), (radius - 0.005, height * level + 0.04)], center, (0, 0, 1), yellow, group, sides=40, closed=True)
    room.lathe(f'{name} bung', [(0.0, 0.0), (0.06, 0.0), (0.06, 0.04), (0.0, 0.04)], Vector(center) + Vector((0.18, 0.08, height - 0.03)), (0, 0, 1), yellow, group, sides=16)
    return group


def build_big_brick(name, origin, studs_x, studs_y, surface, parent, rotation=0.0):
    group = room.group(name, parent)
    group.location = origin
    group.rotation_euler = (0, 0, rotation)
    pitch = 0.42
    height = 0.5
    block(f'{name} body', -studs_x * pitch / 2, studs_x * pitch / 2, -studs_y * pitch / 2, studs_y * pitch / 2, 0.0, height, surface, group, bevel=0.015)
    cylinders(f'{name} studs', [((m - (studs_x - 1) / 2) * pitch, (k - (studs_y - 1) / 2) * pitch, height) for m in range(studs_x) for k in range(studs_y)], pitch * 0.3, 0.08, surface, group, sides=20)
    return group


def build_wall_shelf(name, x0, x1, height, parent):
    group = room.group(name, parent)
    block(f'{name} board', x0, x1, WALL, WALL + 0.45, height - 0.07, height, yellow, group, bevel=0.01)
    for x in (x0 + 0.2, x1 - 0.2):
        block(f'{name} bracket {x:.1f}', x - 0.04, x + 0.04, WALL, WALL + 0.38, height - 0.4, height - 0.07, black, group, bevel=0.006)
    return group


def build_can(name, center, radius, height, body, lid, parent):
    group = room.group(name, parent)
    room.lathe(f'{name} body', [(0.0, 0.0), (radius, 0.0, 0.01), (radius, height, 0.01), (0.0, height)], center, (0, 0, 1), body, group, sides=24)
    room.lathe(f'{name} lid', [(0.0, 0.0), (radius * 0.6, 0.0), (radius * 0.6, 0.06), (0.0, 0.06)], Vector(center) + Vector((0, 0, height)), (0, 0, 1), lid, group, sides=16)
    return group


def build_widescreen():
    group = room.group('Widescreen extension', root)
    stack = room.group('Tire stack', group)
    for n in range(4):
        center = Vector((8.35, WALL + 0.62, FLOOR + 0.2 + n * 0.4))
        tire = build_tire(f'Stacked tire {n}', (0, 0, 0), 0.6, 0.38, stack, knobs=22)
        tire.location = center
        tire.rotation_euler = (math.radians(90), 0, math.radians(n * 9))
    build_tool_cabinet('Left tool cabinet', 10.15, 1.3, 1.55, group)
    build_wall_shelf('Left wall shelf', 7.6, 11.6, 0.95, group)
    for n, (x, surface, lid) in enumerate([(7.95, yellow, red), (8.45, blue, white), (9.05, red, yellow), (10.6, yellow, blue), (11.15, white, red)]):
        build_can(f'Shelf can {n}', (x, WALL + 0.22, 0.95), 0.16 if n % 2 == 0 else 0.13, 0.42 if n % 2 == 0 else 0.32, surface, lid, group)
    build_oil_drum('Right oil drum', (-6.25, WALL + 0.5, FLOOR), group)
    build_big_brick('Spare red brick', (-7.55, WALL + 0.6, FLOOR), 4, 2, red, group)
    build_big_brick('Spare yellow brick', (-7.4, WALL + 0.55, FLOOR + 0.5), 2, 2, yellow, group, rotation=math.radians(12))
    build_big_brick('Spare blue brick', (-7.75, WALL + 1.6, FLOOR), 2, 2, blue, group, rotation=math.radians(-20))
    build_tool_cabinet('Right tool cabinet', -9.4, 1.3, 1.25, group)
    build_wall_shelf('Right wall shelf', -10.6, -6.3, 1.25, group)
    for n, (x, surface, lid) in enumerate([(-6.7, red, yellow), (-7.25, white, blue), (-8.5, blue, yellow), (-9.1, yellow, red)]):
        build_can(f'Right shelf can {n}', (x, WALL + 0.22, 1.25), 0.15, 0.38, surface, lid, group)
    return group


door_low = on_wall(606, 300)
door_high = on_wall(500, 131)
build_room((door_low.x, door_high.x, door_low.z, door_high.z))
build_bench('Left bench', LEFT_BENCH[1] - 0.63, LEFT_BENCH[1], [(133.75, 301.25), (142.5, 297.5), (143.75, 341.25), (133.75, 346.25)], (100, 246, 15.6), -1, 'LeftArrow_Ctl')
build_bench('Right bench', RIGHT_BENCH[0] + 0.635, RIGHT_BENCH[0], [(480, 296), (465, 296), (465, 342), (480, 342)], (522, 244, 14), 1, 'RightArrow_Ctl')
build_desk()
build_gantry()
build_map()
build_info_sign()
build_radio()
build_chair()
build_mug()
build_toolbox()
build_trolley()
build_calendar()
build_tool_rack()
build_tires()
build_badge()
build_door()
build_mat()
build_widescreen()
build_lights()


def prepare_preview(scene, *_):
    for value in bpy.data.objects:
        if value.get('interiorState') == 'down' or 'interiorImage' in value:
            for item in [value, *value.children_recursive]:
                item.hide_render = True
    if 'INTERIOR_DRAFT' in os.environ:
        scene.display.shading.color_type = 'TEXTURE'
    elif scene.world is not None:
        background = scene.world.node_tree.nodes.get('Background')
        background.inputs['Color'].default_value = (0.5, 0.58, 0.78, 1)
        background.inputs['Strength'].default_value = 0.12
        scene.view_settings.exposure = 0.8


bpy.app.handlers.render_pre.append(prepare_preview)
room.finish()
