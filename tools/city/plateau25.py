"""
Apex Pursuit 7C: reads the 2025 Project PLATEAU building models (3D Tiles LOD2 with textures;
「3D都市モデル（Project PLATEAU）」国土交通省, CC BY 4.0) for the Tokyo map.

The 2025 tiles keep one big texture per tile shared by all its buildings, so this splits every
tile into single buildings (by _BATCHID) and crops each building's part of the texture at full
resolution. It also keeps each building's floors and use (homes / shops / offices), for the
night windows and the neon.

Usage: plateau25.py <heights.json> <out.npz> <ward.zip>...
Writes <out>.npz (per building: positions, indices, uvs into its own crop, floors, use)
and <out>_tex/b<N>.jpg (one crop per building).
"""
import sys, json, struct, zipfile, io, os
import numpy as np
from PIL import Image
from multiprocessing import Pool

HJ = json.load(open(sys.argv[1])); OUT = sys.argv[2]; ZIPS = sys.argv[3:]
LAT0, LON0, KX, KZ = HJ['lat0'], HJ['lon0'], HJ['kx'], HJ['kz']
X0 = HJ['x0']; Z0 = HJ['z0']; X1 = X0 + HJ['step'] * (HJ['nx'] - 1); Z1 = Z0 + HJ['step'] * (HJ['nz'] - 1)
A = 6378137.0; F = 1 / 298.257223563; E2 = F * (2 - F); B = A * (1 - F); EP2 = (A * A - B * B) / (B * B)
TEXDIR = OUT + '_tex'
os.makedirs(TEXDIR, exist_ok=True)
Image.MAX_IMAGE_PIXELS = None

# use classes: 0 home, 1 shop + home, 2 shops / offices / hotels, 3 public / other
USE = {'住宅': 0, '共同住宅': 0, '店舗等併用住宅': 1, '店舗等併用共同住宅': 1, '作業所併用住宅': 1,
       '商業施設': 2, '業務施設': 2, '宿泊施設': 2, '商業系複合施設': 2}

def geodetic(X, Y, Z):
    p = np.hypot(X, Y); th = np.arctan2(Z * A, p * B)
    lat = np.arctan2(Z + EP2 * B * np.sin(th) ** 3, p - E2 * A * np.cos(th) ** 3)
    lon = np.arctan2(Y, X)
    N = A / np.sqrt(1 - E2 * np.sin(lat) ** 2)
    return np.degrees(lat), np.degrees(lon), p / np.cos(lat) - N

def bt_column(bt, btbin, key, n):
    v = bt.get(key)
    if v is None: return [None] * n
    if isinstance(v, dict):  # binary body
        dt = {'DOUBLE': np.float64, 'FLOAT': np.float32, 'INT': np.int32, 'UNSIGNED_INT': np.uint32, 'BYTE': np.int8,
              'UNSIGNED_BYTE': np.uint8, 'SHORT': np.int16, 'UNSIGNED_SHORT': np.uint16}[v['componentType']]
        return list(np.frombuffer(btbin, dt, n, v['byteOffset']))
    return v

def one_tile(job):
    try:
        return _one_tile(job)
    except Exception as e:
        print('tile failed', job[1], e, flush=True); return []

