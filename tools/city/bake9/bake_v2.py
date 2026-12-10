"""
Apex Pursuit, Phase 9: the overnight Blender job for the Tokyo city v2.

For each 512 m chunk of the city (nearest the start first), Cycles bakes two light maps onto every
wall and roof:
  sky   - the light of an evenly lit sky: soft shadows in narrow streets, under balconies and awnings,
          light bounced off the neighbours (step 5, lighting, by day)
  night - the street lamps, the lit shopfronts and the signs (step 5, lighting, at night)
and saves them as PNG pages (RGB = night light, A = sky light) the game reads.

  blender -b --factory-startup --python bake_v2.py -- bake  [first] [last] [sky samples] [night samples]
  blender -b --factory-startup --python bake_v2.py -- preview <chunk x> <chunk z> <cam x> <cam z> <look x> <look z> [samples] [night]

Input : data/v2/c_*.npz, ground_*.npz, lamps_*.npy (the city v2 geometry, made by city_v2.py)
        polyhaven/tex, polyhaven/hdri          (CC0 textures and skies from polyhaven.com, for the preview)
Output: out/lm_<x>_<z>_<page>.png             (the light maps)
        out/done_<x>_<z>.txt                    (finished chunks: skipped when the job runs again)
        out/_log.txt
Runs again after a crash or a reboot and carries on where it stopped.
"""
import bpy, bmesh, os, sys, json, time, math
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DATA = os.path.join(ROOT, 'data', 'v2')
OUT = os.path.join(ROOT, 'out')
PH = os.path.join(ROOT, 'polyhaven')
os.makedirs(OUT, exist_ok=True)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
MODE = argv[0] if argv else 'bake'
LOG = os.path.join(OUT, '_log.txt')
K_WALL, K_ROOF, K_DETAIL, K_GLASS, K_AWNING, K_SIGN, K_RAIL, K_UNIT, K_SHUTTER, K_OTHER = range(10)
INDEX = json.load(open(os.path.join(DATA, 'index.json')))
MATS = INDEX['materials']
PAGE = INDEX['page']


def log(*a):
    s = time.strftime('%H:%M:%S ') + ' '.join(str(x) for x in a)
    print(s, flush=True)
    with open(LOG, 'a', encoding='utf-8') as f:
        f.write(s + '\n')


def b3(P):
    """three.js (x, y up, z) -> Blender (x, -z, y up)"""
    return np.stack([P[..., 0], -P[..., 2], P[..., 1]], -1)


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def gpu_setup(scene):
    scene.render.engine = 'CYCLES'
    if os.environ.get('APEX_CPU') == '1':
        scene.cycles.device = 'CPU'
        return 'CPU'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    dev = 'CPU'
    for kind in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL'):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            gpus = [d for d in prefs.devices if d.type == kind]
            if gpus:
                for d in prefs.devices:
                    d.use = d.type == kind
                dev = kind
                break
        except Exception:
            continue
    scene.cycles.device = 'GPU' if dev != 'CPU' else 'CPU'
    return dev


def mesh_obj(name, P, F=None, attrs=None, uvs=None, mat_index=None, mats=()):
    """a mesh from a triangle soup (n,3,3) in game space"""
    n = len(P)
    V = b3(P.reshape(-1, 3)).astype(np.float32)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(V))
    me.vertices.foreach_set('co', V.ravel())
    me.loops.add(n * 3)
    me.loops.foreach_set('vertex_index', np.arange(n * 3, dtype=np.int32))
    me.polygons.add(n)
    me.polygons.foreach_set('loop_start', np.arange(0, n * 3, 3, dtype=np.int32))
    me.polygons.foreach_set('loop_total', np.full(n, 3, np.int32))
    for nm, uv in (uvs or {}).items():
        lay = me.uv_layers.new(name=nm)
        lay.data.foreach_set('uv', uv.reshape(-1, 2).astype(np.float32).ravel())
    for nm, a in (attrs or {}).items():
        at = me.attributes.new(nm, 'FLOAT', 'FACE')
        at.data.foreach_set('value', a.astype(np.float32))
    for m in mats:
        me.materials.append(m)
    if mat_index is not None:
        me.polygons.foreach_set('material_index', mat_index.astype(np.int32))
    me.update()
    me.validate()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def load_chunk(cx, cz):
    fn = os.path.join(DATA, f'c_{cx}_{cz}.npz')
    if not os.path.exists(fn):
        return None
    d = dict(np.load(fn))
    d['P'] = d['P'].reshape(-1, 3, 3) + d['origin']
    d['F'] = d['F'].astype(np.float32).reshape(-1, 3, 2)
    d['L'] = d['L'].reshape(-1, 3, 3)
    return d


