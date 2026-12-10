"""
Apex Pursuit, Phase 9C: the game's Tokyo chunks with the city v2 buildings and their baked light.

  python game_city3.py <work dir> <light map dir> <out dir> [chunks]

Reads  gameout5/city/c_*.bin   (the 7E chunks: ground, paint, trees, lamps, signals, walls, buildings)
       v2out/v2/c_*.npz        (city v2: facade geometry, materials, light map uv; city_v2.py)
       <light map dir>/lm_<x>_<z>_<page>.png  (the Blender bake: RGB night light, A sky light)
Writes <out>/c_<x>_<z>.bin and .js  the 7E chunk with the PLATEAU buildings swapped for city v2
       (the bridges and the plain OSM blocks stay), and the light map pages in one WebP (stacked).
"""
import sys, os, json, gzip, struct, io, base64, glob
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
from scipy import ndimage

WORK, LM, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
ONLY = set(sys.argv[4].split(',')) if len(sys.argv) > 4 else None
CH = 512.0
LMS = int(os.environ.get('APEX_LM', '512'))  # light map page size in the game
os.makedirs(OUT, exist_ok=True)
K_WALL, K_ROOF, K_DETAIL, K_GLASS, K_AWNING, K_SIGN, K_RAIL, K_UNIT, K_SHUTTER, K_OTHER = range(10)


def read_chunk(fn):
    b = open(fn, 'rb').read()
    parts, o = [], 0
    for _ in range(4):
        n = struct.unpack_from('<I', b, o)[0]; parts.append(b[o + 4:o + 4 + n]); o += 4 + n
    meta = json.loads(parts[0])
    raw = gzip.decompress(parts[1]) if meta.get('gz') else parts[1]
    arr, o = {}, 0
    for name, dt, n in meta['parts']:
        a = np.frombuffer(raw, dtype=dt, count=n, offset=o); arr[name] = a; o += a.nbytes
    return meta, arr, parts[3]


def detail_light(P, K, L, bid):
    """details (balconies, ledges, units...) have no light map of their own: they borrow the light
    of the wall or roof behind them (each corner projected onto the nearest baked triangle of the
    same building)"""
    Luv = L[..., 1:].copy(); pg = L[:, 0, 0].astype(int)
    has = pg >= 0
    need = np.nonzero(~has)[0]
    if not len(need) or not has.any(): return Luv, pg
    src = np.nonzero(has)[0]
    A = P[src]
    # one tree for the chunk: a 4th axis keeps each building to its own triangles
    tree = cKDTree(np.concatenate([A.mean(1), bid[src, None] * 1e5], 1))
    q = P[need].reshape(-1, 3)
    _, j = tree.query(np.concatenate([q, np.repeat(bid[need], 3)[:, None] * 1e5], 1))
    T = A[j]; U = Luv[src][j]
    e1 = T[:, 1] - T[:, 0]; e2 = T[:, 2] - T[:, 0]; d = q - T[:, 0]
    d00 = (e1 * e1).sum(1); d01 = (e1 * e2).sum(1); d11 = (e2 * e2).sum(1); d20 = (d * e1).sum(1); d21 = (d * e2).sum(1)
    den = d00 * d11 - d01 * d01; den = np.where(np.abs(den) < 1e-9, 1e-9, den)
    v = np.clip((d11 * d20 - d01 * d21) / den, -0.05, 1.05); w = np.clip((d00 * d21 - d01 * d20) / den, -0.05, 1.05)
    uvq = U[:, 0] + v[:, None] * (U[:, 1] - U[:, 0]) + w[:, None] * (U[:, 2] - U[:, 0])
    Luv[need] = uvq.reshape(-1, 3, 2)
    # a detail's three corners use one page: that of its first corner's wall
    pg[need] = pg[src][j.reshape(-1, 3)[:, 0]]
    return Luv, pg


