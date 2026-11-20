import bpy
import math
import sys
from pathlib import Path
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from building_kit import Room
from interior_kit import basis, material, plastic, root_path

room = Room('Police interior', 'police', 'police')
root = room.root
textures = root_path / 'assets/interiors/textures'

FLOOR = -1.44
CEILING = 2.0
CORNICE = 1.52
BAND = (0.675, 0.742)
LEFT_WALL = 2.43
BACK_WALL = 0.0
STEP = 0.18
CELL_FRONT = -0.18
CELL_SIDE = -1.845
CELL_BACK = -2.7
FAR_WALL = -7.0
RIGHT_WALL = -9.4
FRONT_WALL = 11.6
DOOR_LEFT = 0.13
DOOR_RIGHT = -0.87
DOOR_TOP = 1.14
SIDE_DOOR = (-0.36, -1.57)
SIDE_DOOR_TOP = 1.126
STUD_PITCH = 0.25
STUD_RADIUS = 0.075
STUD_HEIGHT = 0.05
PLATE = 0.1

wall_blue = plastic('Wall pale blue', '#c2d0f2', roughness=0.55)
cornice_blue = plastic('Cornice pale blue', '#b4c4ec', roughness=0.5)
ceiling_grey = plastic('Ceiling grey', '#c4c4cc', roughness=0.7)
floor_grey = plastic('Floor grey', '#7c7c80', roughness=0.6)
trim_yellow = plastic('Trim yellow', '#e0a018', roughness=0.35)
trim_dark = plastic('Trim dark', '#2c2a28', roughness=0.5)
red = plastic('Brick red', '#c00a0a')
blue = plastic('Brick blue', '#1430b8')
yellow = plastic('Brick yellow', '#f0b010')
white = plastic('Brick white', '#f2f2f0', roughness=0.25)
black = plastic('Brick black', '#141416', roughness=0.3)
light_grey = plastic('Brick light grey', '#c4c4c8', roughness=0.35)
dark_grey = plastic('Brick dark grey', '#56585e', roughness=0.4)
counter_blue = plastic('Counter pale blue', '#a8b8d8', roughness=0.4)
frame_yellow = plastic('Board frame yellow', '#e8a414', roughness=0.35)
board_grey = plastic('Board grey', '#c8c8cc', roughness=0.4)
pink = plastic('Donut lid pink', '#e65a6a', roughness=0.35)
box_brown = plastic('Donut box brown', '#6a2a30', roughness=0.4)
dough = plastic('Donut dough', '#c08a3c', roughness=0.5)
icing = plastic('Donut icing', '#7a4a20', roughness=0.4)
lit_green = material('Pressed green', '#20f020', roughness=0.3, emission=0.5)
sign_white = plastic('Sign pale blue white', '#e2f4ff', roughness=0.25)
arrow_red = plastic('Arrow red', '#d8101c', roughness=0.3)
post_white = plastic('Post pale blue', '#d4ecfa', roughness=0.25)
post_blue = plastic('Post base blue', '#3c5080', roughness=0.35)
radio_orange = plastic('Radio orange', '#ff8a1c', roughness=0.3)
radio_black = plastic('Radio black', '#1a1a1c', roughness=0.25)
dial_off = plastic('Radio dial unlit', '#20201c', roughness=0.3)
dial_on = material('Radio dial lit', '#e8f070', roughness=0.3, emission=2.0)
siren_red = material('Siren red dome', '#c01010', roughness=0.15, coat=0.6)
chrome = material('Siren chrome', '#b8bcc8', metallic=0.8, roughness=0.25)
mug_grey = material('Coffee pot grey', '#8a8e98', metallic=0.5, roughness=0.3)
cell_floor = plastic('Cell floor light grey', '#d0d0d4', roughness=0.4)
glass = material('Door glass', '#6c7890', roughness=0.05)
glass.node_tree.nodes.get('Principled BSDF').inputs['Alpha'].default_value = 0.45
glass.surface_render_method = 'BLENDED'
glass.diffuse_color = (*glass.diffuse_color[:3], 0.45)
carafe = material('Coffee carafe glass', '#d8e4ff', roughness=0.05)
carafe.node_tree.nodes.get('Principled BSDF').inputs['Alpha'].default_value = 0.6
carafe.surface_render_method = 'BLENDED'
carafe.diffuse_color = (*carafe.diffuse_color[:3], 0.6)


def textured(name, file_name, average, alpha=False, emission=0.0, roughness=0.5):
    value = material(name, average, roughness=roughness)
    nodes = value.node_tree.nodes
    links = value.node_tree.links
    image = nodes.new('ShaderNodeTexImage')
    image.image = bpy.data.images.load(str(textures / file_name))
    shader = nodes.get('Principled BSDF')
    links.new(image.outputs['Color'], shader.inputs['Base Color'])
    if emission > 0:
        links.new(image.outputs['Color'], shader.inputs['Emission Color'])
        shader.inputs['Emission Strength'].default_value = emission
    if alpha:
        clip = nodes.new('ShaderNodeMath')
        clip.operation = 'ROUND'
        links.new(image.outputs['Alpha'], clip.inputs[0])
        links.new(clip.outputs['Value'], shader.inputs['Alpha'])
        value.surface_render_method = 'DITHERED'
    return value


