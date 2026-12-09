"""
Apex Pursuit, Phase 9A: turns a PLATEAU building shell (plain walls and a roof) into a building with
real shapes, for the game and for the overnight Blender bake.

For each building:
  - walls are grouped into flat facades; every wall vertex gets facade coordinates (u across, v up,
    in metres from the facade's corner) so the game can draw windows, floors and tiles in step
  - a material (tile, concrete, plaster, brick, metal panel, glass curtain wall …) and a tint,
    picked from what the building is used for, how tall it is and its own seed
  - on facades that face a street: shopfronts with glass, pillars, an awning and a sign band
    (shops), balconies with railings on every floor (homes), floor ledges (offices) and a vertical
    sign (shops, 4 floors and up)
  - on flat roofs: a parapet round the edge, AC units, a water tank (homes) and a stair house
Every triangle gets a kind (wall, roof, detail, glass, awning, sign …) and every vertex a place in the
chunk's light map (uv2). Detail pieces borrow the light of the wall or roof they sit on.

Pure numpy, no Blender: the same geometry goes to the game and to the bake.
"""
import math
import numpy as np

# triangle kinds
K_WALL, K_ROOF, K_DETAIL, K_GLASS, K_AWNING, K_SIGN, K_RAIL, K_UNIT, K_SHUTTER, K_OTHER = range(10)
# materials (index into MATERIALS)
MATERIALS = [
    ('tile_white', 'long_white_tiles'),          # 0
    ('plaster_beige', 'beige_wall_001'),         # 1
    ('concrete', 'concrete_wall_008'),           # 2
    ('concrete_panels', 'concrete_panels'),      # 3
    ('plaster_grey', 'grey_plaster_02'),         # 4
    ('brick_brown', 'brown_brick_02'),           # 5
    ('metal_panel', 'box_profile_metal_sheet'),  # 6
    ('curtain_glass', None),                     # 7 (drawn by the shader)
    ('roof', 'concrete_floor_02'),               # 8
    ('metal', 'metal_plate'),                    # 9
    ('shutter', 'painted_metal_shutter'),        # 10
    ('tile_facade', 'concrete_tile_facade'),     # 11
]
M_GLASS, M_ROOF, M_METAL, M_SHUTTER = 7, 8, 9, 10


def h32(*a):
    """a small stable hash (same on every machine)"""
    x = 2166136261
    for v in a:
        x ^= int(v) & 0xFFFFFFFF
        x = (x * 16777619) & 0xFFFFFFFF
    x ^= x >> 13
    x = (x * 0x5bd1e995) & 0xFFFFFFFF
    x ^= x >> 15
    return x


def rnd(seed, k):
    return h32(seed, k) / 4294967296.0


def pick_material(use, floors, seed):
    r = rnd(seed, 1)
    if use == 0:  # homes
        return [1, 4, 0, 11, 5, 2][int(r * 6)]
    if use == 1:  # shop + home
        return [11, 0, 1, 4, 5, 2][int(r * 6)]
    if use == 2:  # shops, offices, hotels
        if floors >= 8 and r < 0.45:
            return M_GLASS
        return [11, 0, 3, 6, 2, 11][int(rnd(seed, 2) * 6)]
    return [2, 3, 11, 0][int(r * 4)]  # public / other


def tint_of(mat, seed):
    """a gentle per-building colour shift (rgb 0..255, 128 = none)"""
    k = 18 if mat in (1, 4, 0, 11) else 10
    r, g, b = (rnd(seed, 3) - 0.5) * 2, (rnd(seed, 4) - 0.5) * 2, (rnd(seed, 5) - 0.5) * 2
    lum = (rnd(seed, 6) - 0.5) * 2 * k
    return [int(np.clip(128 + lum + r * k * 0.5, 60, 200)), int(np.clip(128 + lum + g * k * 0.4, 60, 200)), int(np.clip(128 + lum + b * k * 0.6, 60, 200))]


