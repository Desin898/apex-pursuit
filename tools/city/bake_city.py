"""
Apex Pursuit, Phase 7A: bakes soft ground shadows (ambient occlusion) for the Tokyo city map:
streets and land shaded by the buildings, raised expressways and trees round them.
(Made from bake_hanagiri.py; the Poly Haven step is skipped here.)

Run by scripts/bake_hanagiri.bat (Blender in the background, no internet needed):
  blender -b --factory-startup --python bake_hanagiri.py -- <first tile> <last tile> [samples] [px]

Input : bake/hanagiri/manifest.json + m####.bin  (the game's scenery, world space, exported from the game)
        polyhaven/hdri/*.hdr, polyhaven/tex/*      (downloaded Poly Haven CC0 assets)
Output: bake/out/ao_<tx>_<tz>.png                  (16-bit RGB: R = contact shadow (3 m), G = sky shadow (14 m))
        bake/out/tiles.json                        (tile size, pixel size, UV convention)
        polyhaven/game/...                         (2048x1024 skies, 1024 px materials)
Tiles already baked are skipped, so the .bat can simply be run again after a crash.
"""
import bpy, json, os, sys, time, math
import numpy as np
from mathutils import Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(ROOT, 'bake', 'tokyo')
OUT = os.path.join(ROOT, 'bake', 'tokyo_out')
PH = os.path.join(ROOT, 'polyhaven')
os.makedirs(OUT, exist_ok=True)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
T0 = int(argv[0]) if len(argv) > 0 else 0
T1 = int(argv[1]) if len(argv) > 1 else 9999
SAMPLES = int(argv[2]) if len(argv) > 2 else 128
PX = int(argv[3]) if len(argv) > 3 else 1024
TILE = 256.0  # metres per tile (game units)
LOG = os.path.join(OUT, '_log.txt')

def log(*a):
    s = time.strftime('%H:%M:%S ') + ' '.join(str(x) for x in a)
    print(s, flush=True)
    with open(LOG, 'a', encoding='utf-8') as f: f.write(s + '\n')

# ── game-ready copies of the Poly Haven assets (fast; done once) ─────────────
def prep_polyhaven():
    gdir = os.path.join(PH, 'game')
    if os.path.exists(os.path.join(gdir, '_done')): return
    os.makedirs(os.path.join(gdir, 'sky'), exist_ok=True); os.makedirs(os.path.join(gdir, 'tex'), exist_ok=True)
    sc = bpy.context.scene
    for fn in sorted(os.listdir(os.path.join(PH, 'hdri'))):
        if not fn.endswith('.hdr'): continue
        im = bpy.data.images.load(os.path.join(PH, 'hdri', fn)); im.scale(2048, 1024)
        im.filepath_raw = os.path.join(gdir, 'sky', fn.replace('_4k', '_2k')); im.file_format = 'HDR'; im.save()
        bpy.data.images.remove(im); log('sky', fn)
    for fn in sorted(os.listdir(os.path.join(PH, 'tex'))):
        if not fn.endswith(('.jpg', '.png')): continue
        im = bpy.data.images.load(os.path.join(PH, 'tex', fn)); im.scale(1024, 1024)
        im.filepath_raw = os.path.join(gdir, 'tex', fn.replace('_2k', '_1k').rsplit('.', 1)[0] + '.jpg'); im.file_format = 'JPEG'
        sc.render.image_settings.quality = 90
        im.save(); bpy.data.images.remove(im)
    open(os.path.join(gdir, '_done'), 'w').write('ok'); log('polyhaven prepared')

# ── scene from the game's export ─────────────────────────────────────────────
C3 = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], np.float32)  # three (x,y,z) -> blender (x,-z,y)

def to_bl(P): return P @ C3.T

def make_mesh(name, P, I, uv=None):
    me = bpy.data.meshes.new(name)
    nt = len(I) // 3
    me.vertices.add(len(P)); me.vertices.foreach_set('co', to_bl(P).ravel())
    me.loops.add(nt * 3); me.loops.foreach_set('vertex_index', I.astype(np.int32))
    me.polygons.add(nt); me.polygons.foreach_set('loop_start', np.arange(0, nt * 3, 3, dtype=np.int32))
    me.polygons.foreach_set('loop_total', np.full(nt, 3, np.int32))
    if uv is not None:
        lay = me.uv_layers.new(name='bake'); lay.data.foreach_set('uv', uv[I].ravel())
    me.update(calc_edges=True); me.validate(clean_customdata=False)
    return me

def read(e):
    b = open(os.path.join(SRC, e['file']), 'rb').read()
    P = np.frombuffer(b, np.float32, e['np'] * 3).reshape(-1, 3)
    I = np.frombuffer(b, np.uint32, e['ni'], e['np'] * 12)
    M = np.frombuffer(b, np.float32, e['nm'] * 16, e['np'] * 12 + e['ni'] * 4).reshape(-1, 16) if e['nm'] else None
    return P, I, M

