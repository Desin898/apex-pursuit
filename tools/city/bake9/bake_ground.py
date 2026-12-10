"""
Apex Pursuit, Phase 10B: the overnight Blender job for Tokyo's GROUND light.

For each 512 m chunk (nearest the start first), Cycles bakes the light that falls on the roads and
pavements, as one top-down map per chunk (1024 x 1024, half a metre per pixel):
  night - street lamps, lit shopfronts, signs, vending machines and paper lanterns, with the
          shadows the buildings cast and the light bounced off the walls
  sky   - an evenly lit sky: the street darkens between tall buildings and under bridges
Saved as out/ground/gl_<x>_<z>.png (RGB = night light, sqrt(light / 8); A = sky light, sqrt(light / 1.5)).

  blender -b --factory-startup --python bake_ground.py -- bake [first] [last] [sky samples] [night samples] [size]
  blender -b --factory-startup --python bake_ground.py -- one <chunk x> <chunk z> [sky samples] [night samples] [size]

Needs bake_v2.py next to it (the city, materials and street lamps come from there) and
data/v2/glow_<x>_<z>.npy (vending machines and lanterns, made by place_props.py).
Runs again after a crash or a reboot and carries on where it stopped (done chunks are skipped).
"""
import os, sys, time, math

HERE = os.path.dirname(os.path.abspath(__file__))
# reuse everything in bake_v2.py except its own main part
_src = open(os.path.join(HERE, 'bake_v2.py'), encoding='utf-8').read()
_src = _src.split("\nif MODE == 'preview':")[0]
_args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
exec(compile(_src, 'bake_v2.py', 'exec'), globals())
import bpy
import numpy as np

GOUT = os.path.join(OUT, 'ground')
os.makedirs(GOUT, exist_ok=True)
CH = 512.0
LAMP_W = float(os.environ.get('APEX_LAMPW', '3000'))


def glow_lights(cx, cz):
    """vending machines (a cool white panel on the front) and paper lanterns (a warm red point)"""
    sc = bpy.context.scene
    n = 0
    for dx in (-1, 0, 1):
        for dz in (-1, 0, 1):
            fn = os.path.join(DATA, f'glow_{cx + dx}_{cz + dz}.npy')
            if not os.path.exists(fn):
                continue
            for kind, x, y, z, yaw in np.load(fn):
                x += (cx + dx) * CH
                z += (cz + dz) * CH
                if kind == 0:  # vending machine: front face at +z (local), 1.0 x 1.83 m
                    fx, fz = math.sin(yaw), math.cos(yaw)
                    ld = bpy.data.lights.new('vend', 'AREA')
                    ld.shape = 'RECTANGLE'
                    ld.size, ld.size_y = 0.9, 1.6
                    ld.energy = 40
                    ld.color = (0.88, 0.94, 1.0)
                    lo = bpy.data.objects.new('vend', ld)
                    lo.location = (x + fx * 0.4, -(z + fz * 0.4), y + 0.95)
                    # an area light shines down its -Z: turn it to face out of the machine, level
                    lo.rotation_euler = (math.pi / 2, 0, math.atan2(fx, fz) + math.pi)
                else:  # lantern
                    ld = bpy.data.lights.new('lant', 'POINT')
                    ld.energy = 14
                    ld.color = (1.0, 0.38, 0.22)
                    ld.shadow_soft_size = 0.2
                    lo = bpy.data.objects.new('lant', ld)
                    lo.location = (x, -z, y)
                sc.collection.objects.link(lo)
                n += 1
    return n


def lower_covered_lamps(sc):
    """a lamp whose head is in or above an expressway deck (the street runs under it) would light
    nothing below: put its light just under whatever is over the pavement there"""
    from mathutils import Vector
    dg = bpy.context.evaluated_depsgraph_get()
    n = 0
    for o in sc.objects:
        if o.type != 'LIGHT' or not o.name.startswith('lamp'):
            continue
        base = o.location.copy()
        base.z -= 7.6 - 1.0  # one metre above the pavement
        hit, loc, nrm, idx, ob, mw = sc.ray_cast(dg, base, Vector((0, 0, 1)), distance=12.0)
        if hit and loc.z < o.location.z + 1.5:
            z = max(base.z + 2.5, loc.z - 0.6)
            if z < o.location.z - 0.05 or loc.z <= o.location.z:
                o.location.z = z
                n += 1
    return n


