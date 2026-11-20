import bpy
import math
from mathutils import Matrix, Vector
from interior_kit import ball, bend, fillet, material, pixels, plastic, screen

FUEL_PUMP_HEAD = [(64.0, 430.0, 0.9), (86.0, 430.0, 0.9), (86.0, 436.6, 0.6), (84.0, 438.8, 0.5), (66.0, 438.8, 0.5), (64.0, 436.6, 0.6)]
FUEL_PUMP_BODY = [(69.0, 441.0, 0.3), (82.0, 441.0, 0.3), (82.0, 457.0, 0.3), (69.0, 457.0, 0.3)]
FUEL_PUMP_BASE = [(67.0, 458.0, 0.4), (85.0, 458.0, 0.4), (87.0, 459.6, 0.4), (87.0, 462.0, 0.4), (65.0, 462.0, 0.4), (65.0, 459.6, 0.4)]
FUEL_PUMP_NOZZLE = [(59.6, 437.4, 0.8), (64.0, 437.4), (64.0, 445.2), (61.6, 445.6, 0.8), (59.6, 444.6, 0.8)]
FUEL_PUMP_HOSE = [(64.9, 444.0), (64.9, 450.4), (65.6, 452.4), (68.0, 453.4)]
FUEL_PUMP_WINDOW = [(71.0, 433.0), (80.0, 433.0), (80.0, 437.0), (71.0, 437.0)]
FUEL_PUMP_PANE = [(72.0, 434.0), (79.0, 434.0), (79.0, 436.0), (72.0, 436.0)]
FUEL_PUMP_SLOT = [(74.0, 443.0, 0.4), (77.0, 443.0, 0.4), (77.0, 454.0, 0.4), (74.0, 454.0, 0.4)]
FUEL_PUMP_SLOT_LIGHT = [(75.0, 444.0), (76.0, 444.0), (76.0, 453.0), (75.0, 453.0)]
FUEL_METER = [(92.0, 432.0), (97.0, 432.0), (97.0, 461.0), (92.0, 461.0)]
FUEL_METER_AXIS = ((94.5, 461.0), (94.5, 432.0))

SPEED_WING = [(171.0, 396.6), (174.5, 395.0), (178.0, 393.2), (181.0, 391.8), (184.5, 390.9), (189.0, 390.6), (193.5, 391.2), (196.8, 392.8), (199.2, 395.0), (201.2, 397.6), (202.8, 400.0), (204.0, 402.6), (198.5, 402.8), (197.0, 401.8), (194.0, 402.6), (191.8, 402.8), (190.2, 401.2), (187.0, 401.4), (186.5, 400.2), (178.0, 400.6), (177.6, 398.8), (175.8, 397.6), (174.2, 397.6), (173.0, 397.0)]
SPEED_BRICK = [(191.2, 410.8), (193.0, 403.0), (202.6, 394.2), (220.5, 393.2), (225.6, 394.6), (222.2, 403.2), (213.4, 410.4)]
SPEED_BRICK_FRONT = [(193.0, 403.0), (205.0, 402.2), (215.5, 401.6), (212.6, 410.4), (191.2, 410.8)]
SPEED_BRICK_TOP = [(193.0, 403.0), (202.6, 394.2), (220.5, 393.2), (225.6, 394.6), (215.5, 401.6), (205.0, 402.2)]
SPEED_BRICK_SIDE = [(215.5, 401.6), (225.6, 394.6), (222.2, 403.2), (213.4, 410.4), (212.6, 410.4)]
SPEED_BRICK_STUDS = [(205.6, 396.2, 3.0, 1.7), (216.0, 395.6, 3.0, 1.7)]
SPEED_STREAK = [(178.6, 389.4), (182.0, 388.2), (185.5, 387.0), (188.5, 385.8), (191.5, 384.8), (194.5, 384.0), (197.5, 383.7), (200.5, 384.4), (203.0, 385.6), (205.3, 387.1), (207.2, 388.7), (208.8, 390.4), (210.2, 392.3), (211.0, 393.6)]
SPEED_ARROW = [(172.0, 416.0), (216.0, 416.0), (216.3, 413.8), (217.0, 413.0), (221.0, 413.0), (226.0, 416.0), (231.0, 420.5), (227.0, 423.0), (224.0, 423.6), (213.0, 427.0), (210.0, 427.0), (210.6, 424.0), (211.0, 423.0), (170.0, 423.0), (170.0, 419.4)]
SPEED_ARROW_AXIS = ((170.0, 420.0), (231.0, 420.0))

