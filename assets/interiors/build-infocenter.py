import math
import sys
from pathlib import Path
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from building_kit import Room, to_blender, views
from interior_kit import material, plastic, root_path

room = Room('Information center rotunda', 'infocenter', 'infomain')
white = plastic('Warm ivory walls', '#e4dfd5')
blue = plastic('Cobalt beams', '#0e39a2')
red = plastic('Signal red', '#ac1c13')
gold = plastic('Yellow trim', '#efad13')
grey = plastic('Counter stone', '#c3c0b6')
floor = plastic('Graphite floor', '#37383c', roughness=0.65)
black = plastic('Door gasket', '#201d22')
sky = material('Window blue', '#53aee9', emission=0.4)
lamp = material('Opal diffuser', '#def1ff', emission=0.8)
green = plastic('Green base plate', '#267320')
normal = room.group('Day illumination', room.root)
alarm = room.group('Emergency illumination', room.root)
normal['interiorImageHidden'] = 'infomain.45'
alarm['interiorImage'] = 'infomain.45'

def disc(name, xy, radius, height, base, surface, parent=None):
    return room.lathe(name, [(0, 0), (radius, 0), (radius, height), (0, height)], (*xy, base), (0, 0, 1), surface, parent, sides=16 if radius < 0.2 else 64)

disc('Rotunda floor', (0, 0), 24, 0.25, -2.95, floor)
disc('Ceiling', (0, 0), 24, 0.2, 6.6, grey)
disc('Floor medallion rim', (0, 0), 2.13, 0.025, -2.7, grey)
disc('Floor medallion enamel', (0, 0), 1.96, 0.027, -2.695, white)
room.box('Information stem', (0, 0.19, -2.656), (0.45, 1.35, 0.025), 0.02, red)
room.box('Information serif', (0, 0.85, -2.656), (0.95, 0.2, 0.025), 0.01, red)
disc('Information dot', (0, -0.79), 0.36, 0.02, -2.665, red)
for n in range(32):
    angle = n * math.tau / 32
    radial = Vector((math.cos(angle), math.sin(angle), 0))
    def ring_block(name, radius, width, height, z, surface):
        return room.box(name, radial * radius + Vector((0, 0, z)), (0.25, width, height), 0.025, surface, rotation=(0, 0, angle))
    ring_block('Curved wall panel', 21, 4.3, 7.5, 0.95, white)
    ring_block('Skirting', 20.82, 4.3, 0.23, -2.59, blue)
    ring_block('Ceiling cornice', 20.82, 4.3, 0.32, 4.44, blue)
    ring_block('Panel rib', 20.79, 0.17, 7.15, 0.9, blue)
    if n % 2 == 0:
        disc('Downlight bezel', radial.xy * 8, 0.55, 0.14, 6.4, blue)
        disc('Downlight lens', radial.xy * 8, 0.47, 0.05, 6.36, lamp)

textures = {}
def artwork(path):
    if path not in textures:
        surface = material(path, '#ffffff', roughness=0.55)
        texture = surface.node_tree.nodes.new('ShaderNodeTexImage')
        texture.image = bpy.data.images.load(str(root_path / 'public/org' / path))
        shader = surface.node_tree.nodes.get('Principled BSDF')
        surface.node_tree.links.new(texture.outputs['Color'], shader.inputs['Base Color'])
        surface.node_tree.links.new(texture.outputs['Alpha'], shader.inputs['Alpha'])
        textures[path] = surface
    return textures[path]

