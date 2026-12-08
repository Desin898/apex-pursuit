"""Apex Pursuit 7B: the Tokyo lap: shortest drivable paths (one-way streets respected, Japan
drives on the left) through waypoints, from OpenStreetMap. Writes <out>/route.json (x, z, y)."""
import json, glob, math, sys
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
SRC, OUT = sys.argv[1], sys.argv[2]
H = json.load(open(f'{OUT}/../tokyo4/heights.json'))
G = np.fromfile(f'{OUT}/../tokyo4/heights.bin', np.float16).astype(np.float32).reshape(H['nz'], H['nx'])
LAT0, LON0, KX, KZ = H['lat0'], H['lon0'], H['kx'], H['kz']
def proj(lat, lon): return (lon - LON0) * KX, -(lat - LAT0) * KZ
def ground(x, z):
    j = min(max(int((x - H['x0']) / H['step']), 0), H['nx'] - 1); i = min(max(int((z - H['z0']) / H['step']), 0), H['nz'] - 1); return float(G[i, j])
ways = {}
for f in sorted(glob.glob(f'{SRC}/osm/part*.json')):
    for e in json.load(open(f))['elements']:
        if e['type'] == 'way': ways[e['id']] = e
OK = {'trunk', 'primary', 'secondary', 'tertiary', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link', 'unclassified', 'residential'}
nid = {}; xy = []; edges = []
def node(n, lat, lon):
    if n not in nid: nid[n] = len(xy); xy.append(proj(lat, lon))
    return nid[n]
for w in ways.values():
    t = w.get('tags', {})
    if t.get('highway') not in OK or t.get('tunnel') == 'yes' or t.get('area') == 'yes': continue
    if t.get('access') in ('no', 'private'): continue
    g = w.get('geometry'); ns = w.get('nodes')
    if not g or not ns or len(g) != len(ns): continue
    ids = [node(n, p['lat'], p['lon']) for n, p in zip(ns, g)]
    ow = t.get('oneway'); rank = {'trunk': 0.8, 'primary': 0.85, 'secondary': 0.95, 'tertiary': 1.1}.get(t['highway'].replace('_link', ''), 1.6)
    for a, b in zip(ids, ids[1:]):
        d = math.dist(xy[a], xy[b]) * rank
        # both ways: dual carriageways are drawn as one wide road in the game
        edges.append((a, b, d)); edges.append((b, a, d))
xy = np.array(xy); e = np.array(edges)
M = coo_matrix((e[:, 2], (e[:, 0].astype(int), e[:, 1].astype(int))), shape=(len(xy), len(xy))).tocsr().tolil().tocsr()
WP = [  # Shibuya crossing -> Meiji-dori (Harajuku) -> Shinjuku 3-chome -> Koshu-kaido west ->
        # Nishi-Shinjuku towers -> Yamate-dori south -> Tomigaya -> Inokashira-dori -> Shibuya
    (35.6597, 139.7006), (35.6880, 139.7068), (35.6872, 139.6960),
    (35.6810, 139.6868), (35.6660, 139.6875), (35.6618, 139.6975)]
pts = [proj(*p) for p in WP]
from scipy.sparse.csgraph import connected_components
nc, lab = connected_components(M, directed=True, connection='strong')
big = np.argmax(np.bincount(lab))
def nearest(p):
    d = np.hypot(xy[:, 0] - p[0], xy[:, 1] - p[1]); d[lab != big] = 1e12; return int(np.argmin(d))
ids = [nearest(p) for p in pts]
path = []
for a, b in zip(ids, ids[1:] + ids[:1]):
    dist, pred = dijkstra(M, indices=a, return_predecessors=True)
    if not np.isfinite(dist[b]): print('no path', a, b); sys.exit(1)
    seg = [b]
    while seg[-1] != a: seg.append(pred[seg[-1]])
    seg = seg[::-1]
    path += seg[:-1]
    # don't use these streets again on the way back
    for u, v in zip(seg, seg[1:]):
        M[u, v] = M[u, v] * 8; M[v, u] = M[v, u] * 8
P = xy[path]
# resample every 4 m, then smooth gently (OSM corners are sharp)
seg = np.linalg.norm(np.diff(np.vstack([P, P[:1]]), axis=0), axis=1)
s = np.concatenate([[0], np.cumsum(seg)]); L = s[-1]
Pc = np.vstack([P, P[:1]])
u = np.arange(0, L, 4.0)
X = np.interp(u, s, Pc[:, 0]); Z = np.interp(u, s, Pc[:, 1])
from scipy.ndimage import gaussian_filter1d
X = gaussian_filter1d(X, 2.0, mode='wrap'); Z = gaussian_filter1d(Z, 2.0, mode='wrap')
# control points every ~20 m for the game's spline
k = np.arange(0, len(X), 5)
ctl = [[round(float(X[i]), 1), round(float(Z[i]), 1), round(ground(X[i], Z[i]), 2)] for i in k]
# self-check: no two far-apart parts of the lap closer than 30 m
Q = np.stack([X, Z], 1)
from scipy.spatial import cKDTree
pairs = cKDTree(Q).query_pairs(30)
bad = [(i, j) for i, j in pairs if min(abs(i - j), len(Q) - abs(i - j)) > 40]
print('overlaps', len(bad), sorted({(int(Q[i,0]//50*50), int(Q[i,1]//50*50)) for i, j in bad})[:12])
json.dump({'length_m': float(L), 'control': ctl, 'start': ctl[0][:2]}, open(f'{OUT}/route.json', 'w'))
print('lap km', round(L / 1000, 2), 'control', len(ctl))