signs = textured('Notes and signs', 'police-signs.png', '#c0c0c0', roughness=0.6)
heli_sign = textured('Helicopter sign lit', 'police-signs.png', '#c8d8ff', emission=1.2)
floor_badge = textured('Floor badge', 'police-floor-badge.png', '#ffffff', alpha=True, roughness=0.3)
door_shield = textured('Door shield sticker', 'police-door-shield.png', '#ffffff', alpha=True, roughness=0.3)


def on_x(x, y, value):
    return room.screen_on_plane(x, y, (value, 0, 0), (1, 0, 0))


def on_y(x, y, value):
    return room.screen_on_plane(x, y, (0, value, 0), (0, 1, 0))


def on_z(x, y, value):
    return room.screen_at_height(x, y, value)


def block(name, x0, x1, y0, y1, z0, z1, surface, parent=None, bevel=0.0):
    a, b = sorted((x0, x1))
    c, d = sorted((y0, y1))
    rings = [[(a, c, z), (b, c, z), (b, d, z), (a, d, z)] for z in sorted((z0, z1))]
    return room.solid(name, rings, surface, parent, bevel=bevel)


def prism(name, outline, y0, y1, surface, parent=None, bevel=0.0):
    rings = [[(x, y, z) for x, z in outline] for y in (y0, y1)]
    return room.solid(name, rings, surface, parent, bevel=bevel)


def oriented(name, center, u, size, surface, parent=None, bevel=0.0):
    u = Vector((u[0], u[1], 0)).normalized()
    v = Vector((-u.y, u.x, 0))
    w = Vector((0, 0, 1))
    center = Vector(center)
    ring = lambda z: [center + u * (sx * size[0] / 2) + v * (sy * size[1] / 2) + w * z for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    return room.solid(name, [ring(-size[2] / 2), ring(size[2] / 2)], surface, parent, bevel=bevel)


def cylinders(name, centers, radius, height, surface, parent=None, axis=(0, 0, 1), sides=14):
    axis, u, v = basis(axis)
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


def stud_grid(name, origin, u, v, columns, rows, surface, parent=None, axis=(0, 0, 1), pitch=STUD_PITCH):
    origin, u, v = Vector(origin), Vector(u).normalized(), Vector(v).normalized()
    centers = [origin + u * (pitch * (n + 0.5)) + v * (pitch * (m + 0.5)) for n in range(columns) for m in range(rows)]
    return cylinders(name, centers, STUD_RADIUS, STUD_HEIGHT, surface, parent, axis)


def plate(name, x0, x1, y0, y1, surface, parent=None, base=FLOOR, height=PLATE, studs=True):
    a, b = sorted((x0, x1))
    c, d = sorted((y0, y1))
    body = block(name, a, b, c, d, base, base + height, surface, parent, bevel=0.012)
    if studs:
        columns = max(1, round((b - a) / STUD_PITCH))
        rows = max(1, round((d - c) / STUD_PITCH))
        pitch_x = (b - a) / columns
        pitch_y = (d - c) / rows
        centers = [Vector((a + pitch_x * (n + 0.5), c + pitch_y * (m + 0.5), base + height)) for n in range(columns) for m in range(rows)]
        cylinders(f'{name} studs', centers, STUD_RADIUS, STUD_HEIGHT, surface, parent)
    return body


def quad(name, corners, surface, parent=None, uv=(0, 0, 1, 1), facing=None):
    u0, v0, u1, v1 = uv
    corners = [Vector(corner) for corner in corners]
    uvs = [(u0, v1), (u1, v1), (u1, v0), (u0, v0)]
    if facing is not None and (corners[1] - corners[0]).cross(corners[2] - corners[1]).dot(Vector(facing)) < 0:
        corners.reverse()
        uvs.reverse()
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(corner) for corner in corners], [], [(0, 1, 2, 3)])
    layer = data.uv_layers.new(name='UVMap')
    for loop, value in zip(data.loops, uvs):
        layer.data[loop.index].uv = value
    data.materials.append(surface)
    value = bpy.data.objects.new(name, data)
    room.collection.objects.link(value)
    value.parent = parent or root
    return value


def decal(name, pixels, plane, surface, parent=None, uv=(0, 0, 1, 1)):
    point, normal = plane
    corners = [room.screen_on_plane(x, y, point, normal) for x, y in pixels]
    return quad(name, corners, surface, parent, uv, facing=normal)


def control(name):
    group = room.group(name, root)
    group['interiorControl'] = name
    return group


def state(name, parent, value):
    group = room.group(name, parent)
    group['interiorState'] = value
    return group


