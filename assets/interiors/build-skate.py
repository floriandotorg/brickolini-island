import math
import sys
from pathlib import Path
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from interior_kit import Interior, basis, bend, fillet, pixels, plastic, screen

interior = Interior('Skateboard interior', 'skate')
root = interior.root
yellow = plastic('Rider yellow hands', '#f5c800', roughness=0.34)
sleeve = plastic('Rider white arms', '#ececec', roughness=0.38)
crust = plastic('Pizza crust yellow', '#ffce00', roughness=0.45)
rim = plastic('Pizza crust rim', '#f8b004', roughness=0.45)
sauce = plastic('Pizza tomato sauce', '#e6080e', roughness=0.4)
cheese = plastic('Pizza orange cheese', '#f39a06', roughness=0.42)
olive = plastic('Pizza green topping', '#0a6a28', roughness=0.35)

hand_depth = 1.0
hand_end = screen(62.5, 410.5, hand_depth)
hand_radius = pixels(36, hand_depth)
hand_tilt = math.radians(16)
hand_length = hand_radius * 2.1
end_ray = hand_end.normalized()
across = screen(63.35, 409.95, hand_depth) - hand_end
across = (across - end_ray * across.dot(end_ray)).normalized()
hand_axis = across * math.cos(hand_tilt) + end_ray * math.sin(hand_tilt)
hand_center = hand_end - hand_axis * (hand_length / 2)
hand_down = Vector((0, 0, -1)) + hand_axis * hand_axis.z
hand_shear = (hand_down - end_ray * hand_down.dot(end_ray)).normalized() * 0.28

cuff_center = screen(-41, 470, 0.82)
arm_radius = pixels(52, 0.82)


def c_hand(name, center, axis, radius, length, shear, parent, bore=0.62, opening=70, steps=72):
    gap = center.normalized()
    gap = (gap - axis * gap.dot(axis)).normalized()
    side = axis.cross(gap)
    inner = radius * bore
    edge = (radius - inner) * 0.35
    profile = fillet([(inner, -length / 2, edge * 0.6), (radius, -length / 2, edge), (radius, length / 2, edge * 1.4), (inner, length / 2, edge * 0.6)], True, 6)
    vertices = []
    faces = []
    for n in range(steps + 1):
        angle = math.radians(opening / 2 + (360 - opening) * n / steps)
        radial = gap * math.cos(angle) + side * math.sin(angle)
        for r, z in profile:
            slant = shear.dot(radial) * r * max(0.0, z) / (length / 2)
            vertices.append(center + axis * (z + slant) + radial * r)
    ring = len(profile)
    for n in range(steps):
        for m in range(ring):
            a = n * ring + m
            b = n * ring + (m + 1) % ring
            faces.append((a, b, b + ring, a + ring))
    faces.append(tuple(range(ring)))
    faces.append(tuple(reversed(range(steps * ring, (steps + 1) * ring))))
    hand = interior.mesh(f'{name} curved hand', vertices, faces, yellow, parent, sharp=50)
    bevel = hand.modifiers.new('Rounded slot edges', 'BEVEL')
    bevel.width = edge * 0.4
    bevel.segments = 3
    bevel.limit_method = 'ANGLE'
    bevel.harden_normals = True
    return hand


def arm(name, parent):
    group = interior.group(name, parent, 'exit')
    c_hand(name, hand_center, hand_axis, hand_radius, hand_length, hand_shear, group)
    wrist_start = hand_center
    wrist_direction = (cuff_center - wrist_start).normalized()
    wrist_length = (cuff_center - wrist_start).length + arm_radius * 0.3
    wrist_radius = hand_radius * 0.3
    interior.lathe(f'{name} wrist', [(0.0, 0.0), (wrist_radius, 0.0), (wrist_radius, wrist_length), (0.0, wrist_length)], wrist_start, wrist_direction, yellow, group, sides=40)
    path = [cuff_center, cuff_center - cuff_center.normalized() * 0.12 + Vector((-0.03, 0, -0.04)), Vector((-0.6, 0.3, -0.6)), Vector((-0.7, 0.0, -0.9))]
    interior.sweep(f'{name} sleeve', bend(path, 0.1, spacing=0.02), lambda t: arm_radius * (1 + 0.2 * t), sleeve, group, start_cap=arm_radius * 0.35, sides=48)
    return group


empty_variant = interior.group('EmptyHandVariant', root)
empty_variant['interiorVariant'] = 'empty'
arm('EmptyHand', empty_variant)

pizza_variant = interior.group('PizzaHandVariant', root)
pizza_variant['interiorVariant'] = 'pizza'
pizza_group = arm('PizzaHand', pizza_variant)