def sign_uv(P, K, F, bid, binfo):
    """10A: each sign face gets its own 0..1 coordinates and a panel from the sign atlas: the facade
    coordinates are replaced by  x = 1000 (vertical sign) or 1100 (band) + u * 60,  y = panel * 64 + v * 60
    (edges and tops of the boxes get x = 990: plain panel colour)"""
    F = F.copy()
    s = np.nonzero(K == K_SIGN)[0]
    if not len(s): return F
    Q = P[s]
    n = np.cross(Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0]); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    up = np.array([0, 1.0, 0])
    groups = {}
    for j, i in enumerate(s):
        if abs(n[j, 1]) > 0.7:
            F[i] = [[990, 0]] * 3; continue
        key = (int(bid[i]), int(round(np.arctan2(n[j, 0], n[j, 2]) * 8)), int(round(float(Q[j].mean(0) @ n[j]) * 4)))
        groups.setdefault(key, []).append(j)
    for key, js in groups.items():
        js = np.array(js); nn = n[js[0]]
        ax = np.cross(up, nn); ax /= max(np.linalg.norm(ax), 1e-9)
        q = Q[js]; u = q @ ax; v = q[..., 1]
        W = u.max() - u.min(); H = v.max() - v.min()
        if W < 0.35 or H < 0.35:
            for j in js: F[s[j]] = [[990, 0]] * 3
            continue
        vert = H > W * 1.6
        panel = int(h32k(key[0], key[1], key[2], int(binfo[key[0], 6])) * 32)
        un = (u - u.min()) / W; vn = (v - v.min()) / H
        F[s[js], :, 0] = (1000 if vert else 1100) + un * 60
        F[s[js], :, 1] = panel * 64 + vn * 60
    return F


def h32k(*a):
    x = 2166136261
    for v in a:
        x ^= int(v) & 0xFFFFFFFF; x = (x * 16777619) & 0xFFFFFFFF
    x ^= x >> 13; x = (x * 0x5bd1e995) & 0xFFFFFFFF; x ^= x >> 15
    return x / 4294967296.0


GLDIR = os.environ.get('APEX_GL', '')
GLS = int(os.environ.get('APEX_GLS', '512'))


def ground_light(key):
    """10B: the overnight bake's ground light for the chunk's 'shadows' slot: a WebP, night light | sky"""
    fn = os.path.join(GLDIR, f'gl_{key}.png') if GLDIR else ''
    if not fn or not os.path.exists(fn): return None
    a = np.asarray(Image.open(fn).convert('RGBA')).astype(np.float32)
    # the bake is noisy (few samples): no fireflies, then soften the light (not the sky edges much)
    out = np.empty_like(a)
    for c in range(4):
        m = ndimage.median_filter(a[..., c], 3)
        out[..., c] = ndimage.gaussian_filter(m, 1.6 if c < 3 else 0.6)
    o8 = np.clip(out + 0.5, 0, 255).astype(np.uint8)
    night = Image.fromarray(o8[..., :3], 'RGB')
    sky = Image.fromarray(o8[..., 3], 'L').convert('RGB')
    if night.width != GLS:
        night = night.resize((GLS, GLS), Image.LANCZOS); sky = sky.resize((GLS, GLS), Image.LANCZOS)
    # side by side, no alpha (a browser's canvas would spoil colours under a low alpha)
    im = Image.new('RGB', (GLS * 2, GLS)); im.paste(night, (0, 0)); im.paste(sky, (GLS, 0))
    bio = io.BytesIO(); im.save(bio, 'WEBP', quality=int(os.environ.get('APEX_GLQ', '82')), method=5)
    return bio.getvalue()