architecture = room.group('Architecture', root)
CELL_INNER = CELL_FRONT - 0.12
block('Floor', RIGHT_WALL, LEFT_WALL, FAR_WALL, FRONT_WALL, FLOOR - 0.2, FLOOR, floor_grey, architecture)
block('Ceiling', RIGHT_WALL, LEFT_WALL, FAR_WALL, FRONT_WALL, CEILING, CEILING + 0.2, ceiling_grey, architecture)
block('Left wall', LEFT_WALL, LEFT_WALL + 0.3, FAR_WALL, FRONT_WALL, FLOOR, CEILING, wall_blue, architecture)
block('Back wall', STEP, LEFT_WALL, CELL_INNER, BACK_WALL, FLOOR, CEILING, wall_blue, architecture)
block('Cell wall left of door', DOOR_LEFT, STEP, CELL_INNER, CELL_FRONT, FLOOR, CEILING, wall_blue, architecture)
block('Cell wall over door', DOOR_RIGHT, DOOR_LEFT, CELL_INNER, CELL_FRONT, DOOR_TOP, CEILING, wall_blue, architecture)
block('Cell wall right of door', CELL_SIDE, DOOR_RIGHT, CELL_INNER, CELL_FRONT, FLOOR, CEILING, wall_blue, architecture)
block('Cell side wall front', CELL_SIDE, CELL_SIDE + 0.12, SIDE_DOOR[0], CELL_FRONT, FLOOR, CEILING, wall_blue, architecture)
block('Cell side wall over door', CELL_SIDE, CELL_SIDE + 0.12, SIDE_DOOR[1], SIDE_DOOR[0], SIDE_DOOR_TOP, CEILING, wall_blue, architecture)
block('Cell side wall back', CELL_SIDE, CELL_SIDE + 0.12, CELL_BACK, SIDE_DOOR[1], FLOOR, CEILING, wall_blue, architecture)
block('Cell back wall', CELL_SIDE, LEFT_WALL, CELL_BACK - 0.12, CELL_BACK, FLOOR, CEILING, wall_blue, architecture)
block('Rear block', CELL_SIDE, LEFT_WALL, FAR_WALL, CELL_BACK - 0.12, FLOOR, CEILING, wall_blue, architecture)
block('Far wall', RIGHT_WALL, CELL_SIDE, FAR_WALL - 0.3, FAR_WALL, FLOOR, CEILING, wall_blue, architecture)
block('Right wall', RIGHT_WALL - 0.3, RIGHT_WALL, FAR_WALL, FRONT_WALL, FLOOR, CEILING, wall_blue, architecture)
WINDOW = (-8.7, -5.1, -0.6, 1.7)
block('Front wall left', WINDOW[1], LEFT_WALL, FRONT_WALL, FRONT_WALL + 0.3, FLOOR, CEILING, wall_blue, architecture)
block('Front wall right', RIGHT_WALL, WINDOW[0], FRONT_WALL, FRONT_WALL + 0.3, FLOOR, CEILING, wall_blue, architecture)
block('Front wall under window', WINDOW[0], WINDOW[1], FRONT_WALL, FRONT_WALL + 0.3, FLOOR, WINDOW[2], wall_blue, architecture)
block('Front wall over window', WINDOW[0], WINDOW[1], FRONT_WALL, FRONT_WALL + 0.3, WINDOW[3], CEILING, wall_blue, architecture)
blinds = room.group('Window blinds', architecture)
slat_count = round((WINDOW[3] - WINDOW[2]) / 0.085)
for n in range(slat_count):
    z = WINDOW[2] + (n + 0.5) * (WINDOW[3] - WINDOW[2]) / slat_count
    block(f'Window slat {n}', WINDOW[0], WINDOW[1], FRONT_WALL + 0.1, FRONT_WALL + 0.16, z - 0.021, z + 0.021, white, blinds)


def trim(name, start, end, normal, cornice_depth=0.05, cornice=True, band=True):
    start, end, normal = Vector((*start, 0)), Vector((*end, 0)), Vector((*normal, 0))
    group = room.group(name, architecture)
    def run(label, depth, z0, z1, surface):
        a = start + normal * depth
        b = end + normal * depth
        block(f'{name} {label}', min(start.x, end.x, a.x, b.x), max(start.x, end.x, a.x, b.x), min(start.y, end.y, a.y, b.y), max(start.y, end.y, a.y, b.y), z0, z1, surface, group)
    if band:
        run('band edge', 0.012, BAND[0] - 0.008, BAND[1] + 0.008, trim_dark)
        run('band', 0.02, BAND[0], BAND[1], trim_yellow)
    if cornice:
        run('cornice shadow', cornice_depth - 0.01, CORNICE - 0.035, CORNICE, trim_dark)
        run('cornice', cornice_depth, CORNICE, CEILING, cornice_blue)
    return group


trim('Left wall trim', (LEFT_WALL, BACK_WALL + 0.2), (LEFT_WALL, FRONT_WALL), (-1, 0))
trim('Back wall trim', (STEP, BACK_WALL), (LEFT_WALL, BACK_WALL), (0, 1))
trim('Door lintel', (DOOR_RIGHT, BACK_WALL), (STEP, BACK_WALL), (0, 1), band=False)
trim('Door alcove band left', (DOOR_LEFT, CELL_FRONT), (STEP, CELL_FRONT), (0, 1), cornice=False)
trim('Step band', (STEP, CELL_FRONT), (STEP, BACK_WALL), (-1, 0), cornice=False)
trim('Cell inner band', (CELL_SIDE + 0.12, CELL_BACK), (LEFT_WALL, CELL_BACK), (0, 1), cornice=False)
trim('Cell front band', (CELL_SIDE, CELL_FRONT), (DOOR_RIGHT, CELL_FRONT), (0, 1), cornice=False)
trim('Side wall band', (CELL_SIDE, FAR_WALL), (CELL_SIDE, SIDE_DOOR[1]), (-1, 0), cornice=False)
trim('Far wall trim', (RIGHT_WALL, FAR_WALL), (CELL_SIDE, FAR_WALL), (0, 1))
trim('Right wall trim', (RIGHT_WALL, FAR_WALL), (RIGHT_WALL, FRONT_WALL), (1, 0))
trim('Front wall trim', (RIGHT_WALL, FRONT_WALL), (LEFT_WALL, FRONT_WALL), (0, -1))