alcoves = []
for n, (view, bitmap, distance) in enumerate([('infomain', 39, 11.6), ('infoscor', 11, 15), ('infodoor', 5, 10), ('elevbott', 4, 8)]):
    angle = -math.radians(views[view]['rotundaYaw'])
    rotation = Matrix.Rotation(angle, 3, 'Z')
    eye = rotation @ (to_blender(views[view]['position']) - to_blender(views[view]['rotundaOffset']))
    forward = rotation @ (to_blender(views[view]['target']) - to_blender(views[view]['position'])).normalized()
    right = forward.cross(Vector((0, 0, 1))).normalized()
    up = right.cross(forward).normalized()
    tangent = math.tan(math.radians(views[view]['horizontalFov']) / 2)
    group = room.group(view, room.root)
    def point(x, y, depth):
        return eye + depth * ((eye.z + 2.7) / 2.7 if view == 'infomain' else 1) * (forward + tangent * ((x - 320) * right + (240 - y) * up) / 320)
    def block(name, bounds, depth, thickness, surface, parent=None):
        x, y, x1, y1 = bounds
        vertices = [point(px, py, d) for d in (depth, depth + thickness) for px, py in [(x,y1),(x1,y1),(x1,y),(x,y)]]
        return room.mesh(name, vertices, [(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)], surface, parent or group, sharp=30)
    def print_face(name, bounds, depth, source=None, parent=None):
        x,y,x1,y1 = bounds
        pixels = [(x,y1),(x1,y1),(x1,y),(x,y)]
        obj = room.mesh(name, [point(px,py,depth) for px,py in pixels], [(0,1,2,3)], artwork(f'{view}/{source or bitmap}.png'), parent or group, recalc=False)
        coords = [(px/640,1-py/480) for px,py in pixels] if source is None else [(0,0),(1,0),(1,1),(0,1)]
        uv = obj.data.uv_layers.new()
        for loop in obj.data.loops:
            uv.data[loop.index].uv = coords[loop.vertex_index]
        return obj
    def fixture(name, bounds, depth, thickness, surface):
        block(name, bounds, depth, thickness, surface)
        print_face(name+' artwork', bounds, depth-0.006)
    def control(name, bounds, depth, first, second):
        holder = room.group(name, group)
        holder['interiorControl'] = view+':'+name
        for state, source in [('up', first),('down',second)]:
            obj = print_face(name+' '+state, bounds, depth, source, holder)
            obj['interiorState'] = state
            obj.hide_render = state == 'down'
    ends = [point(x,240,distance+1.2) for x in (-35,675)]
    alcoves.append(ends)
    def wall(name, a, b):
        vertices = [(p.x,p.y,z) for z in (-2.72,6.61) for p in (a,b)]
        return room.mesh(name,vertices,[(0,1,3,2)],white,group,recalc=False)
    wall('Alcove back', *ends)
    def shaped(name, outline, depth, thickness, surface):
        vertices = [point(x,y,d) for d in (depth,depth+thickness) for x,y in outline]
        count = len(outline)
        faces = [(m,(m+1)%count,(m+1)%count+count,m+count) for m in range(count)]
        room.mesh(name+' casing',vertices,faces,surface,group,sharp=24)
        face = room.mesh(name,vertices[:count],[tuple(range(count))],artwork(f'{view}/{bitmap}.png'),group,recalc=False)
        layer = face.data.uv_layers.new()
        for loop in face.data.loops:
            x,y = outline[loop.vertex_index]
            layer.data[loop.index].uv = (x/640,1-y/480)

    if view == 'infomain':
        block('Ceiling soffit',(-40,-45,686,42),distance-0.15,1.2,black)
        for x in [131,504]:
            fixture('Soffit downlight',(x-13,18,x+13,35),distance-0.2,0.12,blue)
        for x in [110,461]:
            block('Blue map pillar',(x,40,x+68,327),distance-0.3,0.8,blue)
        fixture('Island map', (180,130,456,284),distance,0.12,white)
        for x in [205,253,302,351,400]:
            fixture('Character portrait',(x,81,x+40,128),distance-0.05,0.14,gold)
        fixture('Name plates',(222,43,421,74),distance,0.1,gold)
        shaped('Reception counter',[(125,284),(253,291),(382,292),(517,284),(516,329),(468,351),(380,362),(260,361),(181,350),(126,333)],distance-2,1.4,grey)
        shaped('Registration pedestal',[(255,377),(271,318),(299,318),(309,310),(309,288),(341,288),(341,312),(367,318),(390,377),(376,377),(376,389),(269,389),(269,377)],distance-4.2,0.7,grey)
        shaped('Radio stand',[(10,341),(25,287),(82,287),(108,333),(82,345)],distance-1.95,0.6,grey)
        for x in [143,495]:
            fixture('Wall sconce',(x-15,136,x+14,155),distance-0.4,0.25,gold)
        shaped('Blue side door',[(542,332),(545,236),(551,217),(566,203),(584,197),(602,199),(621,210),(632,225),(638,244),(631,344)],distance-0.4,0.35,blue)
        fixture('Radio cabinet',(28,229,82,293),distance-2,0.55,black)
        book = point(325,298,distance-4.4)
        room.box('Blue registration brick',book,(0.43,0.42,0.16),0.015,blue,group)
        for dx in [-0.12,0.12]:
            for dy in [-0.11,0.11]:
                disc('Registration stud',(book.x+dx,book.y+dy),0.068,0.05,book.z+0.08,blue,group)
        control('Radio_Ctl',(28,229,82,292),distance-2.03,56,57)
        control('BigInfo_Ctl',(301,328,346,371),distance-4.24,53,55)
        arrow_data = [(18,301,22,20,49),(589,297,21,20,51)]
    elif view == 'infoscor':
        fixture('History book display',(61,50,182,215),distance-1,0.6,red)
        fixture('Toy box shelf',(31,215,220,357),distance-1.3,0.9,gold)
        for x in [5,219,413,590]:
            block('Blue structural beam',(x,-35,x+14,362),distance,0.4,blue)
        plate = point(151,377,distance-1.5)
        plate.z = -2.65
        room.box('Green display plinth',plate,(1.35,4.2,0.1),0.018,green,group)
        for row in range(6):
            for col in range(18):
                disc('Green display stud',(plate.x+(row-2.5)*0.22,plate.y+(col-8.5)*0.22),0.069,0.04,-2.596,green,group)

        arrow_data = [(5,290,39,36,12),(596,278,36,34,14)]
    else:
        entrance = view == 'infodoor'
        bounds = (181,104,462,305) if entrance else (218,54,420,292)
        x,y,x1,y1 = bounds
        mid = (x+x1)/2
        center = point(mid,y1,distance-0.6)
        radius = (point(x1,y,distance-0.6)-point(x,y,distance-0.6)).length*0.52
        disc('Door sill gasket',center.xy,radius,0.08,-2.7,black,group)
        disc('Brass threshold',center.xy,radius*0.96,0.055,-2.619,gold,group)
        if entrance:
            fixture('Street beyond glass',(223,141,415,301),distance-0.3,0.25,black)
            for px in [235,328,403]:
                block('Revolving door stile',(px,143,px+6,301),distance-0.8,0.12,red)
            for py in [139,294]:
                block('Revolving door rail',(225,py,410,py+7),distance-0.8,0.16,red)
        else:
            fixture('Lift control panel',(285,94,359,281),distance-0.35,0.6,grey)
        for left,right_edge in [(x,x+28),(x1-28,x1)]:
            block('Portal column',(left,y+8,right_edge,y1),distance-0.55,0.8,blue)
            for py in range(y+12,y1-7,16):
                block('Portal brick edge',(left-2,py,right_edge+2,py+5),distance-0.6,0.12,blue)
        for cx in [108,532]:
            ceiling = point(cx,41,distance-0.45)
            disc('Ceiling lamp base',ceiling.xy,0.55,0.09,ceiling.z,blue,group)
            disc('Ceiling lamp diffuser',ceiling.xy,0.45,0.15,ceiling.z-0.15,lamp,group)
        emblem = point(320,481,distance*0.5)
        disc('Entry medallion border',emblem.xy,1.74,0.018,-2.693,grey,group)
        disc('Entry medallion face',emblem.xy,1.59,0.016,-2.672,white,group)
        symbol = emblem+forward*0.65
        disc('Entry medallion dot',symbol.xy,0.24,0.012,-2.654,red,group)
        room.box('Entry medallion stem',(emblem.x,emblem.y,-2.65),(0.38,0.74,0.02),0.015,red,group,(0,0,angle))

        fixture('Door canopy',(161,93,478,126) if entrance else (213,47,427,89),distance-1.0,1.5,blue)
        windows = [(64,143,159,254),(488,143,585,254)] if entrance else [(72,94,196,228),(447,94,570,228)]
        for x,y,x1,y1 in windows:
            block('Window frame',(x,y,x1,y1),distance,0.2,blue)
            block('Window glass',(x+6,y+7,x1-6,y1-7),distance-0.012,0.02,sky)
            block('Window crossbar',(x+4,(y+y1)/2-2,x1-4,(y+y1)/2+2),distance-0.035,0.03,blue)
        if entrance:
            control('Info_Ctl',(303,108,332,137),distance-1.03,10,11)
        arrow_data = [(14,150,53,50,6),(581,150,53,50,8)] if entrance else [(6,109,62,59,5),(575,109,62,59,7)]
    for side,(x,y,w,h,source) in enumerate(arrow_data):
        depth = distance * (0.59 if view != 'infoscor' else 0.78)
        cx = x+w/2
        post = point(cx,y+h,depth)
        base = Vector((post.x,post.y,-2.7))
        room.lathe('Arrow standard',[(0,0),(0.15,0),(0.15,0.15),(0.08,0.2),(0.08,max(0.25,post.z-base.z)),(0,max(0.25,post.z-base.z))],base,(0,0,1),gold,group,sides=20)
        control(('Left' if side == 0 else 'Right')+'Arrow_Ctl',(x,y,x+w,y+h),depth-0.04,source,source+1)
        if view != 'infoscor':
            end = 191 if view == 'infomain' else 175
            base_y = 387 if view == 'infomain' else 363
            height = 0.64 if view == 'infomain' else 0.88
            posts = []
            for px in range(-121, end+1, 24):
                py = base_y + (max(0,90-px)/90)**1.6*20
                ray = point(px if side == 0 else 640-px,py,1)-eye
                foot = eye + ray*((-2.7-eye.z)/ray.z)
                room.box('Balustrade spindle',foot+Vector((0,0,height/2)),(0.085,0.11,height),0.015,red,group,(0,0,angle))
                disc('Rail stud',foot.xy,0.075,0.05,foot.z+height+0.06,red,group)
                posts.append(foot)
            for start,finish in zip(posts,posts[1:]):
                delta = finish-start
                for z in [0.075,height]:
                    room.box('Curved rail section',(start+finish)/2+Vector((0,0,z)),(delta.length+0.035,0.17,0.13),0.012,red,group,(0,0,math.atan2(delta.y,delta.x)))
    planters = {
        'infomain': [(4.325,1.54,-2.18),(-1.27,1.575,-2.18)],
        'infodoor': [(-1.795,11.745,-0.52),(1.83,11.78,-0.52)],
        'elevbott': [(1.535,11.16,-0.52),(-1.43,11.19,-0.52)],
    }
    for location in planters.get(view,[]):
        rim = eye + rotation @ (Vector(location)-to_blender(views[view]['position']))
        foot = Vector((rim.x,rim.y,-2.7))
        height = rim.z-foot.z+0.045
        room.lathe('Flower pedestal',[(0,0),(0.23,0),(0.25,0.12),(0.14,0.16),(0.14,height-0.33),(0.22,height-0.3),(0.3,height),(0.27,height+0.035),(0.21,height),(0,height)],foot,(0,0,1),red,group,sides=24)
    if n == 0:
        room.eye = eye
        room.target = eye + forward

