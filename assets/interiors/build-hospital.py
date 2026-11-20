import bpy
import math
import sys
from pathlib import Path
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from building_kit import Room
from interior_kit import ball, material, plastic, root_path

room = Room('Hospital interior', 'hospital', 'hospital')
root = room.root
textures = root_path / 'assets/interiors/textures'

cream = plastic('Hospital cream wall', '#efd9b2', roughness=0.45)
red = plastic('Hospital red trim', '#c20a0a', roughness=0.3)
blue = plastic('Hospital blue trim', '#0c2f88', roughness=0.3)
grey = plastic('Hospital grey trim', '#8e8e8e', roughness=0.45)
dark_grey = plastic('Hospital dark grey', '#3a3a3c', roughness=0.4)
ceiling_grey = material('Hospital ceiling', '#8c8b87', roughness=0.8)
carpet = material('Hospital carpet', '#7e7768', roughness=0.95)
frame_brown = plastic('Map frame dark', '#2e1f10', roughness=0.4)
board_white = plastic('Map board white', '#eeeeee', roughness=0.5)
lamp_white = material('Lamp glow white', '#fff8e8', roughness=0.3, emission=4.0)
lens_yellow = material('Light bar yellow lens', '#ffd860', roughness=0.2, emission=0.6)
lens_red = material('Light bar red lens', '#f06868', roughness=0.2, emission=0.6)
bar_frame = plastic('Light bar yellow frame', '#e6c860', roughness=0.35)
bar_grey = plastic('Light bar grey frame', '#9a9aa4', roughness=0.35)
siren_tan = plastic('Siren tan', '#d8c09a', roughness=0.35)
siren_lens = material('Siren red lens', '#e8303a', roughness=0.2, emission=0.8)
led_off = plastic('Map lamp unlit red', '#6e0608', roughness=0.25)
led_on = material('Map lamp lit red', '#ff2020', roughness=0.2, emission=6.0)
sign_grey = plastic('Info sign grey', '#a8a49c', roughness=0.4)
disc_white = plastic('Info disc white', '#f8f4ea', roughness=0.3)
info_red = plastic('Info letter red', '#d0000c', roughness=0.3)
info_green = material('Info letter green', '#008a20', roughness=0.3, emission=0.6)
glass = material('Door glass teal', '#5a8a8a', roughness=0.05)
glass.node_tree.nodes.get('Principled BSDF').inputs['Alpha'].default_value = 0.3
glass.surface_render_method = 'BLENDED'
grass = material('Outside grass', '#4f8a3c', roughness=0.9)
road = material('Outside road', '#8a8a86', roughness=0.9)
sea = material('Outside sea', '#2f6e9a', roughness=0.2)
hill = material('Outside hills', '#3e6e3a', roughness=0.9)
house_white = plastic('Outside house white', '#e8e4dc', roughness=0.4)
roof_red = plastic('Outside roof red', '#b8160e', roughness=0.4)
street_lamp = material('Outside street lamp', '#fffbe8', roughness=0.3, emission=8.0)
seat_red = plastic('Waiting seat red', '#c20a0a', roughness=0.3)
mattress = plastic('Stretcher white', '#f2f0ea', roughness=0.4)
chrome = material('Stretcher chrome', '#c8ccd0', metallic=0.9, roughness=0.25)

floor = -1.48
ceiling = 1.55
back = 0.1
recess = -0.6
pier = -5.28
right = -5.55
left_wall = 3.6
front_wall = 10.2
door_start = 0.95
door_end = 2.76
door_top = 1.07
blue_band = (1.267, 1.385)
grey_band = (1.148, 1.267)
red_band = (1.029, 1.148)
stud_radius = 0.1
stud_height = 0.07


def slab(name, x0, x1, y0, y1, z0, z1, surface, radius=0.0, parent=None):
    return room.box(name, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)), radius, surface, parent)


def column(name, x, y, z0, z1, radius, surface, parent=None, sides=48, edge=0.01):
    return room.lathe(name, [(0.0, 0.0), (radius, 0.0, edge), (radius, z1 - z0, edge), (0.0, z1 - z0)], (x, y, z0), (0, 0, 1), surface, parent, sides=sides)