pizza_center = screen(98.6, 380.36, 1.15)
pizza_radius = pixels(80.57, 1.15)
pizza_thickness = 0.042
pizza_normal = (Matrix.Rotation(math.radians(56.1), 3, 'Z') @ Matrix.Rotation(math.radians(4.13), 3, Vector((1, 0, 0))) @ -pizza_center.normalized()).normalized()
_, pizza_u, pizza_v = basis(pizza_normal, (0, 0, 1))
sauce_edge = 0.92
hub = (0.118, 0.049)
slice_angles = [27, 82, 125, 166, 214, 261, 298, 336]
olives = [(0.026, 0.756, 0.032), (-0.164, 0.672, 0.033), (0.428, 0.561, 0.03), (-0.4, 0.501, 0.043), (0.016, 0.41, 0.023), (-0.618, 0.455, 0.047), (0.331, 0.271, 0.035), (-0.295, 0.276, 0.019), (0.606, -0.001, 0.023), (0.798, -0.157, 0.04), (0.496, -0.269, 0.051), (-0.393, -0.055, 0.032), (0.621, -0.612, 0.036), (-0.088, -0.406, 0.044), (0.186, -0.507, 0.035), (0.328, -0.753, 0.051), (-0.289, -0.529, 0.032)]
cheese_bits = [(0.311, 0.708, 78, 0.141, 0.064), (-0.27, 0.813, -21, 0.089, 0.037), (-0.236, 0.733, -65, 0.052, 0.032), (0.06, 0.673, -16, 0.104, 0.039), (-0.067, 0.651, -68, 0.098, 0.042), (0.112, 0.595, -58, 0.066, 0.035), (0.37, 0.497, 69, 0.084, 0.033), (-0.111, 0.584, 88, 0.049, 0.038), (0.064, 0.512, -68, 0.1, 0.039), (0.3, 0.49, 0, 0.051, 0.033), (0.483, 0.386, -87, 0.16, 0.062), (-0.369, 0.574, -9, 0.045, 0.028), (-0.302, 0.524, -30, 0.062, 0.034), (0.392, 0.331, -90, 0.076, 0.05), (0.718, 0.246, 44, 0.105, 0.064), (-0.262, 0.409, -36, 0.099, 0.04), (0.063, 0.31, 70, 0.127, 0.068), (-0.444, 0.426, -38, 0.116, 0.044), (0.282, 0.224, -80, 0.064, 0.023), (-0.238, 0.32, -68, 0.072, 0.039), (0.581, 0.131, -44, 0.068, 0.032), (-0.712, 0.408, 10, 0.075, 0.049), (0.215, 0.212, -11, 0.05, 0.033), (-0.418, 0.329, -70, 0.068, 0.032), (-0.132, 0.253, -33, 0.101, 0.042), (0.643, 0.074, 44, 0.057, 0.045), (-0.609, 0.364, -24, 0.076, 0.031), (-0.109, 0.167, -84, 0.044, 0.03), (0.312, 0.057, -40, 0.091, 0.033), (0.478, 0.026, -36, 0.084, 0.031), (0.694, -0.059, -88, 0.088, 0.043), (0.395, -0.002, -8, 0.073, 0.048), (0.557, -0.039, 4, 0.061, 0.041), (0.631, -0.097, 68, 0.044, 0.038), (-0.198, 0.009, 1, 0.079, 0.026), (0.314, -0.142, -67, 0.068, 0.034), (0.015, -0.081, 33, 0.099, 0.021), (-0.117, -0.034, -21, 0.049, 0.028), (-0.3, -0.001, -27, 0.066, 0.035), (0.345, -0.225, -37, 0.101, 0.041), (0.579, -0.289, -45, 0.06, 0.035), (0.177, -0.248, 75, 0.064, 0.031), (0.007, -0.205, 24, 0.05, 0.045), (0.611, -0.383, -34, 0.099, 0.04), (-0.503, -0.074, 18, 0.093, 0.051), (-0.077, -0.218, 61, 0.093, 0.05), (0.471, -0.377, -35, 0.082, 0.043), (-0.422, -0.133, -35, 0.06, 0.027), (0.15, -0.336, 88, 0.074, 0.043), (0.569, -0.511, 47, 0.07, 0.059), (0.492, -0.488, -68, 0.056, 0.022), (-0.122, -0.323, -4, 0.05, 0.045), (-0.207, -0.332, 64, 0.086, 0.048), (0.18, -0.427, 31, 0.06, 0.029), (0.327, -0.563, 71, 0.075, 0.038), (-0.323, -0.355, -83, 0.075, 0.038), (0.287, -0.644, -72, 0.086, 0.047), (-0.334, -0.446, -48, 0.099, 0.041), (-0.097, -0.516, 20, 0.064, 0.028), (0.441, -0.708, 85, 0.06, 0.028), (-0.185, -0.531, 76, 0.093, 0.049), (0.094, -0.605, -78, 0.046, 0.032), (0.167, -0.692, -48, 0.062, 0.048), (-0.091, -0.712, 85, 0.072, 0.052), (-0.118, -0.807, -56, 0.109, 0.045)]