beam = room.group('Cell beam', architecture)
BEAM_FRONT = 0.06
BEAM_SIDE = CELL_SIDE - 0.24
block('Cell beam front shadow', CELL_SIDE, DOOR_RIGHT, CELL_FRONT, BEAM_FRONT - 0.01, CORNICE - 0.012, CORNICE, trim_dark, beam)
block('Cell beam front', CELL_SIDE, DOOR_RIGHT, CELL_FRONT, BEAM_FRONT, CORNICE, CEILING, cornice_blue, beam)
corner = room.lathe('Cell beam rounded corner', [(0.0, 0.0), (0.24, 0.0), (0.24, CEILING - CORNICE), (0.0, CEILING - CORNICE)], (CELL_SIDE, BEAM_FRONT - 0.24, CORNICE), (0, 0, 1), cornice_blue, beam, sides=32, sharp=60)
block('Side beam', BEAM_SIDE, CELL_SIDE, FAR_WALL, BEAM_FRONT - 0.24, CORNICE, CEILING, cornice_blue, beam)
block('Side beam shadow', BEAM_SIDE + 0.01, CELL_SIDE, FAR_WALL, BEAM_FRONT - 0.24, CORNICE - 0.012, CORNICE, trim_dark, beam)
FRIEZE = CELL_SIDE - 0.05
block('Frieze', FRIEZE, CELL_SIDE, FAR_WALL, CELL_FRONT, SIDE_DOOR_TOP, CORNICE, cornice_blue, beam)
block('Frieze shadow', FRIEZE + 0.005, CELL_SIDE, FAR_WALL, CELL_FRONT, SIDE_DOOR_TOP - 0.025, SIDE_DOOR_TOP, trim_dark, beam)
frieze_y = on_x(507, 90, FRIEZE).y
for n in range(6):
    y = frieze_y - n * 1.23
    block(f'Frieze joint {n}', FRIEZE - 0.02, CELL_SIDE, y - 0.03, y + 0.03, SIDE_DOOR_TOP, CORNICE, white, beam)

view_forward = Vector(((room.target - room.eye).x, (room.target - room.eye).y, 0)).normalized()
view_right = Vector((view_forward.y, -view_forward.x, 0))


def facing_plane(depth):
    return room.eye + view_forward * depth, -view_forward


def on_view(x, y, depth):
    point, normal = facing_plane(depth)
    return room.screen_on_plane(x, y, point, normal)


boards = room.group('Notice boards', root)
NOTE_UV = {'note_a': (0.0, 0.375, 0.09375, 1.0), 'note_b': (0.09375, 0.375, 0.1875, 1.0), 'note_c': (0.1875, 0.375, 0.28125, 1.0), 'note_d': (0.28125, 0.375, 0.375, 1.0), 'note_e': (0.375, 0.375, 0.46875, 1.0), 'note_f': (0.46875, 0.375, 0.5625, 1.0), 'note_g': (0.5625, 0.375, 0.65625, 1.0)}
NOTE_PIXELS = {'note_a': (91, 108, 116, 150), 'note_b': (134, 111, 156, 149), 'note_c': (69, 150, 95, 193), 'note_d': (135, 151, 156, 190), 'note_e': (281, 121, 305, 163), 'note_f': (232, 146, 254, 187), 'note_g': (261, 172, 284, 214)}


def notice_board(name, frame_pixels, plate_pixels, wall, columns, rows, notes):
    origin, normal = wall
    origin, normal = Vector(origin), Vector(normal)
    front = origin + normal * 0.07
    group = room.group(name, boards)
    corners = [room.screen_on_plane(x, y, front, normal) for x, y in frame_pixels]
    inner = [room.screen_on_plane(x, y, front, normal) for x, y in plate_pixels]
    along = (corners[1] - corners[0]).normalized()
    width = ((corners[1] - corners[0]).length + (corners[2] - corners[3]).length) / 2
    top = (corners[0].z + corners[1].z) / 2
    bottom = (corners[2].z + corners[3].z) / 2
    start = (corners[0] + corners[3]) / 2
    start.z = 0
    start = start - normal * normal.dot(start - origin)
    def slab(label, a, b, z0, z1, depth, surface):
        p0 = start + along * a
        p1 = start + along * b
        q0 = p0 + normal * depth
        q1 = p1 + normal * depth
        xs = [p0.x, p1.x, q0.x, q1.x]
        ys = [p0.y, p1.y, q0.y, q1.y]
        return block(f'{name} {label}', min(xs), max(xs), min(ys), max(ys), z0, z1, surface, group, bevel=0.01)
    left = (inner[0] - corners[0]).dot(along)
    right = (inner[1] - corners[0]).dot(along)
    plate_top = (inner[0].z + inner[1].z) / 2
    plate_bottom = (inner[2].z + inner[3].z) / 2
    slab('frame top', 0, width, plate_top, top, 0.07, frame_yellow)
    slab('frame bottom', 0, width, bottom, plate_bottom, 0.07, frame_yellow)
    slab('frame left', 0, left, plate_bottom, plate_top, 0.07, frame_yellow)
    slab('frame right', right, width, plate_bottom, plate_top, 0.07, frame_yellow)
    slab('plate', left, right, plate_bottom, plate_top, 0.04, board_grey)
    pitch_u = (right - left) / columns
    pitch_v = (plate_top - plate_bottom) / rows
    centers = [start + along * (left + pitch_u * (n + 0.5)) + normal * 0.04 + Vector((0, 0, plate_bottom + pitch_v * (m + 0.5))) for n in range(columns) for m in range(rows)]
    cylinders(f'{name} studs', centers, min(pitch_u, pitch_v) * 0.3, 0.035, board_grey, group, axis=normal)
    for note in notes:
        x0, y0, x1, y1 = NOTE_PIXELS[note]
        decal(f'{name} {note}', [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], (origin + normal * 0.085, normal), signs, group, NOTE_UV[note])
    return group


