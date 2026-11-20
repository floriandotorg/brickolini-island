import json
import math
import os
from mathutils import Matrix, Vector
from interior_kit import ball, bend, fillet, material, pixels, plastic, screen
from icon_parts import Decal, Icons, Plane, Sphere, grill_decal

face_normal = Vector((0, -1, 0))


def on_plane(x, y, origin, normal):
    direction = screen(x, y, 1.0)
    return direction * (Vector(origin).dot(normal) / direction.dot(normal))


def frame(normal, axis=None):
    normal = Vector(normal).normalized()
    right = Vector(axis) if axis is not None else Vector((1, 0, 0))
    right = (right - normal * right.dot(normal)).normalized()
    return right, normal.cross(right), normal


class Car:
    def __init__(self, interior, prefix):
        self.interior = interior
        self.root = interior.root
        self.body = plastic(f'{prefix} white brick', '#f4f4f4', roughness=0.22)
        self.pillar = plastic(f'{prefix} light grey plate', '#c6c6c6', roughness=0.28)
        self.disc = plastic('Gauge disc grey', '#8d8d8d', roughness=0.32)
        self.rim = plastic('Gauge disc rim', '#c8c8c8', roughness=0.25)
        self.wheel = material('Steering wheel black', '#060708', roughness=0.14, coat=1.0, coat_roughness=0.04)
        self.horn_red = plastic('Horn button red', '#cb1220', roughness=0.28)
        self.yellow = plastic('Rider yellow hands', '#ffce00', roughness=0.32)
        self.sleeve = plastic('Rider white arms', '#e8eef2', roughness=0.38)
        self.info_white = plastic('Information white ball', '#f6f6f6', roughness=0.18)
        self.outline = material('Information outline', '#202020', roughness=0.5)
        self.radio_shell = plastic('Radio shell grey', '#b4b4b4', roughness=0.16)
        self.radio_grille = plastic('Radio grille grey', '#7c7c7c', roughness=0.3)
        self.icons = Icons(interior)
        self.horn_homography = ((1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0))

    def plate(self, name, outline, origin, normal, lift, thickness, surface, parent=None, axis=None, meter=None, bevel=0.0006):
        right, up, normal = frame(normal, axis)
        base = Vector(origin) + normal * lift
        depth = base.length
        local = []
        for point in outline:
            projected = on_plane(point[0], point[1], base, normal) - base
            local.append((projected.dot(right), projected.dot(up), *([pixels(point[2], depth)] if len(point) > 2 else [])))
        return self.interior.extrude(name, local, thickness, base, right, up, surface, parent or self.root, bevel, meter)

    def round_plate(self, name, center, radius, normal, lift, thickness, surface, parent=None, edge=0.3, sides=64):
        profile = [(0.0, lift), (radius, lift, thickness * edge), (radius, lift + thickness, thickness * edge), (0.0, lift + thickness)]
        return self.interior.lathe(name, profile, center, normal, surface, parent or self.root, sides=sides)

    def stud(self, name, center, radius, height, squash=1.0, parent=None):
        value = self.interior.lathe(name, [(0.0, -0.02), (radius, -0.02), (radius, height, radius * 0.08), (0.0, height)], center, (0, 0, 1), self.body, parent or self.root, sides=64)
        for vertex in value.data.vertices:
            vertex.co.y = center.y + (vertex.co.y - center.y) * squash
        return value

    def stud_row(self, label, xs, depth, width, bottom, height, squash=1.0):
        radius = pixels(width / 2, depth)
        for n, x in enumerate(xs):
            center = screen(x, 240, depth)
            self.stud(f'{label} stud {n}', Vector((center.x, depth, bottom)), radius, height, squash)

    def tombstone(self, name, center_px, radius_px, depth, normal, protrusion, surface, bottom_px=520, parent=None):
        cx, cy = center_px
        outline = [(cx + radius_px * math.cos(math.radians(a)), cy - radius_px * math.sin(math.radians(a))) for a in range(0, 181, 10)]
        outline += [(cx - radius_px, bottom_px, 4), (cx + radius_px, bottom_px, 4)]
        base = screen(cx, cy, depth)
        value = self.plate(name, outline, base, normal, -0.04, protrusion + 0.04, surface, parent, bevel=0.0)
        modifier = value.modifiers.new('Rounded pillar', 'BEVEL')
        modifier.width = protrusion * 0.3
        modifier.segments = 4
        modifier.limit_method = 'ANGLE'
        modifier.harden_normals = True
        return on_plane(cx, cy, base + Vector(normal).normalized() * protrusion, normal)

    def icon_disc(self, name, center, radius_px, normal, parent=None):
        center = Vector(center)
        radius = pixels(radius_px, center.length * 0.99)
        self.round_plate(f'{name} disc', center, radius, normal, -0.05, 0.052, self.disc, parent, edge=0.04)
        self.interior.lathe(f'{name} disc rim', [(radius * 0.93, 0.0), (radius * 1.0, 0.0), (radius * 1.0, 0.0028, 0.0008), (radius * 0.93, 0.0028, 0.0008)], center, normal, self.rim, parent or self.root, closed=True, sides=64)
        return center + Vector(normal).normalized() * 0.002

    def bezel(self, name, center_px, radius_px, width_px, depth, height):
        center = screen(*center_px, depth)
        normal = face_normal
        inner = pixels(radius_px, depth)
        outer = pixels(radius_px + width_px, depth)
        return self.interior.lathe(name, [(inner, -0.03), (outer, -0.03), (outer, 0.0, height * 0.6), (inner * 1.02, height, height * 0.3), (inner, -0.03)], center, normal, self.body, self.root, sides=72, closed=True)

    def information(self, center_px, radius_px, depth):
        info = self.interior.group('Information', self.root, 'info')
        ball_center = screen(*center_px, depth)
        ball_radius = pixels(radius_px, depth)
        ball_axis = (-ball_center).normalized()
        self.interior.lathe('Information white face', ball(ball_radius, 32), ball_center, ball_axis, self.info_white, info, sides=64)
        self.interior.lathe('Information outline ring', [(ball_radius * 0.98, -0.006), (ball_radius * 1.06, -0.006, 0.002), (ball_radius * 1.06, 0.002, 0.002), (ball_radius * 0.98, 0.002)], ball_center, ball_axis, self.outline, info, closed=True)
        self.icons.information(center_px, radius_px, Sphere(ball_center, ball_radius), info)
        return info

    def radio(self, label, corner_px, depth, normal, knobs=(True, True)):
        left, top = corner_px
        right, up, normal = frame(normal)
        center_px = (left + 25.75, top + 24)
        center = on_plane(*center_px, screen(*center_px, depth), normal)
        shell = []
        for n in range(48):
            angle = 2 * math.pi * n / 48
            u = math.cos(angle) * 25.75
            v = math.sin(angle)
            shell.append((center_px[0] + u * (1 - 0.18 * max(v, 0) ** 2), center_px[1] + v * (24 if v < 0 else 31) - 0.0))
        self.pillow(f'{label} radio shell', shell, center, normal, 0.018, self.radio_shell)
        inner = [(left + 27.5 + 17.5 * math.cos(2 * math.pi * n / 40), top + 33 + 19.5 * math.sin(2 * math.pi * n / 40)) for n in range(40)]
        self.plate(f'{label} radio grille', inner, center, normal, 0.016, 0.003, self.radio_grille, bevel=0.001)
        grille_face = center + normal * 0.019
        self.icons.grill(grill_decal((left + 29, top + 31.5), 1.0, Plane(grille_face, normal)), slots=True, wheels=any(knobs))

    def pillow(self, name, outline_px, center, normal, height, surface, steps=8):
        right, up, normal = frame(normal)
        center = Vector(center)
        points = [on_plane(x, y, center, normal) - center for x, y in outline_px]
        rings = []
        for n in range(steps + 1):
            angle = math.pi / 2 * n / steps
            shrink = 0.72 + 0.28 * math.cos(angle)
            lift = height * math.sin(angle)
            rings.append([center + point * shrink + normal * lift for point in points])
        rings[0] = [center + point + normal * (-0.02) for point in points]
        rings.insert(1, [center + point for point in points])
        return self.interior.solid(name, rings, surface, sharp=80)

    def steering(self, center, normal, ring_radius, tube_radius, hub_radius, button_radius, angle, horn_icon=True):
        interior = self.interior
        center = Vector(center)
        right, up, normal = frame(normal)
        steer = interior.group('SteeringWheel', self.root)
        steer['interiorSteer'] = angle
        profile = [(ring_radius + tube_radius * math.cos(2 * math.pi * n / 32), tube_radius * math.sin(2 * math.pi * n / 32)) for n in range(32)]
        interior.lathe('Steering wheel rim', profile, center, normal, self.wheel, steer, sides=96, closed=True, sharp=80, segments=1)
        hub_height = tube_radius * 0.35
        interior.lathe('Steering wheel hub', [(0.0, -0.05), (hub_radius * 0.8, -0.05), (hub_radius, -0.01, 0.01), (hub_radius, hub_height, 0.008), (button_radius * 1.08, hub_height, 0.003), (button_radius * 1.08, hub_height - 0.004), (0.0, hub_height - 0.004)], center, normal, self.wheel, steer, sides=72)
        for n, spoke_angle in enumerate([30, 150, 270]):
            direction = right * math.cos(math.radians(spoke_angle)) + up * math.sin(math.radians(spoke_angle))
            side = normal.cross(direction).normalized()
            width = tube_radius * 1.9
            thickness = tube_radius * 0.4
            start = hub_radius * 0.6
            end = ring_radius
            corners = []
            for along in [start, end]:
                corners.append([center + direction * along + side * s * width + normal * (t * thickness - tube_radius * 0.25) for s, t in [(-1, -1), (1, -1), (1, 1), (-1, 1)]])
            interior.solid(f'Steering wheel spoke {n}', corners, self.wheel, steer, bevel=0.004)
        horn = interior.group('Horn', steer, 'horn')
        button_base = center + normal * (hub_height - 0.006)
        interior.lathe('Horn button red', [(0.0, 0.0), (button_radius, 0.0), (button_radius, 0.012, 0.004), (0.0, 0.0125)], button_base, normal, self.horn_red, horn, sides=72)
        face = button_base + normal * 0.0125
        if horn_icon:
            self.horn_icon(face, normal, horn)
        return steer, horn

    def horn_icon(self, face, normal, parent):
        self.icons.horn(Decal(self.horn_homography, Plane(face, normal)), parent)

    def hand(self, name, center, axis, opening, outer, inner, length, parent):
        interior = self.interior
        center = Vector(center)
        axis = Vector(axis).normalized()
        opening = (Vector(opening) - axis * Vector(opening).dot(axis)).normalized()
        side = axis.cross(opening).normalized()
        edge = min(0.01, (outer - inner) * 0.35)
        profile = fillet([(inner, -length / 2, edge * 0.6), (outer, -length / 2, edge), (outer, length / 2, edge), (inner, length / 2, edge * 0.6)], True, 5)
        steps = 72
        gap = 80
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
        value = interior.mesh(f'{name} curved hand', vertices, faces, self.yellow, parent, sharp=50)
        bevel = value.modifiers.new('Rounded slot edges', 'BEVEL')
        bevel.width = edge * 0.5
        bevel.segments = 4
        bevel.limit_method = 'ANGLE'
        bevel.harden_normals = True
        return value

    def rider(self, name, steer, hand_center, hand_axis, opening, outer, inner, length, path, arm_radius):
        interior = self.interior
        hand_group = interior.group(name, steer, 'exit')
        self.hand(name, hand_center, hand_axis, opening, outer, inner, length, hand_group)
        hand_center = Vector(hand_center)
        axis = Vector(hand_axis).normalized()
        back = -(Vector(opening) - axis * Vector(opening).dot(axis)).normalized()
        wrist_start = hand_center + back * outer * 0.8
        wrist_end = Vector(path[0])
        wrist_direction = (wrist_end - wrist_start).normalized()
        wrist_radius = outer * 0.5
        wrist_length = (wrist_end - wrist_start).length + arm_radius * 0.3
        interior.lathe(f'{name} wrist', [(0.0, 0.0), (wrist_radius * 1.1, 0.0), (wrist_radius, wrist_length * 0.3, wrist_radius * 0.3), (wrist_radius, wrist_length), (0.0, wrist_length)], wrist_start, wrist_direction, self.yellow, hand_group, sides=40)
        sleeve_group = interior.group(f'{name}Sleeve', self.root, 'exit')
        sleeve_group['interiorBend'] = json.dumps({'steer': steer.name, 'from': [round(value, 5) for value in Vector(path[-1])], 'to': [round(value, 5) for value in wrist_end]})
        interior.sweep(f'{name} sleeve', bend(path, 0.08, spacing=0.02), lambda t: arm_radius * (1 + 0.2 * t), self.sleeve, sleeve_group, start_cap=arm_radius * 0.55, sides=48)
        return hand_group, sleeve_group