def build():
    man = json.load(open(os.path.join(SRC, 'manifest.json')))
    tiles = [tuple(t) for t in json.load(open(os.path.join(SRC, 'tiles.json')))]
    occ = bpy.data.collections.new('occluders'); bpy.context.scene.collection.children.link(occ)
    lib = bpy.data.collections.new('instance_sources'); bpy.context.scene.collection.children.link(lib)
    gP, gI, base = [], [], 0
    for e in man['list']:
        P, I, M = read(e)
        if e['role'] == 'ground' and e['kind'] == 'mesh':
            gP.append(P); gI.append(I + base); base += len(P); continue
        if e['kind'] == 'mesh':
            ob = bpy.data.objects.new(f"{e['top']}_{e['id']}", make_mesh(f"m{e['id']}", P, I)); occ.objects.link(ob)
        else:
            src = bpy.data.objects.new(f"src_{e['id']}", make_mesh(f"m{e['id']}", P, I)); lib.objects.link(src)
            for k in range(len(M)):
                m3 = np.array(M[k]).reshape(4, 4).T  # three is column-major
                R = np.eye(4); R[:3, :3] = C3
                mb = Matrix((R @ m3 @ np.linalg.inv(R)).tolist())
                ob = bpy.data.objects.new(f"i{e['id']}_{k}", src.data); ob.matrix_world = mb; occ.objects.link(ob)
    lib.hide_render = True
    # ground: split by tile (each triangle to the tile holding its centre), UV = position in its tile
    P = np.concatenate(gP); I = np.concatenate(gI).reshape(-1, 3)
    cen = P[I].mean(1)
    tx = np.floor(cen[:, 0] / TILE).astype(int); tz = np.floor(cen[:, 2] / TILE).astype(int)
    key = {t: i for i, t in enumerate(tiles)}
    tid = np.array([key.get((a, b), -1) for a, b in zip(tx, tz)])
    gnd = bpy.data.collections.new('ground'); bpy.context.scene.collection.children.link(gnd)
    objs = {}
    for t, i in key.items():
        sel = np.where(tid == i)[0]
        if not len(sel): continue
        used, inv = np.unique(I[sel].ravel(), return_inverse=True)
        Pt = P[used]
        uv = np.stack([(Pt[:, 0] - t[0] * TILE) / TILE, (Pt[:, 2] - t[1] * TILE) / TILE], 1).astype(np.float32)
        ob = bpy.data.objects.new(f"tile_{t[0]}_{t[1]}", make_mesh(f"tile_{t[0]}_{t[1]}", Pt, inv.astype(np.uint32), uv)); gnd.objects.link(ob)
        objs[t] = ob
    rest = np.where(tid < 0)[0]
    if len(rest):
        used, inv = np.unique(I[rest].ravel(), return_inverse=True)
        ob = bpy.data.objects.new('ground_rest', make_mesh('ground_rest', P[used], inv.astype(np.uint32))); gnd.objects.link(ob)
    log('scene built:', len(man['list']), 'parts,', len(objs), 'ground tiles,', len(bpy.data.objects), 'objects')
    return tiles, objs

def setup_render():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for dt in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = dt; prefs.get_devices()
            for d in prefs.devices: d.use = d.type != 'CPU'
            if any(d.use for d in prefs.devices): sc.cycles.device = 'GPU'; log('device', dt); break
        except Exception as ex: log('no', dt, ex)
    sc.cycles.samples = SAMPLES
    sc.render.bake.margin = 6
    if not sc.world: sc.world = bpy.data.worlds.new('w')

def bake_tile(t, ob):
    out = os.path.join(OUT, f'ao_{t[0]}_{t[1]}.png')
    if os.path.exists(out): return False
    sc = bpy.context.scene
    res = []
    for dist in (3.0, 30.0):
        im = bpy.data.images.new(f'b{dist}', PX, PX, float_buffer=True)
        mat = bpy.data.materials.new('bake'); mat.use_nodes = True
        n = mat.node_tree.nodes.new('ShaderNodeTexImage'); n.image = im; mat.node_tree.nodes.active = n
        ob.data.materials.clear(); ob.data.materials.append(mat)
        sc.world.light_settings.distance = dist
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type='AO', margin=6, use_clear=True)
        res.append(np.array(im.pixels[:], np.float32).reshape(PX, PX, 4)[:, :, 0].copy())
        bpy.data.images.remove(im); bpy.data.materials.remove(mat)
    o = bpy.data.images.new('o', PX, PX, alpha=False, float_buffer=True)
    px = np.ones((PX, PX, 4), np.float32); px[:, :, 0] = res[0]; px[:, :, 1] = res[1]; px[:, :, 2] = 0.5 * (res[0] + res[1])
    o.pixels.foreach_set(px.ravel())
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'; sc.view_settings.exposure = 0; sc.view_settings.gamma = 1
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_depth = '16'; sc.render.image_settings.color_mode = 'RGB'
    o.filepath_raw = out; o.file_format = 'PNG'; o.save_render(out); bpy.data.images.remove(o)
    return True

def main():
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    tiles, objs = build(); setup_render()
    json.dump({'tile_m': TILE, 'px': PX, 'tiles': [list(t) for t in tiles],
               'uv': 'u=(x - tx*tile)/tile, v=(z - tz*tile)/tile in game coords (x, z); PNG top row is v=1',
               'encoding': '16-bit PNG, sRGB-encoded (load as an sRGB texture)', 'channels': 'R: occlusion within 3 m (contact shadows), G: within 30 m (street canyons), B: average; 1 = open'},
              open(os.path.join(OUT, 'tiles.json'), 'w'), indent=1)
    order = [t for t in tiles if t in objs]
    for i, t in enumerate(order):
        if i < T0 or i > T1: continue
        a = time.time()
        if bake_tile(t, objs[t]): log(f'tile {i + 1}/{len(order)} {t} baked in {time.time() - a:.0f} s')
    log(f'run {T0}-{T1} finished in {(time.time() - t0) / 60:.1f} min')

main()
