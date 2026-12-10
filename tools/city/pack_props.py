"""Apex Pursuit 10A: packs the street props for the game: art/tk-props-col.webp and -nrm.webp (one 512 px
square per prop, stacked) and src/world/tokyo/propLib.data.ts (each prop's mesh: positions, normals, uv
and indices, base64).  Colour alpha: 0 cut out, 128 solid, 255 glows at night; normal alpha: roughness.
  python pack_props.py <props out dir> <repo>"""
import sys, os, base64, json
import numpy as np
from PIL import Image
SRC, REPO = sys.argv[1], sys.argv[2]
sys.argv = sys.argv[:1]
TYPES = ['aircon', 'aircon_rust', 'bin', 'crate1', 'crate2', 'crate3', 'ubox1', 'ubox2', 'trashbag', 'cbox', 'wcrate', 'barrier',
         'epole_tr', 'epole', 'vending', 'bike', 'cone', 'lantern', 'sign_blue', 'sign_stop']
MADE_HERE = {'epole_tr', 'epole', 'vending', 'bike', 'cone', 'lantern', 'sign_blue', 'sign_stop'}
S = 512
col = Image.new('RGBA', (S, S * len(TYPES))); nrm = Image.new('RGBA', (S, S * len(TYPES)))
lib = []
for i, t in enumerate(TYPES):
    c = Image.open(os.path.join(SRC, t + '_col.png')).convert('RGBA').resize((S, S))
    n = Image.open(os.path.join(SRC, t + '_nrm.png')).convert('RGBA').resize((S, S))
    if t not in MADE_HERE:
        # baked: colour alpha held the roughness; the bake's misses (pure black) are cut out
        a = np.asarray(c).copy(); rough = a[..., 3].copy()
        miss = a[..., :3].max(-1) <= 1
        a[..., 3] = np.where(miss, 0, 128); c = Image.fromarray(a, 'RGBA')
        b = np.asarray(n).copy(); b[..., 3] = rough; n = Image.fromarray(b, 'RGBA')
    col.paste(c, (0, i * S)); nrm.paste(n, (0, i * S))
    d = np.load(os.path.join(SRC, t + '.npz'))
    P, N, U, I = d['P'].astype(np.float32), d['N'].astype(np.float32), d['U'].astype(np.float32), d['I'].astype(np.uint32)
    lib.append({'name': t, 'P': base64.b64encode(P.tobytes()).decode(), 'N': base64.b64encode(N.astype(np.float16).tobytes()).decode(),
                'U': base64.b64encode(U.astype(np.float16).tobytes()).decode(), 'I': base64.b64encode(I.astype(np.uint16 if P.shape[0] < 65536 else np.uint32).tobytes()).decode(),
                'i32': int(P.shape[0] >= 65536), 'two': int('two' in d.files)})
col.save(os.path.join(REPO, 'art/tk-props-col.webp'), 'WEBP', quality=86, method=6)
nrm.save(os.path.join(REPO, 'art/tk-props-nrm.webp'), 'WEBP', quality=90, method=6)
with open(os.path.join(REPO, 'src/world/tokyo/propLib.data.ts'), 'w') as f:
    f.write('// 10A: the Tokyo street props (tools/city/pack_props.py; do not edit). Poly Haven models (CC0), reduced and\n'
            '// baked; the utility poles, vending machine, bicycle, cone, lantern and road signs made in the tool.\n')
    f.write('export type PropMesh = { name: string; P: string; N: string; U: string; I: string; i32: number; two: number };\n')
    f.write('export const PROP_LIB: PropMesh[] = ' + json.dumps(lib) + ';\n')
print('ok', os.path.getsize(os.path.join(REPO, 'art/tk-props-col.webp')), os.path.getsize(os.path.join(REPO, 'art/tk-props-nrm.webp')), os.path.getsize(os.path.join(REPO, 'src/world/tokyo/propLib.data.ts')))