HORN_TRUMPET = [(0.0, 9.6), (1.0, 9.0), (3.0, 7.2), (5.0, 5.6), (7.0, 4.3), (9.0, 3.4), (12.0, 3.0), (30.0, 2.85)]
HORN_MOUTH = (300.0, 437.6)
HORN_LOOP = [(315.2, 440.4), (315.2, 446.4), (329.6, 446.4), (329.6, 440.4)]
HORN_BULB = (337.0, 437.3, 6.9)

INFO_LETTER = [(-0.38, -0.77, 0.36, -0.65), (-0.22, -0.65, 0.24, 0.19), (-0.36, 0.07, -0.22, 0.19)]
INFO_DOT = (0.01, 0.62, 0.29)

GRILL_SLOTS = [(-9.5, -10.0, 9.5), (-12.5, -5.0, 12.5), (-15.5, 0.0, 15.5), (-12.5, 5.0, 12.5), (-9.5, 10.0, 9.5)]
GRILL_WHEELS = [(-7.0, 18.0), (7.0, 18.0)]
GRILL_WHEEL_RADIUS = 4.0


def apply_homography(matrix, x, y):
    w = matrix[2][0] * x + matrix[2][1] * y + matrix[2][2]
    return (matrix[0][0] * x + matrix[0][1] * y + matrix[0][2]) / w, (matrix[1][0] * x + matrix[1][1] * y + matrix[1][2]) / w


def similarity(source_a, source_b, target_a, target_b):
    source = complex(source_b[0] - source_a[0], source_b[1] - source_a[1])
    target = complex(target_b[0] - target_a[0], target_b[1] - target_a[1])
    factor = target / source
    shift = complex(*target_a) - factor * complex(*source_a)
    return ((factor.real, -factor.imag, shift.real), (factor.imag, factor.real, shift.imag), (0.0, 0.0, 1.0))


class Plane:
    def __init__(self, point, normal):
        self.point = Vector(point)
        self.normal = Vector(normal).normalized()

    def hit(self, x, y):
        direction = screen(x, y, 1.0)
        return direction * (self.normal.dot(self.point) / self.normal.dot(direction))

    def normal_at(self, point):
        return self.normal


class Sphere:
    def __init__(self, center, radius):
        self.center = Vector(center)
        self.radius = radius

    def hit(self, x, y):
        direction = screen(x, y, 1.0).normalized()
        middle = direction.dot(self.center)
        reach = middle * middle - self.center.length_squared + self.radius * self.radius
        return direction * (middle - math.sqrt(max(reach, 0.0)))

    def normal_at(self, point):
        return (point - self.center).normalized()


class Decal:
    def __init__(self, homography, surface):
        self.homography = homography
        self.surface = surface

    def pixel(self, x, y):
        return apply_homography(self.homography, x, y)

    def at(self, x, y, lift=0.0):
        point = self.surface.hit(*self.pixel(x, y))
        return point + self.surface.normal_at(point) * lift

    def normal(self, x, y):
        return self.surface.normal_at(self.surface.hit(*self.pixel(x, y)))

    def unit(self, x, y):
        return ((self.at(x + 0.5, y) - self.at(x - 0.5, y)).length + (self.at(x, y + 0.5) - self.at(x, y - 0.5)).length) / 2


def offset(points, distance):
    points = [Vector((point[0], point[1])) for point in points]
    count = len(points)
    area = sum(points[n].x * points[(n + 1) % count].y - points[(n + 1) % count].x * points[n].y for n in range(count))
    sign = 1 if area > 0 else -1
    result = []
    for n in range(count):
        incoming = (points[n] - points[n - 1]).normalized()
        outgoing = (points[(n + 1) % count] - points[n]).normalized()
        first = Vector((incoming.y, -incoming.x)) * sign
        second = Vector((outgoing.y, -outgoing.x)) * sign
        direction = first + second
        direction = direction.normalized() if direction.length > 1e-6 else first
        result.append(points[n] + direction * distance / max(direction.dot(first), 0.4))
    return [(point.x, point.y) for point in result]


def stroke(points, width):
    left = []
    right = []
    for n, point in enumerate(points):
        tangent = (Vector(points[min(n + 1, len(points) - 1)]) - Vector(points[max(n - 1, 0)])).normalized()
        side = Vector((-tangent.y, tangent.x)) * width / 2
        left.append(tuple(Vector(point) + side))
        right.append(tuple(Vector(point) - side))
    return left + list(reversed(right))


def ellipse(cx, cy, rx, ry, steps=24):
    return [(cx + rx * math.cos(2 * math.pi * n / steps), cy + ry * math.sin(2 * math.pi * n / steps)) for n in range(steps)]


