import json
import math
import sys
from pathlib import Path
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from interior_kit import Interior, ball, bend, fillet, material, pixels, plastic, screen

interior = Interior('Helicopter interior', 'helicopter')
root = interior.root
console = plastic('Console white', '#f4f4f4', roughness=0.3)
arrow_red = plastic('Arrow red', '#c60000', roughness=0.28)
arrow_grey = plastic('Arrow grey', '#c4c4c4', roughness=0.32)
knob_black = material('Joystick black knob', '#040404', roughness=0.1, coat=1.0, coat_roughness=0.03)
shaft_black = material('Joystick black shaft', '#080808', roughness=0.3)
boot_white = plastic('Joystick boot white', '#e8e8e8', roughness=0.3)
yellow = plastic('Pilot yellow hands', '#f2c800', roughness=0.34)
sleeve = plastic('Pilot light blue arms', '#a8c4d8', roughness=0.38)
floor_blue = plastic('Floor blue', '#002990', roughness=0.35)
white = plastic('Information white face', '#f6f6f6', roughness=0.18)
letter = plastic('Information red letter', '#e00010', roughness=0.22)
outline = material('Information outline', '#303030', roughness=0.5)
button_red = plastic('Button red base', '#c80000', roughness=0.3)
button_grey = plastic('Button grey base', '#9a9a9a', roughness=0.35)
crust = plastic('Pizza crust orange', '#f09000', roughness=0.45)
sauce = plastic('Pizza sauce red', '#d00800', roughness=0.4)
olive = plastic('Pizza olive green', '#1c7a10', roughness=0.3)
dough = plastic('Donut brown', '#8a5a14', roughness=0.4)
sprinkle = plastic('Donut sprinkles pink', '#d04848', roughness=0.4)
lamp_off = material('Indicator unlit red', '#4a0408', roughness=0.15, coat=0.6)
lamp_on = material('Indicator lit red', '#ff2010', roughness=0.2, emission=0.8)
glass = material('Floor window blue glass', '#00426e', roughness=0.08)
glass.node_tree.nodes.get('Principled BSDF').inputs['Alpha'].default_value = 0.5
glass.surface_render_method = 'BLENDED'
glass.diffuse_color = (*glass.diffuse_color[:3], 0.5)

forward = Vector((0, 1, 0))
side_axis = Vector((1, 0, 0))


def hit(x, y, origin, normal):
    direction = screen(x, y, 1.0)
    return direction * (normal.dot(origin) / normal.dot(direction))


def tilted(angle):
    radians = math.radians(angle)
    return Vector((0, -math.sin(radians), math.cos(radians))), Vector((0, math.cos(radians), math.sin(radians)))


def local(point, origin, v):
    offset = point - origin
    return offset.dot(side_axis), offset.dot(v)


def slab(name, pixel_outline, origin, normal, v, thickness, surface, parent=None, bevel=0.004, lift=0.0, extra=()):
    points = [(*local(hit(x, y, origin, normal), origin, v), *rest) for x, y, *rest in pixel_outline]
    points += list(extra)
    return interior.extrude(name, points, thickness, origin + normal * (lift - thickness), side_axis, v, surface, parent, bevel=bevel)


def extend(a, b, factor, radius=0.0):
    return (a[0] + (b[0] - a[0]) * factor, a[1] + (b[1] - a[1]) * factor, radius)


deck_normal, deck_v = tilted(24)
deck_origin = screen(519, 376, 1.25)
glass_normal, glass_v = tilted(70)
glass_origin = screen(320, 379, 1.272)


def deck(x, y):
    return local(hit(x, y, deck_origin, deck_normal), deck_origin, deck_v)


def console_slab(name, far_inner, far_outer, near_outer, near_inner, corner):
    a, b, c, d = deck(*far_inner), deck(*far_outer), deck(*near_outer), deck(*near_inner)
    shape = [(*a, 0.004), (*b, corner), extend(b, c, 2.2), extend(a, d, 2.2)]
    if far_inner[0] > 320:
        shape.reverse()
    return interior.extrude(name, shape, 0.5, deck_origin - deck_normal * 0.5, side_axis, deck_v, console, bevel=0.006)


