"""
Apex Pursuit 7C: the 2025 Project PLATEAU bridge models (3D Tiles 1.1, glb, LOD2;
「3D都市モデル（Project PLATEAU）」国土交通省, CC BY 4.0): the elevated expressways (Shuto)
and road bridges, with their decks, walls and piers, in map coordinates.

Usage: plateau_bridges.py <heights.json> <out.npz> <ward.zip>...
Writes the same layout as plateau25.py (one piece per glb primitive, its texture whole).
"""
import sys, json, struct, zipfile, io, os
import numpy as np
from PIL import Image

HJ = json.load(open(sys.argv[1])); OUT = sys.argv[2]; ZIPS = sys.argv[3:]
LAT0, LON0, KX, KZ = HJ['lat0'], HJ['lon0'], HJ['kx'], HJ['kz']
X0 = HJ['x0']; Z0 = HJ['z0']; X1 = X0 + HJ['step'] * (HJ['nx'] - 1); Z1 = Z0 + HJ['step'] * (HJ['nz'] - 1)
A = 6378137.0; F = 1 / 298.257223563; E2 = F * (2 - F); B = A * (1 - F); EP2 = (A * A - B * B) / (B * B)
TEXDIR = OUT + '_tex'; os.makedirs(TEXDIR, exist_ok=True)

def geodetic(X, Y, Z):
    p = np.hypot(X, Y); th = np.arctan2(Z * A, p * B)
    lat = np.arctan2(Z + EP2 * B * np.sin(th) ** 3, p - E2 * A * np.cos(th) ** 3)
    lon = np.arctan2(Y, X); N = A / np.sqrt(1 - E2 * np.sin(lat) ** 2)
    return np.degrees(lat), np.degrees(lon), p / np.cos(lat) - N

def leaves(Z, tsn):
    root = tsn.rsplit('/', 1)[0] + '/'; out = []
    def anyc(ts): return any(t.get('content') or anyc(t.get('children', [])) for t in ts)
    def walk(t):
        k = t.get('children', [])
        if t.get('content') and not anyc(k): out.append(root + t['content']['uri'])
        for c in k: walk(c)
    walk(json.loads(Z.read(tsn))['root']); return out

allP, allI, allUV, allT = [], [], [], []
ntex = 0
for zf in ZIPS:
    Z = zipfile.ZipFile(zf); names = set(Z.namelist())
    tsn = [n for n in names if 'brid_3dtiles_lod2' in n and n.endswith('tileset.json')]
    if not tsn: continue
    for nm in leaves(Z, tsn[0]):
        if nm not in names: continue
        g = Z.read(nm); rtc = np.zeros(3)
        if g[:4] == b'b3dm':
            ftj, ftb, btj, btb = struct.unpack('<IIII', g[12:28]); g = g[28 + ftj + ftb + btj + btb:]
        if g[:4] != b'glTF': continue
        L = struct.unpack('<I', g[12:16])[0]; j = json.loads(g[20:20 + L])
        off = 20 + L; bl = struct.unpack('<I', g[off:off + 4])[0]; bin_ = g[off + 8: off + 8 + bl]
        def acc(i):
            a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
            dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[a['componentType']]
            k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
            o = bv.get('byteOffset', 0) + a.get('byteOffset', 0); st = bv.get('byteStride')
            if st and st != k * np.dtype(dt).itemsize:
                raw = np.frombuffer(bin_, np.uint8, a['count'] * st, o).reshape(a['count'], st)
                return raw[:, :k * np.dtype(dt).itemsize].copy().view(dt).reshape(a['count'], k)
            return np.frombuffer(bin_, dt, a['count'] * k, o).reshape(a['count'], k)
        rtc = np.array(j.get('extensions', {}).get('CESIUM_RTC', {}).get('center', [0, 0, 0]), np.float64)
        nodes = [n for n in j.get('nodes', []) if 'mesh' in n] or [{'mesh': k} for k in range(len(j['meshes']))]
        for node in nodes:
            T = np.array(node.get('translation', [0, 0, 0]), np.float64)
            for pr in j['meshes'][node['mesh']]['primitives']:
                at = pr['attributes']
                dr = pr.get('extensions', {}).get('KHR_draco_mesh_compression')
                uvd = None
                if dr:
                    import DracoPy
                    bv = j['bufferViews'][dr['bufferView']]
                    dm = DracoPy.decode(bin_[bv.get('byteOffset', 0): bv.get('byteOffset', 0) + bv['byteLength']])
                    da = {a['unique_id']: np.asarray(a['data']) for a in dm.attributes}
                    P = np.asarray(dm.points, np.float64) + T
                    I = np.asarray(dm.faces, np.uint32).ravel()
                    if 'TEXCOORD_0' in dr['attributes']: uvd = da[dr['attributes']['TEXCOORD_0']].astype(np.float32)
                else:
                    P = acc(at['POSITION']).astype(np.float64) + T
                    I = acc(pr['indices']).ravel().astype(np.uint32) if 'indices' in pr else np.arange(len(P), dtype=np.uint32)
                E = np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1) + rtc
                lat, lon, h = geodetic(E[:, 0], E[:, 1], E[:, 2])
                X = np.stack([(lon - LON0) * KX, h, -(lat - LAT0) * KZ], 1)
                cx, cz = X[:, 0].mean(), X[:, 2].mean()
                if not (X0 - 50 < cx < X1 + 50 and Z0 - 50 < cz < Z1 + 50): continue
                tex = -1; UV = np.zeros((len(P), 2), np.float32)
                mat = j['materials'][pr['material']] if 'material' in pr else None
                if mat and 'TEXCOORD_0' in at and 'baseColorTexture' in mat.get('pbrMetallicRoughness', {}):
                    tx = j['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]
                    src = tx['source'] if 'source' in tx else tx.get('extensions', {}).get('EXT_texture_webp', {}).get('source')
                    im = j['images'][src]; bv = j['bufferViews'][im['bufferView']]
                    try:
                        img = Image.open(io.BytesIO(bin_[bv.get('byteOffset', 0): bv.get('byteOffset', 0) + bv['byteLength']])).convert('RGB')
                        tex = 900000000 + ntex; ntex += 1
                        img.save(f'{TEXDIR}/t{tex}.jpg', quality=90)
                        UV = np.clip(uvd if uvd is not None else acc(at['TEXCOORD_0']).astype(np.float32), 0, 1)
                    except Exception:
                        tex = -1
                allP.append(X.astype(np.float32)); allI.append(I); allUV.append(UV); allT.append(tex)
    print(zf, 'pieces', len(allP), flush=True)
offs = np.cumsum([0] + [len(p) for p in allP])[:-1]
np.savez(OUT, P=np.concatenate(allP), I=np.concatenate(allI), UV=np.concatenate(allUV), prim_off=offs,
         prim_ni=np.array([len(i) for i in allI]), tex=np.array(allT, np.int64),
         floors=np.zeros(len(allP), np.int16), use=np.full(len(allP), 4, np.int8))
print('pieces', len(allP), 'verts', sum(len(p) for p in allP), 'textured', sum(1 for t in allT if t >= 0))