class Out:
    """triangle soup being built for one building"""

    def __init__(self):
        self.P, self.F, self.K, self.H = [], [], [], []  # positions, facade uv, kind per tri, host (light map) uv source

    def tri(self, p, f, kind, host):
        """p: (n,3,3), f: (n,3,2) facade uv, host: (n,3,3) = (chart id, a, b) per vertex (light map place)"""
        if len(p) == 0:
            return
        self.P.append(np.asarray(p, np.float32))
        self.F.append(np.asarray(f, np.float32))
        self.K.append(np.full(len(p), kind, np.uint8))
        self.H.append(np.asarray(host, np.float32))


def quad_tris(a, b, c, d):
    """two triangles for a quad a b c d (counter-clockwise seen from outside)"""
    return [[a, b, c], [a, c, d]]


class Frame:
    """a facade's frame: origin o, across t, up (0,1,0), out n"""

    def __init__(self, o, t, n):
        self.o, self.t, self.n = np.asarray(o, float), np.asarray(t, float), np.asarray(n, float)
        self.up = np.array([0.0, 1.0, 0.0])

    def p(self, u, v, w):
        return self.o + self.t * u + self.up * v + self.n * w


def box_on(fr, u0, u1, v0, v1, w0, w1, skip_back=True):
    """the faces of a box on a facade (u across, v up, w out); returns tris and their (u,v) on the facade"""
    P = lambda u, v, w: fr.p(u, v, w)
    faces = []
    # front (w1), left (u0), right (u1), top (v1), bottom (v0), back (w0)
    faces += quad_tris(P(u0, v0, w1), P(u1, v0, w1), P(u1, v1, w1), P(u0, v1, w1))
    faces += quad_tris(P(u0, v0, w0), P(u0, v0, w1), P(u0, v1, w1), P(u0, v1, w0))
    faces += quad_tris(P(u1, v0, w1), P(u1, v0, w0), P(u1, v1, w0), P(u1, v1, w1))
    faces += quad_tris(P(u0, v1, w1), P(u1, v1, w1), P(u1, v1, w0), P(u0, v1, w0))
    faces += quad_tris(P(u0, v0, w0), P(u1, v0, w0), P(u1, v0, w1), P(u0, v0, w1))
    if not skip_back:
        faces += quad_tris(P(u1, v0, w0), P(u0, v0, w0), P(u0, v1, w0), P(u1, v1, w0))
    tris = np.array(faces)
    # facade uv of each vertex: project back onto the facade
    d = tris - fr.o
    uv = np.stack([d @ fr.t, d[..., 1]], -1)
    return tris, uv


def tri_normals(P, tri):
    n = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]])
    a = np.linalg.norm(n, axis=1)
    return n / np.maximum(a[:, None], 1e-9), a * 0.5


