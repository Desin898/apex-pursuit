"""
Apex Pursuit 7A: reads Project PLATEAU 3D city models (3D Tiles, b3dm; MLIT Japan, CC BY 4.0 compatible
open data: 「3D都市モデル（Project PLATEAU）」国土交通省) for the Tokyo map and turns them into game
coordinates (x east, y up, z south, metres, the map's origin), clipped to the map.

Usage: plateau.py <heights.json> <out.npz> <ward.zip>...
Writes per building-primitive: positions, indices, uvs, texture ids; and the textures as jpg files.
This first pass (geometry) is what the bake uses; textures are kept for the game's city models.
"""
import sys, json, struct, zipfile, io, os
import numpy as np

HJ = json.load(open(sys.argv[1])); OUT = sys.argv[2]; ZIPS = sys.argv[3:]
LAT0, LON0, KX, KZ = HJ['lat0'], HJ['lon0'], HJ['kx'], HJ['kz']
X0 = HJ['x0']; Z0 = HJ['z0']; X1 = X0 + HJ['step'] * (HJ['nx'] - 1); Z1 = Z0 + HJ['step'] * (HJ['nz'] - 1)
A = 6378137.0; F = 1 / 298.257223563; E2 = F * (2 - F); B = A * (1 - F); EP2 = (A * A - B * B) / (B * B)
def geodetic(X, Y, Z):
    p = np.hypot(X, Y); th = np.arctan2(Z * A, p * B)
    lat = np.arctan2(Z + EP2 * B * np.sin(th) ** 3, p - E2 * A * np.cos(th) ** 3)
    lon = np.arctan2(Y, X)
    N = A / np.sqrt(1 - E2 * np.sin(lat) ** 2)
    h = p / np.cos(lat) - N
    return np.degrees(lat), np.degrees(lon), h

def glb_parts(glb):
    L = struct.unpack('<I', glb[12:16])[0]; j = json.loads(glb[20:20 + L])
    off = 20 + L; bl = struct.unpack('<I', glb[off:off + 4])[0]; bin_ = glb[off + 8: off + 8 + bl]
    def acc(i):
        a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
        dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[a['componentType']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        o = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        stride = bv.get('byteStride')
        if stride and stride != n * np.dtype(dt).itemsize:
            raw = np.frombuffer(bin_, np.uint8, a['count'] * stride, o).reshape(a['count'], stride)
            return raw[:, :n * np.dtype(dt).itemsize].copy().view(dt).reshape(a['count'], n)
        return np.frombuffer(bin_, dt, a['count'] * n, o).reshape(a['count'], n)
    rtc = np.array(j.get('extensions', {}).get('CESIUM_RTC', {}).get('center', [0, 0, 0]), np.float64)
    out = []
    for m in j['meshes']:
        for pr in m['primitives']:
            # primitives often share one big vertex list: keep only the vertices this one uses
            Pall = acc(pr['attributes']['POSITION'])
            I0 = acc(pr['indices']).ravel().astype(np.int64) if 'indices' in pr else np.arange(len(Pall))
            used, inv = np.unique(I0, return_inverse=True)
            P = Pall[used].astype(np.float64); I = inv.astype(np.uint32)
            UV = acc(pr['attributes']['TEXCOORD_0'])[used].astype(np.float32) if 'TEXCOORD_0' in pr['attributes'] else None
            BID = acc(pr['attributes']['_BATCHID']).ravel()[used] if '_BATCHID' in pr['attributes'] else None
            tex = None
            mat = j['materials'][pr['material']] if 'material' in pr else None
            if mat and 'baseColorTexture' in mat.get('pbrMetallicRoughness', {}):
                img = j['images'][j['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]
                bv = j['bufferViews'][img['bufferView']]
                tex = bin_[bv.get('byteOffset', 0): bv.get('byteOffset', 0) + bv['byteLength']]
            col = None
            if mat: col = mat.get('pbrMetallicRoughness', {}).get('baseColorFactor')
            # glTF is y-up: back to the tile's z-up (ECEF) frame
            E = np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1) + rtc
            out.append((E, I, UV, BID, tex, col))
    return out

allP, allI, allUV, allT, texs, cols, base = [], [], [], [], [], [], 0
nprim = 0
for zf in ZIPS:
    z = zipfile.ZipFile(zf)
    for name in z.namelist():
        if not name.endswith('.b3dm'): continue
        b = z.read(name)
        ftj, ftb, btj, btb = struct.unpack('<IIII', b[12:28])
        glb = b[28 + ftj + ftb + btj + btb:]
        for E, I, UV, BID, tex, col in glb_parts(glb):
            lat, lon, h = geodetic(E[:, 0], E[:, 1], E[:, 2])
            x = (lon - LON0) * KX; zz = -(lat - LAT0) * KZ
            # keep primitives whose middle is on the map
            cx, cz = x.mean(), zz.mean()
            if not (X0 - 50 < cx < X1 + 50 and Z0 - 50 < cz < Z1 + 50): continue
            allP.append(np.stack([x, h, zz], 1).astype(np.float32)); allI.append(I)
            allUV.append(UV if UV is not None else np.zeros((len(x), 2), np.float32))
            tid = -1
            if tex is not None: tid = len(texs); texs.append(tex)
            allT.append(np.full(len(x), tid, np.int32)); cols.append(col); nprim += 1
    print(zf, 'primitives so far', nprim, 'textures', len(texs), flush=True)
os.makedirs(OUT + '_tex', exist_ok=True)
for i, t in enumerate(texs): open(f'{OUT}_tex/t{i:05d}.jpg', 'wb').write(t)
offs = np.cumsum([0] + [len(p) for p in allP])[:-1]
np.savez(OUT, P=np.concatenate(allP), I=np.concatenate([i + o for i, o in zip(allI, offs)]).astype(np.uint32), UV=np.concatenate(allUV),
         T=np.concatenate(allT), prim_off=offs, prim_ni=np.array([len(i) for i in allI]))
print('verts', sum(len(p) for p in allP), 'tris', sum(len(i) for i in allI) // 3, 'textures', len(texs))
