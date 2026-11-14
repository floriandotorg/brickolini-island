import math
import sys
from pathlib import Path
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from interior_kit import Interior, ball, bend, material, pixels, plastic, screen

interior = Interior('Bike interior', 'bike')
root = interior.root
red = plastic('Bike red plastic', '#c40000')
yellow = plastic('Rider yellow hands', '#f5c800', roughness=0.34)
sleeve = plastic('Rider white arms', '#ececec', roughness=0.38)
bell = plastic('Bell light grey', '#aeb3aa', roughness=0.32)
disc = material('Headlamp silver', '#b8b8b8', metallic=0.35, roughness=0.3)
white = plastic('Information white ball', '#f6f6f6', roughness=0.18)
letter = plastic('Information red letter', '#e00010', roughness=0.22)
dark = material('Black lever', '#101010', roughness=0.3, coat=0.15)
outline = material('Information outline', '#141414', roughness=0.5)

bar_depth = 1.45
bar_radius = pixels(20, bar_depth)
center_left = screen(242, 350, bar_depth)
center_right = screen(398, 350, bar_depth)
side_left = screen(100, 367.5, 1.381)
side_right = screen(540, 367.5, 1.381)
reach_left = side_left - center_left
reach_right = side_right - center_right
bar = bend([center_left + reach_left * 1.62, center_left, center_right, center_right + reach_right * 1.62], 0.03)
interior.sweep('Continuous red handlebar', bar, bar_radius, red, start_cap=0.02, end_cap=0.02)

stem_depth = 1.475
stem_radius = pixels(22, stem_depth)
interior.sweep('Red steering stem', [screen(320, 350, stem_depth), Vector((0, stem_depth, -0.9))], stem_radius, red, start_cap=0.0, sides=48)
collar_top = screen(320, 426, stem_depth)
interior.lathe('Red stem collar', [(0.0, 0.0), (pixels(27, stem_depth), 0.0, 0.03), (pixels(24, stem_depth), -0.3), (0.0, -0.3)], collar_top, (0, 0, 1), red, sides=56)

lamp_depth = 1.62
lamp_radius = 50 / 320 * (4 / 3) * math.tan(math.radians(25)) * lamp_depth
lamp_normal = Vector((0, -math.cos(math.radians(5)), math.sin(math.radians(5))))
interior.lathe('Headlamp back', [(0.0, -0.06), (lamp_radius * 0.9, -0.06), (lamp_radius, -0.012, 0.012), (lamp_radius * 0.98, 0.0, 0.006), (lamp_radius * 0.86, 0.0, 0.004), (lamp_radius * 0.84, -0.006, 0.003), (lamp_radius * 0.6, -0.03, 0.03), (0.0, -0.036)], screen(320, 431, lamp_depth), lamp_normal, disc, sides=72)

horn = interior.group('Horn', root, 'horn')
bell_axis = Vector((0, -math.sin(math.radians(9)), math.cos(math.radians(9))))
bell_base = Vector((0, bar_depth, -0.262))
scale = pixels(1, bar_depth)
bell_profile = [(0.0, 0.0), (24 * scale, 0.0, 0.004), (24 * scale, 14 * scale, 0.002), (22.5 * scale, 15 * scale), (29 * scale, 15.5 * scale, 0.006), (31.5 * scale, 19 * scale, 0.007), (31 * scale, 26 * scale, 0.007), (19.5 * scale, 28 * scale), (19.5 * scale, 46 * scale, 0.008), (13 * scale, 48 * scale, 0.012), (0.0, 48.5 * scale)]
interior.lathe('Bell top button', bell_profile, bell_base, bell_axis, bell, horn, sides=72)
lever_start = bell_base + bell_axis * (38 * scale) + Vector((17 * scale, 0.004, 0))
lever_end = screen(388, 286.5, bar_depth - 0.01)
interior.sweep('Bell striker lever', [lever_start, lever_end], pixels(1.5, bar_depth), dark, horn, sides=12)
interior.lathe('Bell lever tip', ball(pixels(5.5, bar_depth), 12), lever_end + (lever_end - lever_start).normalized() * pixels(3.5, bar_depth), lever_end - lever_start, dark, horn, sides=24)

ball_depth = 1.4
interior.information(screen(320, 410.75, ball_depth), pixels(22.4, ball_depth), white, letter, outline)

hand_outer = bar_radius * 1.7
arm_radius = 0.12
for side, name, center, reach in [(-1, 'LeftHand', center_left, reach_left), (1, 'RightHand', center_right, reach_right)]:
    interior.hand(name, 'exit', center + reach * 1.26, center + reach * 1.7, hand_outer, yellow, sleeve, side, (side * 0.68, 0.25, -0.69), [Vector((side * 1.05, 0.95, -0.75)), Vector((side * 1.1, 0.55, -1.1))], bar_radius, arm_radius)

interior.finish()