def build(P, tri, use, floors, seed, near_road, ground_y, detail=True):
    """
    P (n,3) world positions (y up), tri (m,3), use 0..3, floors (0 = unknown), seed int,
    near_road(x, z) -> metres to the nearest street (vectorised), ground_y = the ground under the building.
    Returns a dict of triangle soup (P, F, K, H) plus per-building info, and the light map charts.
    """
    P = np.asarray(P, np.float64)
    N, A = tri_normals(P, tri)
    ok = A > 0.01
    tri, N, A = tri[ok], N[ok], A[ok]
    ymin = float(P[:, 1].min())
    ymax = float(P[:, 1].max())
    H = ymax - ymin
    fl = floors if floors > 0 else max(1, int(round(H / 3.3)))
    sh = float(np.clip(H / fl, 2.6, 6.0)) if H > 2 else 3.0
    mat = pick_material(use, fl, seed)
    o = Out()
    charts = []  # (kind 'wall'|'roof', w, h, frame/params) -> index = chart id

    wall = np.abs(N[:, 1]) < 0.3
    roof = N[:, 1] >= 0.3
    other = ~wall & ~roof

    # ── walls: group into flat facades ──
    if wall.any():
        Wt = tri[wall]
        Wn = N[wall]
        ang = np.round(np.degrees(np.arctan2(Wn[:, 2], Wn[:, 0])) / 3.0).astype(int)
        c = P[Wt].mean(1)
        d = np.round((c[:, 0] * np.cos(np.radians(ang * 3.0)) + c[:, 2] * np.sin(np.radians(ang * 3.0))) / 0.4).astype(int)
        key = ang * 100000 + d
        for k in np.unique(key):
            sel = key == k
            T = Wt[sel]
            n = Wn[sel].mean(0)
            n[1] = 0
            n /= max(np.linalg.norm(n), 1e-9)
            t = np.array([n[2], 0.0, -n[0]])  # across, left to right seen from outside
            Q = P[T]  # (m,3,3)
            u = Q @ t
            u0, u1 = float(u.min()), float(u.max())
            v0, v1 = float(Q[..., 1].min()), float(Q[..., 1].max())
            # the facade's corner: at u0 on its plane, at the building's base
            pd = float((Q.reshape(-1, 3) @ n).mean())
            org = t * u0 + n * pd
            org[1] = ymin
            fr = Frame(org, t, n)
            W = u1 - u0
            Hf = v1 - ymin
            ci = len(charts)
            vlo = v0 - ymin  # the light map chart covers only the wall's own height
            charts.append(('wall', max(W, 0.5), max(v1 - v0, 0.5), fr))
            uvF = np.stack([u - u0, Q[..., 1] - ymin], -1)
            host = np.concatenate([np.full(uvF.shape[:2] + (1,), ci), uvF - [0, vlo]], -1)
            o.tri(Q, uvF, K_WALL, host)
            if not detail or W < 3.0:
                continue
            area = float(A[wall][sel].sum())
            rect = area / max(W * (v1 - v0), 1e-6) > 0.85 and v0 - ymin < 1.0
            mid = fr.p(W / 2, 1.5, 6.0)
            street = float(near_road(np.array([mid[0]]), np.array([mid[2]]))[0]) < 10.0
            if not rect:
                continue
            add_facade_detail(o, fr, ci, W, Hf, use, fl, sh, seed + k, street, mat, vlo)

    # ── roofs ──
    if roof.any():
        Rt = tri[roof]
        Q = P[Rt]
        x0, z0 = float(Q[..., 0].min()), float(Q[..., 2].min())
        x1, z1 = float(Q[..., 0].max()), float(Q[..., 2].max())
        ci = len(charts)
        charts.append(('roof', max(x1 - x0, 0.5), max(z1 - z0, 0.5), (x0, z0)))
        uvF = np.stack([Q[..., 0] - x0, Q[..., 2] - z0], -1)
        host = np.concatenate([np.full(uvF.shape[:2] + (1,), ci), uvF], -1)
        o.tri(Q, uvF, K_ROOF, host)
        if detail:
            add_roof_detail(o, P, Rt, N[roof], A[roof], ci, x0, z0, use, fl, seed)
    if other.any():
        Q = P[tri[other]]
        o.tri(Q, np.zeros(Q.shape[:2] + (2,)), K_OTHER, np.full(Q.shape[:2] + (3,), -1.0))

    if not o.P:
        return None
    return dict(P=np.concatenate(o.P), F=np.concatenate(o.F), K=np.concatenate(o.K), H=np.concatenate(o.H),
                charts=charts, mat=mat, tint=tint_of(mat, seed), sh=sh, floors=fl, base=ymin, use=use, seed=seed)


