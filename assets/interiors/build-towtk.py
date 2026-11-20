import sys
from pathlib import Path
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from interior_kit import Interior, screen
from car_parts import Car, driver, face_normal
from icon_parts import Decal, Plane

interior = Interior('Tow truck interior', 'towtk')
car = Car(interior, 'Tow truck')

top = -0.395
wall_outer = 0.74
wall = 0.071
block_depth = 1.22
block_inner = 0.367
center_depth = 1.45
near = 0.35
back = 1.78
outline = [(-wall_outer, back), (wall_outer, back), (wall_outer, near), (wall_outer - wall, near), (wall_outer - wall, block_depth, 0.04), (block_inner, block_depth, 0.03), (block_inner, center_depth, 0.03), (-block_inner, center_depth, 0.03), (-block_inner, block_depth, 0.03), (-wall_outer + wall, block_depth, 0.04), (-wall_outer + wall, near), (-wall_outer, near)]
body = interior.extrude('Dashboard brick', outline, top + 1.2, Vector((0, 0, -1.2)), (1, 0, 0), (0, 1, 0), car.body, bevel=0.0)
rounding = body.modifiers.new('Rounded brick edges', 'BEVEL')
rounding.width = 0.014
rounding.segments = 5
rounding.limit_method = 'ANGLE'
rounding.harden_normals = True

car.stud_row('Back', [147.5, 262, 375.5, 489.5], 1.69, 69, top, 0.075, 0.245)
car.stud_row('Side', [95, 546], 1.385, 83, top, 0.075, 0.245)

fuel_center = (80, 446)
fuel_normal = face_normal
fuel_face = car.icon_disc('Fuel', screen(*fuel_center, block_depth - 0.004), 27, fuel_normal)
car.icons.fuel(Decal(((1, 0, 0), (0, 1, 0), (0, 0, 1)), Plane(fuel_face, fuel_normal)))

speed_center = (197, 410)
speed_normal = face_normal
speed_front = car.tombstone('Speed pillar', speed_center, 31, center_depth, speed_normal, 0.04, car.body)
speed_face = car.icon_disc('Speed', speed_front, 25.5, speed_normal)
car.icons.speed(Decal(((0.655874, 0.00270959, 66.3569), (0, 0.666667, 139.167), (0, 0, 1)), Plane(speed_face, speed_normal)))

info_center = (559, 447.5)
car.bezel('Information bezel', info_center, 24.5, 4, block_depth, 0.012)
car.information(info_center, 24, block_depth - 0.01)

car.radio('Tow truck', (412.5, 385), center_depth - 0.03, face_normal)

car.horn_homography = ((0.942915, -0.00224991, 19.2704), (0.00173901, 1.00037, -5.96527), (0, 0, 1))
driver(car, (320.5, 436.5), 1.21, [(-1, 'LeftHand', (241, 430), (238, 492)), (1, 'RightHand', (401, 430), (402, 492))], 0.97)
interior.finish()