notice_board('Left notice board', [(45, 92), (166, 98), (166, 221), (47, 234)], [(55, 103), (158, 107), (158, 214), (55, 225)], ((LEFT_WALL, 0, 0), (-1, 0, 0)), 9, 8, ['note_a', 'note_b', 'note_c', 'note_d'])
notice_board('Right notice board', [(211, 112), (312, 111), (312, 226), (211, 220)], [(222, 121), (306, 120), (306, 214), (222, 212)], ((0, BACK_WALL, 0), (0, 1, 0)), 9, 7, ['note_e', 'note_f', 'note_g'])

TABLE_TOP = -0.52
TABLE_FRONT = 2.05
TABLE_SIDE = 1.345
donut_table = room.group('Donut table', root)
plate('Donut table plate', 1.3, LEFT_WALL, BACK_WALL, 2.17, red, donut_table)
block('Donut table body', TABLE_SIDE, LEFT_WALL, BACK_WALL, TABLE_FRONT, FLOOR + PLATE, TABLE_TOP, blue, donut_table, bevel=0.015)
block('Donut table stripe front', TABLE_SIDE - 0.01, LEFT_WALL, TABLE_FRONT - 0.02, TABLE_FRONT + 0.012, -0.79, -0.70, yellow, donut_table)
block('Donut table stripe side', TABLE_SIDE - 0.012, TABLE_SIDE + 0.02, BACK_WALL, TABLE_FRONT + 0.012, -0.79, -0.70, yellow, donut_table)
block('Donut table back block', 2.13, LEFT_WALL, BACK_WALL, TABLE_FRONT, TABLE_TOP, -0.28, light_grey, donut_table, bevel=0.012)

coffee = room.group('Coffee machine', root)
COFFEE = Vector((1.98, 0.42, TABLE_TOP))
block('Coffee machine base', COFFEE.x - 0.2, COFFEE.x + 0.2, COFFEE.y - 0.2, COFFEE.y + 0.2, TABLE_TOP, TABLE_TOP + 0.05, light_grey, coffee, bevel=0.01)
block('Coffee machine column', COFFEE.x + 0.1, COFFEE.x + 0.2, COFFEE.y - 0.2, COFFEE.y + 0.2, TABLE_TOP + 0.05, 0.12, light_grey, coffee, bevel=0.01)
block('Coffee machine head', COFFEE.x - 0.22, COFFEE.x + 0.2, COFFEE.y - 0.2, COFFEE.y + 0.2, 0.06, 0.3, light_grey, coffee, bevel=0.02)
room.lathe('Coffee machine knob', [(0.0, 0.0), (0.08, 0.0), (0.09, 0.03), (0.09, 0.09, 0.02), (0.05, 0.12), (0.0, 0.12)], (COFFEE.x - 0.02, COFFEE.y, 0.3), (0, 0, 1), siren_red, coffee, sides=24)
room.lathe('Coffee carafe', [(0.0, 0.0), (0.085, 0.0, 0.02), (0.09, 0.14, 0.05), (0.04, 0.26, 0.03), (0.03, 0.31), (0.0, 0.31)], (COFFEE.x - 0.04, COFFEE.y, -0.25), (0, 0, 1), carafe, coffee, sides=24)
room.lathe('Coffee pot', [(0.0, 0.0), (0.105, 0.0, 0.01), (0.105, 0.2, 0.01), (0.095, 0.2), (0.095, 0.02), (0.0, 0.02)], (COFFEE.x - 0.04, COFFEE.y, TABLE_TOP + 0.05), (0, 0, 1), mug_grey, coffee, sides=24)
room.sweep('Coffee pot handle', [Vector((COFFEE.x - 0.04, COFFEE.y - 0.1, -0.31)), Vector((COFFEE.x - 0.04, COFFEE.y - 0.16, -0.33)), Vector((COFFEE.x - 0.04, COFFEE.y - 0.16, -0.41)), Vector((COFFEE.x - 0.04, COFFEE.y - 0.1, -0.43))], 0.012, mug_grey, coffee, sides=8)

donut_control = control('Donut_Ctl')
BOX = (1.04, 1.53, 1.65, 2.05, TABLE_TOP, -0.42)


def flap(name, corners, surface, parent):
    corners = [Vector(corner) for corner in corners]
    normal = (corners[1] - corners[0]).cross(corners[3] - corners[0]).normalized() * 0.012
    return room.solid(name, [corners, [corner + normal for corner in corners]], surface, parent)


for label, box_surface, lid_surface, state_name in [('rest', box_brown, pink, 'up'), ('pressed', lit_green, lit_green, 'down')]:
    holder = state(f'Donut box {label}', donut_control, state_name)
    block(f'Donut box {label}', BOX[0], BOX[1], BOX[2], BOX[3], BOX[4], BOX[5], box_surface, holder, bevel=0.008)
    flap(f'Donut lid back flap {label}', [(BOX[1], BOX[2], BOX[5]), (BOX[1], BOX[3], BOX[5]), (1.75, 2.105, -0.095), (1.75, 1.69, -0.093)], lid_surface, holder)
    flap(f'Donut lid front flap {label}', [(BOX[0], BOX[2], BOX[5]), (BOX[0], BOX[3], BOX[5]), (0.98, 1.78, -0.81), (0.98, 1.38, -0.83)], lid_surface, holder)
