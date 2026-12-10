"""Apex Pursuit 10D: the lanes Tokyo's traffic drives in, from OpenStreetMap.

Japan drives on the left: each two-way street gets a lane each way, set to the left of the
centre line; one-way streets get one lane down the middle. The lanes are cut at junctions, so
a car picks its next lane there. Only the streets inside the game's city chunks are kept.

  python3 traffic_graph.py <tokyo dir> <out dir>
Writes <out>/traffic.js (for the game: window.__apexTraffic(base64 of gzip)) and traffic.json
(the same network in plain JSON, kept for the Godot version).

Binary (little-endian): 'APT1', nNodes u32, nEdges u32,
  nodes: nNodes x (x f32, z f32)
  edges: nEdges x (from u32, to u32, kind u8, n u16, x0 f32, z0 f32)
  then for each edge in turn, n-1 steps (dx i8, dz i8) in 1/8 m (points every ~4 m)
kind: 0 trunk / primary, 1 secondary, 2 tertiary, 3 small streets
"""
import json, glob, math, sys, gzip, base64, os, struct
import numpy as np

SRC, OUT = sys.argv[1], sys.argv[2]
H = json.load(open(f'{SRC}/tokyo4/heights.json'))
LAT0, LON0, KX, KZ = H['lat0'], H['lon0'], H['kx'], H['kz']


def proj(lat, lon):
    return (lon - LON0) * KX, -(lat - LAT0) * KZ


CH = 512.0
chunks = set()
for f in glob.glob(f'{SRC}/v3/c_*.png'):
    a, b = os.path.basename(f)[2:-4].split('_')
    chunks.add((int(a), int(b)))

KIND = {'trunk': 0, 'primary': 0, 'secondary': 1, 'tertiary': 2, 'unclassified': 3, 'residential': 3}
OFFSET = [3.0, 2.6, 2.1, 1.5]  # m from the centre line to the middle of a lane
ways = {}
for f in sorted(glob.glob(f'{SRC}/osm/part*.json')):
    for e in json.load(open(f))['elements']:
        if e['type'] == 'way':
            ways[e['id']] = e

# which OSM nodes are shared between streets (junctions) or end a street
use = {}
keep = []
for w in ways.values():
    t = w.get('tags', {})
    hw = t.get('highway', '').replace('_link', '')
    if hw not in KIND or t.get('tunnel') == 'yes' or t.get('area') == 'yes':
        continue
    if t.get('access') in ('no', 'private') or t.get('service'):
        continue
    try:
        if int(t.get('layer', '0')) >= 2:  # high overpasses: cars would drive on the street under them
            continue
    except ValueError:
        pass
    g = w.get('geometry')
    ns = w.get('nodes')
    if not g or not ns or len(g) != len(ns):
        continue
    keep.append(w)
    for i, n in enumerate(ns):
        use[n] = use.get(n, 0) + (2 if i in (0, len(ns) - 1) else 1)

nodes = {}
nxz = []


def node(n, p):
    if n not in nodes:
        nodes[n] = len(nxz)
        nxz.append(proj(p['lat'], p['lon']))
    return nodes[n]


def inside(x, z):
    return (math.floor(x / CH), math.floor(z / CH)) in chunks


edges = []  # (from, to, kind, pts)


def resample(P, step=4.0):
    P = np.asarray(P, np.float64)
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    L = s[-1]
    if L < 0.5:
        return None
    k = max(1, int(round(L / step)))
    u = np.linspace(0, L, k + 1)
    return np.stack([np.interp(u, s, P[:, 0]), np.interp(u, s, P[:, 1])], 1)


def offset(P, d):
    """the polyline moved d metres to the left of its direction (left = (dz, -dx))"""
    T = np.gradient(P, axis=0)
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-6)
    Lf = np.stack([T[:, 1], -T[:, 0]], 1)
    return P + Lf * d


for w in keep:
    t = w['tags']
    kind = KIND[t['highway'].replace('_link', '')]
    ow = t.get('oneway', 'no')
    if t.get('junction') == 'roundabout':
        ow = 'yes'
    ns = w['nodes']
    g = w['geometry']
    cut = [0] + [i for i in range(1, len(ns) - 1) if use.get(ns[i], 0) >= 2] + [len(ns) - 1]
    for a, b in zip(cut, cut[1:]):
        P = [proj(p['lat'], p['lon']) for p in g[a:b + 1]]
        mid = P[len(P) // 2]
        if not inside(*mid):
            continue
        R = resample(P)
        if R is None:
            continue
        na = node(ns[a], g[a])
        nb = node(ns[b], g[b])
        if ow in ('yes', 'true', '1'):
            edges.append((na, nb, kind, R))
        elif ow == '-1':
            edges.append((nb, na, kind, R[::-1].copy()))
        else:
            off = OFFSET[kind]
            edges.append((na, nb, kind, offset(R, off)))
            Rb = R[::-1].copy()
            edges.append((nb, na, kind, offset(Rb, off)))

# keep the largest set of lanes a car can drive round for ever (no dead ends to get stuck in)
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
N = len(nxz)
e = np.array([(a, b) for a, b, _, _ in edges])
M = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(N, N)).tocsr()
nc, lab = connected_components(M, directed=True, connection='strong')
big = np.argmax(np.bincount(lab))
edges = [x for x in edges if lab[x[0]] == big and lab[x[1]] == big]
used = sorted({x[0] for x in edges} | {x[1] for x in edges})
remap = {o: i for i, o in enumerate(used)}
NX = np.array([nxz[o] for o in used], np.float32)

buf = bytearray(b'APT1')
buf += struct.pack('<II', len(used), len(edges))
buf += NX.tobytes()
Q = []
for a, b, k, P in edges:
    # store as steps of 1/8 m; rounding carries on along the lane so it never drifts
    q = np.round(P * 8).astype(np.int64)
    d = np.diff(q, axis=0)
    if np.abs(d).max() > 127:
        raise SystemExit('step too long')
    buf += struct.pack('<IIBHff', remap[a], remap[b], k, len(P), q[0, 0] / 8, q[0, 1] / 8)
    Q.append(d.astype(np.int8))
buf += np.concatenate(Q).tobytes()
gz = gzip.compress(bytes(buf), 9)
os.makedirs(OUT, exist_ok=True)
open(f'{OUT}/traffic.js', 'w').write('window.__apexTraffic && window.__apexTraffic("' + base64.b64encode(gz).decode() + '");\n')
json.dump({'nodes': NX.round(2).tolist(), 'edges': [{'from': remap[a], 'to': remap[b], 'kind': k, 'pts': np.round(P, 2).tolist()} for a, b, k, P in edges]},
          open(f'{OUT}/traffic.json', 'w'))
km = sum(float(np.linalg.norm(np.diff(P, axis=0), axis=1).sum()) for *_, P in edges) / 1000
print('nodes', len(used), 'lanes', len(edges), 'lane km', round(km), 'js MB', round(os.path.getsize(f'{OUT}/traffic.js') / 1e6, 2),
      'kinds', np.bincount([k for _, _, k, _ in edges]))