# ── materials ────────────────────────────────────────────────────────────
def mat_simple(name, col, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*col, 1)
    bsdf.inputs['Roughness'].default_value = 0.8
    if emit is not None:
        bsdf.inputs['Emission Color'].default_value = (*emit, 1)
        bsdf.inputs['Emission Strength'].default_value = strength
    return m


# rough average colours of the textures (for light bounced between buildings)
ALBEDO = [(0.72, 0.71, 0.68), (0.62, 0.55, 0.44), (0.5, 0.5, 0.48), (0.45, 0.45, 0.44), (0.58, 0.58, 0.56), (0.36, 0.22, 0.16),
          (0.55, 0.57, 0.6), (0.2, 0.25, 0.3), (0.42, 0.42, 0.41), (0.5, 0.5, 0.52), (0.45, 0.47, 0.48), (0.6, 0.58, 0.55)]
SIGN_COLS = [(1.0, 0.25, 0.4), (0.25, 0.8, 1.0), (1.0, 0.85, 0.3), (0.4, 1.0, 0.5), (1.0, 0.55, 0.2), (0.85, 0.4, 1.0)]


def tex_node(nt, name, mapping_uv, non_color=False):
    p = os.path.join(PH, 'tex', name)
    if not os.path.exists(p):
        return None
    n = nt.nodes.new('ShaderNodeTexImage')
    n.image = bpy.data.images.load(p, check_existing=True)
    if non_color:
        n.image.colorspace_settings.name = 'Non-Color'
    nt.links.new(mapping_uv, n.inputs['Vector'])
    return n


