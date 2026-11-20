import bpy
import json
import math
import os
from mathutils import Vector
from pathlib import Path
from interior_kit import Interior, root_path

views = json.loads((root_path / 'assets/interiors/building-cameras.json').read_text())

def to_blender(point):
    return Vector((point[0], -point[2], point[1]))


def vertical_fov(horizontal):
    return 2 * math.atan(math.tan(math.radians(horizontal) / 2) * 3 / 4)


class Room(Interior):
    def __init__(self, name, file_name, view):
        super().__init__(name, file_name)
        self.view = views[view]
        self.view_name = view
        self.eye = to_blender(self.view['position'])
        self.target = to_blender(self.view['target'])

    def screen_ray(self, x, y):
        forward = (self.target - self.eye).normalized()
        right = forward.cross(Vector((0, 0, 1))).normalized()
        up = right.cross(forward).normalized()
        tangent = math.tan(vertical_fov(self.view['horizontalFov']) / 2)
        return (forward + right * ((x - 320) / 240 * tangent) + up * (-(y - 240) / 240 * tangent)).normalized()

    def screen_on_plane(self, x, y, plane_point, plane_normal):
        direction = self.screen_ray(x, y)
        plane_point = Vector(plane_point)
        plane_normal = Vector(plane_normal)
        distance = (plane_point - self.eye).dot(plane_normal) / direction.dot(plane_normal)
        return self.eye + direction * distance

    def screen_at_height(self, x, y, height):
        return self.screen_on_plane(x, y, (0, 0, height), (0, 0, 1))

    def light(self, name, location, description, target=None):
        anchor = self.group(name, self.root)
        anchor.location = Vector(location)
        if target is not None:
            anchor.rotation_euler = (Vector(target) - Vector(location)).to_track_quat('-Z', 'Y').to_euler()
        anchor['interiorLight'] = json.dumps(description)
        kind = {'point': 'POINT', 'spot': 'SPOT', 'directional': 'SUN'}.get(description['type'])
        if kind is not None:
            data = bpy.data.lights.new(f'{name} preview', kind)
            data.color = tuple(int(description.get('color', '#ffffff')[n : n + 2], 16) / 255 for n in (1, 3, 5))
            intensity = description.get('intensity', 1)
            data.energy = intensity if kind == 'SUN' else intensity * 4 * math.pi * 1000 / 683
            if kind == 'SPOT':
                data.spot_size = math.radians(description.get('angle', 30) * 2)
                data.spot_blend = description.get('penumbra', 0.5)
            data.shadow_soft_size = 0.15
            preview = bpy.data.objects.new(f'{name} preview', data)
            self.collection.objects.link(preview)
            preview.matrix_world = anchor.matrix_world
            preview.location = anchor.location
            preview.rotation_euler = anchor.rotation_euler
        return anchor

    def actors(self):
        path = Path(os.environ.get('INTERIOR_ACTORS', f'/tmp/interiors/refs/{self.view_name}.glb'))
        if not path.exists():
            return
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(path))
        for value in set(bpy.data.objects) - before:
            value.name = f'Reference {value.name}'

    def camera(self, width=640):
        data = bpy.data.cameras.new('Original view')
        data.type = 'PERSP'
        data.lens_unit = 'FOV'
        data.sensor_fit = 'VERTICAL'
        data.angle = vertical_fov(self.view['horizontalFov'])
        data.clip_start = 0.05
        data.clip_end = 200
        value = bpy.data.objects.new('Original view', data)
        self.collection.objects.link(value)
        value.location = self.eye
        value.rotation_euler = (self.target - self.eye).to_track_quat('-Z', 'Y').to_euler()
        self.scene.camera = value

    def world_light(self, strength=0.25):
        world = bpy.data.worlds.new('Room ambient')
        self.scene.world = world
        world.node_tree.nodes.get('Background').inputs['Color'].default_value = (0.8, 0.8, 0.8, 1)
        world.node_tree.nodes.get('Background').inputs['Strength'].default_value = strength

    def finish(self, samples=64):
        self.camera()
        scene = self.scene
        scene.render.resolution_x = 640
        scene.render.resolution_y = 480
        scene.render.resolution_percentage = 100
        scene.render.film_transparent = False
        draft = os.environ.get('INTERIOR_DRAFT')
        if draft is not None:
            if os.environ.get('INTERIOR_ACTORS_IN_DRAFT') == '1':
                self.actors()
            scene.render.engine = 'BLENDER_WORKBENCH'
            scene.display.shading.light = 'STUDIO'
            scene.display.shading.color_type = 'MATERIAL'
            scene.display.render_aa = '8'
            scene.view_settings.view_transform = 'Standard'
            scene.render.resolution_x = int(os.environ.get('INTERIOR_DRAFT_WIDTH', '640'))
            scene.render.filepath = draft
            bpy.ops.render.render(write_still=True)
            return
        self.world_light()
        scene.render.engine = 'CYCLES'
        scene.cycles.samples = samples
        scene.cycles.use_denoising = True
        scene.view_settings.view_transform = 'Khronos PBR Neutral'
        for value in bpy.data.objects:
            value.select_set(False)
        for value in [self.root, *self.root.children_recursive]:
            if value.type in {'MESH', 'EMPTY'}:
                value.select_set(True)
        bpy.context.view_layer.objects.active = self.root
        model_path = root_path / f'public/models/interiors/{self.file_name}.glb'
        model_path.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.export_scene.gltf(filepath=str(model_path), export_format='GLB', use_selection=True, use_active_scene=True, export_extras=True, export_apply=True, export_cameras=False, export_lights=False, export_image_format='WEBP' if os.environ.get('INTERIOR_WEBP') == '1' else 'AUTO')
        save_version = bpy.context.preferences.filepaths.save_version
        try:
            bpy.context.preferences.filepaths.save_version = 0
            bpy.ops.wm.save_as_mainfile(filepath=str(root_path / f'assets/interiors/{self.file_name}.blend'))
        finally:
            bpy.context.preferences.filepaths.save_version = save_version
        for suffix, width in [('preview', 640), ('wide-preview', 853)]:
            scene.render.resolution_x = width
            scene.render.filepath = str(root_path / f'assets/interiors/{self.file_name}-{suffix}.png')
            bpy.ops.render.render(write_still=True)