def add_facade_detail(o, fr, ci, W, Hf, use, fl, sh, seed, street, mat, vlo=0.0):
    def put(tris, uv, kind):
        host = np.concatenate([np.full(uv.shape[:2] + (1,), ci), np.clip(uv, [0, vlo], [W, Hf]) - [0, vlo]], -1)
        o.tri(tris, uv, kind, host)

    shop = street and (use in (1, 2) or (use == 3 and rnd(seed, 7) < 0.3)) and sh >= 2.7 and W >= 3.5
    # ground floor shopfront: glass (or a closed shutter), pillars, an awning, a sign band
    if shop:
        gh = min(3.0, sh - 0.25)
        bays = max(1, int(W / 3.6))
        bw = (W - 0.4) / bays
        for b in range(bays):
            a0, a1 = 0.2 + b * bw + 0.18, 0.2 + (b + 1) * bw - 0.18
            closed = rnd(seed, 30 + b) < 0.18
            tris, uv = box_on(fr, a0, a1, 0.05, gh, 0.0, 0.03)
            put(tris[:2], uv[:2], K_SHUTTER if closed else K_GLASS)  # only the front face
        for b in range(bays + 1):
            x = 0.2 + b * bw
            tris, uv = box_on(fr, x - 0.2, x + 0.2, 0.0, gh + 0.15, 0.0, 0.14)
            put(tris, uv, K_DETAIL)
        if rnd(seed, 8) < 0.65:
            # a sloped awning over the shop
            c = [int(rnd(seed, 9) * 6)]
            del c
            a0, a1 = 0.15, W - 0.15
            top, low, out = gh + 0.45, gh + 0.05, 0.95
            p = fr.p
            faces = quad_tris(p(a0, low, out), p(a1, low, out), p(a1, top, 0.02), p(a0, top, 0.02))
            faces += quad_tris(p(a0, low - 0.25, out), p(a1, low - 0.25, out), p(a1, low, out), p(a0, low, out))
            tris = np.array(faces)
            d = tris - fr.o
            uv = np.stack([d @ fr.t, d[..., 1]], -1)
            put(tris, uv, K_AWNING)
        if sh >= 3.2:
            tris, uv = box_on(fr, 0.1, W - 0.1, gh + 0.5, min(gh + 1.15, sh + gh * 0 + 0.9), 0.0, 0.12)
            put(tris, uv, K_SIGN)
    # balconies on homes (every floor above the ground floor)
    if street and use in (0, 1) and fl >= 2 and W >= 4.0 and not (shop and fl < 3):
        depth = 0.9 + rnd(seed, 10) * 0.4
        for f in range(1, min(fl, 40)):
            y = f * sh
            if y + 1.2 > Hf - 0.3:
                break
            tris, uv = box_on(fr, 0.3, W - 0.3, y - 0.16, y, 0.0, depth)
            put(tris, uv, K_DETAIL)
            tris, uv = box_on(fr, 0.3, W - 0.3, y, y + 1.05, depth - 0.06, depth)
            put(tris, uv, K_RAIL)
    # floor ledges on offices and public buildings
    if use in (2, 3) and fl >= 3 and mat != M_GLASS and (street or rnd(seed, 11) < 0.5):
        for f in range(1, min(fl, 60)):
            y = f * sh
            if y > Hf - 0.5:
                break
            tris, uv = box_on(fr, 0.0, W, y - 0.14, y + 0.1, 0.0, 0.16)
            put(tris, uv, K_DETAIL)
    # a vertical sign on shops and shop + homes
    if shop and Hf >= 11 and rnd(seed, 12) < 0.55:
        side = 0.7 if rnd(seed, 13) < 0.5 else W - 0.7
        v0, v1 = 4.2, min(Hf - 1.2, 4.2 + (Hf - 4.2) * (0.45 + rnd(seed, 14) * 0.4))
        # perpendicular to the facade: across = out of the wall
        p = fr.p
        q = lambda a, w, v: p(side + a, v, w)
        faces = []
        for (aa, bb) in ((-0.16, 0.16),):
            # left / right big faces (the ones that carry the sign)
            faces += quad_tris(q(aa, 0.15, v0), q(aa, 1.15, v0), q(aa, 1.15, v1), q(aa, 0.15, v1))[::1]
            faces += quad_tris(q(bb, 1.15, v0), q(bb, 0.15, v0), q(bb, 0.15, v1), q(bb, 1.15, v1))
            faces += quad_tris(q(aa, 1.15, v0), q(bb, 1.15, v0), q(bb, 1.15, v1), q(aa, 1.15, v1))
            faces += quad_tris(q(aa, 0.15, v1), q(aa, 1.15, v1), q(bb, 1.15, v1), q(bb, 0.15, v1))
            faces += quad_tris(q(aa, 1.15, v0), q(aa, 0.15, v0), q(bb, 0.15, v0), q(bb, 1.15, v0))
        tris = np.array(faces)
        d = tris - fr.o
        uv = np.stack([d @ fr.t, d[..., 1]], -1)
        put(tris, uv, K_SIGN)