def build(cx, cz):
    key = f'{cx}_{cz}'
    fn = f'{WORK}/gameout5/city/c_{key}.bin'
    if not os.path.exists(fn): return None
    meta, A, ao = read_chunk(fn)
    gl = ground_light(key)
    if gl is not None: ao = gl
    ox, oz = cx * CH, cz * CH
    out = {}
    for name, dt, n in meta['parts']:
        if name[0] not in 'bo': out[name] = A[name]
    # the old textured buildings: keep their bridges (use 4) only, drawn plain; the plain blocks stay
    oP, oA, oB, oI = [], [], [], []
    def add_plain(Pq, Aa, Bb, I):
        off = sum(len(p) // 3 for p in oP)
        oP.append(Pq); oA.append(Aa); oB.append(Bb); oI.append(I.astype(np.int64) + off)
    if 'oP' in A: add_plain(A['oP'], A['oA'], A['oB'], A['oI'])
    if 'bP' in A:
        bA = A['bA'].reshape(-1, 4); I = A['bI'].astype(np.int64).reshape(-1, 3)
        br = bA[I[:, 0], 1] >= 4
        if br.any():
            I = I[br]; used, inv = np.unique(I.ravel(), return_inverse=True)
            add_plain(A['bP'].reshape(-1, 3)[used].ravel(), bA[used].ravel(), A['bB'].reshape(-1, 3)[used].ravel(), inv)
    if oP:
        I = np.concatenate([i.ravel() for i in oI])
        out['oP'] = np.concatenate(oP).astype(np.int16); out['oA'] = np.concatenate(oA).astype(np.uint8)
        out['oB'] = np.concatenate(oB).astype(np.int16); out['oI'] = I.astype(np.uint16 if I.max() < 65536 else np.uint32)
    # city v2 (packed small: vertices in first-use order, each stream as deltas, bytes split into planes)
    lm_img = b''
    v2meta = None
    v2 = f'{WORK}/v2out/v2/c_{key}.npz'
    if os.path.exists(v2):
        d = np.load(v2)
        P = d['P'].reshape(-1, 3, 3); K = d['K']; F = d['F'].astype(np.float32).reshape(-1, 3, 2); L = d['L'].reshape(-1, 3, 3)
        bid = d['bid']; binfo = d['binfo']; npg = int(d['pages'][0])
        Luv, pg = detail_light(P, K, L, bid)
        F = sign_uv(P, K, F, bid, d['binfo'])
        ok = pg >= 0
        # tiny bits (ledge ends, slab edges) are not worth their bytes
        area = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1) / 2
        small = np.isin(K, [K_DETAIL, K_RAIL, K_UNIT, K_OTHER, K_SIGN]) & (area < float(os.environ.get('APEX_MINA', '0.05')))
        keep = ~small
        det = np.isin(K, [K_DETAIL, K_RAIL, K_UNIT, K_OTHER])
        # bodies first, then the details (drawn only near the camera); by building inside each
        order_t = np.lexsort((bid, det))[keep[np.lexsort((bid, det))]]
        P, K, F, Luv, pg, ok, bid, det = P[order_t], K[order_t], F[order_t], Luv[order_t], pg[order_t], ok[order_t], bid[order_t], det[order_t]
        nbody = int((~det).sum())
        Lu, Lv = LMS * 2, LMS * 2 * max(npg, 1)  # half a light map pixel
        lu = np.where(ok[:, None], np.clip(Luv[..., 0], 0, 1), 0); lv = np.where(ok[:, None], (pg[:, None] + np.clip(Luv[..., 1], 0, 1)) / max(npg, 1), 0)
        Q = np.round(P.reshape(-1, 3) * 32).astype(np.int64)
        assert np.abs(Q).max() < 32767
        FQ = int(os.environ.get('APEX_FQ', '16'))
        Fq = np.clip(np.round(F.reshape(-1, 2) * FQ), -32767, 32767).astype(np.int64)
        Lq = np.stack([np.round(lu.ravel() * Lu), np.round(lv.ravel() * Lv)], 1).astype(np.int64)
        kv = np.repeat(K.astype(np.int64) + 16 * ok, 3); bv = np.repeat(bid, 3).astype(np.int64)
        key6 = np.concatenate([Q, Fq, Lq, kv[:, None], bv[:, None]], 1)
        _, first, inv = np.unique(key6, axis=0, return_index=True, return_inverse=True)
        I = inv.ravel()
        _, fu = np.unique(I, return_index=True)
        neworder = np.argsort(fu)                      # vertices by first use
        rank = np.empty_like(neworder); rank[neworder] = np.arange(len(neworder))
        I = rank[I]; src = first[neworder]
        hw = np.maximum.accumulate(np.concatenate([[-1], I[:-1]])) + 1
        code = hw - I
        def split(a):
            return np.ascontiguousarray(a).view(np.uint8).reshape(-1, a.dtype.itemsize).T.copy().ravel()
        def dplan(a):  # (n, k) -> k planes of uint16 deltas
            return split((np.diff(a.T.copy().ravel(), prepend=0) % 65536).astype(np.uint16))
        ci = code.astype(np.uint16 if code.max() < 65536 else np.uint32)
        out['vI'] = split(ci)
        out['vP'] = dplan(Q[src]); out['vF'] = dplan(Fq[src]); out['vL'] = dplan(Lq[src])
        out['vK'] = (np.diff(kv[src], prepend=0) % 256).astype(np.uint8)
        out['vB'] = split((np.diff(bv[src], prepend=0) % 65536).astype(np.uint16))
        out['vT'] = binfo.ravel().astype(np.uint8)  # per building: mat, tint rgb, storey*20, use, seed, floors
        v2meta = dict(fq=FQ, nv=int(len(src)), nt=int(len(I) // 3), nbody=nbody, npg=npg, lms=LMS, lu=Lu, lv=Lv, i32=int(ci.dtype == np.uint32), nb=int(len(binfo)))
        pages = []
        for p in range(npg):
            f = f'{LM}/lm_{key}_{p}.png'
            im = Image.open(f).convert('RGBA') if os.path.exists(f) else Image.new('RGBA', (1024, 1024), (0, 0, 0, 180))
            # fill the empty space round every chart with its nearest baked pixel: no dark seams
            # when the page is shrunk and filtered, and tiny faces the baker skipped get a neighbour's light
            a = np.asarray(im).copy()
            empty = a[..., 3] == 0
            if empty.any() and (~empty).any():
                _, (iy, ix) = ndimage.distance_transform_edt(empty, return_indices=True)
                a = a[iy, ix]
                im = Image.fromarray(a, 'RGBA')
            if LMS != im.width: im = im.resize((LMS, LMS), Image.LANCZOS)
            pages.append(im)
        if pages:
            S = Image.new('RGBA', (LMS, LMS * npg))
            for p, im in enumerate(pages):
                S.paste(im, (0, (npg - 1 - p) * LMS))  # page 0 at the bottom (v grows upward)
            bio = io.BytesIO(); S.save(bio, 'WEBP', quality=int(os.environ.get('APEX_LMQ', '80')), method=5); lm_img = bio.getvalue()
    blobs, parts = [], []
    for name, a in out.items():
        a = np.ascontiguousarray(a); blobs.append(a.tobytes()); parts.append([name, str(a.dtype), int(a.size)])
    m2 = {k: v for k, v in meta.items() if k not in ('parts', 'atlas')}
    m2.update(parts=parts, gz=1, atlas='webp', v2=v2meta)
    if gl is not None: m2['gl'] = 1
    geo = gzip.compress(b''.join(blobs), 9)
    mj = json.dumps(m2, separators=(',', ':')).encode()
    with open(f'{OUT}/c_{key}.bin', 'wb') as f:
        for blob in (mj, geo, lm_img, ao):
            f.write(struct.pack('<I', len(blob))); f.write(blob)
    b64 = lambda x: base64.b64encode(x).decode()
    with open(f'{OUT}/c_{key}.js', 'w') as f:
        f.write(f"__apexCity('{key}',{mj.decode()},'{b64(geo)}','{b64(lm_img)}','{b64(ao)}');\n")
    return len(geo), len(lm_img), len(ao)


keys = sorted(os.path.basename(f)[2:-4] for f in glob.glob(f'{WORK}/gameout5/city/c_*.bin'))
if ONLY: keys = [k for k in keys if k in ONLY]
def job(k):
    cx, cz = map(int, k.split('_'))
    r = build(cx, cz)
    print(k, r, flush=True)
    return r or (0, 0, 0)


if __name__ == '__main__':
    from multiprocessing import Pool
    with Pool(int(os.environ.get('APEX_JOBS', '2'))) as pool:
        tot = np.sum(pool.map(job, keys, chunksize=1), 0)
    print('total MB geo, lm, ao', (np.asarray(tot) / 1e6).round(1))