def mat_facade(i, night):
    """the preview material for a building material: its texture, tinted, with windows by floor"""
    name, ph = MATS[i]
    m = bpy.data.materials.new(f'fac_{name}')
    m.use_nodes = True
    nt = m.node_tree
    N = nt.nodes
    L = nt.links
    bsdf = N['Principled BSDF']
    uv = N.new('ShaderNodeUVMap')
    uv.uv_map = 'fac'
    scale = N.new('ShaderNodeVectorMath')
    scale.operation = 'SCALE'
    scale.inputs['Scale'].default_value = 0.5 if i != 5 else 0.7
    L.new(uv.outputs['UV'], scale.inputs[0])
    tint = N.new('ShaderNodeAttribute')
    tint.attribute_name = 'tint'
    base_rgb = None
    if ph:
        d = tex_node(nt, f'{ph}_diff_1k.jpg', scale.outputs['Vector'])
        r = tex_node(nt, f'{ph}_rough_1k.jpg', scale.outputs['Vector'], True)
        nm = tex_node(nt, f'{ph}_nor_gl_1k.jpg', scale.outputs['Vector'], True)
        if d:
            mul = N.new('ShaderNodeMix')
            mul.data_type = 'RGBA'
            mul.blend_type = 'MULTIPLY'
            mul.inputs['Factor'].default_value = 1.0
            L.new(d.outputs['Color'], mul.inputs[6])
            L.new(tint.outputs['Color'], mul.inputs[7])
            base_rgb = mul.outputs[2]
        if r:
            L.new(r.outputs['Color'], bsdf.inputs['Roughness'])
        if nm:
            nmap = N.new('ShaderNodeNormalMap')
            L.new(nm.outputs['Color'], nmap.inputs['Color'])
            L.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    # windows: a grid by floor (sh) and bay (bay), from the facade coordinates
    sep = N.new('ShaderNodeSeparateXYZ')
    L.new(uv.outputs['UV'], sep.inputs[0])
    sh = N.new('ShaderNodeAttribute')
    sh.attribute_name = 'sh'
    bay = N.new('ShaderNodeAttribute')
    bay.attribute_name = 'bay'
    iswall = N.new('ShaderNodeAttribute')
    iswall.attribute_name = 'win'

    def op(o, a, b=None, v=None):
        n = N.new('ShaderNodeMath')
        n.operation = o
        L.new(a, n.inputs[0]) if not isinstance(a, float) else n.inputs[0].__setattr__('default_value', a)
        if b is not None:
            L.new(b, n.inputs[1]) if not isinstance(b, float) else n.inputs[1].__setattr__('default_value', b)
        return n.outputs[0]

    fu = op('FRACT', op('DIVIDE', sep.outputs['X'], bay.outputs['Fac']))
    fv = op('FRACT', op('DIVIDE', sep.outputs['Y'], sh.outputs['Fac']))
    wu = op('MULTIPLY', op('GREATER_THAN', fu, 0.16), op('LESS_THAN', fu, 0.84))
    wv = op('MULTIPLY', op('GREATER_THAN', fv, 0.3), op('LESS_THAN', fv, 0.85))
    above = op('GREATER_THAN', sep.outputs['Y'], sh.outputs['Fac'])
    win = op('MULTIPLY', op('MULTIPLY', op('MULTIPLY', wu, wv), above), iswall.outputs['Fac'])
    if i == 7:
        win = op('MULTIPLY', iswall.outputs['Fac'], op('GREATER_THAN', fv, 0.06))
    glass = (0.04, 0.06, 0.08)
    mixc = N.new('ShaderNodeMix')
    mixc.data_type = 'RGBA'
    L.new(win, mixc.inputs['Factor'])
    if base_rgb is not None:
        L.new(base_rgb, mixc.inputs[6])
    else:
        mixc.inputs[6].default_value = (*ALBEDO[i], 1)
    mixc.inputs[7].default_value = (*glass, 1)
    L.new(mixc.outputs[2], bsdf.inputs['Base Color'])
    # glass: smooth and reflective
    rmix = N.new('ShaderNodeMix')
    rmix.data_type = 'FLOAT'
    L.new(win, rmix.inputs['Factor'])
    rmix.inputs[2].default_value = 0.75
    rmix.inputs[3].default_value = 0.05
    if not ph:
        L.new(rmix.outputs[0], bsdf.inputs['Roughness'])
    if night:
        # some windows lit (by a hash of the window cell)
        cu = op('FLOOR', op('DIVIDE', sep.outputs['X'], bay.outputs['Fac']))
        cv = op('FLOOR', op('DIVIDE', sep.outputs['Y'], sh.outputs['Fac']))
        h = op('FRACT', op('MULTIPLY', op('SINE', op('ADD', op('MULTIPLY', cu, 12.9898), op('MULTIPLY', cv, 78.233))), 43758.5453))
        lit = op('MULTIPLY', win, op('GREATER_THAN', h, 0.5))
        bsdf.inputs['Emission Color'].default_value = (1.0, 0.8, 0.58, 1)
        L.new(op('MULTIPLY', lit, 0.12), bsdf.inputs['Emission Strength'])
    return m


