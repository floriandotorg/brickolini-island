import math
import sys
from pathlib import Path
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from interior_kit import Interior, bend, material, pixels, plastic, printed, screen

interior = Interior('Motorcycle interior', 'moto')
root = interior.root
black = material('Motorcycle gloss black', '#050608', roughness=0.12, coat=1.0, coat_roughness=0.03)
riser = plastic('Motorcycle riser grey', '#a8a8a8', roughness=0.35)
console = plastic('Motorcycle console white', '#f2f2f2', roughness=0.3)
recess = plastic('Motorcycle console recess', '#9aa2aa', roughness=0.4)
cap = plastic('Steering cap white', '#f6f6f6', roughness=0.22)
pod = material('Gauge grey', '#626262', roughness=0.55)
yellow = plastic('Rider yellow hands', '#f5c800', roughness=0.34)
sleeve = plastic('Rider white arms', '#ececec', roughness=0.38)
white = plastic('Information white ball', '#f6f6f6', roughness=0.18)
letter = plastic('Information red letter', '#e00010', roughness=0.22)
outline = material('Information outline', '#141414', roughness=0.5)
slot = printed('Gauge black', '#050505')
fuel_fill = printed('Fuel gauge yellow', '#ffc400', emission=0.2)
speed_fill = printed('Speed gauge red', '#a00000', emission=0.2)
pump = printed('Fuel pump blue', '#7088bc')
pump_outline = printed('Fuel pump outline', '#3a4462')
pump_window = printed('Fuel pump window', '#b4b4b4')
sticker_outline = printed('Sticker outline', '#222222')
puff = printed('Speed puff white', '#f4f4f4')
puff_shade = printed('Speed puff shade', '#585858')
car = printed('Speed car red', '#c80000')
car_top = printed('Speed car dark red', '#560008')

bar_radius = pixels(20, 1.45)
center_depth = 1.38
side_depth = 1.26
center_left = screen(248, 314, center_depth)
center_right = screen(392, 314, center_depth)
reach_left = screen(100, 329, side_depth) - center_left
reach_right = screen(540, 329.5, side_depth) - center_right
bar = bend([center_left + reach_left * 1.62, center_left, center_right, center_right + reach_right * 1.62], 0.03)
interior.sweep('Black handlebar', bar, bar_radius, black, start_cap=0.02, end_cap=0.02)

top = -0.336
interior.box('Riser block', (0, 1.43, (top + center_left.z) / 2), (0.283, 0.14, center_left.z - top), 0.012, riser)

crease_depth = -top / ((400 - 240) / 240 * math.tan(math.radians(25)))
slope = math.tan(math.radians(16.6))


def face_height(depth):
    return top - (crease_depth - depth) * slope


def ring(depth, half, height):
    return [(-half, depth, height - 0.3), (half, depth, height - 0.3), (half, depth, height), (-half, depth, height)]


console_body = interior.solid('Console', [ring(1.36, 0.229, top), ring(crease_depth, 0.247, top), ring(0.88, 0.212, face_height(0.88)), ring(0.6, 0.17, face_height(0.6))], console, bevel=0.022)
cutter = interior.solid('Console recess cutter', [ring(crease_depth, 0.068, top + 0.265), ring(0.5, 0.068, face_height(0.5) + 0.265)], recess)
interior.carve(console_body, cutter)

cap_depth = 1.2366
cap_radius = 38 / 320 * (4 / 3) * math.tan(math.radians(25)) * cap_depth
interior.lathe('Steering cap', [(0.0, 0.0), (cap_radius, 0.0), (cap_radius, 0.0534, 0.006), (0.0, 0.0534)], (0, cap_depth, top), (0, 0, 1), cap, sides=72)

normal = Vector((0, -math.sin(math.radians(16.6)), math.cos(math.radians(16.6))))
across = Vector((1, 0, 0))
along = normal.cross(across).normalized()

interior.information(screen(318.75, 433, 1.0), pixels(25.75, 1.0), white, letter, outline)

pod_depth = 0.932
pod_radius = pixels(30.5, pod_depth)
pod_height = 0.018
pods = {}
for label, x in [('Fuel', -0.1413), ('Speed', 0.1376)]:
    base = Vector((x, pod_depth, face_height(pod_depth)))
    interior.lathe(f'{label} gauge pod', [(0.0, -0.03), (pod_radius, -0.03), (pod_radius, pod_height - 0.004, 0.003), (pod_radius - 0.004, pod_height, 0.004), (0.0, pod_height)], base, normal, pod, sides=72)
    pods[label] = base + normal * pod_height


def sticker(name, layers, label, u=across, meter=None):
    for n, (outline, surface) in enumerate(layers):
        interior.decal(f'{name} {n}' if len(layers) > 1 else name, outline, pods[label], normal, u, 0.0004 * n, surface, meter=meter)