console_slab('Right console', (419, 376), (519, 376.5), (551, 478), (432, 440), 0.012)
console_slab('Left console', (221, 376), (121, 376.5), (89, 478), (206, 480), 0.012)

panel_bottom = hit(110, 411, deck_origin, deck_normal)
panel_depth = panel_bottom.y
panel_tilt = math.radians(3)
panel_normal = Vector((0, -math.cos(panel_tilt), -math.sin(panel_tilt)))
panel_v = Vector((0, -math.sin(panel_tilt), math.cos(panel_tilt)))
curl = 0.03
panel_left = screen(108.5, 366, panel_depth - curl).x
panel_right = screen(218.5, 366, panel_depth).x
panel_top = screen(320, 321, panel_depth).z
panel_thickness = 0.03
panel_low = panel_bottom.z - 0.12
panel_middle = (panel_top + panel_low) / 2


def panel_ring(height, inset_left, inset_right):
    front_depth = panel_depth - (height - panel_middle) * math.tan(panel_tilt)
    left, right = panel_left + inset_left, panel_right - inset_right
    xs = [left + (right - left) * n / 16 for n in range(17)]
    front = [Vector((x, front_depth - curl * max(0.0, 1 - (x - panel_left) / (0.35 * (panel_right - panel_left))) ** 2, height)) for x in xs]
    return front + [point + Vector((0, panel_thickness, 0)) for point in reversed(front)]


corner_left = 0.022
corner_right = 0.008
panel_rings = [panel_ring(panel_low, 0, 0)]
for n in range(9):
    angle = math.pi / 2 * n / 8
    height = panel_top - corner_left * (1 - math.sin(angle))
    rise = height - (panel_top - corner_right)
    inset_right = corner_right - math.sqrt(max(0.0, corner_right ** 2 - rise ** 2)) if rise > 0 else 0.0
    panel_rings.append(panel_ring(height, corner_left * (1 - math.cos(angle)), inset_right))
interior.solid('Left console back panel', panel_rings, console, bevel=0.005)
panel_origin = Vector((0, panel_depth, panel_middle))


def arrow(name, offset, points, surface, parent):
    pixel_outline = [(offset[0] + x, offset[1] + y) for x, y in points]
    return slab(name, pixel_outline, panel_origin, panel_normal, panel_v, 0.012, surface, parent, bevel=0.0045, lift=0.008)


up_arrow = [(0.5, 20.5), (32, 1), (63.5, 20.5), (42, 20.5), (42, 28.5), (21, 28.5), (21, 20.5)]
down_arrow = [(22, 1), (43, 1), (43, 8), (63.5, 8), (32.5, 28), (1, 8), (22, 8)]

act1 = interior.group('Act1', root)
act1['interiorVariant'] = 'act1'
act3 = interior.group('Act3', root)
act3['interiorVariant'] = 'act3'
arrow(('TakeOff arrow'), (129, 342), up_arrow, arrow_red, interior.group('TakeOff', act1, 'takeoff'))
arrow(('Land arrow'), (129, 378), down_arrow, arrow_red, interior.group('Land', act1, 'land'))
arrow('Disabled up arrow', (129, 342), up_arrow, arrow_grey, act3)
arrow('Disabled down arrow', (129, 378), down_arrow, arrow_grey, act3)

slab('Floor window', [(228, 379, 0.01), (414, 379, 0.01)], glass_origin, glass_normal, glass_v, 0.004, glass, bevel=0, extra=[(0.3, -0.6), (-0.3, -0.6)])


def disc_button(name, center_pixel, radius_pixels, height_pixels, base, parent):
    center = hit(*center_pixel, deck_origin, deck_normal)
    radius = pixels(radius_pixels, center.y)
    height = pixels(height_pixels, center.y)
    interior.lathe(f'{name} base', [(0.0, -0.01), (radius, -0.01), (radius, height, radius * 0.08), (0.0, height)], center, deck_normal, base, parent, sides=72)
    return center + deck_normal * height, radius