def build_scene(cx, cz, night, preview, keep=None):
    """the chunk (bake targets) and its neighbours within 160 m (shadows and bounce only)"""
    c = load_chunk(cx, cz)
    if c is None:
        return None
    sc = bpy.context.scene
    objs = {'targets': {}}
    grey = mat_simple('occ', (0.45, 0.45, 0.44))
    em_glass = mat_simple('shop_glass', (0.05, 0.06, 0.07), (1.0, 0.86, 0.62) if night else None, 1.6 if night else 0)
    em_signs = [mat_simple(f'sign{k}', col, col if night else None, 2.5 if night else 0) for k, col in enumerate(SIGN_COLS)]
    awn = mat_simple('awning', (0.5, 0.18, 0.12))
    metal = mat_simple('metal', (0.55, 0.56, 0.57))
    fac_bake = [mat_simple(f'b_{n}', ALBEDO[k]) for k, (n, _) in enumerate(MATS)]
    fac_prev = [mat_facade(k, night) for k in range(len(MATS))] if preview else None

    def add(d, tag, targets):
        K = d['K']
        mat_of_b = d['binfo'][:, 0].astype(int)
        tint = d['binfo'][:, 1:4].astype(np.float32) / 128.0
        sh = d['binfo'][:, 4].astype(np.float32) / 20.0
        seed = d['binfo'][:, 6].astype(int)
        bid = d['bid']
        bayb = 2.0 + (seed % 7) * 0.25
        bodyK = np.isin(K, [K_WALL, K_ROOF, K_DETAIL, K_RAIL, K_UNIT, K_OTHER])
        # bodies (walls, roofs, details) with one material per building material
        sel = np.nonzero(bodyK)[0]
        if len(sel):
            mats = fac_prev if preview else fac_bake
            mi = mat_of_b[bid[sel]]
            mi = np.where(K[sel] == K_ROOF, 8, mi)
            mi = np.where(np.isin(K[sel], [K_RAIL, K_UNIT]), 9, mi)
            win = (K[sel] == K_WALL).astype(np.float32)
            P = d['P'][sel]
            F = d['F'][sel]
            if targets and not preview:
                # one object per light map page: only walls and roofs are baked
                pg = d['L'][sel][:, 0, 0].astype(int)
                tgt = np.isin(K[sel], [K_WALL, K_ROOF])
                for p in np.unique(pg[tgt]):
                    s = tgt & (pg == p)
                    ob = mesh_obj(f'{tag}_page{p}', P[s], uvs={'lm': d['L'][sel][s][..., 1:], 'fac': F[s]}, mat_index=mi[s], mats=mats)
                    objs['targets'][int(p)] = ob
                s = ~tgt
                if s.any():
                    mesh_obj(f'{tag}_detail', P[s], uvs={'fac': F[s]}, mat_index=mi[s], mats=mats)
            else:
                cols = tint[bid[sel]]
                mesh_obj(f'{tag}_body', P, uvs={'fac': F, 'lm': d['L'][sel][..., 1:]}, mat_index=mi, mats=mats,
                         attrs={'sh': sh[bid[sel]], 'bay': bayb[bid[sel]], 'win': win})
                me = bpy.data.objects[f'{tag}_body'].data
                ca = me.color_attributes.new('tint', 'FLOAT_COLOR', 'CORNER')
                cc = np.repeat(np.concatenate([cols, np.ones((len(cols), 1), np.float32)], 1), 3, axis=0)
                ca.data.foreach_set('color', cc.ravel())
        # shopfront glass, shutters, awnings, signs
        for kind, mm in ((K_GLASS, [em_glass]), (K_SHUTTER, [metal]), (K_AWNING, [awn]), (K_SIGN, em_signs)):
            s = K == kind
            if not s.any():
                continue
            mi = (seed[bid[s]] % len(mm)) if len(mm) > 1 else None
            mesh_obj(f'{tag}_k{kind}', d['P'][s], uvs={'fac': d['F'][s]}, mat_index=mi, mats=mm)

    add(c, f'c{cx}_{cz}', True)
    ox, oz = c['origin'][0], c['origin'][2]
    for dx in (-1, 0, 1):
        for dz in (-1, 0, 1):
            if dx == 0 and dz == 0:
                continue
            n = load_chunk(cx + dx, cz + dz)
            if n is None:
                continue
            cen = n['P'].mean(1)
            near = (cen[:, 0] > ox - 160) & (cen[:, 0] < ox + 672) & (cen[:, 2] > oz - 160) & (cen[:, 2] < oz + 672)
            if not near.any():
                continue
            m = {k: (v[near] if k in ('P', 'K', 'F', 'L', 'bid') else v) for k, v in n.items()}
            add(m, f'n{dx}{dz}', False)
    # ground
    for dx in (-1, 0, 1):
        for dz in (-1, 0, 1):
            fn = os.path.join(DATA, f'ground_{cx + dx}_{cz + dz}.npz')
            if not os.path.exists(fn):
                continue
            g = np.load(fn)
            P = g['P'] + np.array([(cx + dx) * 512.0, 0, (cz + dz) * 512.0], np.float32)
            T = P[g['I']]
            gm = mat_simple('ground', (0.16, 0.16, 0.17))
            if preview:
                gm = ground_mat()
            mesh_obj(f'ground{dx}{dz}', T, uvs={'w': T[..., [0, 2]] * 0.25}, mats=[gm])
    # street lamps (night)
    if night:
        for dx in (-1, 0, 1):
            for dz in (-1, 0, 1):
                fn = os.path.join(DATA, f'lamps_{cx + dx}_{cz + dz}.npy')
                if not os.path.exists(fn):
                    continue
                for x, y, z, ang in np.load(fn):
                    x += (cx + dx) * 512.0
                    z += (cz + dz) * 512.0
                    # the lamp head hangs 1.6 m out over the road
                    hx, hz = x + math.sin(ang) * 1.6, z + math.cos(ang) * 1.6
                    ld = bpy.data.lights.new('lamp', 'SPOT')
                    ld.energy = 260
                    ld.color = (1.0, 0.82, 0.6)
                    ld.spot_size = math.radians(130)
                    ld.spot_blend = 0.6
                    ld.shadow_soft_size = 0.25
                    lo = bpy.data.objects.new('lamp', ld)
                    lo.location = (hx, -hz, y + 7.6)
                    sc.collection.objects.link(lo)
    return c, objs


