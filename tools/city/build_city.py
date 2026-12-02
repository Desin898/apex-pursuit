"""
Apex Pursuit, Phase 7A: builds the Tokyo (Shinjuku - Shibuya - Roppongi) city from open data.

Input : <src>/osm/part*.json  (OpenStreetMap via Overpass, ODbL: (c) OpenStreetMap contributors)
        <src>/dem/dem5a_png, dem_png (GSI elevation tiles, 国土地理院)
Output: <out>/manifest.json + m####.bin   (same format as Hanagiri's, for the Blender AO bake)
        <out>/tiles.json                  (256 m tiles over the whole map)
        <out>/heights.bin + heights.json  (ground height grid, 5 m, for the game)
        <out>/stats.json
Game coordinates: x = east, y = up, z = south (metres), origin at the map centre.
"""
import json, glob, math, os, sys, re
import numpy as np
from PIL import Image
import mapbox_earcut as earcut

SRC = sys.argv[1]; OUT = sys.argv[2]
PLATEAU = sys.argv[3] if len(sys.argv) > 3 else None  # optional: plateau.py output (.npz)
os.makedirs(OUT, exist_ok=True)
S, W, N, E = json.load(open(f'{SRC}/area.json'))['bbox_SWNE']
LAT0, LON0 = (S + N) / 2, (W + E) / 2
KX = math.cos(math.radians(LAT0)) * 111320.0; KZ = 110574.0
def proj(lat, lon): return (lon - LON0) * KX, -(lat - LAT0) * KZ
X0, Z1 = proj(S, W); X1, Z0 = proj(N, E)  # x0..x1 west..east, z0..z1 north..south
print('map', round(X1 - X0), 'x', round(Z1 - Z0), 'm')

