"""Phase 9: glTF car (e.g. from Sketchfab) → a .blend that convert.py understands, with no hand work
on the model:
  blender -b --python prep9.py -- scene.gltf out.blend --cfg '{"length": 4.63, "tyre": "tire|tyre", "rear": "red_glass"}'

 - applies every transform, drops empties, armatures and the parts named in "drop" (e.g. a display sphere)
 - turns the car so it is long along Y, front towards -Y (the rear is where the "rear" materials sit,
   the tail lights), and scales it to its real length ("length", metres) if it isn't already in metres
 - finds the four wheels from the tyre faces ("tyre" = a material pattern), then takes every face that
   lies inside a wheel's cylinder out of the body: the callipers ("caliper" material pattern) into
   brake_FL … (they steer but don't spin), everything else into tyre_FL … (tyre, rim, disc, bolts: spin)
"""
import bpy, bmesh, sys, re, json, math
import numpy as np
from mathutils import Matrix, Vector

a = sys.argv[sys.argv.index('--') + 1:]
src, out = a[0], a[1]
cfg = json.loads(a[a.index('--cfg') + 1]) if '--cfg' in a else {}
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
bpy.context.view_layer.update()

def mats(o):
    return [s.material.name if s.material else '' for s in o.material_slots]

drop = re.compile(cfg.get('drop', r'^(Icosphere|Plane|shadow)'), re.I)
for o in list(bpy.data.objects):
    if o.type != 'MESH' or len(o.data.polygons) == 0:
        continue
    if o.data.users > 1:
        o.data = o.data.copy()
    o.data.transform(o.matrix_world)
for o in list(bpy.data.objects):
    if o.type != 'MESH' or len(o.data.polygons) == 0 or drop.search(o.name) or any(drop.search(m) for m in mats(o)):
        bpy.data.objects.remove(o, do_unlink=True)
for o in bpy.data.objects:
    o.parent = None
    o.matrix_world = Matrix.Identity(4)
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    pass
bpy.context.view_layer.update()
objs = [o for o in bpy.data.objects if o.type == 'MESH']

