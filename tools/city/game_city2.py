"""
Apex Pursuit 7C: packs the Tokyo city for the game, in 512 m chunks (replaces game_city.py).

New in 7C:
  - the 2025 PLATEAU buildings (plateau25.py) and bridges / elevated expressways (plateau_bridges.py)
  - a 2048 px WebP atlas per chunk, filled wall by wall (UV islands cut out of the PLATEAU photos
    at one even sharpness for the chunk) instead of whole photos squeezed into cells
  - baked sky light on every building vertex (how much open sky each spot sees: street canyons and
    the foot of tall blocks go darker), worked out here from a 2 m height map of the whole city
  - per building: floor height, use (homes / shops / offices / bridge) and a random seed, for the
    lit windows and neon at night
  - concrete decks, parapets and piers for the elevated roads PLATEAU has no model of
  - street lamps along the main roads

Inputs (in <work>): tokyo4/ (ground, roads, trees, OSM buildings), plt25.npz + plt25_tex/,
brid25.npz + brid25_tex/, tokyo_ao_chunks/, osm/, game/route.json
Outputs: <out>/city/c_<cx>_<cz>.js and <out>/tokyo.data.ts
"""
import json, glob, os, sys, math, base64, io
import numpy as np
from PIL import Image, ImageDraw
import shapely
from shapely.geometry import Polygon, LineString
from shapely.ops import unary_union

WORK, OUT = sys.argv[1], sys.argv[2]
ONLY = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None  # e.g. "-3_2,-2_2" to pack a few chunks
CH = 512.0
ATLAS = 2048
DATUM = 40.1  # PLATEAU 2025 heights are above the ellipsoid; the map is above sea level
os.makedirs(f'{OUT}/city', exist_ok=True)
Image.MAX_IMAGE_PIXELS = None
H = json.load(open(f'{WORK}/tokyo4/heights.json'))
G = np.fromfile(f'{WORK}/tokyo4/heights.bin', np.float16).astype(np.float32).reshape(H['nz'], H['nx'])
LAT0, LON0, KX, KZ = H['lat0'], H['lon0'], H['kx'], H['kz']
X0, Z0 = H['x0'], H['z0']; X1 = X0 + H['step'] * (H['nx'] - 1); Z1 = Z0 + H['step'] * (H['nz'] - 1)
def proj(lat, lon): return (lon - LON0) * KX, -(lat - LAT0) * KZ
def ground(x, z):
    fx = (np.asarray(x) - H['x0']) / H['step']; fz = (np.asarray(z) - H['z0']) / H['step']
    j = np.clip(np.floor(fx).astype(int), 0, H['nx'] - 2); i = np.clip(np.floor(fz).astype(int), 0, H['nz'] - 2)
    u = np.clip(fx - j, 0, 1); v = np.clip(fz - i, 0, 1)
    return G[i, j] * (1 - u) * (1 - v) + G[i, j + 1] * u * (1 - v) + G[i + 1, j] * (1 - u) * v + G[i + 1, j + 1] * u * v
def ck(x, z): return int(np.floor(x / CH)), int(np.floor(z / CH))

chunks = {}
def C(key):
    return chunks.setdefault(key, {'gP': [], 'gI': [], 'gK': [], 'b': [], 'o': [], 'trees': [], 'walls': [], 'lamps': [], 'mk': [], 'sig': []})

# ── OSM ────────────────────────────────────────────────────────────────────
ways = {}
for f in sorted(glob.glob(f'{WORK}/osm/part*.json')):
    for e in json.load(open(f))['elements']:
        if e['type'] == 'way': ways[e['id']] = e
def pts(w):
    g = w.get('geometry') or []
    return np.array([proj(p['lat'], p['lon']) for p in g if p], np.float64) if g else np.zeros((0, 2))
def num(s):
    try: return float(str(s).split(';')[0].replace('m', '').strip())
    except Exception: return None
greens = []
for w in ways.values():
    t = w.get('tags', {})
    if t.get('leisure') in ('park', 'garden', 'pitch') or t.get('landuse') in ('grass', 'forest', 'meadow', 'cemetery') or t.get('natural') in ('wood', 'scrub', 'grassland'):
        p = pts(w)
        if len(p) >= 4:
            try:
                pg = Polygon(p).buffer(0)
                if pg.area > 50: greens.append(pg)
            except Exception: pass
green = unary_union(greens); shapely.prepare(green)

R = json.load(open(f'{WORK}/game/route.json'))
lap = np.asarray([[c[0], c[1]] for c in R['control']], float)
corridor = LineString(np.vstack([lap, lap[:1]])).buffer(8.0); shapely.prepare(corridor)
def cut_corridor(P, tri):
    """drop triangles on the race line below 5 m over the street (overpasses stay)"""
    cen = P[tri].mean(1)
    bad = shapely.contains_xy(corridor, cen[:, 0], cen[:, 2]) & (cen[:, 1] < ground(cen[:, 0], cen[:, 2]) + 5.0)
    return tri[~bad]

