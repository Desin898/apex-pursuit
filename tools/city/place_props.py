"""Apex Pursuit 10A: puts street props along Tokyo's streets, chunk by chunk, by simple rules:
  - at shopfronts (city v2's glass and shutters): vending machines, rows of parked bicycles, crates,
    boxes and bags, red lanterns at izakaya-like fronts, utility boxes, air-con units, the odd cone
  - on homes' street walls: air-con units on the lower floors
  - along the kerb, by the street lamps: concrete utility poles (some with a transformer), wired to
    their neighbours along the street, and road signs
Never on the road (the chunk's own ground map), never on top of each other.
  python place_props.py <work dir> <out js> [chunks]
Writes city/props.js: __apexProps(b64): per chunk [cx, cz, n, wires] + instances (type u8, x y z int16
1/32 m from the chunk corner, yaw u8, variant u8) + wires (pole a, pole b: u16 pairs)."""
import sys, os, json, glob, math, struct, base64, gzip
import numpy as np
from scipy.spatial import cKDTree
WORK, OUT = sys.argv[1], sys.argv[2]
ONLY = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
CH = 512.0
TYPES = ['aircon', 'aircon_rust', 'bin', 'crate1', 'crate2', 'crate3', 'ubox1', 'ubox2', 'trashbag', 'cbox', 'wcrate', 'barrier',
         'epole_tr', 'epole', 'vending', 'bike', 'cone', 'lantern', 'sign_blue', 'sign_stop']
T = {n: i for i, n in enumerate(TYPES)}
K_WALL, K_GLASS, K_SHUTTER = 0, 3, 8

def h(*a):  # a stable hash in [0, 1)
    x = 2166136261
    for v in a:
        x ^= int(v) & 0xFFFFFFFF; x = (x * 16777619) & 0xFFFFFFFF
    x ^= x >> 13; x = (x * 0x5bd1e995) & 0xFFFFFFFF; x ^= x >> 15
    return x / 4294967296.0

def read_chunk(fn):
    b = open(fn, 'rb').read(); parts, o = [], 0
    for _ in range(4):
        n = struct.unpack_from('<I', b, o)[0]; parts.append(b[o + 4:o + 4 + n]); o += 4 + n
    meta = json.loads(parts[0]); raw = gzip.decompress(parts[1]) if meta.get('gz') else parts[1]
    A, o = {}, 0
    for name, dt, n in meta['parts']:
        a = np.frombuffer(raw, dtype=dt, count=n, offset=o); A[name] = a; o += a.nbytes
    return A

def yaw_facing(nx, nz): return math.atan2(nx, nz)