info = interior.group('Information', root, 'info')
info_top, info_radius = disc_button('Information', (475, 404), 27.5, 6, button_red, info)
interior.lathe('Information white face', [(0.0, 0.0), (info_radius * 0.96, 0.0), (info_radius * 0.96, info_radius * 0.05, info_radius * 0.05), (0.0, info_radius * 0.16)], info_top, deck_normal, white, info, sides=72)
interior.lathe('Information outline ring', [(info_radius * 0.94, -0.002), (info_radius * 1.0, -0.002, 0.001), (info_radius * 1.0, info_radius * 0.06, 0.001), (info_radius * 0.94, info_radius * 0.06)], info_top, deck_normal, outline, info, closed=True)
letter_shape = [(-0.36, -0.78), (0.36, -0.78), (0.36, -0.58), (0.2, -0.58), (0.2, 0.22), (-0.34, 0.22), (-0.34, 0.04), (-0.16, 0.04), (-0.16, -0.58), (-0.36, -0.58)]
letter_lift = info_radius * 0.12
interior.extrude('Information letter i', [(x * info_radius * 0.95, y * info_radius * 0.9) for x, y in letter_shape], info_radius * 0.22, info_top + deck_normal * letter_lift, side_axis, deck_v, letter, info, bevel=0.0008)
interior.lathe('Information letter dot', [(0.0, 0.0), (info_radius * 0.23, 0.0), (info_radius * 0.23, info_radius * 0.24, info_radius * 0.1), (0.0, info_radius * 0.24)], info_top + deck_normal * letter_lift + deck_v * info_radius * 0.5 + side_axis * info_radius * 0.02, deck_normal, letter, info, sides=32)

pizza = interior.group('Pizza', act3, 'pizza')
pizza_top, pizza_radius = disc_button('Pizza', (148, 446), 32, 8, button_grey, pizza)
interior.lathe('Pizza crust', [(0.0, 0.0), (pizza_radius * 0.98, 0.0), (pizza_radius * 0.98, pizza_radius * 0.06, pizza_radius * 0.04), (0.0, pizza_radius * 0.06)], pizza_top, deck_normal, crust, pizza, sides=72)
interior.lathe('Pizza sauce', [(0.0, 0.0), (pizza_radius * 0.9, 0.0), (pizza_radius * 0.9, pizza_radius * 0.08, pizza_radius * 0.02), (0.0, pizza_radius * 0.08)], pizza_top, deck_normal, sauce, pizza, sides=72)
slice_count = 10
for n in range(slice_count):
    angle = 2 * math.pi * (n + 0.25) / slice_count
    direction = side_axis * math.cos(angle) + deck_v * math.sin(angle)
    across = deck_normal.cross(direction)
    start = pizza_top + deck_normal * pizza_radius * 0.07
    interior.extrude(f'Pizza slice line {n}', [(0, -pizza_radius * 0.035), (pizza_radius * 0.9, -pizza_radius * 0.035), (pizza_radius * 0.9, pizza_radius * 0.035), (0, pizza_radius * 0.035)], pizza_radius * 0.025, start, direction, across, crust, pizza, bevel=0)
    for m, distance in enumerate([0.38, 0.68]):
        middle = 2 * math.pi * (n + 0.75 + 0.12 * (m * 2 - 1)) / slice_count
        spot = pizza_top + deck_normal * pizza_radius * 0.08 + (side_axis * math.cos(middle) + deck_v * math.sin(middle)) * pizza_radius * distance
        interior.lathe(f'Pizza olive {n} {m}', [(0.0, 0.0), (pizza_radius * 0.06, 0.0, pizza_radius * 0.02), (pizza_radius * 0.05, pizza_radius * 0.03, pizza_radius * 0.02), (0.0, pizza_radius * 0.035)], spot, deck_normal, olive, pizza, sides=12)