donuts = room.group('Donuts', root)
for n, (x, y) in enumerate([(1.45, 1.98), (1.45, 1.8), (1.27, 1.78), (1.12, 1.9)]):
    room.lathe(f'Donut {n}', [(0.035, 0.0), (0.095, 0.0, 0.025), (0.095, 0.06, 0.025), (0.035, 0.06, 0.02)], (x, y, BOX[5] + 0.005), (0.25, 0.2, 1.0), dough, donuts, sides=20, closed=True)

trash = room.group('Trash bin', root)
block('Trash bin body', 0.86, 1.32, BACK_WALL, 0.34, FLOOR, -0.8, white, trash, bevel=0.012)
block('Trash bin band', 0.845, 1.335, BACK_WALL, 0.355, -0.8, -0.73, yellow, trash, bevel=0.006)
prism('Trash bin roof', [(0.83, -0.73), (1.35, -0.73), (1.35, -0.7), (1.09, -0.52), (0.83, -0.7)], BACK_WALL, 0.37, red, trash, bevel=0.008)
room.solid('Trash bin roof gable', [[(0.83, y, -0.73), (0.83, y, -0.7), (0.83, y, -0.73)] for y in (BACK_WALL, 0.37)], red, trash)

plates = room.group('Floor plates', root)
plate('Plate by the trash bin', 0.18, 0.8, BACK_WALL, 0.29, red, plates)
plate('Plate under the counter', -0.95, -2.05, -0.75, 0.23, red, plates)
plate('Plate by the side wall', -1.845, -2.15, -1.62, -3.3, red, plates)

counter = room.group('Counter', root)
COUNTER_TOP = -0.612
COUNTER_FRONT = 0.39
COUNTER_RIGHT = -2.1
block('Counter body', -1.0, -1.91, -0.75, -0.03, FLOOR + PLATE, -0.765, counter_blue, counter, bevel=0.012)
block('Counter yellow layer', -0.85, COUNTER_RIGHT, -0.75, COUNTER_FRONT, -0.765, -0.69, yellow, counter, bevel=0.008)
block('Counter top', -0.85, COUNTER_RIGHT, -0.75, COUNTER_FRONT, -0.69, COUNTER_TOP, black, counter, bevel=0.008)

radio_front = on_z(490, 280, COUNTER_TOP)
radio_center = radio_front + view_forward * 0.18
radio = room.group('Radio', root)


def radio_box(name, u0, u1, z0, z1, d0, d1, surface, parent, bevel=0.01):
    center = radio_center + view_right * ((u0 + u1) / 2) - view_forward * ((d0 + d1) / 2)
    center.z = COUNTER_TOP + (z0 + z1) / 2
    return oriented(name, center, view_right, (u1 - u0, d1 - d0, z1 - z0), surface, parent, bevel)


radio_box('Radio base', -0.44, 0.44, 0.0, 0.21, -0.18, 0.18, radio_orange, radio, 0.03)
radio_box('Radio cabinet', -0.39, 0.39, 0.2, 0.52, -0.16, 0.16, radio_black, radio, 0.02)
radio_box('Radio cabinet top', -0.33, 0.33, 0.5, 0.6, -0.16, 0.16, radio_black, radio, 0.04)
radio_box('Radio grille', -0.25, 0.25, 0.24, 0.52, 0.15, 0.17, radio_orange, radio, 0.004)
for n in range(7):
    radio_box(f'Radio grille slot {n}', -0.23, 0.23, 0.27 + n * 0.035, 0.278 + n * 0.035, 0.168, 0.172, radio_black, radio, 0.0)
for n, u in enumerate((-0.35, 0.35)):
    knob = radio_center + view_right * u - view_forward * 0.18
    knob.z = COUNTER_TOP + 0.115
    room.lathe(f'Radio knob {n}', [(0.0, 0.0), (0.055, 0.0), (0.055, 0.035, 0.01), (0.0, 0.04)], knob, -view_forward, radio_black, radio, sides=20)
radio_control = control('Radio_Ctl')
for label, surface, state_name in [('off', dial_off, 'up'), ('on', dial_on, 'down')]:
    holder = state(f'Radio dial {label}', radio_control, state_name)
    radio_box(f'Radio dial {label}', -0.2, 0.2, 0.07, 0.16, 0.175, 0.19, surface, holder, 0.0)

door = room.group('Cell door', root)
GLASS_Y = CELL_FRONT - 0.05
block('Door frame left', 0.06, DOOR_LEFT, GLASS_Y - 0.03, CELL_FRONT + 0.03, FLOOR, 1.07, black, door, bevel=0.01)
block('Door frame right', DOOR_RIGHT, -0.76, GLASS_Y - 0.03, CELL_FRONT + 0.03, FLOOR, 1.07, black, door, bevel=0.01)
block('Door frame top', DOOR_RIGHT, DOOR_LEFT, GLASS_Y - 0.03, CELL_FRONT + 0.03, 1.07, DOOR_TOP, black, door, bevel=0.01)
block('Door sill', -0.76, 0.06, GLASS_Y - 0.03, CELL_FRONT + 0.03, FLOOR, FLOOR + 0.08, black, door, bevel=0.01)
block('Door glass', -0.76, 0.06, GLASS_Y - 0.01, GLASS_Y + 0.01, FLOOR + 0.08, 1.07, glass, door)
decal('Door police plate', [(339, 229.5), (407.5, 234), (407.5, 256), (339, 250.5)], ((0, GLASS_Y + 0.02, 0), (0, 1, 0)), signs, door, (0.0, 0.0625, 0.2734375, 0.375))
block('Helicopter sign frame', -0.62, -0.05, CELL_FRONT, CELL_FRONT + 0.03, 1.13, 1.52, cornice_blue, door, bevel=0.01)
decal('Helicopter sign', [(350, 75), (390.5, 74.5), (390.5, 106), (350, 106)], ((0, CELL_FRONT + 0.035, 0), (0, 1, 0)), heli_sign, door, (0.28125, 0.0, 0.4375, 0.375))