def verts(o):
    v = np.empty(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get('co', v)
    return v.reshape(-1, 3)

def all_bounds():
    V = np.concatenate([verts(o) for o in objs])
    return V.min(0), V.max(0)

def xform(M):
    for o in objs:
        o.data.transform(M)

mn, mx = all_bounds()
size = mx - mn
# long along Y
if size[0] > size[1]:
    xform(Matrix.Rotation(math.pi / 2, 4, 'Z'))
mn, mx = all_bounds()
size = mx - mn
# the up axis: the smallest extent should be Z (glTF imports are Z up already)
L = float(size[1])
want = float(cfg.get('length', 4.6))
if not (3.3 < L < 5.6) or cfg.get('force_scale'):
    s = want / L
    xform(Matrix.Scale(s, 4))
    print('SCALE', round(s, 5))
mn, mx = all_bounds()
C = (mn + mx) / 2
xform(Matrix.Translation(Vector((-C[0], -C[1], -mn[2]))))
mn, mx = all_bounds()

# faces with a material matching a pattern (world positions of their vertices)
def faces_by_mat(pat):
    r = re.compile(pat, re.I)
    pts = []
    for o in objs:
        ms = mats(o)
        hit = [i for i, m in enumerate(ms) if r.search(m)]
        if not hit:
            continue
        V = verts(o)
        for p in o.data.polygons:
            if p.material_index in hit:
                pts.append(V[list(p.vertices)].mean(0))
    return np.array(pts) if pts else np.zeros((0, 3))

# the front: the tail lights are at the back
rear = faces_by_mat(cfg.get('rear', r'(red_glass|red_light|tail|tl_|rouge|rear_glass)'))
if len(rear) and rear[:, 1].mean() < 0:
    xform(Matrix.Rotation(math.pi, 4, 'Z'))
    print('TURNED (rear was at -Y)')
elif not len(rear):
    if cfg.get('front') == '+y':
        xform(Matrix.Rotation(math.pi, 4, 'Z'))
    print('NO REAR LIGHTS FOUND: front kept at', cfg.get('front', '-y'))
mn, mx = all_bounds()

# ── wheels ───────────────────────────────────────────────────────────────
tyre_pts = []
r = re.compile(cfg['tyre'], re.I)
for o in objs:
    ms = mats(o)
    hit = [i for i, m in enumerate(ms) if r.search(m)]
    if not hit:
        continue
    V = verts(o)
    mi = np.empty(len(o.data.polygons), np.int32)
    o.data.polygons.foreach_get('material_index', mi)
    sel = np.isin(mi, hit)
    for p in np.nonzero(sel)[0]:
        tyre_pts.append(V[list(o.data.polygons[int(p)].vertices)])
T = np.concatenate(tyre_pts)
T = T[T[:, 2] < mn[2] + (mx[2] - mn[2]) * 0.6]
wheels = {}
for k, (fy, lx) in {'FL': (-1, 1), 'FR': (-1, -1), 'RL': (1, 1), 'RR': (1, -1)}.items():
    # front = -Y; left = +X when facing -Y
    s = T[(np.sign(T[:, 1]) == fy) & (np.sign(T[:, 0]) == lx)]
    if len(s) < 10:
        sys.exit(f'no tyre found at {k}')
    lo, hi = s.min(0), s.max(0)
    c = (lo + hi) / 2
    wheels[k] = dict(c=c, r=float(hi[2] - lo[2]) / 2, hw=float(hi[0] - lo[0]) / 2)
    print('WHEEL', k, np.round(c, 3), 'r', round(wheels[k]['r'], 3), 'w', round(wheels[k]['hw'] * 2, 3))

cal = re.compile(cfg.get('caliper', r'(calip|callip)'), re.I)
inner = float(cfg.get('inner', 0.12))  # how far inboard of the tyre the brake parts reach
new = {}
for o in list(objs):
    V = verts(o)
    if not len(V):
        continue
    inside = np.full(len(V), -1, np.int8)
    for ki, (k, w) in enumerate(wheels.items()):
        c = w['c']
        dx = (V[:, 0] - c[0]) * np.sign(c[0])  # + outward
        rad = np.hypot(V[:, 1] - c[1], V[:, 2] - c[2])
        m = (dx < w['hw'] + 0.04) & (dx > -w['hw'] - inner) & (rad < w['r'] * 1.03)
        inside[m] = ki
    if (inside < 0).all():
        continue
    ms = mats(o)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.faces.ensure_lookup_table()
    groups = {}
    for f in bm.faces:
        ks = {int(inside[v.index]) for v in f.verts}
        if len(ks) == 1 and -1 not in ks:
            k = list(wheels)[ks.pop()]
            m = ms[f.material_index] if f.material_index < len(ms) else ''
            part = 'brake' if cal.search(m) else 'tyre'
            groups.setdefault((part, k), []).append(f.index)
    bm.free()
    if not groups:
        continue
    taken = set(i for v in groups.values() for i in v)
    for (part, k), idx in groups.items():
        bm2 = bmesh.new()
        bm2.from_mesh(o.data)
        bm2.faces.ensure_lookup_table()
        keep = set(idx)
        bmesh.ops.delete(bm2, geom=[f for f in bm2.faces if f.index not in keep], context='FACES')
        me = o.data.copy()
        bm2.to_mesh(me)
        bm2.free()
        ob = bpy.data.objects.new(f'{part}_{k}_{o.name}', me)
        bpy.context.scene.collection.objects.link(ob)
        new.setdefault((part, k), []).append(ob)
    bm3 = bmesh.new()
    bm3.from_mesh(o.data)
    bm3.faces.ensure_lookup_table()
    bmesh.ops.delete(bm3, geom=[f for f in bm3.faces if f.index in taken], context='FACES')
    bm3.to_mesh(o.data)
    bm3.free()
    if len(o.data.polygons) == 0:
        bpy.data.objects.remove(o, do_unlink=True)

for (part, k), obs in new.items():
    bpy.ops.object.select_all(action='DESELECT')
    for ob in obs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1:
        bpy.ops.object.join()
    j = bpy.context.view_layer.objects.active
    j.name = f'{part}_{k}'
    j.data.name = j.name
print('PARTS', sorted(o.name for o in bpy.data.objects if re.match(r'^(tyre|brake)_', o.name)))
mn, mx = all_bounds() if False else (None, None)
bpy.ops.wm.save_as_mainfile(filepath=out)
print('SAVED', out, len(bpy.data.objects), 'objects')