# ── 2 m height map of everything built (for the sky light and to keep OSM / PLATEAU apart) ──
RS = 2.0
RX = int((X1 - X0) / RS) + 1; RZ = int((Z1 - Z0) / RS) + 1
HM = np.full((RZ, RX), -1e9, np.float32)   # top of whatever is built there
OCC = np.zeros((RZ, RX), bool)             # covered by a PLATEAU building
BRID = np.zeros((RZ, RX), bool)            # covered by a PLATEAU bridge
def raster_tris(P, tri, mark=None):
    """splat triangles (surface samples ~1.5 m apart) into the height map"""
    a = P[tri[:, 0]]; b = P[tri[:, 1]]; c = P[tri[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    n = np.clip((area / 2.0).astype(int) + 1, 1, 400)
    rep = np.repeat(np.arange(len(tri)), n)
    r1 = np.random.default_rng(len(tri)).random((len(rep), 2))
    s = np.sqrt(r1[:, 0]); u = 1 - s; v = s * (1 - r1[:, 1]); w = s * r1[:, 1]
    Q = a[rep] * u[:, None] + b[rep] * v[:, None] + c[rep] * w[:, None]
    Q = np.concatenate([Q, a, b, c])
    i = np.clip(((Q[:, 2] - Z0) / RS).astype(int), 0, RZ - 1); j = np.clip(((Q[:, 0] - X0) / RS).astype(int), 0, RX - 1)
    np.maximum.at(HM, (i, j), Q[:, 1])
    if mark is not None: mark[i, j] = True

def load_pieces(path):
    D = dict(np.load(path))  # every array once (an NpzFile reads the whole array on each access)
    P = D['P'].astype(np.float32); P[:, 1] -= DATUM
    offs = D['prim_off']; ends = np.append(offs[1:], len(P)); nis = D['prim_ni']; iofs = np.concatenate([[0], np.cumsum(nis)])
    II = D['I']; UVa = D['UV']; TX = D['tex']; FL = D['floors']; US = D['use']
    out = []
    for k in range(len(offs)):
        I = II[iofs[k]:iofs[k + 1]].astype(np.int64)
        if len(I) < 3: continue
        out.append(dict(P=P[offs[k]:ends[k]], tri=I.reshape(-1, 3), UV=UVa[offs[k]:ends[k]], tex=int(TX[k]),
                        floors=int(FL[k]), use=int(US[k])))
    return out

print('loading PLATEAU', flush=True)
blds = load_pieces(f'{WORK}/plt25.npz')
brids = load_pieces(f'{WORK}/brid25.npz')
for b in blds: b['src'] = 'plt25_tex'
for b in brids: b['src'] = 'brid25_tex'
for b in blds: raster_tris(b['P'], b['tri'], OCC)
for b in brids: raster_tris(b['P'], b['tri'], BRID)
print('PLATEAU in the height map', len(blds), 'buildings', len(brids), 'bridge pieces', flush=True)
# grow the masks a little (walls sit on the edge of their footprint)
def grow(m, n):
    out = m.copy()
    for _ in range(n):
        o = out.copy(); o[1:] |= out[:-1]; o[:-1] |= out[1:]; o[:, 1:] |= out[:, :-1]; o[:, :-1] |= out[:, 1:]; out = o
    return out
OCCg = grow(OCC, 2); BRIDg = grow(BRID, 4)
def cell(x, z):
    return np.clip(((np.asarray(z) - Z0) / RS).astype(int), 0, RZ - 1), np.clip(((np.asarray(x) - X0) / RS).astype(int), 0, RX - 1)

# ── ground and trees (from the Blender scene) ───────────────────────────
man = json.load(open(f'{WORK}/tokyo4/manifest.json'))
def readbin(e):
    b = open(f"{WORK}/tokyo4/{e['file']}", 'rb').read()
    P = np.frombuffer(b, np.float32, e['np'] * 3).reshape(-1, 3)
    I = np.frombuffer(b, np.uint32, e['ni'], e['np'] * 12)
    M = np.frombuffer(b, np.float32, e['nm'] * 16, e['np'] * 12 + e['ni'] * 4).reshape(-1, 16) if e['nm'] else None
    return P, I, M
ROADY = np.full((RZ, RX), -1e9, np.float32)  # 7E: the road surface's height (for the markings)
def add_ground(P, I, kind_fn, drop_elevated=False):
    tri = I.reshape(-1, 3).astype(np.int64); cen = P[tri].mean(1)
    if drop_elevated:
        # elevated road ribbons out of the ground layer: PLATEAU's bridge models, or the decks built
        # below, carry them (a bare ribbon shows black from underneath)
        el = cen[:, 1] > ground(cen[:, 0], cen[:, 2]) + 2.5
        keep = ~el
        tri = tri[keep]; cen = cen[keep]
        # 7E: splat the road surface into ROADY (vertices and triangle centres, max per 2 m cell)
        Q = np.concatenate([P[tri].reshape(-1, 3), cen])
        ii, jj = cell(Q[:, 0], Q[:, 2])
        np.maximum.at(ROADY, (ii, jj), Q[:, 1])
    kx = np.floor(cen[:, 0] / CH).astype(int); kz = np.floor(cen[:, 2] / CH).astype(int)
    keys = kx * 4096 + kz
    for k in np.unique(keys):
        sel = keys == k; t = tri[sel]
        used, inv = np.unique(t.ravel(), return_inverse=True)
        c = C((int(kx[sel][0]), int(kz[sel][0])))
        Pu = P[used]
        c['gP'].append(Pu); c['gI'].append(inv.astype(np.uint32)); c['gK'].append(kind_fn(Pu))
osm_blds = []
for e in man['list']:
    if e['kind'] != 'mesh': continue
    if e['top'] == 'terrain':
        P, I, _ = readbin(e)
        add_ground(P, I, lambda Pu: np.where(shapely.contains_xy(green, Pu[:, 0], Pu[:, 2]), 2, 0).astype(np.uint8))
    elif e['top'] == 'roads':
        P, I, _ = readbin(e)
        add_ground(P, I, lambda Pu: np.ones(len(Pu), np.uint8), drop_elevated=True)
    elif e['top'] == 'buildings':
        # OSM buildings fill in where PLATEAU has none: keep the ones off PLATEAU's footprints
        P, I, _ = readbin(e)
        tri = I.reshape(-1, 3).astype(np.int64); cen = P[tri].mean(1)
        ci, cj = cell(cen[:, 0], cen[:, 2])
        tri = tri[~OCCg[ci, cj]]
        if len(tri):
            raster_tris(P, tri)
            osm_blds.append(dict(P=P.astype(np.float32), tri=tri, UV=None, tex=-1, floors=0, use=3, src=None))
for e in man['list']:
    if e['top'] == 'trees':
        _, _, M = readbin(e)
        for m in M:
            x, y, z, s = float(m[12]), float(m[13]), float(m[14]), float(m[5])
            C(ck(x, z))['trees'].append((x, z, s))
print('ground and trees done', len(chunks), flush=True)

# ── decks for the elevated roads PLATEAU has no model of ───────────────────────
WIDTH = {'motorway': 7.5, 'trunk': 11, 'primary': 10, 'secondary': 9, 'tertiary': 7.5, 'unclassified': 5.5, 'residential': 5.5,
         'living_street': 4.5, 'service': 3.6, 'motorway_link': 5.5, 'trunk_link': 5.5, 'primary_link': 5.5, 'secondary_link': 5, 'tertiary_link': 5}
RANK = {'motorway': 6, 'trunk': 5, 'primary': 4, 'secondary': 3, 'tertiary': 2}
def road_line(w, step=8.0):
    t = w.get('tags', {}); hw = t.get('highway')
    p = pts(w)
    if len(p) < 2: return None
    lanes = num(t.get('lanes'))
    wd = num(t.get('width')) or (lanes * 3.25 + 0.5 if lanes and hw not in ('service',) else WIDTH[hw])
    wd = float(np.clip(wd, 3, 30))
    seg = np.linalg.norm(np.diff(p, axis=0), axis=1)
    q = [p[0]]
    for k in range(1, len(p)):
        n = max(1, int(seg[k - 1] / step)); q += [p[k - 1] + (p[k] - p[k - 1]) * (s / n) for s in range(1, n + 1)]
    q = np.array(q)
    inside = (q[:, 0] > X0 - 20) & (q[:, 0] < X1 + 20) & (q[:, 1] > Z0 - 20) & (q[:, 1] < Z1 + 20)
    q = q[inside]
    if len(q) < 2: return None
    d = np.gradient(q, axis=0); d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
    return q, d, wd, hw
deckP, deckI, ndeck = [], [], 0
def box(P, tri, p0, p1):
    """append an axis-aligned box (p0, p1 corners) to P/tri lists"""
    x0, y0, z0 = p0; x1, y1, z1 = p1
    v = np.array([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]])
    f = np.array([[0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7], [4, 5, 6], [4, 6, 7]])
    tri.append(f + len(np.concatenate(P)) if P else f); P.append(v)
n_decks = 0
for w in ways.values():
    t = w.get('tags', {}); hw = t.get('highway')
    if hw not in WIDTH or t.get('tunnel') in ('yes', 'building_passage') or t.get('area') == 'yes': continue
    layer = num(t.get('layer')) or 0
    br = t.get('bridge') and t.get('bridge') != 'no'
    if not (br or layer > 0): continue
    r = road_line(w)
    if r is None: continue
    q, d, wd, _ = r
    gy = ground(q[:, 0], q[:, 1])
    y = gy + 0.08 + 0.02 * RANK.get(hw.replace('_link', ''), 1) + (max(1, layer) if br else layer) * 7.0
    ci, cj = cell(q[:, 0], q[:, 1])
    if BRIDg[ci, cj].mean() > 0.5: continue  # PLATEAU has this one
    if (y - gy).max() < 2.5: continue
    n_decks += 1
    nrm = np.stack([-d[:, 1], d[:, 0]], 1)
    Ps, Ts = [], []
    m = len(q)
    for side in (1, -1):
        e = q + nrm * (wd / 2 * side)
        # parapet (1.1 m) and the slab's edge (1.3 m below the deck)
        top = np.stack([e[:, 0], y + 1.1, e[:, 1]], 1); bot = np.stack([e[:, 0], y - 1.3, e[:, 1]], 1)
        base = sum(len(p) for p in Ps)
        Ps.append(np.concatenate([top, bot])); k = np.arange(m - 1)
        f = np.stack([k, k + m, k + 1, k + 1, k + m, k + 1 + m], 1).reshape(-1, 3)
        Ts.append((f if side > 0 else f[:, ::-1]) + base)
        # inner face of the parapet
        inner = q + nrm * ((wd / 2 - 0.3) * side)
        t2 = np.stack([inner[:, 0], y + 1.1, inner[:, 1]], 1); b2 = np.stack([inner[:, 0], y, inner[:, 1]], 1)
        base = sum(len(p) for p in Ps)
        Ps.append(np.concatenate([t2, b2])); Ts.append((f[:, ::-1] if side > 0 else f) + base)
    # the deck's top (the road) and its underside
    L = q + nrm * (wd / 2); Rr = q - nrm * (wd / 2)
    base = sum(len(p) for p in Ps)
    Ps.append(np.concatenate([np.stack([L[:, 0], y, L[:, 1]], 1), np.stack([Rr[:, 0], y, Rr[:, 1]], 1)]))
    k = np.arange(m - 1); f = np.stack([k, k + m, k + 1, k + 1, k + m, k + 1 + m], 1).reshape(-1, 3)
    Ts.append(f + base)
    base = sum(len(p) for p in Ps)
    Ps.append(np.concatenate([np.stack([L[:, 0], y - 1.3, L[:, 1]], 1), np.stack([Rr[:, 0], y - 1.3, Rr[:, 1]], 1)]))
    k = np.arange(m - 1); f = np.stack([k, k + m, k + 1, k + 1, k + m, k + 1 + m], 1).reshape(-1, 3)
    Ts.append(f[:, ::-1] + base)
    # piers every ~32 m
    for i in range(2, m - 1, 4):
        if y[i] - gy[i] < 4: continue
        cx, cz = q[i]; hw2 = min(wd * 0.25, 1.4)
        if shapely.contains_xy(corridor, cx, cz): continue  # never in the race line
        base = sum(len(p) for p in Ps)
        v = np.array([[cx - hw2, gy[i] - 0.5, cz - 1.0], [cx + hw2, gy[i] - 0.5, cz - 1.0], [cx + hw2, gy[i] - 0.5, cz + 1.0], [cx - hw2, gy[i] - 0.5, cz + 1.0]])
        v = np.concatenate([v, v + [0, y[i] - 1.3 - gy[i] + 0.5, 0]])
        fb = np.array([[0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]])
        Ps.append(v); Ts.append(fb + base)
    P = np.concatenate(Ps).astype(np.float32); T = np.concatenate(Ts).astype(np.int64)
    T = cut_corridor(P, T)
    if len(T): osm_blds.append(dict(P=P, tri=T, UV=None, tex=-1, floors=0, use=4, src=None)); raster_tris(P, T)
print('decks built for', n_decks, 'elevated roads without a PLATEAU model', flush=True)

# ── sky light per vertex ────────────────────────────────────────────────
DIRS = np.array([[math.cos(a), math.sin(a)] for a in np.linspace(0, 2 * math.pi, 12, endpoint=False)])
STEPS = np.array([2.5, 5, 10, 20, 40, 80])
def vnormals(P, tri):
    n = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]])
    N = np.zeros_like(P, dtype=np.float64)
    for k in range(3): np.add.at(N, tri[:, k], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
def skylight(P, N):
    """0..1: how much of the open sky a point sees (its side of the sky only, for walls)"""
    x = P[:, 0] + N[:, 0] * 1.0; z = P[:, 2] + N[:, 2] * 1.0; y = P[:, 1] + 0.3
    vis = np.zeros(len(P)); wsum = np.zeros(len(P))
    for dx, dz in DIRS:
        face = N[:, 0] * dx + N[:, 2] * dz
        w = np.clip(face + 0.35, 0, 1) * (1 - np.abs(N[:, 1])) + np.abs(N[:, 1])  # walls: their own half of the sky
        hmax = np.zeros(len(P))
        for s in STEPS:
            i, j = cell(x + dx * s, z + dz * s)
            hmax = np.maximum(hmax, (HM[i, j] - y) / s)
        ang = np.arctan(np.maximum(hmax, 0))
        vis += w * (1 - np.sin(ang)); wsum += w
    v = vis / np.maximum(wsum, 1e-6)
    return np.clip(v, 0, 1)

# ── buildings into chunks ──────────────────────────────────────────────
roofs = {}
def add_piece(b, idx):
    P = b['P']; tri = cut_corridor(P, b['tri'])
    if len(tri) == 0: return
    N = vnormals(P.astype(np.float64), tri)
    sky = skylight(P, N)
    ymin = float(P[:, 1].min()); ymax = float(P[:, 1].max())
    fl = b['floors']
    sh = (ymax - ymin) / fl if fl > 0 else 3.4
    sh = float(np.clip(sh, 2.6, 6.0))
    seed = (idx * 2654435761) % 251
    A = np.zeros((len(P), 4), np.uint8)
    A[:, 0] = np.round(sky * 255); A[:, 1] = b['use']; A[:, 2] = seed; A[:, 3] = int(round(sh * 20))
    # 7E: the building's own origin (base height, and the middle of its footprint), 1/8 m: the shader
    # measures windows from here (world coordinates are too big to be precise in a GPU float)
    org = np.array([round(ymin * 8), round(float(P[:, 0].mean()) * 8), round(float(P[:, 2].mean()) * 8)], np.int16)
    base = np.tile(org, (len(P), 1))
    cen = P[tri].mean(1)
    kx = np.floor(cen[:, 0] / CH).astype(int); kz = np.floor(cen[:, 2] / CH).astype(int)
    for k in np.unique(kx * 4096 + kz):
        sel = (kx * 4096 + kz) == k; t = tri[sel]
        used, inv = np.unique(t.ravel(), return_inverse=True)
        key = (int(kx[sel][0]), int(kz[sel][0]))
        piece = dict(P=P[used], I=inv.reshape(-1, 3), A=A[used], B=base[used], UV=None if b['tex'] < 0 else b['UV'][used], tex=b['tex'], src=b['src'])
        C(key)['b' if b['tex'] >= 0 else 'o'].append(piece)
        if b['use'] != 4:
            # roof-like triangles give the outline for collision
            Q = P[t]; nn = np.cross(Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0]); ln = np.linalg.norm(nn, axis=1) + 1e-9
            up = (nn[:, 1] / ln > 0.8) & (ln > 0.5) & (Q[:, :, 1].mean(1) > ground(Q[:, :, 0].mean(1), Q[:, :, 2].mean(1)) + 2.0)
            if up.any(): roofs.setdefault(key, []).append(Q[up][:, :, [0, 2]])