cell = room.group('Cell interior', root)
plate('Cell floor', CELL_SIDE + 0.12, LEFT_WALL, CELL_BACK, CELL_INNER, cell_floor, cell)
prism('Cell bunk', [(0.7, -0.1), (1.7, -0.1), (1.8, 0.28), (0.6, 0.28)], CELL_BACK, CELL_BACK + 0.5, red, cell, bevel=0.01)
oriented('Cell bunk blanket', (1.2, CELL_BACK + 0.3, 0.4), (1, 0.25), (0.7, 0.3, 0.22), light_grey, cell, 0.03)

side_door = room.group('Side door', root)
SIDE_GLASS = CELL_SIDE + 0.05
block('Side door frame near', SIDE_GLASS - 0.03, CELL_SIDE - 0.02, SIDE_DOOR[0], -0.48, FLOOR, SIDE_DOOR_TOP, black, side_door, bevel=0.01)
block('Side door frame far', SIDE_GLASS - 0.03, CELL_SIDE - 0.02, -1.36, SIDE_DOOR[1], FLOOR, SIDE_DOOR_TOP, black, side_door, bevel=0.01)
block('Side door frame top', SIDE_GLASS - 0.03, CELL_SIDE - 0.02, SIDE_DOOR[1], SIDE_DOOR[0], SIDE_DOOR_TOP - 0.06, SIDE_DOOR_TOP, black, side_door, bevel=0.01)
block('Side door glass', SIDE_GLASS - 0.01, SIDE_GLASS + 0.01, -1.36, -0.48, FLOOR, SIDE_DOOR_TOP - 0.06, glass, side_door)
decal('Side door shield', [(508, 147), (526, 147), (526, 199), (508, 199)], ((CELL_SIDE - 0.025, 0, 0), (-1, 0, 0)), door_shield, side_door)

info = room.group('Information sign', root)
INFO_PLANE = CELL_FRONT + 0.03
info_center = on_y(446.5, 184, INFO_PLANE)
info_radius = on_y(446.5, 159, INFO_PLANE).z - info_center.z
room.lathe('Information disc', [(0.0, -0.03), (info_radius, -0.03), (info_radius, 0.0, 0.01), (0.0, 0.0)], info_center, (0, 1, 0), white, info, sides=48)
room.lathe('Information ring', [(info_radius * 0.86, -0.0), (info_radius, -0.0), (info_radius, 0.008), (info_radius * 0.86, 0.008)], info_center, (0, 1, 0), black, info, sides=48, closed=True)
info_control = control('Info_Ctl')
letter = [(-0.56, 0.12), (0.11, 0.12), (0.11, -0.58), (0.33, -0.58), (0.33, -0.84), (-0.56, -0.84), (-0.56, -0.58), (-0.42, -0.58), (-0.42, -0.09), (-0.56, -0.09)]
for label, surface, state_name in [('red', arrow_red, 'up'), ('green', lit_green, 'down')]:
    holder = state(f'Information letter {label}', info_control, state_name)
    room.extrude(f'Information stem {label}', [(x * info_radius * 0.95, y * info_radius * 0.95) for x, y in letter], 0.03, info_center + Vector((0, 0.005, 0)), (-1, 0, 0), (0, 0, 1), surface, holder, bevel=0.004)
    room.lathe(f'Information dot {label}', [(0.0, 0.0), (info_radius * 0.33, 0.0), (info_radius * 0.33, 0.03, 0.01), (0.0, 0.035)], info_center + Vector((-0.16 * info_radius, 0.0, 0.48 * info_radius)), (0, 1, 0), surface, holder, sides=24)

siren = room.group('Siren', root)
siren_axis_y = CELL_FRONT + 0.14
siren_z = 0.93
room.lathe('Siren body', [(0.0, 0.0), (0.085, 0.0), (0.09, 0.03), (0.09, 0.32), (0.0, 0.32)], (-1.0, siren_axis_y, siren_z), (-1, 0, 0), black, siren, sides=28)
room.lathe('Siren dome', [(0.0, 0.1), (0.04, 0.095), (0.07, 0.07), (0.085, 0.03), (0.088, 0.0), (0.0, 0.0)], (-1.0, siren_axis_y, siren_z), (1, 0, 0), siren_red, siren, sides=28)
room.lathe('Siren horn', [(0.0, 0.0), (0.08, 0.0), (0.09, 0.05), (0.13, 0.44), (0.12, 0.47), (0.08, 0.46), (0.0, 0.42)], (-1.31, siren_axis_y, siren_z), (-1, 0, 0), chrome, siren, sides=28)
block('Siren bracket', -1.2, -1.1, CELL_FRONT, siren_axis_y, siren_z - 0.04, siren_z + 0.04, dark_grey, siren)

signs_group = room.group('Arrow signs', root)
FENCE_DEPTH = 5.0
STUD = (0.062, 0.045)