def ground_mat():
    m = bpy.data.materials.new('asphalt')
    m.use_nodes = True
    nt = m.node_tree
    uv = nt.nodes.new('ShaderNodeUVMap')
    uv.uv_map = 'w'
    b = nt.nodes['Principled BSDF']
    d = tex_node(nt, 'asphalt_02_diff_1k.jpg', uv.outputs['UV'])
    r = tex_node(nt, 'asphalt_02_rough_1k.jpg', uv.outputs['UV'], True)
    if d:
        nt.links.new(d.outputs['Color'], b.inputs['Base Color'])
    if r:
        nt.links.new(r.outputs['Color'], b.inputs['Roughness'])
    return m


def world(night, preview):
    w = bpy.data.worlds.new('w')
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    if preview:
        fn = os.path.join(PH, 'hdri', 'kloppenheim_06_puresky_2k.hdr')
        if night:
            bg.inputs['Color'].default_value = (0.004, 0.006, 0.014, 1)
            return
        if os.path.exists(fn):
            env = w.node_tree.nodes.new('ShaderNodeTexEnvironment')
            env.image = bpy.data.images.load(fn)
            w.node_tree.links.new(env.outputs['Color'], bg.inputs['Color'])
            bg.inputs['Strength'].default_value = 0.06 if night else 1.0
            return
    bg.inputs['Color'].default_value = (0, 0, 0, 1) if night else (1, 1, 1, 1)
    bg.inputs['Strength'].default_value = 1.0