def ground_target(cx, cz):
    """the chunk's own ground, with a top-down UV over the 512 m square"""
    ob = bpy.data.objects.get('ground00')
    if ob is None:
        return None
    me = ob.data
    # some ground triangles (kerbs, road strips) are stored upside down: they would see the sky from
    # below and never the lamps above. Turn every one to face up.
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    nflip = 0
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
            nflip += 1
    bm.to_mesh(me)
    bm.free()
    me.update()
    V = np.zeros(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', V)
    V = V.reshape(-1, 3)
    li = np.zeros(len(me.loops), np.int32)
    me.loops.foreach_get('vertex_index', li)
    gx = V[li, 0]
    gz = -V[li, 1]
    uv = np.stack([(gx - cx * CH) / CH, (gz - cz * CH) / CH], -1)
    lay = me.uv_layers.new(name='gl')
    lay.data.foreach_set('uv', uv.astype(np.float32).ravel())
    me.uv_layers.active = lay
    return ob


def bake_ground(cx, cz, s_sky, s_night, size, s_lamps=0, kinds=('sky', 'lamps', 'glow')):
    """three passes: sky; the street lamps alone (sharp pools); the shops, signs, vending machines
    and lanterns (soft light). Cycles shares its samples between all the lights it aims at, so the
    lamps' pools stay clean only when they are baked on their own."""
    t0 = time.time()
    res = {}
    for kind in kinds:
        night = kind != 'sky'
        clear()
        sc = bpy.context.scene
        dev = gpu_setup(sc)
        r = build_scene(cx, cz, night, False)
        if r is None:
            return False
        nglow = 0
        if kind == 'lamps':
            for o in sc.objects:
                if o.type == 'LIGHT' and o.name.startswith('lamp'):
                    o.data.energy = LAMP_W
            nlow = lower_covered_lamps(sc)
            if nlow:
                log(f'ground {cx}_{cz}: {nlow} lamps under a deck lowered')
            for m in bpy.data.materials:
                b = m.node_tree.nodes.get('Principled BSDF') if m.node_tree else None
                if b:
                    b.inputs['Emission Strength'].default_value = 0.0
        elif kind == 'glow':
            for o in [o for o in sc.objects if o.type == 'LIGHT' and o.name.startswith('lamp')]:
                bpy.data.objects.remove(o)
            nglow = glow_lights(cx, cz)
            # the glowing glass and signs light the street through the rays that bounce into them
            for m in bpy.data.materials:
                try:
                    m.cycles.emission_sampling = 'NONE'
                except Exception:
                    pass
        world(night, False)
        ob = ground_target(cx, cz)
        if ob is None:
            log(f'ground {cx}_{cz}: no ground')
            open(os.path.join(GOUT, f'done_{cx}_{cz}.txt'), 'w').write('no ground\n')
            return True
        sc.cycles.samples = {'sky': s_sky, 'lamps': s_lamps or s_night * 2, 'glow': s_night}[kind]
        sc.cycles.max_bounces = 3
        sc.cycles.diffuse_bounces = 2
        sc.render.bake.use_pass_color = False
        img = bpy.data.images.new('gl', size, size, float_buffer=True, alpha=False)
        for m in ob.data.materials:
            nt = m.node_tree
            n = nt.nodes.new('ShaderNodeTexImage')
            n.image = img
            uvn = nt.nodes.new('ShaderNodeUVMap')
            uvn.uv_map = 'gl'
            nt.links.new(uvn.outputs['UV'], n.inputs['Vector'])
            nt.nodes.active = n
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=4, use_clear=True)
        res[kind] = np.array(img.pixels[:], np.float32).reshape(size, size, 4)[..., :3]
        log(f'ground {cx}_{cz}', kind, dev, f'{nglow} glows' if nglow else '', f'{time.time() - t0:.0f}s')
    if len(res) < 3:
        return res
    sky = res['sky'].mean(-1)
    nl = res['lamps'] + res['glow']
    # the raw passes too (float, for the Godot version)
    np.savez_compressed(os.path.join(GOUT, f'raw_{cx}_{cz}.npz'), sky=sky.astype(np.float16), lamps=res['lamps'].astype(np.float16), glow=res['glow'].astype(np.float16))
    rgba = np.concatenate([np.sqrt(np.clip(nl / 8.0, 0, 1)), np.sqrt(np.clip(sky / 1.5, 0, 1))[..., None]], -1)
    img = bpy.data.images.new('save', size, size, alpha=True)
    img.pixels.foreach_set(rgba.astype(np.float32).ravel())
    img.filepath_raw = os.path.join(GOUT, f'gl_{cx}_{cz}.png')
    img.file_format = 'PNG'
    img.save()
    open(os.path.join(GOUT, f'done_{cx}_{cz}.txt'), 'w').write(f'v2 {time.time() - t0:.0f}s\n')
    return True


mode = _args[0] if _args else 'bake'
if __name__ != '__main__':
    mode = 'none'
if mode == 'one':
    cx, cz = int(_args[1]), int(_args[2])
    s_sky = int(_args[3]) if len(_args) > 3 else 32
    s_night = int(_args[4]) if len(_args) > 4 else 64
    size = int(_args[5]) if len(_args) > 5 else 1024
    s_lamps = int(_args[6]) if len(_args) > 6 else 0
    bake_ground(cx, cz, s_sky, s_night, size, s_lamps)
elif mode == 'bake':
    first = int(_args[1]) if len(_args) > 1 else 0
    last = int(_args[2]) if len(_args) > 2 else 99999
    s_sky = int(_args[3]) if len(_args) > 3 else 32
    s_night = int(_args[4]) if len(_args) > 4 else 64
    size = int(_args[5]) if len(_args) > 5 else 1024
    s_lamps = int(_args[6]) if len(_args) > 6 else 0
    order = INDEX.get('order') or [c['c'] for c in INDEX['chunks']]
    for i, (cx, cz) in enumerate(order):
        if i < first or i > last:
            continue
        fd = os.path.join(GOUT, f'done_{cx}_{cz}.txt')
        if os.path.exists(fd):
            t = open(fd).read()
            if 'v2' in t or 'no ground' in t:
                continue
        try:
            bake_ground(cx, cz, s_sky, s_night, size, s_lamps)
        except Exception as e:
            log('FAILED ground', cx, cz, repr(e))
    log('ground batch done', first, last)