allb = blds + brids + osm_blds
for k, b in enumerate(allb):
    if ONLY is not None:
        cx, cz = ck(float(b['P'][:, 0].mean()), float(b['P'][:, 2].mean()))
        if not any(abs(cx - int(s.split('_')[0])) <= 1 and abs(cz - int(s.split('_')[1])) <= 1 for s in ONLY): continue
    add_piece(b, k)
    if k % 10000 == 0: print('buildings', k, '/', len(allb), flush=True)

# ── walls for collision ─────────────────────────────────────────────────
nw = 0
for key, tris in roofs.items():
    try:
        u = shapely.union_all(shapely.polygons(np.concatenate(tris))).buffer(0.4).buffer(-0.4).simplify(0.8).difference(corridor)
    except Exception:
        continue
    for g in getattr(u, 'geoms', [u]):
        if g.is_empty or g.geom_type != 'Polygon' or g.area < 20: continue
        r = np.asarray(g.exterior.coords)
        for a, b in zip(r[:-1], r[1:]):
            m = (a + b) / 2
            C(ck(m[0], m[1]))['walls'].append((a[0], a[1], b[0], b[1])); nw += 1
print('wall segments', nw, flush=True)

# ── 7E: road markings (centre lines, lane dividers, edge lines, zebra crossings) ──────────
def road_y(x, z):
    i, j = cell(x, z)
    y = ROADY[i, j]
    g = ground(x, z)
    return np.where(y > g - 1.0, y, g + 0.1) + 0.03
