import math
import sys
from pathlib import Path
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from interior_kit import Interior, pixels, screen
from car_parts import Car, driver, face_normal
from icon_parts import Decal, Plane

interior = Interior('Ambulance interior', 'ambul')
car = Car(interior, 'Ambulance')

top = -0.43
face_depth = 1.47
wall_slope = 0.2091
wall_outer_back = -0.7219


def outer_wall(depth):
    return wall_outer_back + (depth - 1.689) * wall_slope


wall = 0.058
near = 0.35
back = 1.8
corner = 0.06
outline = [(outer_wall(back), back), (-outer_wall(back), back), (-outer_wall(near), near), (-outer_wall(near) - wall, near), (-outer_wall(face_depth) - wall, face_depth, corner), (outer_wall(face_depth) + wall, face_depth, corner), (outer_wall(near) + wall, near), (outer_wall(near), near)]
body = interior.extrude('Dashboard brick', outline, top + 1.2, Vector((0, 0, -1.2)), (1, 0, 0), (0, 1, 0), car.body, bevel=0.0)
rounding = body.modifiers.new('Rounded brick edges', 'BEVEL')
rounding.width = 0.014
rounding.segments = 5
rounding.limit_method = 'ANGLE'
rounding.harden_normals = True

car.stud_row('Front', [138.5, 258, 378, 499], 1.575, 73, top, 0.075, 0.245)
car.stud_row('Back', [162, 267, 370, 476], 1.746, 64, top, 0.066, 0.24)

gauges = [('Fuel', (107, 428.25), 27), ('Speed', (173.5, 429.25), 27)]
for label, center_px, radius_px in gauges:
    normal = face_normal
    front = car.tombstone(f'{label} pillar', center_px, radius_px + 6, face_depth, normal, 0.04, car.body)
    disc_face = car.icon_disc(label, front, radius_px, normal)
    if label == 'Fuel':
        car.icons.fuel(Decal(((0.921901, -0.0151854, 37.966), (-0.00337058, 0.937711, 10.7485), (0, 0, 1)), Plane(disc_face, normal)))
    else:
        car.icons.speed(Decal(((0.696806, -0.0113208, 37.3397), (0.000949049, 0.722654, 134.379), (0, 0, 1)), Plane(disc_face, normal)))

info_center = (466.5, 430)
car.bezel('Information bezel', info_center, 25.5, 4.5, face_depth, 0.012)
car.information(info_center, 25, face_depth - 0.01)

radio_corner = (507.5, 398)
radio_normal = face_normal
car.radio('Ambulance', radio_corner, face_depth - 0.03, radio_normal)

driver(car, (321, 441.5), 1.15, [(-1, 'LeftHand', (234, 434), (229, 495)), (1, 'RightHand', (407, 434), (411, 495))], 0.95)
interior.finish()