def add_roof_detail(o, P, Rt, Rn, Ra, ci, x0, z0, use, fl, seed):
    flat = Rn[:, 1] > 0.97
    if not flat.any():
        return
    T = Rt[flat]
    Q = P[T]
    top = float(np.median(Q[..., 1]))

    def put(tris, kind):
        tris = np.asarray(tris)
        uv = np.stack([tris[..., 0] - x0, tris[..., 2] - z0], -1)
        host = np.concatenate([np.full(uv.shape[:2] + (1,), ci), uv], -1)
        o.tri(tris, uv, kind, host)

    # parapet: the outline of the flat roof (edges used by one triangle only)
    key = np.round(Q[..., [0, 2]] / 0.05).astype(np.int64)
    kv = key[..., 0] * 10_000_000 + key[..., 1]
    edges = {}
    for i in range(len(T)):
        for a, b in ((0, 1), (1, 2), (2, 0)):
            e = (min(kv[i, a], kv[i, b]), max(kv[i, a], kv[i, b]))
            edges.setdefault(e, []).append((i, a, b))
    hgt = 0.9 if fl >= 3 else 0.5
    faces = []
    for e, lst in edges.items():
        if len(lst) != 1:
            continue
        i, a, b = lst[0]
        pa, pb = Q[i, a], Q[i, b]
        if np.linalg.norm(pb - pa) < 0.3:
            continue
        # the outward side: away from the triangle's third corner
        third = Q[i, 3 - a - b]
        dvec = pb - pa
        nrm = np.array([dvec[2], 0, -dvec[0]])
        nrm /= max(np.linalg.norm(nrm), 1e-9)
        if np.dot(third - pa, nrm) > 0:
            nrm = -nrm
            pa, pb = pb, pa
        inn = -nrm * 0.2
        up = np.array([0, hgt, 0])
        faces += quad_tris(pa, pb, pb + up, pa + up)  # outside (flush with the wall)
        faces += quad_tris(pb + inn, pa + inn, pa + inn + up, pb + inn + up)  # inside
        faces += quad_tris(pa + up, pb + up, pb + up + inn, pa + up + inn)  # top
    if faces:
        put(faces, K_DETAIL)
    # rooftop things, scattered over the flat roof by area
    area = float(Ra[flat].sum())
    if area < 30:
        return
    cum = np.cumsum(Ra[flat]) / area
    n = int(min(8, 1 + area / 90))
    units = []
    for k in range(n * 3):
        if len(units) >= n:
            break
        i = int(np.searchsorted(cum, rnd(seed, 100 + k)))
        i = min(i, len(T) - 1)
        r1, r2 = rnd(seed, 200 + k), rnd(seed, 300 + k)
        if r1 + r2 > 1:
            r1, r2 = 1 - r1, 1 - r2
        p = Q[i, 0] + (Q[i, 1] - Q[i, 0]) * r1 + (Q[i, 2] - Q[i, 0]) * r2
        kind = 'tank' if (use in (0, 1) and k == 0 and fl >= 3) else 'house' if (k == 1 and fl >= 5 and area > 150) else 'ac'
        sz = {'ac': (0.9, 0.8, 0.6), 'tank': (1.6, 1.8, 1.6), 'house': (3.2, 2.6, 2.6)}[kind]
        if any(abs(p[0] - q[0]) < (sz[0] + s[0]) / 2 + 0.3 and abs(p[2] - q[2]) < (sz[2] + s[2]) / 2 + 0.3 for q, s in units):
            continue
        # keep inside: all four corners must be on the roof (point in any flat triangle)
        cs = [(p[0] + sx * sz[0] / 2, p[2] + sz_ * sz[2] / 2) for sx in (-1.4, 1.4) for sz_ in (-1.4, 1.4)]
        if not all(in_tris(Q, cx, cz) for cx, cz in cs):
            continue
        units.append((p, sz))
    for p, sz in units:
        fr = Frame(np.array([p[0] - sz[0] / 2, top, p[2] - sz[2] / 2]), np.array([1.0, 0, 0]), np.array([0, 0, -1.0]))
        tris, _ = box_on(fr, 0, sz[0], 0, sz[1], -sz[2], 0)
        put(tris, K_UNIT)