out = {}
keys = sorted(os.path.basename(f)[2:-4] for f in glob.glob(f'{WORK}/gameout5/city/c_*.bin'))
if ONLY: keys = [k for k in keys if k in ONLY]
tot = np.zeros(len(TYPES), int)
for key in keys:
    cx, cz = map(int, key.split('_'))
    A = read_chunk(f'{WORK}/gameout5/city/c_{key}.bin')
    inst, poles = [], []
    taken = []  # (x, z, r) footprints already used
    # the ground map: asphalt (road) or not
    if 'gP' in A:
        G = A['gP'].reshape(-1, 3).astype(np.float32) / 32; GI = A['gI'].astype(np.int64).reshape(-1, 3); GK = A['gX']
        gc = G[GI].mean(1); gk = GK[GI[:, 0]]
        road_tree = cKDTree(gc[gk == 1][:, [0, 2]]) if (gk == 1).any() else None
        all_tree = cKDTree(gc[:, [0, 2]]); gy = G[GI].mean(1)[:, 1]
    else:
        road_tree = None; all_tree = None
    def on_road(x, z, r=0.6):
        return road_tree is not None and road_tree.query([x, z])[0] < r + 1.2
    def ground_y(x, z, fallback):
        if all_tree is None: return fallback
        d, i = all_tree.query([x, z]); return float(gy[i]) if d < 6 else fallback
    def free(x, z, r):
        for (a, b, rr) in taken:
            if (a - x) ** 2 + (b - z) ** 2 < (r + rr) ** 2: return False
        return True
    def put(t, x, y, z, yaw, var=0, r=0.3, force=False):
        if not (0 <= x < CH and 0 <= z < CH): return False
        if not force and (on_road(x, z, r) or not free(x, z, r)): return False
        taken.append((x, z, r)); inst.append((T[t], x, y, z, yaw % (2 * math.pi), var)); tot[T[t]] += 1
        return True
    # ── shopfronts ──
    v2 = f'{WORK}/v2out/v2/c_{key}.npz'
    if os.path.exists(v2):
        d = np.load(v2)
        P = d['P'].reshape(-1, 3, 3); K = d['K']; bid = d['bid']; binfo = d['binfo']
        bc = np.zeros((len(binfo), 3)); cnt = np.zeros(len(binfo))
        np.add.at(bc, bid, P.mean(1)); np.add.at(cnt, bid, 1); bc /= np.maximum(cnt, 1)[:, None]
        sel = np.nonzero(np.isin(K, [K_GLASS, K_SHUTTER]))[0]
        for i in range(0, len(sel) - 1, 2):
            a, b = sel[i], sel[i + 1]
            if bid[a] != bid[b]: continue
            Q = np.concatenate([P[a], P[b]]); c = Q.mean(0); lo_y = Q[:, 1].min() - 0.05
            e = Q[:, [0, 2]]; span = e.max(0) - e.min(0)
            along = np.array([1.0, 0]) if span[0] >= span[1] else np.array([0, 1.0])
            # the real direction along the front: the longest edge
            dists = np.linalg.norm(e[:, None] - e[None], axis=2); p0, p1 = np.unravel_index(np.argmax(dists), dists.shape)
            al = e[p1] - e[p0]; W = np.linalg.norm(al)
            if W < 1.5: continue
            al /= W; n = np.array([-al[1], al[0]])
            if np.dot(n, c[[0, 2]] - bc[bid[a]][[0, 2]]) < 0: n = -n
            use = int(binfo[bid[a], 5]); seed = int(binfo[bid[a], 6]); bay = i
            hx = lambda k: h(cx, cz, bid[a], bay, k)
            ex = c[[0, 2]] + al * (W / 2 + 0.55)  # just past the end of the bay
            fy = yaw_facing(n[0], n[1])
            r = hx(1)
            if r < 0.09:
                p = ex + n * 0.45; put('vending', p[0], lo_y, p[1], fy, int(hx(2) * 4), 0.6)
                if hx(3) < 0.6:
                    p2 = ex + al * 1.05 + n * 0.45; put('vending', p2[0], lo_y, p2[1], fy, int(hx(4) * 4), 0.6)
            elif r < 0.22:
                nb = 2 + int(hx(5) * 4)
                for k in range(nb):
                    p = c[[0, 2]] - al * (W / 2 - 0.4 - k * 0.6) + n * 0.95
                    put('bike', p[0], lo_y, p[1], yaw_facing(-n[0], -n[1]) + (hx(6 + k) - 0.5) * 0.3, int(hx(20 + k) * 6), 0.28)
            elif r < 0.33:
                base = ex + n * 0.4
                for k in range(1 + int(hx(7) * 3)):
                    t = ['crate1', 'crate2', 'crate3', 'cbox', 'wcrate', 'trashbag'][int(hx(30 + k) * 6)]
                    p = base + al * (k * 0.55) + n * (hx(40 + k) - 0.5) * 0.2
                    if put(t, p[0], lo_y, p[1], fy + (hx(50 + k) - 0.5) * 0.4, 0, 0.3) and t.startswith('crate') and hx(60 + k) < 0.6:
                        hh = {'crate1': 0.26, 'crate2': 0.25, 'crate3': 0.27}[t]
                        for s in range(1, 2 + int(hx(70 + k) * 3)):  # stacked
                            inst.append((T[t], p[0], lo_y + hh * s, p[1], (fy + (hx(80 + s) - 0.5) * 0.2) % (2 * math.pi), 0)); tot[T[t]] += 1
            elif r < 0.40 and use in (1, 2):
                for sgn in (-1, 1):
                    p = c[[0, 2]] + al * sgn * (W / 2 - 0.3) + n * 0.3
                    inst.append((T['lantern'], p[0], lo_y + 2.05, p[1], fy, 0)); tot[T['lantern']] += 1
            elif r < 0.46:
                p = ex + n * 0.25; put('ubox1' if hx(8) < 0.5 else 'ubox2', p[0], lo_y, p[1], fy, 0, 0.35)
            elif r < 0.53:
                p = ex + n * 0.25; put('aircon' if hx(9) < 0.6 else 'aircon_rust', p[0], lo_y, p[1], fy, 0, 0.45)
            elif r < 0.56:
                p = c[[0, 2]] + n * 0.8; put('bin', p[0], lo_y, p[1], fy, 0, 0.4)
            elif r < 0.58:
                p = ex + n * 0.6; put('cone', p[0], lo_y, p[1], fy, 0, 0.25)
        # air-con units on the street walls of homes, on the lower floors
        sel = np.nonzero(K == K_WALL)[0]
        for i in sel[::2]:
            if binfo[bid[i], 5] > 1 or h(cx, cz, i, 1) > 0.05: continue
            Q = P[i]; nn = np.cross(Q[1] - Q[0], Q[2] - Q[0]); ar = np.linalg.norm(nn) / 2
            if ar < 6 or abs(nn[1]) / (2 * ar) > 0.1: continue
            n = nn[[0, 2]] / max(np.linalg.norm(nn[[0, 2]]), 1e-6); c = Q.mean(0)
            if np.dot(n, c[[0, 2]] - bc[bid[i]][[0, 2]]) < 0: n = -n
            sh = binfo[bid[i], 4] / 20.0; b0 = d['base'][bid[i]]
            fl = 1 + int(h(cx, cz, i, 2) * 3); y = b0 + fl * sh + 0.15
            if not (Q[:, 1].min() + 0.2 < y < Q[:, 1].max() - 1.0): continue
            p = c[[0, 2]] + n * 0.25
            inst.append((T['aircon' if h(cx, cz, i, 3) < 0.6 else 'aircon_rust'], p[0], y, p[1], yaw_facing(n[0], n[1]), 0)); tot[T['aircon']] += 1
    # ── utility poles and signs along the kerb, by the lamps ──
    if 'lP' in A:
        L = A['lP'].reshape(-1, 4).astype(np.float32)
        for j, (lx, ly, lz, la) in enumerate(L):
            x, y, z, ang = lx / 32, ly / 32, lz / 32, la / 1000
            dr = np.array([math.sin(ang), math.cos(ang)])       # toward the road
            al = np.array([dr[1], -dr[0]])                       # along the street
            if h(cx, cz, j, 11) < 0.62:
                sg = 1 if h(cx, cz, j, 12) < 0.5 else -1
                p = np.array([x, z]) + al * sg * (6.5 + h(cx, cz, j, 13) * 3) - dr * 0.15
                if put('epole_tr' if h(cx, cz, j, 14) < 0.3 else 'epole', p[0], ground_y(p[0], p[1], y), p[1], math.atan2(-dr[1], dr[0]), 0, 1.8):
                    poles.append((len(inst) - 1, p, al))
            if h(cx, cz, j, 15) < 0.07:
                p = np.array([x, z]) + al * 2.2
                put('sign_blue' if h(cx, cz, j, 16) < 0.6 else 'sign_stop', p[0], ground_y(p[0], p[1], y), p[1], yaw_facing(al[0], al[1]), 0, 0.4)
    # wires: each pole to its nearest neighbours along the street
    wires = set()
    for a, (ia, pa, ala) in enumerate(poles):
        cand = []
        for b, (ib, pb, alb) in enumerate(poles):
            if a == b: continue
            dv = pb - pa; dd = np.linalg.norm(dv)
            if 12 < dd < 48 and abs(np.dot(dv / dd, ala)) > 0.85: cand.append((dd, b))
        for dd, b in sorted(cand)[:2]:
            wires.add((min(a, b), max(a, b)))
    pw = [(poles[a][0], poles[b][0]) for a, b in sorted(wires)]
    out[key] = (inst, pw)
    print(key, len(inst), 'props', len(poles), 'poles', len(pw), 'wires', flush=True)

# pack
blob = bytearray()
for key, (inst, pw) in out.items():
    cx, cz = map(int, key.split('_'))
    blob += struct.pack('<hhHH', cx, cz, len(inst), len(pw))
    for t, x, y, z, yaw, var in inst:
        blob += struct.pack('<BhhhBB', t, int(round(x * 32)), int(round(y * 32)), int(round(z * 32)), int(round(yaw / (2 * math.pi) * 256)) & 255, var)
    for a, b in pw:
        blob += struct.pack('<HH', a, b)
gz = gzip.compress(bytes(blob), 9)
os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
open(OUT, 'w').write("__apexProps(%s,'%s');\n" % (json.dumps(TYPES), base64.b64encode(gz).decode()))
json.dump({k: {'props': [[TYPES[t], round(float(x), 3), round(float(y), 3), round(float(z), 3), round(float(yaw), 4), int(v)] for t, x, y, z, yaw, v in inst], 'wires': [[int(a), int(b)] for a, b in pw]}
           for k, (inst, pw) in out.items()}, open(OUT.replace('.js', '.json'), 'w'))
print('total', dict(zip(TYPES, tot.tolist())), 'bytes', len(blob), 'gz', len(gz))