donut = interior.group('Donut', act3, 'donut')
donut_top, donut_radius = disc_button('Donut', (486, 446), 27.5, 5, button_red, donut)
interior.lathe('Donut hole red', [(0.0, 0.0), (donut_radius * 0.32, 0.0), (donut_radius * 0.32, donut_radius * 0.05), (0.0, donut_radius * 0.05)], donut_top, deck_normal, button_red, donut, sides=48)
tube = donut_radius * 0.33
ring_radius = donut_radius * 0.62
interior.lathe('Donut ring', [(ring_radius + tube * math.cos(2 * math.pi * n / 24), tube * 0.5 * math.sin(2 * math.pi * n / 24) + tube * 0.4) for n in range(24)], donut_top, deck_normal, dough, donut, sides=72, closed=True, sharp=80)
sprinkle_vertices = []
sprinkle_faces = []
for n in range(36):
    angle = 2 * math.pi * n / 36 + 0.3 * math.sin(n * 2.3)
    rise = 0.7 + 0.5 * math.sin(n * 1.7)
    radial = side_axis * math.cos(angle) + deck_v * math.sin(angle)
    center = donut_top + radial * (ring_radius + tube * math.cos(rise)) + deck_normal * (tube * 0.4 + tube * 0.5 * math.sin(rise))
    size = donut_radius * 0.035
    base = len(sprinkle_vertices)
    sprinkle_vertices += [center + axis * size * sign for axis in (side_axis, deck_v, deck_normal) for sign in (1, -1)]
    sprinkle_faces += [tuple(base + index for index in face) for face in [(0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)]]
interior.mesh('Donut sprinkles', sprinkle_vertices, sprinkle_faces, sprinkle, donut)

strip_depth = 1.245
strip_left = screen(419, 366, strip_depth).x
strip_right = screen(516.5, 366, strip_depth).x
strip_top = screen(320, 358.5, strip_depth).z
strip_low = screen(320, 376, strip_depth).z - 0.04
interior.box('Indicator strip', ((strip_left + strip_right) / 2, strip_depth + 0.006, (strip_top + strip_low) / 2), (strip_right - strip_left, 0.012, strip_top - strip_low), 0.004, console, act3)
dot_positions = [(431, 358), (442, 358), (453, 358), (464, 358), (475, 358), (487, 358), (498, 358), (425, 366), (436, 366), (447, 366), (458, 366), (469, 366), (481, 366), (492, 366), (503, 366)]
for n, (x, y) in enumerate(dot_positions, start=1):
    center = screen(x + 4, y + 4, strip_depth)
    radius = pixels(4, strip_depth)
    interior.lathe(f'Indicator {n} unlit', ball(radius * 0.95, 8), center, -forward, lamp_off, act3, sides=20)
    lit = interior.lathe(f'Indicator {n} lit', ball(radius, 8), center - forward * 0.0008, -forward, lamp_on, act3, sides=20)
    lit['interiorIndicator'] = n

interior.box('Floor centre beam', (0, 1.13, -0.568), (pixels(14.5, 1.13), 0.08, 0.08), 0.004, floor_blue)

for side in (-1, 1):
    interior.box(f'{"Left" if side < 0 else "Right"} cabin side sill', (side * 0.8, 0.66, -0.58), (0.12, 0.98, 0.32), 0.03, console)