# ── bake one chunk ─────────────────────────────────────────────────────────
def bake_chunk(cx, cz, s_sky, s_night):
    t0 = time.time()
    pages = {}
    for night in (False, True):
        clear()
        sc = bpy.context.scene
        dev = gpu_setup(sc)
        r = build_scene(cx, cz, night, False)
        if r is None:
            return False
        c, objs = r
        world(night, False)
        sc.cycles.samples = s_night if night else s_sky
        sc.cycles.max_bounces = 3
        sc.cycles.diffuse_bounces = 3
        sc.render.bake.margin = 3
        sc.render.bake.use_pass_direct = True
        sc.render.bake.use_pass_indirect = True
        sc.render.bake.use_pass_color = False
        for p, ob in sorted(objs['targets'].items()):
            if p >= int(os.environ.get('APEX_MAXPAGES', '9999')):
                continue
            img = bpy.data.images.new(f'lm{p}', PAGE, PAGE, float_buffer=True, alpha=False)
            made = []
            for m in ob.data.materials:
                nt = m.node_tree
                n = nt.nodes.new('ShaderNodeTexImage')
                n.image = img
                uvn = nt.nodes.new('ShaderNodeUVMap')
                uvn.uv_map = 'lm'
                nt.links.new(uvn.outputs['UV'], n.inputs['Vector'])
                nt.nodes.active = n
                made.append((nt, n, uvn))
            ob.data.uv_layers['lm'].active = True
            bpy.ops.object.select_all(action='DESELECT')
            ob.select_set(True)
            bpy.context.view_layer.objects.active = ob
            bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=3, use_clear=True)
            px = np.array(img.pixels[:], np.float32).reshape(PAGE, PAGE, 4)[..., :3]
            pages.setdefault(p, {})['night' if night else 'sky'] = px
            # the material copies must not keep the image node for the next page
            for nt, n, uvn in made:
                nt.nodes.remove(n)
                nt.nodes.remove(uvn)
            bpy.data.images.remove(img)
        log(f'chunk {cx}_{cz}', 'night' if night else 'sky', f'{len(objs["targets"])} pages', dev, f'{time.time() - t0:.0f}s')
    # save: RGB = night light (sqrt of light / 8), A = sky light (sqrt of light / 1.5); bottom row first in Blender
    for p, d in pages.items():
        sky = d.get('sky', np.zeros((PAGE, PAGE, 3), np.float32)).mean(-1)
        nl = d.get('night', np.zeros((PAGE, PAGE, 3), np.float32))
        rgba = np.concatenate([np.sqrt(np.clip(nl / 8.0, 0, 1)), np.sqrt(np.clip(sky / 1.5, 0, 1))[..., None]], -1)
        img = bpy.data.images.new(f'save{p}', PAGE, PAGE, alpha=True)
        img.pixels.foreach_set(rgba.astype(np.float32).ravel())
        img.filepath_raw = os.path.join(OUT, f'lm_{cx}_{cz}_{p}.png')
        img.file_format = 'PNG'
        img.save()
    open(os.path.join(OUT, f'done_{cx}_{cz}.txt'), 'w').write(f'{len(pages)} pages {time.time() - t0:.0f}s\n')
    return True


def preview(cx, cz, camx, camz, lx, lz, samples, night):
    clear()
    sc = bpy.context.scene
    dev = gpu_setup(sc)
    build_scene(cx, cz, night, True)
    world(night, True)
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1280, 720
    sc.view_settings.view_transform = 'AgX'
    gy = 0.0
    g = np.load(os.path.join(DATA, f'ground_{cx}_{cz}.npz'))
    P = g['P'] + np.array([cx * 512.0, 0, cz * 512.0])
    k = np.argmin((P[:, 0] - camx) ** 2 + (P[:, 2] - camz) ** 2)
    gy = float(P[k, 1])
    cam = bpy.data.cameras.new('cam')
    cam.lens = 22
    co = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    co.location = (camx, -camz, gy + 1.6)
    d = np.array([lx - camx, -(lz - camz), 0.0])
    yaw = math.atan2(d[1], d[0]) - math.pi / 2
    co.rotation_euler = (math.radians(88), 0, yaw)
    if not night:
        sun = bpy.data.lights.new('sun', 'SUN')
        sun.energy = 3.0
        so = bpy.data.objects.new('sun', sun)
        so.rotation_euler = (math.radians(55), math.radians(15), math.radians(40))
        sc.collection.objects.link(so)
    sc.render.filepath = os.path.join(OUT, f'preview_{cx}_{cz}_{"night" if night else "day"}.png')
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    log('preview', sc.render.filepath, dev, f'{time.time() - t0:.0f}s')


if MODE == 'preview':
    cx, cz, camx, camz, lx, lz = (float(a) for a in argv[1:7])
    preview(int(cx), int(cz), camx, camz, lx, lz, int(argv[7]) if len(argv) > 7 else 64, len(argv) > 8 and argv[8] == 'night')
else:
    first = int(argv[1]) if len(argv) > 1 else 0
    last = int(argv[2]) if len(argv) > 2 else 99999
    s_sky = int(argv[3]) if len(argv) > 3 else 64
    s_night = int(argv[4]) if len(argv) > 4 else 128
    order = INDEX.get('order') or [c['c'] for c in INDEX['chunks']]
    for i, (cx, cz) in enumerate(order):
        if i < first or i > last:
            continue
        if os.path.exists(os.path.join(OUT, f'done_{cx}_{cz}.txt')):
            continue
        try:
            bake_chunk(cx, cz, s_sky, s_night)
        except Exception as e:
            log('FAILED', cx, cz, repr(e))
    log('batch done', first, last)