def stripe(c, x0, z0, x1, z1, w, col):
    """a flat quad from (x0,z0) to (x1,z1), w wide, on the road"""
    dx, dz = x1 - x0, z1 - z0; L = math.hypot(dx, dz)
    if L < 0.05: return
    nx, nz = -dz / L * w / 2, dx / L * w / 2
    xs = np.array([x0 + nx, x0 - nx, x1 - nx, x1 + nx]); zs = np.array([z0 + nz, z0 - nz, z1 - nz, z1 + nz])
    ys = road_y(xs, zs)
    C(ck((x0 + x1) / 2, (z0 + z1) / 2))['mk'].append((np.stack([xs, ys, zs], 1), col))
def dashes(q, off, dash, gap, w, col):
    """stripes along a polyline q (n,2), offset sideways by off; dash=0 for a solid line"""
    seg = np.diff(q, axis=0); L = np.linalg.norm(seg, axis=1)
    nrm = np.stack([-seg[:, 1], seg[:, 0]], 1) / np.maximum(L, 1e-6)[:, None]
    pos = 0.0
    for k in range(len(seg)):
        if L[k] < 0.1: continue
        a = q[k] + nrm[k] * off; b2 = q[k + 1] + nrm[k] * off
        if dash == 0:
            n = max(1, int(L[k] / 6))
            for t in range(n):
                p0 = a + (b2 - a) * (t / n); p1 = a + (b2 - a) * ((t + 1) / n)
                stripe(None, p0[0], p0[1], p1[0], p1[1], w, col)
            continue
        t = 0.0
        while t < L[k]:
            ph = (pos + t) % (dash + gap)
            if ph < dash:
                e = min(L[k], t + dash - ph)
                p0 = a + (b2 - a) * (t / L[k]); p1 = a + (b2 - a) * (e / L[k])
                stripe(None, p0[0], p0[1], p1[0], p1[1], w, col)
                t = e
            else:
                t += dash + gap - ph
        pos += L[k]
