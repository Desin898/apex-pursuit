"""
Apex Pursuit, Phase 9A: builds the Tokyo city v2 geometry chunk by chunk (512 m), for the game and
for the overnight Blender bake.

  python city_v2.py <work dir> <out dir> [chunks, e.g. -3_2,-2_2]

Reads  plt25.npz (PLATEAU 2025 buildings), tokyo4/heights.*, osm/part*.json, gameout5/city/c_*.bin
Writes <out>/v2/c_<x>_<z>.npz   per chunk: triangle soup with kinds, facade uv, light map uv,
                                material, tint, floor height, seed; light map page count
       <out>/v2/lamps_<x>_<z>.npy  street lamps (x, y, z) from the game's own chunk (for the night bake)
       <out>/v2/ground_<x>_<z>.npz the game's ground mesh of the chunk (for the bake: bounce, occlusion)
       <out>/v2/index.json
"""
import sys, os, json, glob, math, gzip, struct, time
import numpy as np
import shapely
from shapely.geometry import LineString
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import facade as fc

WORK, OUT = sys.argv[1], sys.argv[2]
ONLY = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None
CH = 512.0
DATUM = 40.1
TEXEL = 0.9      # metres per light map pixel
PAGE = 1024
os.makedirs(f'{OUT}/v2', exist_ok=True)

H = json.load(open(f'{WORK}/tokyo4/heights.json'))
G = np.fromfile(f'{WORK}/tokyo4/heights.bin', np.float16).astype(np.float32).reshape(H['nz'], H['nx'])
LAT0, LON0, KX, KZ = H['lat0'], H['lon0'], H['kx'], H['kz']
def proj(lat, lon): return (lon - LON0) * KX, -(lat - LAT0) * KZ
def ground(x, z):
    fx = (np.asarray(x) - H['x0']) / H['step']; fz = (np.asarray(z) - H['z0']) / H['step']
    j = np.clip(np.floor(fx).astype(int), 0, H['nx'] - 2); i = np.clip(np.floor(fz).astype(int), 0, H['nz'] - 2)
    u = np.clip(fx - j, 0, 1); v = np.clip(fz - i, 0, 1)
    return G[i, j] * (1 - u) * (1 - v) + G[i, j + 1] * u * (1 - v) + G[i + 1, j] * (1 - u) * v + G[i + 1, j + 1] * u * v
def ck(x, z): return int(np.floor(x / CH)), int(np.floor(z / CH))

t0 = time.time()
# ── streets (to know which facades face one) ──
lines = []
for f in sorted(glob.glob(f'{WORK}/osm/part*.json')):
    for e in json.load(open(f))['elements']:
        if e['type'] != 'way': continue
        t = e.get('tags', {})
        hw = t.get('highway')
        if not hw or hw in ('footway', 'steps', 'path', 'cycleway', 'corridor', 'elevator', 'platform', 'proposed', 'construction'): continue
        if t.get('tunnel') == 'yes' or t.get('layer', '0') not in ('0', ''): continue
        g = e.get('geometry') or []
        p = [proj(q['lat'], q['lon']) for q in g if q]
        if len(p) >= 2: lines.append(LineString(p))
roads_tree = shapely.STRtree(lines)
def near_road(x, z):
    pts = shapely.points(x, z)
    idx = roads_tree.nearest(pts)
    return shapely.distance(pts, np.array(lines, dtype=object)[idx])
print('streets', len(lines), round(time.time() - t0), 's', flush=True)

# ── the game's own chunk files (ground, lamps) ──
def game_chunk(cx, cz):
    fn = f'{WORK}/gameout5/city/c_{cx}_{cz}.bin'
    if not os.path.exists(fn): return None
    b = open(fn, 'rb').read()
    parts, o = [], 0
    while o < len(b):
        n = struct.unpack('<I', b[o:o + 4])[0]; parts.append(b[o + 4:o + 4 + n]); o += 4 + n
    meta = json.loads(parts[0]); raw = gzip.decompress(parts[1])
    out, o = {}, 0
    for name, dt, size in meta['parts']:
        a = np.frombuffer(raw, dtype=dt, count=size, offset=o); out[name] = a; o += a.nbytes
    return out
def dq(a, origin): return a.astype(np.float32) / 32 + origin