def fence(name, end, direction):
    group = room.group(name, signs_group)
    direction = view_right * direction
    end = Vector((end.x, end.y, 0))
    length = 1.04
    middle = end + direction * (length / 2)
    rail_top = -0.62
    oriented(f'{name} rail', (middle.x, middle.y, rail_top - 0.06), direction, (length, 0.1, 0.12), red, group, 0.012)
    oriented(f'{name} base', (middle.x, middle.y, (FLOOR + -1.1) / 2), direction, (length + 0.04, 0.3, -1.1 - FLOOR), red, group, 0.012)
    posts = [end + direction * (0.13 + 0.26 * n) for n in range(4)]
    for n, post in enumerate(posts):
        oriented(f'{name} post {n}', (post.x, post.y, (-1.1 + rail_top - 0.12) / 2), direction, (0.1, 0.07, rail_top - 0.12 + 1.1), red, group, 0.01)
    cylinders(f'{name} rail studs', [Vector((post.x, post.y, rail_top)) for post in posts], STUD[0], STUD[1], red, group, sides=18)
    cylinders(f'{name} base studs', [Vector((post.x, post.y, -1.1)) + view_forward * offset for post in posts for offset in (-0.1, 0.1)], STUD[0], STUD[1], red, group, sides=18)
    return posts


def arrow_sign(name, disc_pixel, post, direction, control_name):
    group = room.group(name, signs_group)
    center = on_view(disc_pixel[0], disc_pixel[1], FENCE_DEPTH)
    base = Vector((post.x, post.y, -0.62))
    room.lathe(f'{name} base', [(0.0, 0.0), (0.135, 0.0), (0.135, 0.07, 0.01), (0.09, 0.075), (0.09, 0.165, 0.01), (0.0, 0.165)], base, (0, 0, 1), post_blue, group, sides=28)
    radius = 0.13
    pole_base = base + Vector((0, 0, 0.165))
    height = center.z - radius - pole_base.z + 0.03
    room.lathe(f'{name} pole', [(0.0, 0.0), (0.052, 0.0), (0.046, height * 0.55), (0.06, height * 0.85, 0.04), (0.075, height), (0.0, height)], pole_base, (0, 0, 1), post_white, group, sides=24)
    disc_center = Vector((base.x, base.y, center.z))
    room.lathe(f'{name} disc', [(0.0, -0.018), (radius, -0.018, 0.01), (radius, 0.018, 0.01), (0.0, 0.018)], disc_center, -view_forward, sign_white, group, sides=40)
    outline = [(-0.85, 0.0), (-0.2, 0.6), (-0.2, 0.25), (0.66, 0.25), (0.66, -0.25), (-0.2, -0.25), (-0.2, -0.6)]
    holder = control(control_name)
    for label, surface, state_name in [('red', arrow_red, 'up'), ('green', lit_green, 'down')]:
        arrow_state = state(f'{name} arrow {label}', holder, state_name)
        room.extrude(f'{name} arrow {label}', [(-x * direction * radius, y * radius) for x, y in outline], 0.012, disc_center - view_forward * 0.016, view_right, (0, 0, 1), surface, arrow_state, bevel=0.002)
    return group


left_posts = fence('Left fence', on_view(122, 372, FENCE_DEPTH), -1)
right_posts = fence('Right fence', on_view(523, 368, FENCE_DEPTH), 1)
arrow_sign('Left arrow sign', (55, 281), left_posts[1], -1, 'LeftArrow_Ctl')
arrow_sign('Right arrow sign', (595.5, 279), right_posts[1], 1, 'RightArrow_Ctl')

badge_center = Vector((-1.287, 2.29, FLOOR + 0.004))
badge_u = view_right * 0.95
badge_v = -view_forward * 1.15
quad('Floor badge', [badge_center - badge_u - badge_v, badge_center + badge_u - badge_v, badge_center + badge_u + badge_v, badge_center - badge_u + badge_v], floor_badge, root, facing=(0, 0, 1))

lights = room.group('Lights', root)
room.light('Hemisphere fill', (0, 2, 1.9), {'type': 'hemisphere', 'color': '#e4ecff', 'groundColor': '#7a7a80', 'intensity': 0.9})
room.light('Badge spot', (-1.3, 3.4, 1.95), {'type': 'spot', 'color': '#fffaf0', 'intensity': 30, 'angle': 42, 'penumbra': 0.85, 'decay': 2, 'distance': 0, 'castShadow': True}, target=(-1.3, 2.3, FLOOR))
room.light('Left wall wash', (0.3, 3.6, 1.95), {'type': 'spot', 'color': '#ffffff', 'intensity': 22, 'angle': 34, 'penumbra': 0.8, 'decay': 2}, target=(2.43, 2.0, -0.4))
room.light('Back wall wash', (-0.4, 2.4, 1.95), {'type': 'spot', 'color': '#ffffff', 'intensity': 16, 'angle': 30, 'penumbra': 0.85, 'decay': 2}, target=(0.6, 0.0, -0.1))
room.light('Counter wash', (-1.7, 2.2, 1.95), {'type': 'spot', 'color': '#ffffff', 'intensity': 18, 'angle': 28, 'penumbra': 0.8, 'decay': 2}, target=(-1.4, -0.18, 0.2))
sun_direction = Vector((0.245, -0.929, -0.276)).normalized()
sun_target = Vector((-3.5, 3.0, FLOOR))
room.light('Window sun', sun_target - sun_direction * 15, {'type': 'directional', 'color': '#fff2dc', 'intensity': 2.2, 'castShadow': True}, target=sun_target)

room.finish()