nm = 0
for w in ways.values():
    t = w.get('tags', {}); hw = t.get('highway')
    if hw not in WIDTH or hw in ('service', 'living_street', 'pedestrian'): continue
    if t.get('tunnel') in ('yes', 'building_passage') or t.get('area') == 'yes': continue
    if (t.get('bridge') and t.get('bridge') != 'no') or (num(t.get('layer')) or 0) != 0: continue
    r = road_line(w, step=6.0)
    if r is None: continue
    q, d, wd, _ = r
    major = hw.replace('_link', '') in ('trunk', 'primary', 'secondary')
    oneway = t.get('oneway') in ('yes', '1', '-1') or hw in ('motorway', 'motorway_link')
    lanes = int(num(t.get('lanes')) or (1 if wd < 6 else 2 if wd < 10 else 4))
    if wd >= 5.5:
        # edge lines (white, solid)
        dashes(q, wd / 2 - 0.35, 0, 0, 0.15, 0); dashes(q, -(wd / 2 - 0.35), 0, 0, 0.15, 0)
    if not oneway and wd >= 5.0:
        # the centre line: yellow and solid on main roads (no overtaking), white dashes on others
        if major: dashes(q, 0.12, 0, 0, 0.15, 1); dashes(q, -0.12, 0, 0, 0.15, 1)
        else: dashes(q, 0, 5.0, 5.0, 0.15, 0)
        per = lanes // 2
        for k in range(1, per):
            o = (wd / 2) * k / per
            dashes(q, o, 5.0, 5.0, 0.15, 0); dashes(q, -o, 5.0, 5.0, 0.15, 0)
    elif oneway and lanes >= 2:
        for k in range(1, lanes):
            dashes(q, -wd / 2 + wd * k / lanes, 5.0, 5.0, 0.15, 0)
    nm += 1
# zebra crossings: OSM's crossing ways (footway=crossing) run across the road
nz = 0
for w in ways.values():
    t = w.get('tags', {})
    if t.get('footway') != 'crossing' and t.get('highway') != 'crossing': continue
    if t.get('crossing') in ('unmarked', 'no'): continue
    p = pts(w)
    if len(p) < 2: continue
    for a2, b3 in zip(p[:-1], p[1:]):
        L = float(np.linalg.norm(b3 - a2))
        if L < 2 or L > 45: continue
        u = (b3 - a2) / L; v = np.array([-u[1], u[0]])
        for s0 in np.arange(0.5, L - 0.3, 0.9):
            c0 = a2 + u * (s0 + 0.225)
            p0 = c0 - v * 1.6; p1 = c0 + v * 1.6
            stripe(None, p0[0], p0[1], p1[0], p1[1], 0.45, 0)
        nz += 1
print('markings on', nm, 'roads,', nz, 'zebra crossings', flush=True)

# ── 7E: traffic signals at OSM's signal nodes: a pole at the kerb, the arm over the road ──
sig_nodes = {}
for f in sorted(glob.glob(f'{WORK}/osm/part*.json')):
    for e in json.load(open(f))['elements']:
        if e['type'] == 'node' and e.get('tags', {}).get('highway') == 'traffic_signals':
            sig_nodes[e['id']] = proj(e['lat'], e['lon'])
nsig = 0; done = set()
for w in ways.values():
    t = w.get('tags', {}); hw = t.get('highway')
    if hw not in WIDTH or not w.get('nodes'): continue
    if t.get('tunnel') == 'yes' or (t.get('bridge') and t.get('bridge') != 'no'): continue
    g = w.get('geometry') or []
    for k, nid in enumerate(w['nodes']):
        if nid not in sig_nodes or nid in done or k >= len(g) or not g[k]: continue
        done.add(nid)
        a0 = g[max(0, k - 1)]; a1 = g[min(len(g) - 1, k + 1)]
        if not a0 or not a1: continue
        x0, z0 = proj(a0['lat'], a0['lon']); x1, z1 = proj(a1['lat'], a1['lon'])
        L = math.hypot(x1 - x0, z1 - z0)
        if L < 0.5: continue
        tx, tz = (x1 - x0) / L, (z1 - z0) / L
        lanes = num(t.get('lanes'))
        wd = float(np.clip(num(t.get('width')) or (lanes * 3.25 + 0.5 if lanes else WIDTH[hw]), 3, 30))
        x, z = sig_nodes[nid]
        # Japan drives on the left: the pole on the left kerb, facing the oncoming traffic
        for side in (1, -1):
            px = x + (-tz) * (wd / 2 + 1.2) * side; pz = z + tx * (wd / 2 + 1.2) * side
            if shapely.contains_xy(corridor, px, pz) and shapely.distance(LineString(np.vstack([lap, lap[:1]])), shapely.points(px, pz)) < 6.5: continue
            ci, cj = cell(px, pz)
            if HM[ci, cj] > ground(px, pz) + 1.5: continue
            ang = math.atan2(tz * side, -tx * side)  # the arm points over the road
            C(ck(px, pz))['sig'].append((px, float(ground(px, pz)), pz, ang, min(wd / 2, 5.5)))
            nsig += 1
