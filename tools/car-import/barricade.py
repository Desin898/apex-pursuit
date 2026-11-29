"""5D.2: the breakable roadblock barricade: glTF → a .glb of pieces (piece_00 …), metres, +y up,
long axis along x, the base on y = 0, and a .json with each piece's centre.
   blender -b --python barricade.py -- in.gltf out.glb [--ratio 0.25] [--pieces 12]
The loose parts (planks, posts, lamps, brackets) are grouped by where they sit, so each group
flies off on its own when the barricade is smashed."""
import bpy, bmesh, sys, json, math
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]
src, out = a[0], a[1]
RATIO = float(a[a.index('--ratio') + 1]) if '--ratio' in a else 0.25
NP = int(a[a.index('--pieces') + 1]) if '--pieces' in a else 12
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
bpy.context.view_layer.update()
for o in list(bpy.data.objects):
    if o.type != 'MESH':
        continue
    o.data = o.data.copy() if o.data.users > 1 else o.data
    o.data.transform(o.matrix_world)
for o in list(bpy.data.objects):
    if o.type != 'MESH':
        bpy.data.objects.remove(o, do_unlink=True)
for o in bpy.data.objects:
    o.parent = None
    o.matrix_world = __import__('mathutils').Matrix.Identity(4)
# thin out, then split into loose parts
for o in list(bpy.data.objects):
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = RATIO
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier='d')
bpy.ops.object.select_all(action='SELECT')
bpy.context.view_layer.objects.active = bpy.data.objects[0]
bpy.ops.mesh.separate(type='LOOSE')
objs = [o for o in bpy.data.objects if o.type == 'MESH' and len(o.data.vertices)]
def cen(o):
    return sum((v.co for v in o.data.vertices), Vector()) / len(o.data.vertices)
mn = Vector((min(min(v.co[i] for v in o.data.vertices) for o in objs) for i in range(3)))
mx = Vector((max(max(v.co[i] for v in o.data.vertices) for o in objs) for i in range(3)))
print('SIZE', [round(x, 3) for x in (mx - mn)], 'loose', len(objs))
# group by position: a grid along the long axis (x) and up (z)
nx = max(2, NP // 3)
groups = {}
for o in objs:
    c = cen(o)
    gx = min(nx - 1, int((c.x - mn.x) / max(1e-6, mx.x - mn.x) * nx))
    gz = min(2, int((c.z - mn.z) / max(1e-6, mx.z - mn.z) * 3))
    groups.setdefault((gx, gz), []).append(o)
pieces = []
for k, (key, ps) in enumerate(sorted(groups.items())):
    bpy.ops.object.select_all(action='DESELECT')
    for p in ps:
        p.select_set(True)
    bpy.context.view_layer.objects.active = ps[0]
    if len(ps) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = 'piece_%02d' % k
    pieces.append(o)
# base on the ground, centred
off = Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z))
meta = {'size': [mx.x - mn.x, mx.z - mn.z, mx.y - mn.y], 'pieces': {}}
for o in pieces:
    o.data.transform(__import__('mathutils').Matrix.Translation(-off))
    c = cen(o)
    # move each piece's origin to its own centre, so it can spin about it
    o.data.transform(__import__('mathutils').Matrix.Translation(-c))
    o.location = c
    meta['pieces'][o.name] = [round(c.x, 4), round(c.z, 4), round(-c.y, 4)]
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in pieces)
print('PIECES', len(pieces), 'tris', tris)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True)
json.dump(meta, open(out.replace('.glb', '.json'), 'w'))
print('SAVED', out)