fuel_outline = [(258, 433), (264, 433), (265, 434), (265, 437), (264, 438.5), (263, 455), (262, 459), (254, 459), (254.5, 452), (256, 437.5), (257, 434)]
sticker('Fuel gauge slot', [(fuel_outline, slot)], 'Fuel')
interior.decal('Fuel gauge fill', fuel_outline, pods['Fuel'], normal, along, 0.0004, fuel_fill, meter='fuel')
sticker('Fuel pump', [
    ([(229, 432), (251, 432), (252.5, 433.5), (252, 436), (250.5, 438.5), (249.5, 441), (247, 441.5), (246.5, 455), (249, 456), (249.5, 461), (222.5, 461), (222.5, 456), (227.5, 455), (227.5, 452.5), (224, 451), (222.5, 449), (222.5, 441), (224, 438.5), (226, 435.5), (227.5, 433)], pump_outline),
    ([(229, 433), (251, 433), (251.5, 434), (251, 436.5), (249.5, 438.5), (248.5, 440), (230, 440), (229, 438)], pump),
    ([(230.5, 441), (245.5, 441), (245, 454.5), (229.5, 454.5)], pump),
    ([(226, 456), (246, 456), (248, 457), (248, 460), (223.5, 460), (223.5, 457)], pump),
    ([(225, 437.5), (227, 436.5), (228, 438), (228, 449.5), (226.5, 451), (224.5, 449.5), (223.5, 442), (224, 439.5)], pump),
    ([(235, 435), (243, 435), (243, 438), (235, 438)], pump_outline),
    ([(237, 435.8), (242, 435.8), (242, 437), (237, 437)], pump_window),
    ([(236.8, 443.5), (238.6, 443.5), (238.6, 452.5), (236.8, 452.5)], pump_outline),
], 'Fuel')

arrow_outline = [(375, 451), (411, 451), (411, 450), (412, 449), (415, 449), (417, 450), (419, 451), (421, 452), (423, 453), (424.5, 454.5), (423, 456), (419, 457), (414, 458), (410, 459.5), (407, 459.5), (408, 457), (408, 456), (373, 456), (373, 454), (374, 452)]
arrow_ray = screen(398, 454, 1.0)
arrow_cut = arrow_ray.cross(Vector((0, 0, 1))).cross(normal).normalized()
speed_axis = (across - arrow_cut * across.dot(arrow_cut)).normalized()
sticker('Speed gauge slot', [(arrow_outline, slot)], 'Speed')
interior.decal('Speed gauge fill', arrow_outline, pods['Speed'], normal, speed_axis, 0.0004, speed_fill, meter='speed')
sticker('Speed puff', [
    ([(371.5, 438), (374, 435.5), (377, 433.5), (384, 432.5), (386, 431), (389, 430.3), (394, 430.3), (398, 431.5), (401.5, 434), (404, 437), (399, 442), (398, 444), (381, 444), (377, 443), (373, 442.5), (371.5, 440.5)], sticker_outline),
    ([(373, 438.3), (377, 434.8), (385, 434), (387, 432.2), (390, 431.4), (394, 431.4), (397.5, 432.6), (400.5, 435), (402, 437), (397.5, 441.5), (397, 443), (381, 443), (374, 441.8), (372.8, 440)], puff_shade),
    ([(372.8, 439), (375.5, 436.8), (378.5, 435.5), (382, 434.6), (386, 435), (390, 436.3), (394, 437.6), (396.5, 439), (398, 441), (397, 442.2), (388, 442.4), (384, 441.6), (380, 441.2), (376, 440.6), (373, 440.3)], puff),
], 'Speed')
sticker('Speed car', [
    ([(396.5, 437), (416, 437), (415.5, 440), (414, 443), (411.5, 445.5), (408.5, 448.5), (407.5, 449), (387, 449), (387, 446), (388.5, 443), (395.5, 442.5), (396, 439.5)], sticker_outline),
    ([(397.5, 437.8), (415, 437.8), (414.5, 440), (413, 442.8), (399.5, 443), (398.5, 440)], car_top),
    ([(389, 444), (393, 443.2), (400, 443.4), (407, 442.8), (412, 443.2), (410, 445.8), (407, 447.2), (389, 447.2)], car),
], 'Speed')

hand_outer = bar_radius * 1.7
arm_radius = 0.12
for side, name, center, reach in [(-1, 'LeftHand', center_left, reach_left), (1, 'RightHand', center_right, reach_right)]:
    interior.hand(name, 'exit', center + reach * 1.18, center + reach * 1.66, hand_outer, yellow, sleeve, side, (side * 0.68, 0.25, -0.69), [Vector((side * 1.05, 0.9, -0.7)), Vector((side * 1.1, 0.5, -1.05))], bar_radius, arm_radius)

interior.finish()