print('traffic signals', nsig, flush=True)

# ── street lamps ────────────────────────────────────────────────────────
nl = 0
for w in ways.values():
    t = w.get('tags', {}); hw = t.get('highway')
    if hw not in ('trunk', 'primary', 'secondary', 'tertiary', 'trunk_link', 'primary_link'): continue
    if t.get('tunnel') in ('yes',) or (t.get('bridge') and t.get('bridge') != 'no') or (num(t.get('layer')) or 0) != 0: continue
    r = road_line(w, step=4.0)
    if r is None: continue
    q, d, wd, _ = r
    nrm = np.stack([-d[:, 1], d[:, 0]], 1)
    for side in (1, -1):
        off = 0 if side > 0 else 4  # stagger the two sides
        for i in range(off, len(q), 8):
            p = q[i] + nrm[i] * (wd / 2 + 0.9) * side
            if shapely.contains_xy(corridor, p[0], p[1]) and shapely.distance(LineString(np.vstack([lap, lap[:1]])), shapely.points(p[0], p[1])) < 6.5: continue
            ci, cj = cell(p[0], p[1])
            if HM[ci, cj] > ground(p[0], p[1]) + 1.5: continue  # inside something
            ang = math.atan2(-nrm[i][0] * side, -nrm[i][1] * side)  # the arm reaches over the road
            C(ck(p[0], p[1]))['lamps'].append((p[0], float(ground(p[0], p[1])), p[1], ang)); nl += 1
print('street lamps', nl, flush=True)

# ── pack ────────────────────────────────────────────────────────────────
def q16(v, o, s): return np.clip(np.round((v - o) * s), -32767, 32767).astype(np.int16)
tex_cache = {}
def tex_img(src, t):
    k = (src, t)
    if k not in tex_cache:
        if len(tex_cache) > 24: tex_cache.pop(next(iter(tex_cache)))
        tex_cache[k] = Image.open(f'{WORK}/{src}/t{t}.jpg').convert('RGB')
    return tex_cache[k]
def islands(I, n):
    """triangles grouped by shared vertices (UV charts): a label per triangle"""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    r = np.concatenate([I[:, 0], I[:, 1]]); c2 = np.concatenate([I[:, 1], I[:, 2]])
    g = coo_matrix((np.ones(len(r)), (r, c2)), shape=(n, n))
    _, lab = connected_components(g, directed=False)
    return lab[I[:, 0]]

