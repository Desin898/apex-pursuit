"""5D.1 police prep: glTF → a .blend that tools/car-import/convert.py understands.
   blender -b --python prep.py -- in.gltf out.blend --scale S [--info]
 - applies scale and transforms, drops armatures
 - finds the wheel parts by material, splits them into loose pieces and regroups them per corner:
   tyre_FL rim_FL brake_FL caliper_FL ... (front = -Y after import, checked from the headlights)
 - gives the light bar faces their own materials by side: polred (left), polblue (right)
"""
import bpy, bmesh, sys, re, json
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]
src, out = a[0], a[1]
S = float(a[a.index('--scale') + 1]) if '--scale' in a else 1.0
cfg = json.loads(a[a.index('--cfg') + 1]) if '--cfg' in a else {}
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
bpy.context.view_layer.update()
for o in list(bpy.data.objects):
    if o.type != 'MESH':
        continue
    o.data = o.data.copy() if o.data.users > 1 else o.data
    o.data.transform(o.matrix_world)
    o.data.transform(__import__('mathutils').Matrix.Scale(S, 4))
for o in list(bpy.data.objects):
    if o.type != 'MESH':
        bpy.data.objects.remove(o, do_unlink=True)
for o in bpy.data.objects:
    o.parent = None
    o.matrix_world = __import__('mathutils').Matrix.Identity(4)
bpy.context.view_layer.update()

def mats(o):
    return [s.material.name if s.material else '' for s in o.material_slots]
def center(o):
    vs = [v.co for v in o.data.vertices]
    return sum(vs, Vector()) / max(1, len(vs))
def bb(objs):
    mn = Vector((1e9,) * 3); mx = Vector((-1e9,) * 3)
    for o in objs:
        for v in o.data.vertices:
            mn = Vector(map(min, mn, v.co)); mx = Vector(map(max, mx, v.co))
    return mn, mx

drop = re.compile(cfg.get('drop', '^$'), re.I)
for o in list(bpy.data.objects):
    if drop.search(o.name) or any(drop.search(m) for m in mats(o)):
        bpy.data.objects.remove(o, do_unlink=True)
objs = list(bpy.data.objects)
mn, mx = bb(objs)
C = (mn + mx) / 2
print('SIZE', [round(x, 3) for x in (mx - mn)], 'MIN', [round(x, 3) for x in mn])

# the wheel parts: by material name
WP = {k: re.compile(v, re.I) for k, v in cfg['wheel'].items()}
def kind_of(o):
    ms = ' '.join(mats(o)) + ' ' + o.name
    for k, r in WP.items():
        if r.search(ms):
            return k
    return None
parts = {}
for o in list(bpy.data.objects):
    k = kind_of(o)
    if not k:
        continue
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.mesh.separate(type='LOOSE')
    for p in bpy.context.selected_objects:
        parts.setdefault(k, []).append(p)
FRONT = cfg.get('front', -1)  # -1: front is -Y
def corner(c):
    f = (c.y - C.y) * FRONT > 0
    l = (c.x - C.x) * FRONT > 0
    return ('F' if f else 'R') + ('L' if l else 'R')
groups = {}
for k, ps in parts.items():
    for p in ps:
        c = center(p)
        # pieces near the middle of the car are not wheel parts (e.g. a shared rubber trim)
        if abs(c.x - C.x) < (mx.x - mn.x) * 0.25 or c.z > mn.z + (mx.z - mn.z) * 0.55:
            p.name = 'misc_' + k
            continue
        groups.setdefault((k, corner(c)), []).append(p)
for (k, cn), ps in groups.items():
    bpy.ops.object.select_all(action='DESELECT')
    for p in ps:
        p.select_set(True)
    bpy.context.view_layer.objects.active = ps[0]
    if len(ps) > 1:
        bpy.ops.object.join()
    ps[0].name = f'{k}_{cn}'
print('WHEELS', sorted(f'{k}_{cn}:{len(ps)}' for (k, cn), ps in groups.items()))

# the light bar (and other emergency lights): faces split by side into polred / polblue
LB = re.compile(cfg.get('lightbar', '^$'), re.I)
red = bpy.data.materials.new('polred'); blue = bpy.data.materials.new('polblue')
LBZ = cfg.get('lightbarMinZ')  # 5D.2: or by height (lights that share a textured material)
LBM = re.compile(cfg.get('lightbarMat', '.*'), re.I)
def is_bar(o):
    if LB.search(o.name) or any(LB.search(m) for m in mats(o)):
        return True
    if LBZ is not None and any(LBM.search(m) for m in mats(o)):
        return min(v.co.z for v in o.data.vertices) > LBZ
    return False
for o in bpy.data.objects:
    if not is_bar(o):
        continue
    o.data.materials.append(red); o.data.materials.append(blue)
    ir, ib = len(o.data.materials) - 2, len(o.data.materials) - 1
    for poly in o.data.polygons:
        x = poly.center.x - C.x
        poly.material_index = ir if (x * FRONT > 0) else ib
    print('LIGHTBAR', o.name)
bpy.ops.wm.save_as_mainfile(filepath=out)
print('SAVED', out, len(bpy.data.objects), 'objects')