def _one_tile(job):
    zf, name, base = job
    z = zipfile.ZipFile(zf); b = z.read(name)
    ftj, ftb, btj, btb = struct.unpack('<IIII', b[12:28])
    ft = json.loads(b[28:28 + ftj]); n = ft.get('BATCH_LENGTH', 0)
    bt = json.loads(b[28 + ftj + ftb: 28 + ftj + ftb + btj]) if btj else {}
    btbin = b[28 + ftj + ftb + btj: 28 + ftj + ftb + btj + btb]
    storeys = bt_column(bt, btbin, 'bldg:storeysAboveGround', n)
    height = bt_column(bt, btbin, 'bldg:measuredHeight', n)
    usage = bt_column(bt, btbin, 'bldg:usage', n)
    glb = b[28 + ftj + ftb + btj + btb:]
    L = struct.unpack('<I', glb[12:16])[0]; j = json.loads(glb[20:20 + L])
    off = 20 + L; bl = struct.unpack('<I', glb[off:off + 4])[0]; bin_ = glb[off + 8: off + 8 + bl]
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
    out = []; ti = 0
    for m in j['meshes']:
        for pr in m['primitives']:
            at = pr['attributes']
            dr = pr.get('extensions', {}).get('KHR_draco_mesh_compression')
            if dr:  # 2025 tiles are Draco-compressed
                import DracoPy
                bv = j['bufferViews'][dr['bufferView']]
                dm = DracoPy.decode(bin_[bv.get('byteOffset', 0): bv.get('byteOffset', 0) + bv['byteLength']])
                da = {a['unique_id']: np.asarray(a['data']) for a in dm.attributes}
                Pall = np.asarray(dm.points, np.float64)
                I0 = np.asarray(dm.faces, np.int64).ravel()
                UVall = da[dr['attributes']['TEXCOORD_0']].astype(np.float64) if 'TEXCOORD_0' in dr['attributes'] else None
                BIDall = da[dr['attributes']['_BATCHID']].ravel().astype(np.int64) if '_BATCHID' in dr['attributes'] else np.zeros(len(Pall), np.int64)
            else:
                Pall = acc(at['POSITION']).astype(np.float64)
                I0 = acc(pr['indices']).ravel().astype(np.int64) if 'indices' in pr else np.arange(len(Pall))
                UVall = acc(at['TEXCOORD_0']).astype(np.float64) if 'TEXCOORD_0' in at else None
                BIDall = acc(at['_BATCHID']).ravel().astype(np.int64) if '_BATCHID' in at else np.zeros(len(Pall), np.int64)
            img = None
            mat = j['materials'][pr['material']] if 'material' in pr else None
            if mat and UVall is not None and 'baseColorTexture' in mat.get('pbrMetallicRoughness', {}):
                tx = j['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]
                src = tx['source'] if 'source' in tx else tx.get('extensions', {}).get('EXT_texture_webp', {}).get('source')
                im = j['images'][src]
                try:
                    if 'bufferView' in im:
                        bv = j['bufferViews'][im['bufferView']]
                        raw = bin_[bv.get('byteOffset', 0): bv.get('byteOffset', 0) + bv['byteLength']]
                    elif im.get('uri', '').startswith('data:'):
                        import base64; raw = base64.b64decode(im['uri'].split(',', 1)[1])
                    else:
                        raw = z.read(name.rsplit('/', 1)[0] + '/' + im['uri'])
                    img = Image.open(io.BytesIO(raw)).convert('RGB')
                except Exception:
                    img = None
            tex_id = None
            E = np.stack([Pall[:, 0], -Pall[:, 2], Pall[:, 1]], 1) + rtc
            lat, lon, h = geodetic(E[:, 0], E[:, 1], E[:, 2])
            X = np.stack([(lon - LON0) * KX, h, -(lat - LAT0) * KZ], 1)
            tri = I0.reshape(-1, 3); tb = BIDall[tri[:, 0]]
            for bid in np.unique(tb):
                t = tri[tb == bid]
                used, inv = np.unique(t.ravel(), return_inverse=True)
                P = X[used]
                cx, cz = P[:, 0].mean(), P[:, 2].mean()
                if not (X0 - 50 < cx < X1 + 50 and Z0 - 50 < cz < Z1 + 50): continue
                UV = None; tex = -1
                if img is not None:
                    # the tile's texture is saved once, whole; the chunk packer cuts the walls out of it
                    if tex_id is None:
                        tex_id = base * 100 + ti; ti += 1
                        img.save(f'{TEXDIR}/t{tex_id}.jpg', quality=88)
                    tex = tex_id
                    UV = UVall[used].astype(np.float32)
                k = int(bid)
                st = storeys[k] if k < len(storeys) else None
                hg = height[k] if k < len(height) else None
                us = usage[k] if k < len(usage) else None
                floors = int(st) if st not in (None, 0) else (max(1, int(round(float(hg) / 3.2))) if hg not in (None,) and hg == hg and float(hg) > 0 else 0)
                out.append((P.astype(np.float32), inv.astype(np.uint32), UV, tex, floors, USE.get(us, 3) if us else 3))
    return out

if __name__ == '__main__':
    jobs = []
    for zi, zf in enumerate(ZIPS):
        # the tilesets refine by REPLACE: inner tiles are coarser copies of their children, so
        # only the leaves (the finest detail) are kept
        Z = zipfile.ZipFile(zf); allnames = Z.namelist()
        tsn = [n for n in allnames if n.endswith('_lod2/tileset.json') and 'no_texture' not in n][0]
        root = tsn.rsplit('/', 1)[0] + '/'
        names = []
        def walk(t):
            kids = t.get('children', [])
            if t.get('content') and not any_content(kids): names.append(root + t['content']['uri'])
            for ch in kids: walk(ch)
        def any_content(ts):
            return any(t.get('content') or any_content(t.get('children', [])) for t in ts)
        walk(json.loads(Z.read(tsn))['root'])
        names = [n for n in names if n in set(allnames)]
        jobs += [(zf, n, zi * 10000 + k) for k, n in enumerate(names)]
    print('tiles', len(jobs), flush=True)
    allP, allI, allUV, allT, allF, allU = [], [], [], [], [], []
    with Pool(max(2, os.cpu_count() or 2)) as pool:
        for k, res in enumerate(pool.imap_unordered(one_tile, jobs, chunksize=2)):
            for P, I, UV, tex, fl, us in res:
                allP.append(P); allI.append(I)
                allUV.append(UV if UV is not None else np.zeros((len(P), 2), np.float32))
                allT.append(tex); allF.append(fl); allU.append(us)
            if k % 100 == 0: print(k, 'tiles', len(allP), 'buildings', flush=True)
    offs = np.cumsum([0] + [len(p) for p in allP])[:-1]
    np.savez(OUT, P=np.concatenate(allP), I=np.concatenate(allI), UV=np.concatenate(allUV),
             prim_off=offs, prim_ni=np.array([len(i) for i in allI]), tex=np.array(allT, np.int64),
             floors=np.array(allF, np.int16), use=np.array(allU, np.int8))
    print('buildings', len(allP), 'verts', sum(len(p) for p in allP), 'textured', sum(1 for t in allT if t >= 0))