def stud(name, x, y, z, surface, parent=None, axis=(0, 0, 1)):
    return room.lathe(name, [(0.0, 0.0), (stud_radius, 0.0), (stud_radius, stud_height, 0.012), (0.0, stud_height)], (x, y, z), axis, surface, parent, sides=24)


def dome(name, center, axis, radius, surface, parent=None):
    return room.lathe(name, ball(radius, 12)[6:], center, axis, surface, parent, sides=32)


def bands(prefix, x0, x1, y, depth=0.03):
    slab(f'{prefix} blue band', x0, x1, y, y + depth, *blue_band, blue)
    slab(f'{prefix} grey band', x0, x1, y, y + depth * 0.5, *grey_band, grey)
    slab(f'{prefix} red band', x0, x1, y, y + depth * 1.6, *red_band, red)
    slab(f'{prefix} cornice', x0, x1, y, y + 0.01, blue_band[1], ceiling, ceiling_grey)


def side_bands(prefix, x, y0, y1, depth=0.03):
    slab(f'{prefix} blue band', x - depth, x, y0, y1, *blue_band, blue)
    slab(f'{prefix} grey band', x - depth * 0.5, x, y0, y1, *grey_band, grey)
    slab(f'{prefix} red band', x - depth * 1.6, x, y0, y1, *red_band, red)


def column_bands(prefix, x, y, radius, grey_ring=True):
    column(f'{prefix} blue ring', x, y, blue_band[0] if grey_ring else grey_band[0] + 0.01, blue_band[1], radius + 0.03, blue, edge=0.005)
    if grey_ring:
        column(f'{prefix} grey ring', x, y, *grey_band, radius + 0.015, grey, edge=0.005)
    column(f'{prefix} red ring', x, y, *red_band, radius + 0.05, red, edge=0.008)
    column(f'{prefix} upper', x, y, blue_band[1], ceiling, radius, ceiling_grey, edge=0.0)


def round_column(name, x, y, radius, grey_ring=True, holes=False):
    column(name, x, y, floor, red_band[0], radius, cream)
    column(f'{name} plinth', x, y, floor, floor + 0.12, radius + 0.03, blue)
    column_bands(name, x, y, radius, grey_ring)
    if holes:
        facing = Vector((room.eye.x - x, room.eye.y - y, 0)).normalized()
        side = Vector((facing.y, -facing.x, 0))
        for n, z in enumerate([0.72, 0.21, -0.29, -0.79]):
            center = Vector((x, y, z)) + facing * (radius - 0.012)
            room.box(f'{name} pin hole {n}', center + side * 0.03, (0.05, 0.05, 0.05), 0.0, dark_grey, rotation=(0, 0, math.atan2(facing.y, facing.x)))