def in_tris(Q, x, z):
    a, b, c = Q[:, 0, [0, 2]], Q[:, 1, [0, 2]], Q[:, 2, [0, 2]]
    p = np.array([x, z])

    def s(p1, p2, p3):
        return (p1[..., 0] - p3[..., 0]) * (p2[..., 1] - p3[..., 1]) - (p2[..., 0] - p3[..., 0]) * (p1[..., 1] - p3[..., 1])

    d1, d2, d3 = s(p, a, b), s(p, b, c), s(p, c, a)
    neg = (d1 < 0) | (d2 < 0) | (d3 < 0)
    pos = (d1 > 0) | (d2 > 0) | (d3 > 0)
    return bool((~(neg & pos)).any())


# ── light map charts → pages ─────────────────────────────────────────────
def pack_charts(charts, texel=1.0, page=1024, pad=2):
    """shelf-pack the charts (w,h in metres) into pages; returns per chart (page, x, y, scale) in pixels"""
    sizes = [(max(2, int(math.ceil(w / texel)) + 2 * pad), max(2, int(math.ceil(h / texel)) + 2 * pad)) for (_, w, h, _) in charts]
    # charts too big for a page are scaled down to fit
    order = sorted(range(len(charts)), key=lambda i: -sizes[i][1])
    place = [None] * len(charts)
    pg, x, y, row = 0, 0, 0, 0
    for i in order:
        w, h = sizes[i]
        s = 1.0
        if w > page or h > page:
            s = min((page - 1) / w, (page - 1) / h)
            w, h = int(w * s), int(h * s)
        if x + w > page:
            x, y, row = 0, y + row, 0
        if y + h > page:
            pg, x, y, row = pg + 1, 0, 0, 0
        place[i] = (pg, x, y, s)
        x += w
        row = max(row, h)
    return place, pg + 1


def light_uv(H, charts, place, texel=1.0, page=1024, pad=2):
    """per vertex: (page, u, v) in the chunk's light map, from its host (chart id, a, b in metres)"""
    out = np.zeros(H.shape[:-1] + (3,), np.float32)
    cid = H[..., 0].astype(int)
    ok = cid >= 0
    pgs = np.array([p[0] for p in place] + [0])
    px = np.array([p[1] for p in place] + [0], np.float32)
    py = np.array([p[2] for p in place] + [0], np.float32)
    sc = np.array([p[3] for p in place] + [1], np.float32)
    cw = np.array([c[1] for c in charts] + [1], np.float32)
    chh = np.array([c[2] for c in charts] + [1], np.float32)
    ci = np.where(ok, cid, len(place))
    a = np.clip(H[..., 1], 0, cw[ci]) / texel
    b = np.clip(H[..., 2], 0, chh[ci]) / texel
    out[..., 0] = np.where(ok, pgs[ci], -1)
    out[..., 1] = (px[ci] + (pad + a) * sc[ci]) / page
    out[..., 2] = (py[ci] + (pad + b) * sc[ci]) / page
    return out