# ── ground heights from GSI tiles ──
def tile_xy(lat, lon, z):
    n = 2 ** z; return (np.asarray(lon) + 180) / 360 * n, (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * n
def mosaic(name, z):
    tx0, ty0 = tile_xy(N, W, z); tx1, ty1 = tile_xy(S, E, z)
    a, b = int(tx0), int(ty0); c, d = int(tx1), int(ty1)
    M = np.full(((d - b + 1) * 256, (c - a + 1) * 256), np.nan, np.float32)
    for x in range(a, c + 1):
        for y in range(b, d + 1):
            f = f'{SRC}/dem/{name}/{z}_{x}_{y}.png'
            if not os.path.exists(f): continue
            px = np.asarray(Image.open(f).convert('RGB'), np.int64)
            v = px[..., 0] * 65536 + px[..., 1] * 256 + px[..., 2]
            h = np.where(v < 2 ** 23, v * 0.01, np.where(v == 2 ** 23, np.nan, (v - 2 ** 24) * 0.01)).astype(np.float32)
            M[(y - b) * 256:(y - b + 1) * 256, (x - a) * 256:(x - a + 1) * 256] = h
    return M, a, b, z
def sampler(M, a, b, z):
    def f(lat, lon):
        tx, ty = tile_xy(lat, lon, z)
        px = (tx - a) * 256 - 0.5; py = (ty - b) * 256 - 0.5
        i0 = np.clip(np.floor(py).astype(int), 0, M.shape[0] - 2); j0 = np.clip(np.floor(px).astype(int), 0, M.shape[1] - 2)
        fy = np.clip(py - i0, 0, 1); fx = np.clip(px - j0, 0, 1)
        return (M[i0, j0] * (1 - fx) * (1 - fy) + M[i0, j0 + 1] * fx * (1 - fy) + M[i0 + 1, j0] * (1 - fx) * fy + M[i0 + 1, j0 + 1] * fx * fy)
    return f
fine = sampler(*mosaic('dem5a_png', 15)); coarse = sampler(*mosaic('dem_png', 14))
STEP = 5.0
gx = np.arange(X0, X1 + STEP, STEP); gz = np.arange(Z0, Z1 + STEP, STEP)
GX, GZ = np.meshgrid(gx, gz)
lat = LAT0 - GZ / KZ; lon = LON0 + GX / KX
H = fine(lat, lon); Hc = coarse(lat, lon)
H = np.where(np.isnan(H), Hc, H); H = np.where(np.isnan(H), np.nanmedian(H), H).astype(np.float32)
# smooth a little (the 5 m model has buildings removed but can be noisy round them)
from scipy.ndimage import gaussian_filter
H = gaussian_filter(H, 1.0).astype(np.float32)
H0 = float(np.percentile(H, 2)); H -= H0
H.astype(np.float16).tofile(f'{OUT}/heights.bin')
json.dump({'x0': float(gx[0]), 'z0': float(gz[0]), 'step': STEP, 'nx': len(gx), 'nz': len(gz), 'h0': H0, 'lat0': LAT0, 'lon0': LON0, 'kx': KX, 'kz': KZ}, open(f'{OUT}/heights.json', 'w'))
print('heights', H.shape, 'range', float(H.min()), float(H.max()))
def ground(x, z):
    fx = (np.asarray(x) - gx[0]) / STEP; fz = (np.asarray(z) - gz[0]) / STEP
    j = np.clip(np.floor(fx).astype(int), 0, len(gx) - 2); i = np.clip(np.floor(fz).astype(int), 0, len(gz) - 2)
    u = np.clip(fx - j, 0, 1); v = np.clip(fz - i, 0, 1)
    return H[i, j] * (1 - u) * (1 - v) + H[i, j + 1] * u * (1 - v) + H[i + 1, j] * (1 - u) * v + H[i + 1, j + 1] * u * v

# ── OSM ──
ways, nodes, rels = {}, {}, {}
for f in sorted(glob.glob(f'{SRC}/osm/part*.json')):
    for e in json.load(open(f))['elements']:
        {'way': ways, 'node': nodes, 'relation': rels}[e['type']][e['id']] = e
def pts(w):
    g = w.get('geometry') or []
    return np.array([proj(p['lat'], p['lon']) for p in g if p], np.float64) if g else np.zeros((0, 2))
def num(s):
    if s is None: return None
    m = re.match(r'\s*([0-9.]+)', str(s)); return float(m.group(1)) if m else None

meshes = []  # (P (n,3) float32, I (m,) uint32, role, top)
def add(P, I, role, top): meshes.append((np.asarray(P, np.float32), np.asarray(I, np.uint32), role, top))

# road outlines (to cut the land away under the roads: one surface per spot keeps the baked shadows clean)
import shapely
from shapely.geometry import LineString
from shapely.ops import unary_union
outl = []
for w in ways.values():
    t = w.get('tags', {}); hw = t.get('highway')
    if hw not in ('motorway','trunk','primary','secondary','tertiary','unclassified','residential','living_street','service','pedestrian','motorway_link','trunk_link','primary_link','secondary_link','tertiary_link'): continue
    if t.get('tunnel') in ('yes', 'building_passage') or t.get('area') == 'yes' or (t.get('bridge') and t.get('bridge') != 'no') or (num(t.get('layer')) or 0) > 0: continue
    p = pts(w)
    if len(p) < 2: continue
    lanes = num(t.get('lanes')); base = {'motorway': 7.5, 'trunk': 11, 'primary': 10, 'secondary': 9, 'tertiary': 7.5, 'service': 3.6, 'pedestrian': 5, 'living_street': 4.5}.get(hw.replace('_link', ''), 5.5)
    wd = float(np.clip(num(t.get('width')) or (lanes * 3.25 + 0.5 if lanes and hw != 'service' else base), 3, 30))
    outl.append(LineString(p).buffer(wd / 2 - 0.3, cap_style='flat'))
under = unary_union(outl); shapely.prepare(under)
print('road outlines', len(outl))

# terrain: 10 m grid, one mesh per 512 m block
TS = 2
Ht = H[::TS, ::TS]; tx_ = gx[::TS]; tz_ = gz[::TS]
BLK = 52
for bi in range(0, len(tz_) - 1, BLK):
    for bj in range(0, len(tx_) - 1, BLK):
        zs = tz_[bi:bi + BLK + 1]; xs = tx_[bj:bj + BLK + 1]
        hh = Ht[bi:bi + BLK + 1, bj:bj + BLK + 1]
        XX, ZZ = np.meshgrid(xs, zs)
        P = np.stack([XX.ravel(), hh.ravel(), ZZ.ravel()], 1)
        r, c = hh.shape
        q = (np.arange(r - 1)[:, None] * c + np.arange(c - 1)[None, :]).ravel()
        I = np.stack([q, q + c, q + 1, q + 1, q + c, q + c + 1], 1).reshape(-1, 3)
        # cut the land exactly along the road edges (one surface per spot keeps the baked shadows clean)
        loc = shapely.clip_by_rect(under, xs[0] - 15, zs[0] - 15, xs[-1] + 15, zs[-1] + 15)
        if loc.is_empty:
            add(P, I.ravel(), 'ground', 'terrain'); continue
        shapely.prepare(loc)
        T2 = P[I][:, :, [0, 2]]
        polys = shapely.polygons(T2)
        hit = shapely.intersects(loc, polys)
        keepI = I[~hit]
        cut = shapely.difference(polys[hit], loc, grid_size=0.01)
        extraP, extraI, base = [], [], len(P)
        for g in cut:
            if g.is_empty: continue
            for poly in getattr(g, 'geoms', [g]):
                if poly.geom_type != 'Polygon' or poly.area < 0.05: continue
                rings = [np.asarray(poly.exterior.coords)[:-1]] + [np.asarray(r.coords)[:-1] for r in poly.interiors]
                V = np.concatenate(rings); ends = np.cumsum([len(r) for r in rings]).astype(np.uint32)
                tri = np.asarray(earcut.triangulate_float64(V, ends), np.int64).reshape(-1, 3)
                if not len(tri): continue
                # keep the same winding as the grid triangles (normal up)
                a2, b2, c2 = V[tri[:, 0]], V[tri[:, 1]], V[tri[:, 2]]
                cr = (b2[:, 0] - a2[:, 0]) * (c2[:, 1] - a2[:, 1]) - (b2[:, 1] - a2[:, 1]) * (c2[:, 0] - a2[:, 0])
                tri[cr > 0] = tri[cr > 0][:, ::-1]
                extraP.append(np.stack([V[:, 0], ground(V[:, 0], V[:, 1]), V[:, 1]], 1)); extraI.append(tri.ravel() + base); base += len(V)
        if extraP:
            P = np.concatenate([P] + extraP); keepI = np.concatenate([keepI.ravel()] + extraI)
        add(P, np.asarray(keepI).ravel(), 'ground', 'terrain')

# roads
WIDTH = {'motorway': 7.5, 'trunk': 11, 'primary': 10, 'secondary': 9, 'tertiary': 7.5, 'unclassified': 5.5, 'residential': 5.5,
         'living_street': 4.5, 'service': 3.6, 'pedestrian': 5, 'motorway_link': 5.5, 'trunk_link': 5.5, 'primary_link': 5.5, 'secondary_link': 5, 'tertiary_link': 5}
RANK = {'motorway': 6, 'trunk': 5, 'primary': 4, 'secondary': 3, 'tertiary': 2}
roadP, roadI, nroad, road_km = [], [], 0, 0.0
for w in ways.values():
    t = w.get('tags', {}); hw = t.get('highway')
    if hw not in WIDTH or t.get('tunnel') in ('yes', 'building_passage') or t.get('area') == 'yes': continue
    p = pts(w)
    if len(p) < 2: continue
    lanes = num(t.get('lanes'))
    wd = num(t.get('width')) or (lanes * 3.25 + 0.5 if lanes and hw not in ('service',) else WIDTH[hw])
    wd = float(np.clip(wd, 3, 30))
    # densify to ~8 m so the ribbon follows the ground
    seg = np.linalg.norm(np.diff(p, axis=0), axis=1); road_km += seg.sum() / 1000
    q = [p[0]]
    for k in range(1, len(p)):
        n = max(1, int(seg[k - 1] / 8)); q += [p[k - 1] + (p[k] - p[k - 1]) * (s / n) for s in range(1, n + 1)]
    q = np.array(q)
    inside = (q[:, 0] > X0 - 20) & (q[:, 0] < X1 + 20) & (q[:, 1] > Z0 - 20) & (q[:, 1] < Z1 + 20)
    q = q[inside]
    if len(q) < 2: continue
    d = np.gradient(q, axis=0); d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
    nrm = np.stack([-d[:, 1], d[:, 0]], 1) * (wd / 2)
    L = q + nrm; R = q - nrm
    y = ground(q[:, 0], q[:, 1]) + 0.08 + 0.02 * RANK.get(hw.replace('_link', ''), 1)
    layer = num(t.get('layer')) or 0
    if t.get('bridge') and t.get('bridge') != 'no': y = y + max(1, layer) * 7.0
    elif layer > 0: y = y + layer * 7.0
    P = np.concatenate([np.stack([L[:, 0], y, L[:, 1]], 1), np.stack([R[:, 0], y, R[:, 1]], 1)])
    m = len(q); k = np.arange(m - 1)
    I = np.stack([k, k + m, k + 1, k + 1, k + m, k + 1 + m], 1).ravel()
    roadI.append(I + nroad); roadP.append(P); nroad += len(P)
    if (bridge := (t.get('bridge') and t.get('bridge') != 'no') or layer > 0):
        # the deck underside casts shade: a second, slightly lower copy facing down, as an occluder
        P2 = P.copy(); P2[:, 1] -= 1.2
        add(P2, I.reshape(-1, 3)[:, ::-1].ravel(), 'occluder', 'deck')
add(np.concatenate(roadP), np.concatenate(roadI), 'ground', 'roads')
print('roads km', round(road_km))

# PLATEAU buildings (real shapes and heights), where they exist; OSM fills the rest
pl_cells = set()
if PLATEAU:
    D = np.load(PLATEAU)
    Pp = D['P'].copy(); Ip = D['I'].reshape(-1, 3)
    Pp[:, 1] -= 39.4 + 0.4  # ellipsoid height -> the map's ground (geoid ~36.7 m + the map's base), sunk 0.4 m
    cen = Pp[Ip].mean(1)
    for cxz in np.unique(np.floor(cen[:, [0, 2]] / 100).astype(int), axis=0): pl_cells.add((int(cxz[0]), int(cxz[1])))
    key = np.floor(cen[:, 0] / 256).astype(int) * 10000 + np.floor(cen[:, 2] / 256).astype(int)
    order = np.argsort(key); ks, starts = np.unique(key[order], return_index=True)
    ends = np.append(starts[1:], len(order))
    for a, b in zip(starts, ends):
        tri = Ip[order[a:b]]
        used, inv = np.unique(tri.ravel(), return_inverse=True)
        add(Pp[used], inv.astype(np.uint32), 'occluder', 'plateau')
    print('plateau triangles', len(Ip), 'cells', len(pl_cells))

# buildings, grouped per 256 m tile
def bheight(t, area):
    h = num(t.get('height')) or num(t.get('building:height'))
    lv = num(t.get('building:levels'))
    if h: return h
    if lv: return lv * 3.3 + 1
    b = t.get('building')
    if b in ('house', 'detached', 'residential') and area < 250: return 8
    if area < 60: return 5
    if area < 200: return 9
    if area < 800: return 15
    if area < 3000: return 24
    return 32
groups = {}
nb = 0; hist = []
for w in ways.values():
    t = w.get('tags', {})
    if 'building' not in t: continue
    p = pts(w)
    if len(p) < 4: continue
    if np.allclose(p[0], p[-1]): p = p[:-1]
    x, z = p[:, 0], p[:, 1]
    area = 0.5 * (np.dot(x, np.roll(z, -1)) - np.dot(z, np.roll(x, -1)))
    if abs(area) < 8: continue
    if area < 0: p = p[::-1]  # make them all wind one way
    area = abs(area)
    h = float(np.clip(bheight(t, area), 3, 260)); hist.append(h)
    base = float(ground(p[:, 0], p[:, 1]).min()) - 0.3
    top = base + 0.3 + h
    n = len(p)
    tri = earcut.triangulate_float64(p, np.array([n], np.uint32))
    if len(tri) == 0: continue
    # walls (own vertices, so they shade flat), roof
    a = p; b2 = np.roll(p, -1, axis=0)
    Wp = np.concatenate([np.stack([a[:, 0], np.full(n, base), a[:, 1]], 1), np.stack([b2[:, 0], np.full(n, base), b2[:, 1]], 1),
                         np.stack([b2[:, 0], np.full(n, top), b2[:, 1]], 1), np.stack([a[:, 0], np.full(n, top), a[:, 1]], 1)])
    k = np.arange(n)
    Wi = np.stack([k, k + n, k + 2 * n, k, k + 2 * n, k + 3 * n], 1).ravel()
    Rp = np.stack([p[:, 0], np.full(n, top), p[:, 1]], 1)
    Ri = np.asarray(tri, np.int64).reshape(-1, 3)[:, ::-1].ravel() + 4 * n
    c = p.mean(0); key = (int(c[0] // 256), int(c[1] // 256))
    if (int(c[0] // 100), int(c[1] // 100)) in pl_cells: continue
    g = groups.setdefault(key, [[], [], 0])
    g[0].append(np.concatenate([Wp, Rp])); g[1].append(np.concatenate([Wi, Ri]) + g[2]); g[2] += 5 * n
    nb += 1
for key, (Ps, Is, _) in groups.items(): add(np.concatenate(Ps), np.concatenate(Is), 'occluder', 'buildings')
print('buildings', nb, 'median height', np.median(hist), 'max', max(hist))

# trees: OSM trees plus scattered trees in woods and parks (as instances of one simple tree)
rng = np.random.default_rng(7)
tp = [proj(n['lat'], n['lon']) for n in nodes.values() if n.get('tags', {}).get('natural') == 'tree']
from matplotlib.path import Path as MPath
for w in ways.values():
    t = w.get('tags', {})
    dens = 1 / 90 if t.get('natural') == 'wood' or t.get('landuse') == 'forest' else 1 / 500 if t.get('leisure') in ('park', 'garden') else 0
    if not dens: continue
    p = pts(w)
    if len(p) < 4: continue
    x0, z0 = p.min(0); x1, z1 = p.max(0)
    area = abs(0.5 * (np.dot(p[:, 0], np.roll(p[:, 1], -1)) - np.dot(p[:, 1], np.roll(p[:, 0], -1))))
    k = int(min(area * dens, 3000))
    if k < 1: continue
    c = rng.uniform([x0, z0], [x1, z1], (k * 2, 2)); c = c[MPath(p).contains_points(c)][:k]
    tp += [tuple(v) for v in c]
tp = np.array(tp)
cone = []
# a simple tree: a 6-sided crown (bicone) on a trunk, 1 m wide base unit scaled per instance
ang = np.linspace(0, 2 * np.pi, 7)[:-1]
ring = np.stack([np.cos(ang), np.zeros(6), np.sin(ang)], 1)
TP = np.concatenate([[[0, 0, 0]], ring * 0.15 + [0, 0, 0], ring * 0.15 + [0, 2.5, 0], ring * 1 + [0, 3.5, 0], [[0, 2.2, 0]], [[0, 8, 0]]])
TI = []
for i in range(6):
    j = (i + 1) % 6
    TI += [1 + i, 7 + i, 1 + j, 1 + j, 7 + i, 7 + j]   # trunk
    TI += [13 + i, 20, 13 + j, 13 + j, 20, 13 + i][:3] + [13 + i, 13 + j, 19]  # crown top and bottom
TI = np.array(TI, np.uint32)
mats = []
for (x, z) in tp:
    s = rng.uniform(0.8, 1.4); y = float(ground(x, z))
    m = np.eye(4); m[0, 0] = m[2, 2] = s * 2.2; m[1, 1] = s; m[0, 3], m[1, 3], m[2, 3] = x, y, z
    mats.append(m.T.ravel())  # column-major like three
print('trees', len(mats))

# ── write in the bake format ──
lst = []; fid = 0
for P, I, role, top in meshes:
    fn = f'm{fid:04d}.bin'
    with open(f'{OUT}/{fn}', 'wb') as f: f.write(P.tobytes()); f.write(I.tobytes())
    lst.append({'id': fid, 'top': top, 'name': '', 'kind': 'mesh', 'role': role, 'file': fn, 'np': len(P), 'ni': len(I), 'nm': 0, 'v': len(P)}); fid += 1
M = np.array(mats, np.float32)
for c0 in range(0, len(M), 4000):
    fn = f'm{fid:04d}.bin'; Mc = M[c0:c0 + 4000]
    with open(f'{OUT}/{fn}', 'wb') as f: f.write(TP.astype(np.float32).tobytes()); f.write(TI.tobytes()); f.write(Mc.tobytes())
    lst.append({'id': fid, 'top': 'trees', 'name': '', 'kind': 'inst', 'role': 'occluder', 'file': fn, 'np': len(TP), 'ni': len(TI), 'nm': len(Mc), 'v': len(TP), 'n': len(Mc)}); fid += 1
json.dump({'list': lst, 'track': {'s': []}}, open(f'{OUT}/manifest.json', 'w'))
tiles = [[i, j] for i in range(int(X0 // 256), int(X1 // 256) + 1) for j in range(int(Z0 // 256), int(Z1 // 256) + 1)]
json.dump(tiles, open(f'{OUT}/tiles.json', 'w'))
st = {'size_m': [X1 - X0, Z1 - Z0], 'buildings': nb, 'road_km': road_km, 'trees': len(mats), 'tiles': len(tiles), 'parts': len(lst),
      'verts': int(sum(e['np'] for e in lst if e['kind'] == 'mesh'))}
json.dump(st, open(f'{OUT}/stats.json', 'w')); print(st)