def rounded(points, segments=3):
    if any(len(point) > 2 for point in points):
        return fillet(points, True, segments)
    return [(point[0], point[1]) for point in points]


def surface(name, base, roughness=0.3, **settings):
    existing = bpy.data.materials.get(name)
    if existing is not None:
        return existing
    if settings:
        return material(name, base, roughness=roughness, **settings)
    return plastic(name, base, roughness=roughness)


class Icons:
    def __init__(self, interior):
        self.interior = interior
        self.slot = surface('Gauge black', '#050505', roughness=0.5, coat=0.0)
        self.fuel_fill = surface('Fuel gauge yellow', '#ffce00', roughness=0.4, emission=0.4)
        self.speed_fill = surface('Speed gauge red', '#bd0000', roughness=0.4, emission=0.4)
        self.pump = surface('Fuel pump blue', '#9cb2dc')
        self.pump_outline = surface('Fuel pump outline', '#404c6a', roughness=0.35)
        self.pump_window = surface('Fuel pump window', '#d8dce6', roughness=0.2)
        self.pump_slot = surface('Fuel pump slot', '#b4b8c8', roughness=0.3)
        self.ink = surface('Icon outline black', '#0c0c0c', roughness=0.4, coat=0.0)
        self.wing = surface('Speed wing white', '#f8f8f8', roughness=0.25)
        self.car = surface('Speed car red', '#f00000', roughness=0.28)
        self.car_top = surface('Speed car top red', '#a8000c', roughness=0.3)
        self.car_side = surface('Speed car side red', '#640008', roughness=0.32)
        self.silver = surface('Horn icon silver', '#d0d0d0', roughness=0.22, metallic=0.75)
        self.bulb = surface('Horn icon bulb', '#0a0a0a', roughness=0.12, coat=0.8)
        self.letter = surface('Information red letter', '#e00010', roughness=0.2)
        self.grill_slot = surface('Grill slot black', '#080808', roughness=0.5, coat=0.0)
        self.wheel = surface('Grill wheel yellow', '#d8a000', roughness=0.3)
        self.wheel_rim = surface('Grill wheel rim', '#6a4a00', roughness=0.35)
        self.hub = surface('Grill wheel hub', '#141008', roughness=0.4, coat=0.0)

    def relief(self, name, outline, decal, top, surface, parent=None, bevel=0.25, sink=0.6):
        points = rounded(outline)
        unit = decal.unit(*points[0])
        count = len(points)
        vertices = [decal.at(x, y, -sink * unit) for x, y in points] + [decal.at(x, y, top * unit) for x, y in points]
        faces = [tuple(reversed(range(count))), tuple(range(count, 2 * count))]
        faces += [(n, (n + 1) % count, (n + 1) % count + count, n + count) for n in range(count)]
        value = self.interior.mesh(name, vertices, faces, surface, parent, sharp=40)
        if bevel > 0:
            modifier = value.modifiers.new('Soft edges', 'BEVEL')
            modifier.width = bevel * unit
            modifier.segments = 2
            modifier.limit_method = 'ANGLE'
            modifier.harden_normals = True
        return value

    def meter(self, name, outline, decal, axis, top, surface, parent=None, kind=None):
        points = rounded(outline)
        start = decal.at(*axis[0])
        normal = decal.normal(*axis[0])
        along = decal.at(*axis[1]) - start
        along = (along - normal * along.dot(normal)).normalized()
        frame = Matrix((along, normal.cross(along), normal)).transposed()
        inverse = frame.transposed()
        unit = decal.unit(*axis[0])
        count = len(points)
        world = [decal.at(x, y, -0.6 * unit) for x, y in points] + [decal.at(x, y, top * unit) for x, y in points]
        faces = [tuple(reversed(range(count))), tuple(range(count, 2 * count))]
        faces += [(n, (n + 1) % count, (n + 1) % count + count, n + count) for n in range(count)]
        value = self.interior.mesh(name, [inverse @ (point - start) for point in world], faces, surface, parent, sharp=40)
        value.matrix_basis = Matrix.Translation(start) @ frame.to_4x4()
        if kind is not None:
            value['interiorMeter'] = kind
            value.hide_render = True
        return value

    def fuel(self, decal, parent=None, meter=True):
        for part, outline in [('head', FUEL_PUMP_HEAD), ('body', FUEL_PUMP_BODY), ('base', FUEL_PUMP_BASE), ('nozzle', FUEL_PUMP_NOZZLE)]:
            self.relief(f'Fuel pump {part} outline', offset(rounded(outline), 1.0), decal, 0.7, self.pump_outline, parent, bevel=0.2)
            self.relief(f'Fuel pump {part}', outline, decal, 1.2, self.pump, parent)
        self.relief('Fuel pump hose outline', stroke(FUEL_PUMP_HOSE, 3.8), decal, 0.7, self.pump_outline, parent, bevel=0.2)
        self.relief('Fuel pump hose', stroke(FUEL_PUMP_HOSE, 1.6), decal, 1.0, self.pump, parent, bevel=0.2)
        self.relief('Fuel pump window frame', FUEL_PUMP_WINDOW, decal, 1.4, self.pump_outline, parent, bevel=0.15)
        self.relief('Fuel pump window', FUEL_PUMP_PANE, decal, 1.55, self.pump_window, parent, bevel=0.15)
        self.relief('Fuel pump slot', FUEL_PUMP_SLOT, decal, 1.4, self.pump_outline, parent, bevel=0.15)
        self.relief('Fuel pump slot light', FUEL_PUMP_SLOT_LIGHT, decal, 1.55, self.pump_slot, parent, bevel=0.1)
        if meter:
            self.meter('Fuel gauge slot', FUEL_METER, decal, FUEL_METER_AXIS, 0.35, self.slot, parent)
            self.meter('Fuel gauge fill', FUEL_METER, decal, FUEL_METER_AXIS, 0.7, self.fuel_fill, parent, 'fuel')

    def speed(self, decal, parent=None, meter=True):
        self.relief('Speed streak', stroke(SPEED_STREAK, 1.3), decal, 0.5, self.ink, parent, bevel=0.15)
        self.relief('Speed car outline', offset(SPEED_BRICK, 1.0), decal, 0.6, self.ink, parent, bevel=0.2)
        self.relief('Speed car', offset(SPEED_BRICK_FRONT, -0.3), decal, 1.2, self.car, parent)
        self.relief('Speed car top', offset(SPEED_BRICK_TOP, -0.3), decal, 1.2, self.car_top, parent)
        self.relief('Speed car side', offset(SPEED_BRICK_SIDE, -0.3), decal, 1.2, self.car_side, parent)
        for n, (x, y, rx, ry) in enumerate(SPEED_BRICK_STUDS):
            self.relief(f'Speed car stud {n} outline', ellipse(x, y, rx + 0.6, ry + 0.6), decal, 1.5, self.ink, parent, bevel=0.15)
            self.relief(f'Speed car stud {n}', ellipse(x, y, rx, ry), decal, 2.0, self.car, parent, bevel=0.25)
        self.relief('Speed wing outline', offset(SPEED_WING, 1.3), decal, 1.4, self.ink, parent, bevel=0.2)
        self.relief('Speed wing', SPEED_WING, decal, 1.8, self.wing, parent)
        if meter:
            self.meter('Speed gauge slot', SPEED_ARROW, decal, SPEED_ARROW_AXIS, 0.35, self.slot, parent)
            self.meter('Speed gauge fill', SPEED_ARROW, decal, SPEED_ARROW_AXIS, 0.7, self.speed_fill, parent, 'speed')

    def horn(self, decal, parent=None, trumpet=None, loop=None, bulb=None, flatten=0.6):
        trumpet = trumpet or self.silver
        loop = loop or self.silver
        bulb = bulb or self.bulb
        mouth = decal.at(*HORN_MOUTH)
        tip = decal.at(HORN_MOUTH[0] + HORN_TRUMPET[-1][0], HORN_MOUTH[1])
        normal = decal.normal(*HORN_MOUTH)
        axis = tip - mouth
        size = pixels(1, mouth.y) * (decal.pixel(*HORN_MOUTH)[1] - decal.pixel(HORN_MOUTH[0], HORN_MOUTH[1] - 1)[1])
        profile = [(0.0, 0.0)] + [(radius * size, along / HORN_TRUMPET[-1][0] * axis.length) for along, radius in HORN_TRUMPET] + [(0.0, axis.length)]
        horn = self.interior.lathe('Horn icon trumpet', profile, mouth, axis, trumpet, parent, sides=40, reference=normal)
        squash(horn, mouth, normal, flatten)
        unit = decal.unit(*HORN_MOUTH)
        path = [decal.at(x, y, 0.8 * unit) for x, y in HORN_LOOP]
        self.interior.sweep('Horn icon loop', bend(path, 1.6 * unit, spacing=0.8 * unit), 0.8 * size, loop, parent, sides=12)
        x, y, radius = HORN_BULB
        center = decal.at(x, y)
        knob = self.interior.lathe('Horn icon bulb', ball(radius * size, 16), center, normal, bulb, parent, sides=32)
        squash(knob, center, normal, 0.75)

    def information(self, center_px, radius_px, face, parent=None, letter=None, frame=None, height=0.1):
        letter = letter or self.letter

        def place(u, v, lift):
            if frame is None:
                point = face.hit(center_px[0] + u * radius_px, center_px[1] - v * radius_px)
            else:
                origin, right, up, size = frame
                point = face.hit(*project(origin + (right * u + up * v) * size))
            return point + face.normal_at(point) * lift

        middle = face.hit(*center_px)
        unit = pixels(radius_px, middle.y) if frame is None else frame[3]
        steps = 6
        size = steps + 1
        vertices = []
        faces = []
        for left, bottom, right, top in INFO_LETTER:
            offset_index = len(vertices)
            columns = max(2, round((right - left) / 0.07))
            rows = max(2, round((top - bottom) / 0.07))
            grid = [(left + (right - left) * m / columns, bottom + (top - bottom) * n / rows) for n in range(rows + 1) for m in range(columns + 1)]
            width = columns + 1
            layer = len(grid)
            for lift in (-0.05 * unit, height * unit):
                vertices += [place(u, v, lift) for u, v in grid]
            for n in range(rows):
                for m in range(columns):
                    a = offset_index + n * width + m
                    faces.append((a, a + 1, a + width + 1, a + width))
                    faces.append((a + layer, a + layer + width, a + layer + width + 1, a + layer + 1))
            border = list(range(width)) + [m * width + columns for m in range(1, rows + 1)] + [rows * width + n for n in range(columns - 1, -1, -1)] + [m * width for m in range(rows - 1, 0, -1)]
            for n in range(len(border)):
                a = offset_index + border[n]
                b = offset_index + border[(n + 1) % len(border)]
                faces.append((a, b, b + layer, a + layer))
        value = self.interior.mesh('Information letter stem', vertices, faces, letter, parent, sharp=50)
        modifier = value.modifiers.new('Rounded letter', 'BEVEL')
        modifier.width = unit * 0.045
        modifier.segments = 3
        modifier.limit_method = 'ANGLE'
        modifier.harden_normals = True
        u, v, radius = INFO_DOT
        base = place(u, v, 0.0)
        normal = face.normal_at(base)
        self.interior.lathe('Information letter dot', ball(radius * unit, 16), base + normal * radius * unit * 0.45, normal, letter, parent, sides=40)
        return value

    def grill(self, decal, parent=None, slots=True, wheels=True, lift=0.0):
        center = (0.0, 0.0)
        unit = decal.unit(*center)
        if slots:
            for n, (left, y, right) in enumerate(GRILL_SLOTS):
                self.relief(f'Grill slot {n}', [(left, y - 1.0, 0.9), (right, y - 1.0, 0.9), (right, y + 1.0, 0.9), (left, y + 1.0, 0.9)], decal, lift + 0.3, self.grill_slot, parent, bevel=0.1)
        if wheels:
            for n, (x, y) in enumerate(GRILL_WHEELS):
                point = decal.at(x, y, lift * unit)
                normal = decal.normal(x, y)
                radius = GRILL_WHEEL_RADIUS * unit
                self.interior.lathe(f'Grill wheel {n}', [(0.0, -0.6 * unit), (radius, -0.6 * unit), (radius, 1.1 * unit, 0.35 * unit), (radius * 0.72, 1.3 * unit, 0.2 * unit), (radius * 0.4, 1.3 * unit), (0.0, 1.3 * unit)], point, normal, self.wheel, parent, sides=32)
                self.interior.lathe(f'Grill wheel {n} rim', [(radius * 0.86, 1.0 * unit), (radius * 1.04, 1.0 * unit), (radius * 1.04, 1.25 * unit), (radius * 0.86, 1.25 * unit)], point, normal, self.wheel_rim, parent, closed=True, sides=32)
                self.interior.lathe(f'Grill wheel {n} hub', [(0.0, 1.0 * unit), (radius * 0.32, 1.0 * unit), (radius * 0.32, 1.7 * unit, 0.2 * unit), (0.0, 1.7 * unit)], point, normal, self.hub, parent, sides=20)


def project(point):
    from interior_kit import horizontal_tangent, vertical_tangent
    return 320 + point.x / (point.y * horizontal_tangent) * 320, 240 - point.z / (point.y * vertical_tangent) * 240


def squash(value, origin, normal, factor):
    for vertex in value.data.vertices:
        height = (vertex.co - origin).dot(normal)
        vertex.co -= normal * height * (1 - factor)


def grill_decal(center_px, scale, face):
    return Decal(((scale, 0.0, center_px[0]), (0.0, scale, center_px[1]), (0.0, 0.0, 1.0)), face)
