"""
Apex Pursuit 7B: packs the Tokyo city for the game, in 512 m chunks.

Inputs (made by build_city.py / plateau.py / route.py and the Blender bake):
  <work>/tokyo4/          manifest + bins (terrain cut round the roads, road ribbons, trees)
  <work>/plt.npz, plt_tex/ PLATEAU buildings (map coordinates) and their photo textures
  <work>/tokyo_ao_chunks/  baked ground shadows, one 512 px grey JPEG per chunk
  <work>/osm/              OpenStreetMap (parks, building footprints for collision)
Outputs:
  <out>/city/c_<cx>_<cz>.js  one script per chunk (works from file:// too):
      __apexCity(id, meta, geometryBase64, atlasJpegBase64, aoJpegBase64)
  <out>/tokyo.data.ts        the heights (10 m), the lap, the chunk list (for src/world/tokyo/)
"""
import json, glob, os, sys, math, base64, io
import numpy as np
from PIL import Image
import shapely
from shapely.geometry import Polygon
from shapely.ops import unary_union

WORK, OUT = sys.argv[1], sys.argv[2]
CH = 512.0
ATLAS = 1536
os.makedirs(f'{OUT}/city', exist_ok=True)
H = json.load(open(f'{WORK}/tokyo4/heights.json'))
G = np.fromfile(f'{WORK}/tokyo4/heights.bin', np.float16).astype(np.float32).reshape(H['nz'], H['nx'])
LAT0, LON0, KX, KZ = H['lat0'], H['lon0'], H['kx'], H['kz']
def proj(lat, lon): return (lon - LON0) * KX, -(lat - LAT0) * KZ
def ground(x, z):
    fx = (np.asarray(x) - H['x0']) / H['step']; fz = (np.asarray(z) - H['z0']) / H['step']
    j = np.clip(np.floor(fx).astype(int), 0, H['nx'] - 2); i = np.clip(np.floor(fz).astype(int), 0, H['nz'] - 2)
    u = np.clip(fx - j, 0, 1); v = np.clip(fz - i, 0, 1)
    return G[i, j] * (1 - u) * (1 - v) + G[i, j + 1] * u * (1 - v) + G[i + 1, j] * (1 - u) * v + G[i + 1, j + 1] * u * v