def on_pizza(s, t, lift):
    return pizza_center + (pizza_u * s + pizza_v * t) * pizza_radius + pizza_normal * lift


def strips(name, items, surface, parent):
    vertices = []
    faces = []
    for s, t, angle, length, width, height in items:
        along = pizza_u * math.cos(math.radians(angle)) + pizza_v * math.sin(math.radians(angle))
        across = pizza_normal.cross(along)
        center = on_pizza(s, t, 0.0)
        offset = len(vertices)
        for a, b, c in [(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0), (-0.8, -0.6, 1), (0.8, -0.6, 1), (0.8, 0.6, 1), (-0.8, 0.6, 1)]:
            vertices.append(center + along * (a * length * pizza_radius / 2) + across * (b * width * pizza_radius / 2) + pizza_normal * (c * height))
        faces += [tuple(offset + k for k in face) for face in [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]]
    return interior.mesh(name, vertices, faces, surface, parent, sharp=30)


def domes(name, items, height, surface, parent, sides=14, rings=3):
    vertices = []
    faces = []
    for s, t, radius in items:
        center = on_pizza(s, t, 0.0)
        offset = len(vertices)
        for m in range(rings + 1):
            angle = math.pi / 2 * m / rings
            for k in range(sides):
                spin = 2 * math.pi * k / sides
                vertices.append(center + (pizza_u * math.cos(spin) + pizza_v * math.sin(spin)) * radius * pizza_radius * math.cos(angle) * (1 if m < rings else 0.01) + pizza_normal * height * math.sin(angle))
        for m in range(rings):
            for k in range(sides):
                a = offset + m * sides + k
                b = offset + m * sides + (k + 1) % sides
                faces.append((a, b, b + sides, a + sides))
        faces.append(tuple(reversed(range(offset, offset + sides))))
    return interior.mesh(name, vertices, faces, surface, parent)


def slice_length(angle):
    direction = Vector((math.cos(math.radians(angle)), math.sin(math.radians(angle))))
    start = Vector(hub)
    b = start.dot(direction)
    return -b + math.sqrt(b * b - start.length_squared + sauce_edge ** 2)


interior.lathe('Pizza crust', [(0.0, -pizza_thickness), (pizza_radius * 0.97, -pizza_thickness, 0.008), (pizza_radius, -pizza_thickness * 0.5, 0.012), (pizza_radius * 0.97, 0.0045, 0.006), (pizza_radius * sauce_edge, 0.003, 0.002), (pizza_radius * (sauce_edge - 0.01), 0.0), (0.0, 0.0)], pizza_center, pizza_normal, crust, pizza_group, sides=96)
interior.lathe('Pizza crust rim', [(pizza_radius * (sauce_edge - 0.005), 0.0028), (pizza_radius * 0.965, 0.0044, 0.003), (pizza_radius * 0.975, 0.0035), (pizza_radius * 0.975, 0.0), (pizza_radius * (sauce_edge - 0.005), 0.0)], pizza_center, pizza_normal, rim, pizza_group, sides=96, closed=True)
interior.lathe('Pizza sauce', [(0.0, 0.0), (pizza_radius * sauce_edge, 0.0), (pizza_radius * sauce_edge, 0.0016, 0.001), (0.0, 0.0022)], pizza_center, pizza_normal, sauce, pizza_group, sides=96)
strips('Pizza slice cuts', [(hub[0] + math.cos(math.radians(angle)) * slice_length(angle) / 2, hub[1] + math.sin(math.radians(angle)) * slice_length(angle) / 2, angle, slice_length(angle), 0.05, 0.0032) for angle in slice_angles], cheese, pizza_group)
strips('Pizza cheese bits', [(s, t, angle, length * 1.1, width * 1.3, 0.0034) for s, t, angle, length, width in cheese_bits], cheese, pizza_group)
domes('Pizza green toppings', [(s, t, radius * 1.5) for s, t, radius in olives], 0.0045, olive, pizza_group)

interior.finish()
