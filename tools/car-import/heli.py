"""5D.1: the police helicopter for Air One: glTF → one .glb with three parts (body, rotor, tail) and a .json of
the rotor hubs. blender -b --python tools/car-import/heli.py -- scene.gltf out/ec135.glb ; then node tools/car-import/pack-heli.mjs out/ec135.glb"""
import bpy, sys, json
from mathutils import Vector, Matrix
a = sys.argv[sys.argv.index('--') + 1:]
src, out = a[0], a[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
bpy.context.view_layer.update()
# bake transforms, note which part each mesh belongs to by its parent's name
part = {}
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    p = o.parent; nm = ''
    while p is not None:
        if p.name.startswith(('blade_tail', 'blade_0', 'spot', 'turbine')): nm = p.name; break
        p = p.parent
    part[o.name] = 'tail' if nm.startswith('blade_tail') else 'rotor' if nm.startswith('blade_0') else 'body'
    o.data = o.data.copy() if o.data.users > 1 else o.data
    o.data.transform(o.matrix_world)
for o in list(bpy.data.objects):
    if o.type != 'MESH': bpy.data.objects.remove(o, do_unlink=True)
for o in bpy.data.objects:
    o.parent = None; o.matrix_world = Matrix.Identity(4)
# no cabin interior (it is only seen from far off)
for o in list(bpy.data.objects):
    if any(s.material and s.material.name == 'interior' for s in o.material_slots):
        bpy.data.objects.remove(o, do_unlink=True)
def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    j = bpy.context.view_layer.objects.active; j.name = name; j.data.name = name
    return j
groups = {}
for o in bpy.data.objects: groups.setdefault(part[o.name], []).append(o)
J = {k: join(v, k) for k, v in groups.items()}
def dec(o, r):
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = r; m.use_collapse_triangulate = True
    with bpy.context.temp_override(object=o, active_object=o): bpy.ops.object.modifier_apply(modifier='d')
dec(J['body'], 0.33); dec(J['rotor'], 0.35); dec(J['tail'], 0.5)
def bb(o):
    vs = [v.co for v in o.data.vertices]
    mn = Vector(map(min, *[(v.x, v.y, v.z) for v in vs])); mx = Vector(map(max, *[(v.x, v.y, v.z) for v in vs]))
    return mn, mx
meta = {}
# pivots: the rotor hubs at their bounding-box centres
for k in ('rotor', 'tail'):
    mn, mx = bb(J[k]); c = (mn + mx) / 2
    J[k].data.transform(Matrix.Translation(-c)); J[k].location = c
    meta[k] = [round(c.x, 4), round(c.z, 4), round(-c.y, 4)]  # glTF: x, y(up)=z, z=-y
mn, mx = bb(J['body'])
meta['size'] = [round(x, 3) for x in (mx - mn)]
meta['tris'] = {k: len(o.data.polygons) for k, o in J.items()}
print('META', json.dumps(meta))
json.dump(meta, open(out.replace('.glb', '.json'), 'w'))
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True)