index = []; tot = 0
keys = sorted(chunks)
if ONLY is not None: keys = [k for k in keys if f'{k[0]}_{k[1]}' in ONLY]
for (cx, cz) in keys:
    c = chunks[(cx, cz)]
    ox, oz = cx * CH, cz * CH
    blobs = []; meta = {'cx': cx, 'cz': cz, 'parts': [], 'atlas': 'webp'}
    def put(name, arr):
        blobs.append(np.ascontiguousarray(arr).tobytes()); meta['parts'].append([name, str(arr.dtype), int(arr.size)])
    def mesh(prefix, Ps, Is, extras=()):
        if not Ps: return
        offs2 = np.cumsum([0] + [len(p) for p in Ps])[:-1]
        P = np.concatenate(Ps); I = np.concatenate([i.ravel() + o for i, o in zip(Is, offs2)])
        Q = np.stack([q16(P[:, 0], ox, 32), q16(P[:, 1], 0, 32), q16(P[:, 2], oz, 32)], 1)
        cols = [Q] + [e for _, e in extras]
        key = np.concatenate([c_.reshape(len(Q), -1).view(np.uint8).reshape(len(Q), -1) for c_ in cols], 1)
        u, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        I = inv.ravel()[I]
        put(prefix + 'P', Q[first].ravel())
        for name, e in extras: put(prefix + name, e.reshape(len(Q), -1)[first].ravel())
        put(prefix + 'I', I.astype(np.uint16 if len(first) < 65536 else np.uint32))
    mesh('g', c['gP'], c['gI'], [('X', np.concatenate(c['gK'])[:, None])] if c['gK'] else ())
    # plain (untextured) buildings, decks, piers
    if c['o']:
        mesh('o', [p['P'] for p in c['o']], [p['I'] for p in c['o']],
             [('A', np.concatenate([p['A'] for p in c['o']])), ('B', np.concatenate([p['B'] for p in c['o']]))])
    # textured: the walls cut out of the photos into one atlas
    atlas_b64 = ''
    if c['b']:
        isl = []  # (piece, tri mask, src, tex, x0, y0, x1, y1, density)
        for pi, p in enumerate(c['b']):
            img = tex_img(p['src'], p['tex']); W, Hh = img.size
            # weld corners that share a position and a texture point, then group into charts
            kq = np.concatenate([np.round(p['P'] * 50).astype(np.int64), np.round(p['UV'] * 1e5).astype(np.int64)], 1)
            _, vid = np.unique(kq, axis=0, return_inverse=True)
            roots = islands(vid.ravel()[p['I']], int(vid.max()) + 1)
            UVp = p['UV'] * [W, Hh]
            for r in np.unique(roots):
                m = roots == r; t = p['I'][m]
                uv = UVp[t.ravel()]
                x0, y0 = np.floor(uv.min(0)).astype(int) - 1; x1, y1 = np.ceil(uv.max(0)).astype(int) + 1
                x0 = int(np.clip(x0, 0, W - 2)); y0 = int(np.clip(y0, 0, Hh - 2)); x1 = int(np.clip(x1, x0 + 1, W)); y1 = int(np.clip(y1, y0 + 1, Hh))
                Q = p['P'][t]; aw = np.linalg.norm(np.cross(Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0]), axis=1).sum() / 2
                tu = uv.reshape(-1, 3, 2); e1 = tu[:, 1] - tu[:, 0]; e2 = tu[:, 2] - tu[:, 0]
                ap = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum() / 2
                dens = math.sqrt(ap / max(aw, 1e-3)) if aw > 1e-3 else 1.0
                # where the pixels go: walls at street level that see the sky first; roofs, upper floors
                # and walls hidden against a neighbour get less
                nn = np.cross(Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0]); ny = np.abs(nn[:, 1]).sum() / max(np.linalg.norm(nn, axis=1).sum(), 1e-9)
                sky = p['A'][t.ravel(), 0].mean() / 255
                hgt = Q[:, :, 1].mean() - ground(Q[:, :, 0].mean(), Q[:, :, 2].mean())
                wgt = (0.35 if ny > 0.7 else 1.0) * (0.3 + 0.7 * sky) * (1.0 if hgt < 20 else 0.75 if hgt < 50 else 0.55)
                isl.append([pi, m, p['src'], p['tex'], x0, y0, x1, y1, max(dens, 0.05), wgt])
        PAD = 2
        # 7E: slivers (a wall cut into strips too thin to show any detail at this sharpness) get a
        # flat colour from a palette instead of their own bit of photo: they were the speckle
        def first_d():
            lo, hi = 0.2, 12.0
            for _ in range(18):
                mid = (lo + hi) / 2
                a = 0
                for it in isl:
                    k = min(1.0, mid * it[9] / it[8])
                    a += ((it[6] - it[4]) * k + 2 * PAD) * ((it[7] - it[5]) * k + 2 * PAD)
                if a > 0.8 * ATLAS * ATLAS: hi = mid
                else: lo = mid
            return lo
        d0 = first_d()
        big, small = [], []
        for it in isl:
            k = min(1.0, d0 * it[9] / it[8])
            ((big if (it[6] - it[4]) * k >= 5 and (it[7] - it[5]) * k >= 5 else small)).append(it)
        isl = big
        SW = 16; PAL = 6  # 6x6x6 colours, 16 px swatches, in a 288 x 192 block at the bottom right
        def swatch_uv(col):
            q = np.clip(np.round(np.asarray(col) / 255 * (PAL - 1)), 0, PAL - 1).astype(int)
            k = q[0] * PAL * PAL + q[1] * PAL + q[2]
            sx0 = ATLAS - 18 * SW + (k % 18) * SW; sy0 = ATLAS - 12 * SW + (k // 18) * SW
            return (sx0 + SW / 2) / ATLAS, (sy0 + SW / 2) / ATLAS
        def sizes(d):
            out = []
            for it in isl:
                k = min(1.0, d * it[9] / it[8])
                out.append((max(2, int(round((it[6] - it[4]) * k))), max(2, int(round((it[7] - it[5]) * k)))))
            return out
        # the sharpness (px per metre) that fills ~80% of the atlas
        lo, hi = 0.2, 12.0
        for _ in range(22):
            mid = (lo + hi) / 2
            a = sum((w + 2 * PAD) * (h + 2 * PAD) for w, h in sizes(mid))
            if a > 0.8 * ATLAS * ATLAS - 18 * 12 * SW * SW: hi = mid
            else: lo = mid
        d = lo
        while True:
            sz = sizes(d)
            order = sorted(range(len(isl)), key=lambda i: -sz[i][1])
            x = y = rowh = 0; place = {}; ok = True
            for i in order:
                w, h = sz[i][0] + 2 * PAD, sz[i][1] + 2 * PAD
                if w > ATLAS: w = ATLAS
                if x + w > ATLAS: x = 0; y += rowh; rowh = 0
                if y + h > ATLAS or (y + h > ATLAS - 12 * SW and x + w > ATLAS - 18 * SW): ok = False; break
                place[i] = (x, y); x += w; rowh = max(rowh, h)
            if ok: break
            d *= 0.92
        atlas = Image.new('RGB', (ATLAS, ATLAS), (120, 118, 114))
        newUV = [p['UV'].copy() for p in c['b']]
        for i, it in enumerate(isl):
            pi, m, src, tx, x0, y0, x1, y1, dens, _ = it
            w, h = sz[i]; ax, ay = place[i]
            img = tex_img(src, tx)
            # cut with a margin (for the padding), scale, paste
            sx = (x1 - x0) / w; sy = (y1 - y0) / h
            mx0 = max(0, x0 - PAD * sx); my0 = max(0, y0 - PAD * sy); mx1 = min(img.width, x1 + PAD * sx); my1 = min(img.height, y1 + PAD * sy)
            crop = img.crop((int(mx0), int(my0), int(math.ceil(mx1)), int(math.ceil(my1))))
            tw = max(1, int(round((math.ceil(mx1) - int(mx0)) / sx))); th = max(1, int(round((math.ceil(my1) - int(my0)) / sy)))
            crop = crop.resize((tw, th), Image.BILINEAR)
            px = ax + PAD - int(round((x0 - int(mx0)) / sx)); py = ay + PAD - int(round((y0 - int(my0)) / sy))
            atlas.paste(crop, (px, py))
            p = c['b'][pi]; W, Hh = img.size
            vids = np.unique(p['I'][m].ravel())
            uvp = p['UV'][vids] * [W, Hh]
            newUV[pi][vids, 0] = (ax + PAD + (uvp[:, 0] - x0) / sx) / ATLAS
            newUV[pi][vids, 1] = (ay + PAD + (uvp[:, 1] - y0) / sy) / ATLAS
        # the palette swatches, and the slivers pointed at their average colour
        dr = ImageDraw.Draw(atlas)
        for k in range(PAL ** 3):
            r_, g_, b_ = k // (PAL * PAL), (k // PAL) % PAL, k % PAL
            sx0 = ATLAS - 18 * SW + (k % 18) * SW; sy0 = ATLAS - 12 * SW + (k // 18) * SW
            dr.rectangle([sx0, sy0, sx0 + SW - 1, sy0 + SW - 1], fill=(int(r_ * 255 / (PAL - 1)), int(g_ * 255 / (PAL - 1)), int(b_ * 255 / (PAL - 1))))
        for it in small:
            pi, m, src, tx, x0, y0, x1, y1 = it[:8]
            img = tex_img(src, tx)
            col = img.crop((x0, y0, max(x1, x0 + 1), max(y1, y0 + 1))).resize((1, 1), Image.BOX).getpixel((0, 0))
            u, v = swatch_uv(col)
            vids = np.unique(c['b'][pi]['I'][m].ravel())
            newUV[pi][vids, 0] = u; newUV[pi][vids, 1] = v
        bio = io.BytesIO(); atlas.save(bio, 'WEBP', quality=76, method=4); atlas_b64 = base64.b64encode(bio.getvalue()).decode()
        UVq = np.clip(np.round(np.concatenate(newUV) * 65535), 0, 65535).astype(np.uint16)
        mesh('b', [p['P'] for p in c['b']], [p['I'] for p in c['b']],
             [('X', UVq), ('A', np.concatenate([p['A'] for p in c['b']])), ('B', np.concatenate([p['B'] for p in c['b']]))])
        meta['density'] = round(d, 2); meta['islands'] = len(isl); meta['slivers'] = len(small)
    if c['mk']:
        # 7E: road markings: flat quads (colour 0 white, 1 yellow)
        Q = np.concatenate([m[0] for m in c['mk']]); col = np.repeat(np.array([m[1] for m in c['mk']], np.uint8), 4)
        n = len(c['mk']); base = np.arange(n) * 4
        I = np.stack([base, base + 1, base + 2, base, base + 2, base + 3], 1).ravel()
        mesh('m', [Q.astype(np.float32)], [I.reshape(-1, 3)], [('X', col[:, None])])
    if c['sig']:
        Sg = np.array(c['sig']); put('sP', np.stack([q16(Sg[:, 0], ox, 32), q16(Sg[:, 1], 0, 32), q16(Sg[:, 2], oz, 32), np.round(Sg[:, 3] * 1000).astype(np.int16), np.round(Sg[:, 4] * 100).astype(np.int16)], 1).ravel())
    if c['trees']:
        T = np.array(c['trees']); put('tP', np.stack([q16(T[:, 0], ox, 32), q16(ground(T[:, 0], T[:, 1]), 0, 32), q16(T[:, 1], oz, 32), np.round(T[:, 2] * 100).astype(np.int16)], 1).ravel())
    if c['walls']:
        Wl = np.array(c['walls']); put('w', np.stack([q16(Wl[:, 0], ox, 32), q16(Wl[:, 1], oz, 32), q16(Wl[:, 2], ox, 32), q16(Wl[:, 3], oz, 32)], 1).ravel())
    if c['lamps']:
        L = np.array(c['lamps']); put('lP', np.stack([q16(L[:, 0], ox, 32), q16(L[:, 1], 0, 32), q16(L[:, 2], oz, 32), np.round(L[:, 3] * 1000).astype(np.int16)], 1).ravel())
    if not blobs: continue
    aof = f'{WORK}/tokyo_ao_chunks/ao_{cx}_{cz}.jpg'
    ao_b64 = base64.b64encode(open(aof, 'rb').read()).decode() if os.path.exists(aof) else ''
    # the geometry gzip-compressed (the game inflates it with DecompressionStream)
    import gzip
    gz = gzip.compress(b''.join(blobs), 9, mtime=0); meta['gz'] = 1
    geo = base64.b64encode(gz).decode()
    # two forms: a script (opens from a folder on disk, file://) and a binary (on the web: no base64)
    js = f'window.__apexCity&&window.__apexCity("{cx}_{cz}",{json.dumps(meta)},"{geo}","{atlas_b64}","{ao_b64}");\n'
    open(f'{OUT}/city/c_{cx}_{cz}.js', 'w').write(js); tot += len(js)
    mj = json.dumps(meta).encode(); at = base64.b64decode(atlas_b64) if atlas_b64 else b''; ao = base64.b64decode(ao_b64) if ao_b64 else b''
    import struct as _st
    with open(f'{OUT}/city/c_{cx}_{cz}.bin', 'wb') as fb:
        for part in (mj, gz, at, ao): fb.write(_st.pack('<I', len(part))); fb.write(part)
    index.append([cx, cz])
    print('chunk', cx, cz, len(js) // 1024, 'KB js', os.path.getsize(f'{OUT}/city/c_{cx}_{cz}.bin') // 1024, 'KB bin', 'px/m', meta.get('density'), 'islands', meta.get('islands'), 'atlas KB', len(atlas_b64) * 3 // 4 // 1024,
          {pn: n for pn, _, n in meta['parts'] if n > 200000}, flush=True)
print('chunks', len(index), 'MB', round(tot / 1e6, 1))

if ONLY is None:
    Hd = G[::2, ::2]
    hq = np.round(Hd * 10).astype(np.int16)
    src = ["// 7B/7C: the Tokyo map (generated by tools/city/game_city2.py; do not edit).",
           "// Ground heights: GSI 5 m elevation model (国土地理院), every 10 m, decimetres.",
           "// The lap: OpenStreetMap streets (© OpenStreetMap contributors, ODbL).",
           f"export const TOKYO_FIELD = {{ x0: {H['x0']:.2f}, z0: {H['z0']:.2f}, cell: {H['step'] * 2}, nx: {Hd.shape[1]}, nz: {Hd.shape[0]} }};",
           f"export const TOKYO_HEIGHTS_B64 = '{base64.b64encode(hq.tobytes()).decode()}';",
           f"export const TOKYO_CONTROL: number[][] = {json.dumps(R['control'])};",
           f"export const TOKYO_CHUNKS: [number, number][] = {json.dumps(index)};",
           f"export const TOKYO_CHUNK = {CH};",
           f"export const TOKYO_GEO = {{ lat0: {LAT0}, lon0: {LON0}, kx: {KX}, kz: {KZ} }};"]
    open(f'{OUT}/tokyo.data.ts', 'w').write('\n'.join(src) + '\n')