def textured(name, file_name, average, roughness=0.5):
    value = material(name, average, roughness=roughness)
    node = value.node_tree.nodes.new('ShaderNodeTexImage')
    node.image = bpy.data.images.load(str(textures / file_name))
    value.node_tree.links.new(node.outputs['Color'], value.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
    return value


def picture(name, corners, surface, parent=None):
    value = room.mesh(name, corners, [(0, 1, 2, 3)], surface, parent, recalc=False)
    layer = value.data.uv_layers.new(name='UVMap')
    for loop in value.data.loops:
        layer.data[loop.index].uv = [(0, 0), (1, 0), (1, 1), (0, 1)][loop.vertex_index]
    return value


def lamp(name, x, y, length):
    group = room.group(f'{name} ceiling lamp', root)
    top = Vector((x, y, ceiling))
    room.lathe(f'{name} lamp shade', [(0.0, 0.0), (0.145, 0.0), (0.2, -length, 0.01), (0.185, -length, 0.005), (0.13, -0.03), (0.0, -0.03)], top, (0, 0, 1), blue, group, sides=48)
    room.lathe(f'{name} lamp mount', [(0.0, 0.0), (0.1, 0.0), (0.1, 0.03), (0.0, 0.03)], top - Vector((0, 0, 0.03)), (0, 0, 1), blue, group, sides=32)
    room.lathe(f'{name} lamp diffuser', [(0.0, 0.0), (0.185, 0.0), (0.0, 0.05)], top - Vector((0, 0, length - 0.03)), (0, 0, 1), lamp_white, group, sides=48)
    return top - Vector((0, 0, length + 0.05))


slab('Floor', -12, 4.5, -1.0, 11, floor - 0.2, floor, carpet)
slab('Ceiling', -6.5, 4.5, -1.0, 11, ceiling, ceiling + 0.2, ceiling_grey)

slab('Back wall', -4.64, left_wall + 0.3, back - 0.4, back, floor, ceiling, cream)
bands('Back', -4.64, left_wall, back)
slab('Back skirting', -4.64, -0.81, back, back + 0.15, floor, -1.25, blue)
for n, (x0, x1) in enumerate([(-3.17, -2.71), (-4.49, -3.96)]):
    slab(f'Skirting brick {n}', x1, x0, back, back + 0.18, -1.25, -1.13, blue, 0.008)
    stud(f'Skirting brick {n} stud', (x0 + x1) / 2, back + 0.09, -1.13, blue)

slab('Recess wall', right, -4.64, recess - 0.3, recess, floor, ceiling, cream)
bands('Recess', right, -4.64, recess)
slab('Recess skirting', right, -4.64, recess, recess + 0.12, floor, floor + 0.12, blue)
round_column('Corner column', -5.39, -0.34, 0.28)

slab('Corner pier', right, pier, recess, door_start, floor, 1.04, cream)
slab('Corner pier soffit', right, pier, recess, door_start, 1.04, ceiling, grey)
slab('Right wall rear', right - 0.4, right, recess, door_start, floor, ceiling, cream)
slab('Right wall over door', right - 0.4, right, door_start, door_end, door_top, ceiling, cream)
slab('Right wall front', right - 0.4, right, door_end, front_wall + 0.3, floor, ceiling, cream)
slab('Right soffit', right, right + 0.2, door_start, front_wall, 1.27, ceiling, grey)
slab('Door pillar', right, -5.12, door_end, 3.4, floor, ceiling, cream)
slab('Right skirting', right, right + 0.1, 3.4, front_wall, floor, -1.33, blue)
slab('Right wall pillar', right, -5.12, 6.2, 6.84, floor, ceiling, cream)

stretcher = room.group('Stretcher', root)
stretcher_x = -4.95
for n, y in enumerate([3.85, 5.65]):
    for m, x in enumerate([stretcher_x - 0.22, stretcher_x + 0.22]):
        column(f'Stretcher leg {n}{m}', x, y, floor + 0.12, floor + 0.7, 0.025, chrome, stretcher, sides=12)
        room.lathe(f'Stretcher wheel {n}{m}', [(0.0, -0.03), (0.07, -0.03), (0.07, 0.03), (0.0, 0.03)], (x, y, floor + 0.07), (1, 0, 0), dark_grey, stretcher, sides=20)
slab('Stretcher frame', stretcher_x - 0.26, stretcher_x + 0.26, 3.75, 5.75, floor + 0.66, floor + 0.72, chrome, 0.01, stretcher)
slab('Stretcher mattress', stretcher_x - 0.24, stretcher_x + 0.24, 3.78, 5.72, floor + 0.72, floor + 0.84, mattress, 0.04, stretcher)
slab('Stretcher pillow', stretcher_x - 0.18, stretcher_x + 0.18, 5.35, 5.65, floor + 0.84, floor + 0.92, blue, 0.04, stretcher)
slab('Stretcher blanket', stretcher_x - 0.25, stretcher_x + 0.25, 3.8, 4.9, floor + 0.8, floor + 0.87, seat_red, 0.03, stretcher)


board = (-0.95, -3.98, -0.57, 0.91)
board_front = back + 0.111
slab('Map frame', -4.12, -0.6, back, back + 0.1, -0.7, 1.02, frame_brown)
slab('Map board margin', -0.96, -0.6, back, board_front, -0.57, 0.91, board_white)
picture('Island map', [Vector((board[0], board_front, board[2])), Vector((board[1], board_front, board[2])), Vector((board[1], board_front, board[3])), Vector((board[0], board_front, board[3]))], textured('Island map print', 'hospital-map.png', '#d8d8d8'))
slab('Map ledge', -4.12, -1.88, back, 0.45, -0.833, -0.72, red, 0.01)

for name, image, (sx, sy) in [('Pizza', 'hospital.6', (288, 215.5)), ('Cop', 'hospital.7', (349, 242))]:
    center = room.screen_on_plane(sx, sy, (0, board_front, 0), (0, 1, 0))
    room.lathe(f'{name} lamp socket', [(0.0, 0.0), (0.085, 0.0), (0.085, 0.02, 0.005), (0.0, 0.02)], center, (0, 1, 0), dark_grey, sides=32)
    dome(f'{name} lamp unlit', center + Vector((0, 0.02, 0)), (0, 1, 0), 0.068, led_off)
    lit = room.group(f'{name} lamp lit', root)
    lit['interiorImage'] = image
    dome(f'{name} lamp glow', center + Vector((0, 0.02, 0)), (0, 1, 0), 0.072, led_on, lit)

bar_front = 0.36
bar_left = -1.503
bar_width = (2.735 - 1.503) / 4
bar_bottom, bar_top = 1.142, 1.374
for n, (lens, housing) in enumerate([(lens_yellow, bar_frame), (lens_red, bar_grey), (lens_red, bar_grey), (lens_yellow, bar_frame)]):
    x = bar_left - bar_width * (n + 0.5)
    slab(f'Light bar housing {n}', x - bar_width / 2 + 0.004, x + bar_width / 2 - 0.004, back + 0.04, bar_front, bar_bottom, bar_top, housing, 0.015)
    room.lathe(f'Light bar lens {n}', [(0.0, 0.0), (0.112, 0.0), (0.108, 0.02, 0.01), (0.0, 0.03)], (x, bar_front, (bar_bottom + bar_top) / 2), (0, 1, 0), lens, sides=32)

hub = Vector((-1.823, 0.45, 0.975))
left_end = Vector((-1.327, 0.6, 0.962))
tube_end = Vector((-2.227, 0.45, 0.945))
right_end = Vector((-2.728, 0.45, 0.955))
room.sweep('Siren stem', [Vector((-2.154, 0.3, bar_bottom + 0.02)), Vector((-2.154, 0.45, bar_bottom - 0.03)), Vector((-2.154, 0.45, 0.94))], 0.035, siren_tan, sides=16)
room.sweep('Siren axle', [hub, tube_end], 0.045, siren_tan, sides=20)
room.lathe('Siren hub', ball(0.1, 12), hub, (1, 0, 0), siren_tan, sides=24)
for name, start, end, flare in [('Left', hub + (left_end - hub).normalized() * 0.08, left_end, 0.15), ('Right', tube_end, right_end, 0.175)]:
    axis = end - start
    room.lathe(f'{name} siren horn', [(0.0, 0.0), (0.05, 0.0), (flare + 0.005, axis.length * 0.92, 0.01), (flare, axis.length), (0.0, axis.length)], start, axis, siren_tan, sides=32)
    room.lathe(f'{name} siren lens', [(0.0, 0.0), (flare, 0.0), (flare - 0.02, 0.03, 0.01), (0.0, 0.045)], end, axis, siren_lens, sides=32)

block_front = 0.45
slab('Counter wall block', -0.81, 0.36, back, block_front, floor, ceiling, cream)
bands('Counter wall block', -0.81, 0.36, block_front)
plinth_top = -1.24
slab('Counter wall skirting', 0.0, 0.42, block_front, block_front + 0.1, floor, -1.36, blue)
picture('Star of life sign', [Vector((-0.39, block_front + 0.004, 0.57)), Vector((-0.80, block_front + 0.004, 0.57)), Vector((-0.80, block_front + 0.004, 1.01)), Vector((-0.39, block_front + 0.004, 1.01))], textured('Star of life print', 'hospital-star.png', '#7a9ac8'))

round_column('Left column', 0.72, 0.19, 0.3, grey_ring=False, holes=True)
round_column('Far left column', 2.75, 0.19, 0.3, grey_ring=False, holes=True)
slab('Left skirting', 0.36, left_wall, back, back + 0.1, floor, -1.33, blue)


def bench(name, x0, x1, y):
    group = room.group(name, root)
    seat_z = floor + 0.5
    for n, x in enumerate([x0 + 0.12, x1 - 0.12]):
        slab(f'{name} leg {n}', x - 0.08, x + 0.08, y - 0.18, y + 0.18, floor, seat_z - 0.1, blue, 0.01, group)
    slab(f'{name} seat', x0, x1, y - 0.24, y + 0.24, seat_z - 0.1, seat_z, seat_red, 0.012, group)
    slab(f'{name} back', x0, x1, back, back + 0.1, seat_z, seat_z + 0.5, seat_red, 0.012, group)
    count = round((x1 - x0) / 0.333)
    for n in range(count):
        stud(f'{name} stud {n}', x0 + (n + 0.5) * (x1 - x0) / count, y + 0.08, seat_z, seat_red, group)
    return group


bench('Waiting bench', 1.15, 2.33, back + 0.34)

counter_top = (-0.26, -0.17)
slab('Counter plinth', -1.56, 0.0, back, 1.6, floor, plinth_top, blue)
counter_lobes = [(-0.023, 0.809, 0.222), (-0.327, 1.295, 0.201), (-0.741, 1.375, 0.217)]
for n, (x, y, radius) in enumerate(counter_lobes):
    column(f'Counter lobe {n}', x, y, plinth_top, counter_top[0], radius, cream)
body_outline = [(0.19, back), (0.19, 0.8), (-0.05, 1.05), (-0.33, 1.15), (-0.75, 1.2), (-0.95, 1.17), (-1.45, 1.17), (-1.45, back)]
room.extrude('Counter body', body_outline, counter_top[0] - plinth_top, Vector((0, 0, plinth_top)), (1, 0, 0), (0, 1, 0), cream, bevel=0.0)
top_outline = [(0.19, back), (0.19, 0.95, 0.12), (0.02, 1.3, 0.1), (-0.25, 1.52, 0.12), (-0.6, 1.64, 0.12), (-0.98, 1.62, 0.08), (-1.08, 1.24, 0.05), (-1.48, 1.24, 0.03), (-1.48, back)]
room.extrude('Counter top', top_outline, counter_top[1] - counter_top[0], Vector((0, 0, counter_top[0])), (1, 0, 0), (0, 1, 0), red, bevel=0.01)

sign_x = (-0.33, -0.76)
sign_back = block_front + 0.01
sign_front = sign_back + 0.3
slope_bottom = counter_top[1] + 0.06
slope_top = counter_top[1] + 0.4
sign_profile = [(sign_back, counter_top[1]), (sign_front, counter_top[1]), (sign_front, slope_bottom), (sign_back + 0.06, slope_top), (sign_back, slope_top)]
room.extrude('Info sign slope brick', [(y, z) for y, z in sign_profile], sign_x[0] - sign_x[1], Vector((sign_x[1], 0, 0)), (0, 1, 0), (0, 0, 1), sign_grey, bevel=0.008)
slab('Info sign red plate', sign_x[1] + 0.02, sign_x[0] - 0.02, sign_back, sign_back + 0.12, slope_top, slope_top + 0.11, red, 0.008)
slope_normal = Vector((0, slope_top - slope_bottom, sign_front - sign_back - 0.06)).normalized()
slope_point = Vector(((sign_x[0] + sign_x[1]) / 2, sign_front, slope_bottom))
disc_center = room.screen_on_plane(173, 214, slope_point, slope_normal)
disc_depth = (disc_center - room.eye).dot((room.target - room.eye).normalized())
disc_radius = 16.5 * math.tan(math.atan(math.tan(math.radians(47) / 2) * 3 / 4)) * disc_depth / 240
info = room.group('Info_Ctl', root)
info['interiorControl'] = 'Info_Ctl'
slope_up = slope_normal.cross(Vector((1, 0, 0))).normalized() * -1
if slope_up.z < 0:
    slope_up = -slope_up
room.lathe('Info disc rim', [(0.0, 0.0), (disc_radius, 0.0), (disc_radius, 0.012, 0.004), (0.0, 0.012)], disc_center, slope_normal, dark_grey, info, sides=48)
room.lathe('Info disc face', [(0.0, 0.0), (disc_radius * 0.9, 0.0), (disc_radius * 0.9, 0.016, 0.003), (0.0, 0.016)], disc_center, slope_normal, disc_white, info, sides=48)
letter_origin = disc_center + slope_normal * 0.016
across = Vector((-1, 0, 0))
unit = disc_radius / 16
letter_stem = [(-3.5 * unit, 3.5 * unit), (3.5 * unit, 3.5 * unit), (4 * unit, -6 * unit), (9 * unit, -11 * unit), (-6 * unit, -11 * unit), (-3.5 * unit, -6 * unit)]
for state, surface in [('up', info_red), ('down', info_green)]:
    letter = room.group(f'Info letter {state}', info)
    letter['interiorState'] = state
    room.extrude(f'Info letter stem {state}', letter_stem, 0.006, letter_origin, across, slope_up, surface, letter, bevel=0.0)
    room.lathe(f'Info letter dot {state}', [(0.0, 0.0), (3.6 * unit, 0.0), (3.6 * unit, 0.006), (0.0, 0.006)], letter_origin + slope_up * (8.5 * unit) + across * (-0.5 * unit), slope_normal, surface, letter, sides=24)

lamp_light_left = lamp('Left', 0.44, 2.0, 0.55)
lamp_light_right = lamp('Right', -4.05, 2.0, 0.55)

slab('Door frame left', right - 0.05, right + 0.05, door_start, door_start + 0.2, floor, door_top, blue, 0.01)
slab('Door frame top', right - 0.05, right + 0.05, door_start, door_end, door_top - 0.17, door_top, blue, 0.01)
slab('Door frame bottom', right - 0.05, right + 0.05, door_start, door_end, floor, floor + 0.08, blue, 0.01)
slab('Door handle', right + 0.05, right + 0.15, 1.0, 1.25, -0.4, -0.15, blue, 0.015)
door_glass = room.mesh('Door glass', [Vector((right, door_start + 0.2, floor + 0.08)), Vector((right, door_end, floor + 0.08)), Vector((right, door_end, door_top - 0.17)), Vector((right, door_start + 0.2, door_top - 0.17))], [(0, 1, 2, 3)], glass)
door_glass['interiorNoShadow'] = True
door_sign = picture('Door star of life sign', [Vector((right + 0.01, 1.46, 0.21)), Vector((right + 0.01, 1.93, 0.21)), Vector((right + 0.01, 1.93, 0.665)), Vector((right + 0.01, 1.46, 0.665))], textured('Door star of life print', 'hospital-door-sign.png', '#a08060'))

outside = room.group('Outside view', root)
slab('Outside ground', -40, right - 0.4, -10, 20, floor - 0.3, floor - 0.02, grass, parent=outside)
slab('Outside road', -9.5, right - 0.4, -10, 20, floor - 0.02, floor, road, parent=outside)
slab('Outside sea', -90, -40, -60, 60, floor - 0.6, floor - 0.25, sea, parent=outside)
for n, (y, height, radius) in enumerate([(-6, 2.5, 9), (8, 4.0, 11), (22, 3.0, 8)]):
    room.lathe(f'Outside hill {n}', [(0.0, height), (radius * 0.3, height * 0.9, 0.5), (radius, 0.0), (0.0, 0.0)], (-60, y, floor - 0.3), (0, 0, 1), hill, outside, sides=24)
for n, (x, y) in enumerate([(-14, -1.5), (-17, 4.5), (-22, 0.5)]):
    slab(f'Outside house {n}', x - 1.0, x + 1.0, y - 1.2, y + 1.2, floor, floor + 1.6, house_white, 0.03, outside)
    room.extrude(f'Outside house roof {n}', [(y - 1.4, 0.0), (y + 1.4, 0.0), (y, 0.9)], 2.2, Vector((x - 1.1, 0, floor + 1.6)), (0, 1, 0), (0, 0, 1), roof_red, outside, bevel=0.0)
lamp_post = Vector((-9.0, 2.6, floor))
column('Outside lamp post', lamp_post.x, lamp_post.y, floor, floor + 2.6, 0.06, dark_grey, outside, sides=16)
room.lathe('Outside lamp globe', ball(0.22, 12), lamp_post + Vector((0, 0, 2.6)), (0, 0, 1), street_lamp, outside, sides=24)

window_frame = plastic('Window frame white', '#e8e4da', roughness=0.4)


def window_wall(name, axis, plane, thickness, span, openings, mullions, transoms):
    def wall_box(n, b0, b1, c0, c1, surface):
        if b1 - b0 > 0.001 and c1 - c0 > 0.001:
            box = (b0, b1, plane, plane + thickness) if axis == 'x' else (plane, plane + thickness, b0, b1)
            slab(f'{name} {n}', *box, c0, c1, surface)

    edges = [span[0], *[value for opening in openings for value in opening[:2]], span[1]]
    for n in range(0, len(edges), 2):
        wall_box(f'pier {n}', edges[n], edges[n + 1], floor, ceiling, cream)
    for n, (o0, o1, z0, z1) in enumerate(openings):
        wall_box(f'sill {n}', o0, o1, floor, z0, cream)
        wall_box(f'head {n}', o0, o1, z1, ceiling, cream)
        for m, value in enumerate(mullions[n]):
            wall_box(f'mullion {n} {m}', value - 0.035, value + 0.035, z0, z1, window_frame)
        for m, value in enumerate(transoms[n]):
            wall_box(f'transom {n} {m}', o0, o1, value - 0.035, value + 0.035, window_frame)


window_wall('Front wall', 'x', front_wall, 0.3, (right - 0.4, left_wall + 0.3), [(-3.4, 2.2, 0.94, 1.5), (2.56, 3.21, -0.08, 1.25)], [[-2.0, -0.6, 0.8], [2.74, 3.0]], [[], [0.7]])
window_wall('Left wall', 'y', left_wall, 0.3, (back - 0.4, front_wall), [], [], [])

sun_direction = Vector((-0.3, -0.95, -0.333)).normalized()
sun_target = Vector((-1.5, 4.0, floor))
room.light('Sun', sun_target - sun_direction * 20, {'type': 'directional', 'color': '#fff1d8', 'intensity': 2.4, 'castShadow': True}, target=sun_target)
window_target = Vector((0.72, 0.4, -0.1))
window_center = Vector((2.95, front_wall, 0.6))
room.light('Window sun', window_center - (window_target - window_center).normalized() * 10, {'type': 'spot', 'color': '#fff1d8', 'intensity': 1100, 'angle': 5, 'penumbra': 0.15, 'decay': 2, 'castShadow': True}, target=window_target)
for name, bottom in [('Left', lamp_light_left), ('Right', lamp_light_right)]:
    room.light(f'{name} lamp light', bottom, {'type': 'spot', 'color': '#fff4e0', 'intensity': 10, 'angle': 72, 'penumbra': 0.8, 'decay': 2}, target=bottom - Vector((0, 0, 1)))
    room.light(f'{name} lamp ceiling glow', bottom + Vector((0, 0, 0.62)), {'type': 'point', 'color': '#fff4e0', 'intensity': 2.5, 'distance': 2.5, 'decay': 2})
room.light('Map light', (-2.6, 2.2, 1.45), {'type': 'spot', 'color': '#ffffff', 'intensity': 14, 'angle': 32, 'penumbra': 1.0, 'decay': 2}, target=(-2.6, back, 0.15))
room.light('Room fill', (-1.0, 4.0, 1.0), {'type': 'hemisphere', 'color': '#fff8ec', 'groundColor': '#8a867c', 'intensity': 0.5})

for value in root.children_recursive:
    if value.get('interiorImage') is not None or value.get('interiorState') == 'down':
        for part in [value, *value.children_recursive]:
            part.hide_render = True

room.finish()