def driver(car, wheel_px, wheel_depth, hands, cuff_depth):
    interior = car.interior
    scale = wheel_depth / 1.15
    elevation = math.radians(43)
    wheel_normal = Vector((0, -math.cos(elevation), math.sin(elevation)))
    wheel_center = screen(*wheel_px, wheel_depth)
    steer, horn = car.steering(wheel_center, wheel_normal, 0.191, 0.029, 0.088, 0.065, 25.0)
    interior.sweep('Steering column', [wheel_center - wheel_normal * 0.02, wheel_center - wheel_normal * 0.5], 0.035, car.wheel, start_cap=0.0, sides=32)
    sleeves = []
    axis = Vector((0, math.sin(math.radians(20)), math.cos(math.radians(20))))
    for side, name, hand_px, cuff_px in hands:
        center = screen(*hand_px, 1.1 * scale) - axis * 0.065
        opening = Vector((-side * 0.6, 1, 0))
        cuff = screen(*cuff_px, cuff_depth)
        sleeves.append(car.rider(name, steer, center, axis, opening, 0.078, 0.06, 0.13, [cuff, cuff + Vector((side * 0.08, -0.12, -0.1)), Vector((side * 0.9, 0.3, -0.9))], 0.078)[1])
    pivot(steer, wheel_center, wheel_normal)
    preview_steer(steer, sleeves)
    return steer, horn, sleeves


def pivot(group, origin, normal):
    right, up, normal = frame(normal)
    matrix = Matrix((right, up, normal)).transposed().to_4x4()
    matrix.translation = Vector(origin)
    inverse = matrix.inverted()
    group.matrix_world = matrix
    for child in group.children:
        child.matrix_parent_inverse = inverse


def preview_steer(steer, sleeves):
    angle = float(os.environ.get('INTERIOR_STEER_TEST', '0'))
    if angle == 0:
        return
    origin = steer.matrix_world.translation.copy()
    axis = steer.matrix_world.to_3x3() @ Vector((0, 0, 1))
    steer.matrix_world = Matrix.Translation(origin) @ Matrix.Rotation(math.radians(angle), 4, axis) @ Matrix.Translation(-origin) @ steer.matrix_world
    for group in sleeves:
        settings = json.loads(group['interiorBend'])
        start = Vector(settings['from'])
        span = Vector(settings['to']) - start
        for child in group.children:
            for vertex in child.data.vertices:
                t = min(1.0, max(0.0, (vertex.co - start).dot(span) / span.length_squared))
                rotation = Matrix.Rotation(math.radians(angle) * t * t * (3 - 2 * t), 3, axis)
                vertex.co = origin + rotation @ (vertex.co - origin)