for n in range(len(alcoves)):
    a,b = alcoves[n][1], alcoves[(n+1)%4][0]
    wall('Connecting gallery',a,b)
    span = b-a
    for fraction in [0.18,0.5,0.82]:
        pos = a+fraction*span
        room.box('Gallery pilaster',(pos.x*0.995,pos.y*0.995,1.9),(0.22,0.25,9.22),0.025,blue)
    for z in [-2.57,6.46]:
        center = (a+b)/2
        room.box('Gallery moulding',(center.x,center.y,z),(span.xy.length,0.32,0.18),0.022,blue,rotation=(0,0,math.atan2(span.y,span.x)))

room.light('Ambient bounce',(0,0,2),{'type':'hemisphere','color':'#eef4ff','groundColor':'#828084','intensity':1.2}).parent = normal
room.light('Alarm bounce',(0,0,2),{'type':'hemisphere','color':'#ff7b74','groundColor':'#692a2b','intensity':1.1}).parent = alarm
for n in range(4):
    angle = n*math.pi/2
    position = (4*math.cos(angle),4*math.sin(angle),3.6)
    for parent, tint, intensity in [(normal,'#f9f7f2',62),(alarm,'#ff3927',125)]:
        light = room.light('Ceiling pool',position,{'type':'point','color':tint,'intensity':intensity,'decay':2})
        light.parent = parent
for light in bpy.data.objects:
    if light.type == 'LIGHT':
        light.hide_render = light.data.color.g < 0.5
static_meshes = {}
for obj in room.root.children_recursive:
    if obj.type == 'MESH' and not obj.get('interiorState') and not obj.parent.get('interiorControl'):
        key = (obj.parent, obj.active_material)
        static_meshes.setdefault(key, []).append(obj)
for (parent, surface), meshes in static_meshes.items():
    if len(meshes) < 2:
        continue
    bpy.ops.object.select_all(action='DESELECT')
    for obj in meshes:
        bpy.context.view_layer.objects.active = obj
        for modifier in list(obj.modifiers):
            if modifier.type == 'BEVEL':
                modifier.segments = 2
            bpy.ops.object.modifier_apply(modifier=modifier.name)
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    meshes[0].name = f'{parent.name} {surface.name}'
room.scene.view_settings.exposure = -0.6
room.finish(samples=12)
