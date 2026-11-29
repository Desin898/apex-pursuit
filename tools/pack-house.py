# 5D.1: the "China house" (a .usdz) → assets/china-house/ in the game's own pack format (see pack-assets.py):
# one .bin of geometry, a part per material (metres, Y up, the footprint centred on the origin at ground level),
# and its colour and normal textures as WebP.   python3 -I tools/pack-house.py <China_HOUSE_beta.usdz>
import sys, json, zipfile, tempfile, pathlib
import numpy as np
from PIL import Image
from pxr import Usd, UsdGeom, UsdShade, Gf
ROOT = pathlib.Path(__file__).resolve().parent.parent / 'assets'
src = pathlib.Path(sys.argv[1])
tmp = pathlib.Path(tempfile.mkdtemp())
zipfile.ZipFile(src).extractall(tmp)
st = Usd.Stage.Open(str(tmp / 'scene.usdc'))
mpu = UsdGeom.GetStageMetersPerUnit(st)
xc = UsdGeom.XformCache()
parts = {}
for p in st.Traverse():
    if not p.IsA(UsdGeom.Mesh):
        continue
    m = UsdGeom.Mesh(p)
    M = np.array(xc.GetLocalToWorldTransform(p), dtype=np.float64)  # row-vector convention
    pts = np.array(m.GetPointsAttr().Get(), dtype=np.float64)
    cnt = np.array(m.GetFaceVertexCountsAttr().Get()); idx = np.array(m.GetFaceVertexIndicesAttr().Get())
    pv = UsdGeom.PrimvarsAPI(p).GetPrimvar('st0'); uv = np.array(pv.Get(), dtype=np.float32)
    uvi = np.array(pv.GetIndices()) if pv.IsIndexed() else None
    nr = m.GetNormalsAttr().Get(); nr = np.array(nr, dtype=np.float64) if nr else None
    P = (np.c_[pts, np.ones(len(pts))] @ M)[:, :3] * mpu
    R = M[:3, :3]
    # one vertex per face corner (UVs and normals are per corner)
    corner_v = idx
    corner_uv = (uvi if uvi is not None else np.arange(len(idx))) if pv.GetInterpolation() == 'faceVarying' else (uvi[idx] if uvi is not None else idx)
    pos = P[corner_v]
    if nr is not None:
        n = nr if m.GetNormalsInterpolation() == 'faceVarying' else nr[corner_v]
        nor = n @ R
    else:
        nor = np.zeros_like(pos)
    nor /= np.linalg.norm(nor, axis=1, keepdims=True) + 1e-12
    tri = []
    k = 0
    for c in cnt:
        for j in range(1, c - 1):
            tri += [k, k + j, k + j + 1]
        k += c
    name = UsdShade.MaterialBindingAPI(p).ComputeBoundMaterial()[0].GetPrim().GetName()
    parts.setdefault(name, []).append((pos, nor, uv[corner_uv], np.array(tri, dtype=np.uint32)))
allP = np.vstack([q[0] for v in parts.values() for q in v])
origin = np.array([(allP[:, 0].min() + allP[:, 0].max()) / 2, allP[:, 1].min(), (allP[:, 2].min() + allP[:, 2].max()) / 2])
out = ROOT / 'china-house'; out.mkdir(parents=True, exist_ok=True)
blob = bytearray(); recs = {}
for name, lst in parts.items():
    P = np.vstack([q[0] for q in lst]) - origin; N = np.vstack([q[1] for q in lst]); U = np.vstack([q[2] for q in lst])
    I, base = [], 0
    for q in lst:
        I.append(q[3] + base); base += len(q[0])
    I = np.concatenate(I)
    # weld identical corners to keep under 65536 vertices
    key = np.round(np.c_[P, N, U], 5)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    P, N, U, I = P[first], N[first], U[first], inv.reshape(-1)[I]
    assert len(P) < 65536, (name, len(P))
    # USD's v runs up, as three's TextureLoader expects (flipY): no flip
    rec = {}
    for nm, arr, dt in (('pos', P, 'f4'), ('nor', N, 'f4'), ('uv', U, 'f4'), ('idx', I, 'u2')):
        while len(blob) % 4: blob.append(0)
        rec[nm] = [len(blob), int(arr.size)]
        blob += np.ascontiguousarray(arr, dtype=dt).tobytes()
    rec['min'] = [round(float(v), 4) for v in P.min(0)]; rec['max'] = [round(float(v), 4) for v in P.max(0)]; rec['tris'] = int(len(I) // 3)
    recs[name] = rec
    print(f'  {name}: {len(P)} verts, {len(I)//3} tris')
    for kind, size, alpha in (('baseColor', 512, True), ('normal', 256, False)):
        f = next((tmp / '0').glob(f'{name}_{kind}.*'), None)
        if f:
            im = Image.open(f).convert('RGBA' if (alpha and f.suffix == '.png') else 'RGB').resize((size, size), Image.LANCZOS)
            im.save(out / f'{name}-{kind}.webp', 'WEBP', quality=84, method=6)
            rec[kind] = f'{name}-{kind}.webp'
(out / 'china-house.bin').write_bytes(bytes(blob))
packs = json.load(open(ROOT / 'packs.json'))
packs['china'] = {'bin': 'china-house/china-house.bin', 'parts': recs}
json.dump(packs, open(ROOT / 'packs.json', 'w'), indent=1)
(out / 'license.txt').write_text('China_HOUSE_beta.usdz, supplied by the game\'s author. Source and licence to be confirmed; credit the original author here.\n')
print('size', np.round(allP.max(0) - allP.min(0), 2), 'kB', len(blob) // 1024)