chunks = {}  # (cx, cz) -> dict of lists
def C(key): return chunks.setdefault(key, {'gP': [], 'gI': [], 'gK': [], 'bP': [], 'bI': [], 'bUV': [], 'bTex': [], 'oP': [], 'oI': [], 'trees': [], 'walls': []})
def split_by_chunk(P, I):
    tri = I.reshape(-1, 3); cen = P[tri].mean(1)
    key = np.floor(cen[:, 0] / CH).astype(int) * 1000 + np.floor(cen[:, 2] / CH).astype(int)
    for k in np.unique(key):
        t = tri[key == k]; used, inv = np.unique(t.ravel(), return_inverse=True)
        yield (int(k // 1000) if k >= 0 else -((-k + 999) // 1000), int(k - (k // 1000) * 1000)), used, inv
def ckey(k):
    cx = int(np.floor(k / 1000 + 0.5)); return cx, int(k - cx * 1000)

# parks (green ground)
ways = {}; nodes = {}
for f in sorted(glob.glob(f'{WORK}/osm/part*.json')):
    for e in json.load(open(f))['elements']:
        if e['type'] == 'way': ways[e['id']] = e
def pts(w):
    g = w.get('geometry') or []
    return np.array([proj(p['lat'], p['lon']) for p in g if p], np.float64) if g else np.zeros((0, 2))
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
print('green areas', len(greens))

# ground: terrain (kind 0 paved / 2 green) and roads (kind 1)
man = json.load(open(f'{WORK}/tokyo4/manifest.json'))
def readbin(e):
    b = open(f"{WORK}/tokyo4/{e['file']}", 'rb').read()
    P = np.frombuffer(b, np.float32, e['np'] * 3).reshape(-1, 3)
    I = np.frombuffer(b, np.uint32, e['ni'], e['np'] * 12)
    M = np.frombuffer(b, np.float32, e['nm'] * 16, e['np'] * 12 + e['ni'] * 4).reshape(-1, 16) if e['nm'] else None
    return P, I, M
def add_ground(P, I, kind_fn):
    tri = I.reshape(-1, 3); cen = P[tri].mean(1)
    kx = np.floor(cen[:, 0] / CH).astype(int); kz = np.floor(cen[:, 2] / CH).astype(int)
    keys = kx * 4096 + kz
    for k in np.unique(keys):
        sel = keys == k; t = tri[sel]
        used, inv = np.unique(t.ravel(), return_inverse=True)
        c = C((int(kx[sel][0]), int(kz[sel][0])))
        Pu = P[used]
        c['gP'].append(Pu); c['gI'].append(inv.astype(np.uint32)); c['gK'].append(kind_fn(Pu))
for e in man['list']:
    if e['kind'] != 'mesh': continue
    if e['top'] == 'terrain':
        P, I, _ = readbin(e)
        add_ground(P, I, lambda Pu: np.where(shapely.contains_xy(green, Pu[:, 0], Pu[:, 2]), 2, 0).astype(np.uint8))
    elif e['top'] == 'roads':
        P, I, _ = readbin(e)
        add_ground(P, I, lambda Pu: np.ones(len(Pu), np.uint8))
    elif e['top'] == 'buildings':  # OSM buildings where PLATEAU has none
        P, I, _ = readbin(e)
        tri = I.reshape(-1, 3); cen = P[tri].mean(1)
        kx = np.floor(cen[:, 0] / CH).astype(int); kz = np.floor(cen[:, 2] / CH).astype(int)
        for k in np.unique(kx * 4096 + kz):
            sel = (kx * 4096 + kz) == k; t = tri[sel]; used, inv = np.unique(t.ravel(), return_inverse=True)
            c = C((int(kx[sel][0]), int(kz[sel][0]))); c['oP'].append(P[used]); c['oI'].append(inv.astype(np.uint32))
    elif e['top'] == 'trees':
        pass
for e in man['list']:
    if e['top'] == 'trees':
        _, _, M = readbin(e)
        for m in M:
            x, y, z, s = float(m[12]), float(m[13]), float(m[14]), float(m[5])
            C((int(np.floor(x / CH)), int(np.floor(z / CH))))['trees'].append((x, z, s))
print('ground and trees done', len(chunks))

# 7B: the race line must be clear. PLATEAU has a few structures that stand on the road there
# (decks, station canopies, footbridges) with no OSM outline, so no collision either: the car met
# a wall it could see but not hit. Cut every triangle within 8 m of the lap's centre line.
from shapely.geometry import LineString
R = json.load(open(f'{WORK}/game/route.json'))
lap = np.asarray([[c[0], c[1]] for c in R['control']], float)
corridor = LineString(np.vstack([lap, lap[:1]])).buffer(8.0); shapely.prepare(corridor)
roofs = {}  # chunk -> list of PLATEAU roof triangles (x, z) for the collision walls

# PLATEAU (textured where it has a texture, plain otherwise)
D = np.load(f'{WORK}/plt.npz')
Pp = D['P'].copy(); Pp[:, 1] -= 39.8
UVp = np.nan_to_num(D['UV']); Tp = D['T']; offs = D['prim_off']; nis = D['prim_ni']
Ip = D['I']
iofs = np.concatenate([[0], np.cumsum(nis)])
ends = np.append(offs[1:], len(Pp))
for k in range(len(offs)):
    P = Pp[offs[k]:ends[k]]
    I = Ip[iofs[k]:iofs[k + 1]].astype(np.int64) - offs[k]
    if len(I) == 0: continue
    tex = int(Tp[offs[k]])
    tri = I.reshape(-1, 3); cen = P[tri].mean(1)
    keep = ~shapely.contains_xy(corridor, cen[:, 0], cen[:, 2])
    tri = tri[keep]; cen = cen[keep]
    if len(tri) == 0: continue
    # roof-like triangles (facing up, above street level) give the outline for collision
    e1 = P[tri[:, 1]] - P[tri[:, 0]]; e2 = P[tri[:, 2]] - P[tri[:, 0]]
    nrm = np.cross(e1, e2); ln = np.linalg.norm(nrm, axis=1) + 1e-9
    up = (np.abs(nrm[:, 1]) / ln > 0.8) & (ln > 0.5)
    for t3, cc in zip(tri[up], cen[up]):
        roofs.setdefault((int(np.floor(cc[0] / CH)), int(np.floor(cc[2] / CH))), []).append(P[t3][:, [0, 2]])
    kx = np.floor(cen[:, 0] / CH).astype(int); kz = np.floor(cen[:, 2] / CH).astype(int)
    for kk in np.unique(kx * 4096 + kz):
        sel = (kx * 4096 + kz) == kk; t = tri[sel]; used, inv = np.unique(t.ravel(), return_inverse=True)
        c = C((int(kx[sel][0]), int(kz[sel][0])))
        if tex >= 0:
            c['bP'].append(P[used]); c['bI'].append(inv.astype(np.uint32)); c['bUV'].append(UVp[offs[k]:ends[k]][used]); c['bTex'].append(tex)
        else:
            c['oP'].append(P[used]); c['oI'].append(inv.astype(np.uint32))
print('plateau split')

# walls for collision: OSM building footprints (simplified), as segments
for w in ways.values():
    t = w.get('tags', {})
    if 'building' not in t: continue
    p = pts(w)
    if len(p) < 4: continue
    try:
        pg = Polygon(p).buffer(0).simplify(0.8).difference(corridor)
    except Exception: continue
    if pg.is_empty or pg.area < 25: continue
    for g in getattr(pg, 'geoms', [pg]):
        r = np.asarray(g.exterior.coords)
        for a, b in zip(r[:-1], r[1:]):
            m = (a + b) / 2
            C((int(np.floor(m[0] / CH)), int(np.floor(m[1] / CH))))['walls'].append((a[0], a[1], b[0], b[1]))
# PLATEAU outlines: union of the roof triangles, per chunk, minus the race corridor
nw = 0
for key, tris in roofs.items():
    polys = shapely.polygons(np.asarray(tris))
    try:
        u = shapely.union_all(polys).buffer(0.4).buffer(-0.4).simplify(0.8).difference(corridor)
    except Exception:
        continue
    for g in getattr(u, 'geoms', [u]):
        if g.is_empty or g.geom_type != 'Polygon' or g.area < 25: continue
        r = np.asarray(g.exterior.coords)
        for a, b in zip(r[:-1], r[1:]):
            m = (a + b) / 2
            C((int(np.floor(m[0] / CH)), int(np.floor(m[1] / CH))))['walls'].append((a[0], a[1], b[0], b[1])); nw += 1
print('walls done, PLATEAU wall segments', nw)

# pack
def q16(v, o, s):  # quantize to int16 relative to o with scale s (units per metre)
    return np.clip(np.round((v - o) * s), -32767, 32767).astype(np.int16)
index = []
tot = 0
for (cx, cz), c in sorted(chunks.items()):
    ox, oz = cx * CH, cz * CH
    blobs = []; meta = {'cx': cx, 'cz': cz, 'parts': []}
    def put(name, arr):
        blobs.append(np.ascontiguousarray(arr).tobytes()); meta['parts'].append([name, str(arr.dtype), int(arr.size)])
    def mesh(prefix, Ps, Is, extra=None):
        if not Ps: return
        offs2 = np.cumsum([0] + [len(p) for p in Ps])[:-1]
        P = np.concatenate(Ps); I = np.concatenate([i + o for i, o in zip(Is, offs2)])
        # weld identical vertices (PLATEAU repeats them)
        Q = np.stack([q16(P[:, 0], ox, 32), q16(P[:, 1], 0, 32), q16(P[:, 2], oz, 32)], 1)
        cols = [Q]
        if extra is not None: cols.append(extra)
        key = np.concatenate([c_.view(np.uint8).reshape(len(Q), -1) for c_ in cols], 1)
        u, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        Q = Q[first]; I = inv.ravel()[I]
        put(prefix + 'P', Q.ravel())
        if extra is not None: put(prefix + 'X', extra[first].ravel())
        put(prefix + 'I', I.astype(np.uint16 if len(Q) < 65536 else np.uint32))
    mesh('g', c['gP'], c['gI'], np.concatenate(c['gK'])[:, None] if c['gK'] else None)
    mesh('o', c['oP'], c['oI'])
    # PLATEAU textured: atlas
    atlas_b64 = ''
    if c['bP']:
        # area per texture group, to share the atlas
        areas = {}
        for P, I, t in zip(c['bP'], c['bI'], c['bTex']):
            tri = P[I.reshape(-1, 3)]
            a = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1).sum() / 2
            areas[t] = areas.get(t, 0) + a
        texs = sorted(areas, key=lambda t: -areas[t])
        tot_a = sum(areas.values())
        # each texture gets a square cell, side ~ sqrt(share) of the atlas, shelf-packed
        sides = {}
        for t in texs:
            s = int(ATLAS * math.sqrt(areas[t] / tot_a) * 0.92)
            sides[t] = max(16, min(s, 1024))
        placed = {}
        while True:
            x = y = rowh = 0; ok = True; placed = {}
            for t in texs:
                s = sides[t]
                if x + s > ATLAS: x = 0; y += rowh; rowh = 0
                if y + s > ATLAS: ok = False; break
                placed[t] = (x, y, s); x += s; rowh = max(rowh, s)
            if ok: break
            for t in texs: sides[t] = max(8, int(sides[t] * 0.92))
        img = Image.new('RGB', (ATLAS, ATLAS), (128, 128, 128))
        for t, (x, y, s) in placed.items():
            try:
                im = Image.open(f'{WORK}/plt_tex/t{t:05d}.jpg').convert('RGB').resize((s, s), Image.BILINEAR)
                img.paste(im, (x, y))
            except Exception: pass
        bio = io.BytesIO(); img.save(bio, 'JPEG', quality=72); atlas_b64 = base64.b64encode(bio.getvalue()).decode()
        UVs = []
        for P, UV, t in zip(c['bP'], c['bUV'], c['bTex']):
            x, y, s = placed[t]
            u = np.clip(UV[:, 0] - np.floor(UV[:, 0].min()), 0, 1); v = np.clip(UV[:, 1] - np.floor(UV[:, 1].min()), 0, 1)
            # glTF uv origin top-left; atlas pixel (x + u*s, y + v*s) -> three uv with flipY false
            uu = (x + 0.5 + u * (s - 1)) / ATLAS; vv = (y + 0.5 + v * (s - 1)) / ATLAS
            UVs.append(np.stack([uu, vv], 1))
        UVq = np.clip(np.round(np.concatenate(UVs) * 65535), 0, 65535).astype(np.uint16)
        mesh('b', c['bP'], c['bI'], UVq)
    if c['trees']:
        T = np.array(c['trees']); put('tP', np.stack([q16(T[:, 0], ox, 32), q16(ground(T[:, 0], T[:, 1]), 0, 32), q16(T[:, 1], oz, 32), np.round(T[:, 2] * 100).astype(np.int16)], 1).ravel())
    if c['walls']:
        Wl = np.array(c['walls']); put('w', np.stack([q16(Wl[:, 0], ox, 32), q16(Wl[:, 1], oz, 32), q16(Wl[:, 2], ox, 32), q16(Wl[:, 3], oz, 32)], 1).ravel())
    if not blobs: continue
    aof = f'{WORK}/tokyo_ao_chunks/ao_{cx}_{cz}.jpg'
    ao_b64 = base64.b64encode(open(aof, 'rb').read()).decode() if os.path.exists(aof) else ''
    geo = base64.b64encode(b''.join(blobs)).decode()
    js = f'window.__apexCity&&window.__apexCity("{cx}_{cz}",{json.dumps(meta)},"{geo}","{atlas_b64}","{ao_b64}");\n'
    open(f'{OUT}/city/c_{cx}_{cz}.js', 'w').write(js); tot += len(js)
    index.append([cx, cz])
print('chunks', len(index), 'MB', round(tot / 1e6, 1))

# heights at 10 m and the lap for the game
Hd = G[::2, ::2]
hq = np.round(Hd * 10).astype(np.int16)
route = json.load(open(f'{WORK}/game/route.json'))
src = ["// 7B: the Tokyo map (generated by tools/city/game_city.py; do not edit).",
       "// Ground heights: GSI 5 m elevation model (国土地理院), every 10 m, decimetres.",
       "// The lap: OpenStreetMap streets (© OpenStreetMap contributors, ODbL).",
       f"export const TOKYO_FIELD = {{ x0: {H['x0']:.2f}, z0: {H['z0']:.2f}, cell: {H['step'] * 2}, nx: {Hd.shape[1]}, nz: {Hd.shape[0]} }};",
       f"export const TOKYO_HEIGHTS_B64 = '{base64.b64encode(hq.tobytes()).decode()}';",
       f"export const TOKYO_CONTROL: number[][] = {json.dumps(route['control'])};",
       f"export const TOKYO_CHUNKS: [number, number][] = {json.dumps(index)};",
       f"export const TOKYO_CHUNK = {CH};",
       f"export const TOKYO_GEO = {{ lat0: {LAT0}, lon0: {LON0}, kx: {KX}, kz: {KZ} }};"]
open(f'{OUT}/tokyo.data.ts', 'w').write('\n'.join(src) + '\n')
print('data.ts', os.path.getsize(f'{OUT}/tokyo.data.ts') // 1024, 'KB')