knob_depth = 1.0
for side, name, knob_x, base_x in [(-1, 'Left', 256.5, 272), (1, 'Right', 383.5, 368)]:
    knob = screen(knob_x, 375, knob_depth)
    base = screen(base_x, 467, 1.1)
    axis = (knob - base).normalized()
    steer = interior.group(f'{name}Joystick', root)
    steer.location = base
    steer.rotation_euler = (-math.pi / 2, 0, 0)
    steer['interiorSteer'] = -10.0
    inverse = steer.matrix_basis.inverted()
    boot_center = base + Vector((-side * pixels(8, base.y), 0.035, -0.04))
    boot_radius = pixels(30, base.y)
    interior.lathe(f'{name} joystick boot', [(0.0, -0.04), (boot_radius, -0.04), (boot_radius, 0.0, 0.0), *[(boot_radius * math.cos(math.pi / 2 * n / 8), boot_radius * 1.6 * math.sin(math.pi / 2 * n / 8)) for n in range(1, 9)]], boot_center, (0, 0, 1), boot_white, sides=64)
    shaft = interior.sweep(f'{name} joystick shaft', [base - axis * 0.04, knob], pixels(7.5, 1.05), shaft_black, steer, sides=24)
    knob_mesh = interior.lathe(f'{name} joystick knob', ball(pixels(27, knob_depth), 28), knob, axis, knob_black, steer, sides=56)
    for value in (shaft, knob_mesh):
        value.matrix_parent_inverse = inverse
    hand = interior.group(f'{name}Hand', steer, 'exit')
    hand.matrix_parent_inverse = inverse
    toward = (Vector((0, -1, 0)) + axis * axis.y).normalized()
    across = axis.cross(toward).normalized()
    grip_center = knob - axis * pixels(30, knob_depth)
    outer = pixels(33, knob_depth)
    inner = pixels(9, knob_depth)
    length = pixels(40, knob_depth)
    edge = 0.008
    profile = fillet([(inner, -length / 2, edge * 0.6), (outer, -length / 2, edge), (outer, length / 2, edge), (inner, length / 2, edge * 0.6)], True, 5)
    steps = 72
    opening = 70
    vertices = []
    faces = []
    for n in range(steps + 1):
        angle = math.radians(opening / 2 + (360 - opening) * n / steps)
        radial = -toward * math.cos(angle) + across * math.sin(angle)
        for radius, offset in profile:
            vertices.append(grip_center + axis * offset + radial * radius)
    ring = len(profile)
    for n in range(steps):
        for m in range(ring):
            a = n * ring + m
            b = n * ring + (m + 1) % ring
            faces.append((a, b, b + ring, a + ring))
    faces.append(tuple(range(ring)))
    faces.append(tuple(reversed(range(steps * ring, (steps + 1) * ring))))
    curl = interior.mesh(f'{name} curved hand', vertices, faces, yellow, hand, sharp=50)
    rounding = curl.modifiers.new('Rounded slot edges', 'BEVEL')
    rounding.width = edge * 0.5
    rounding.segments = 4
    rounding.limit_method = 'ANGLE'
    rounding.harden_normals = True
    cuff = screen(320 + side * 75, 434, 0.95)
    wrist_start = grip_center + toward * outer * 0.75 - axis * length * 0.35
    wrist_direction = (cuff - wrist_start).normalized()
    wrist_length = (cuff - wrist_start).length + 0.03
    wrist_radius = outer * 0.3
    interior.lathe(f'{name} wrist', [(0.0, 0.0), (wrist_radius * 1.1, 0.0), (wrist_radius, wrist_length * 0.35, wrist_radius * 0.3), (wrist_radius, wrist_length), (0.0, wrist_length)], wrist_start, wrist_direction, yellow, hand, sides=40)
    arm_radius = pixels(29, 0.95)
    arm = [cuff, screen(320 + side * 108, 520, 0.92), Vector((side * 0.3, 0.5, -0.75)), Vector((side * 0.42, 0.1, -0.85))]
    arm_group = interior.group(f'{name}Arm', root, 'exit')
    arm_group['interiorBend'] = json.dumps({'steer': steer.name, 'from': [round(value, 4) for value in arm[-1]], 'to': [round(value, 4) for value in cuff]})
    interior.sweep(f'{name} sleeve', bend(arm, 0.08, spacing=0.015), lambda t: arm_radius * (1 + 0.25 * t), sleeve, arm_group, start_cap=arm_radius * 0.12, sides=48)

interior.finish()