# ── PLATEAU buildings ──
D = dict(np.load(f'{WORK}/plt25.npz'))
P_all = D['P'].astype(np.float32); P_all[:, 1] -= DATUM
offs = D['prim_off']; ends = np.append(offs[1:], len(P_all)); nis = D['prim_ni']; iofs = np.concatenate([[0], np.cumsum(nis)])
II = D['I']; FL = D['floors']; US = D['use']
cent = np.zeros((len(offs), 2), np.float32)
for k in range(len(offs)):
    q = P_all[offs[k]:ends[k]]
    cent[k] = q[:, 0].mean(), q[:, 2].mean()
kx = np.floor(cent[:, 0] / CH).astype(int); kz = np.floor(cent[:, 1] / CH).astype(int)
keys = sorted(set(zip(kx.tolist(), kz.tolist())))
if ONLY: keys = [k for k in keys if f'{k[0]}_{k[1]}' in ONLY]
print('buildings', len(offs), 'chunks', len(keys), round(time.time() - t0), 's', flush=True)

index = []
for (cx, cz) in keys:
    ox, oz = cx * CH, cz * CH
    sel = np.nonzero((kx == cx) & (kz == cz))[0]
    built, charts = [], []
    for k in sel:
        I = II[iofs[k]:iofs[k + 1]].astype(np.int64).reshape(-1, 3)
        if len(I) == 0: continue
        P = P_all[offs[k]:ends[k]]
        seed = fc.h32(k, 7)
        b = fc.build(P, I, int(US[k]), int(FL[k]), seed, near_road, float(ground(cent[k, 0], cent[k, 1])))
        if b is None: continue
        # chart ids are per building: shift them into the chunk's list
        h = b['H']
        h[..., 0] = np.where(h[..., 0] >= 0, h[..., 0] + len(charts), -1)
        charts += b['charts']
        built.append(b)
    if not built: continue
    place, pages = fc.pack_charts(charts, TEXEL, PAGE)
    P = np.concatenate([b['P'] for b in built])
    Kd = np.concatenate([b['K'] for b in built])
    F = np.concatenate([b['F'] for b in built])
    L = fc.light_uv(np.concatenate([b['H'] for b in built]), charts, place, TEXEL, PAGE)
    nb = np.array([len(b['K']) for b in built])
    bid = np.repeat(np.arange(len(built)), nb)
    binfo = np.array([[b['mat'], *b['tint'], int(round(b['sh'] * 20)), b['use'], b['seed'] & 255, min(b['floors'], 255)] for b in built], np.uint8)
    base = np.array([b['base'] for b in built], np.float32)
    np.savez_compressed(f'{OUT}/v2/c_{cx}_{cz}.npz', P=(P - [ox, 0, oz]).astype(np.float32), K=Kd, F=F.astype(np.float16),
                        L=L.astype(np.float32), bid=bid.astype(np.int32), binfo=binfo, base=base, origin=np.array([ox, 0, oz], np.float32),
                        pages=np.array([pages]))
    g = game_chunk(cx, cz)
    if g is not None:
        gP = np.stack([dq(g['gP'][0::3], ox), dq(g['gP'][1::3], 0), dq(g['gP'][2::3], oz)], 1)
        np.savez_compressed(f'{OUT}/v2/ground_{cx}_{cz}.npz', P=(gP - [ox, 0, oz]).astype(np.float32), I=g['gI'].astype(np.int32).reshape(-1, 3))
        if 'lP' in g:
            l = g['lP'].reshape(-1, 4)
            lam = np.stack([dq(l[:, 0], ox) - ox, dq(l[:, 1], 0), dq(l[:, 2], oz) - oz, l[:, 3] / 1000.0], 1)
            np.save(f'{OUT}/v2/lamps_{cx}_{cz}.npy', lam.astype(np.float32))
    index.append(dict(c=[cx, cz], tris=int(len(Kd)), pages=int(pages), buildings=len(built)))
    print('chunk', cx, cz, 'buildings', len(built), 'tris', len(Kd), 'pages', pages, round(time.time() - t0), 's', flush=True)
order = sorted([c['c'] for c in index], key=lambda c: ((c[0] + 0.5) * CH + 1388.6) ** 2 + ((c[1] + 0.5) * CH - 1304.4) ** 2)
json.dump(dict(chunk=CH, texel=TEXEL, page=PAGE, chunks=index, order=order, materials=fc.MATERIALS), open(f'{OUT}/v2/index.json', 'w'))
print('done', len(index), 'chunks', sum(c['tris'] for c in index), 'tris', sum(c['pages'] for c in index), 'pages', round(time.time() - t0), 's')
