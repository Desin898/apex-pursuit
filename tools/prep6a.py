import json, os, numpy as np, cv2
from PIL import Image
A = '/home/claude/apex-pursuit/art/ph'
# ── 1. ground AO atlas ──
T = json.load(open('ao/out/tiles.json'))
tiles = [tuple(t) for t in T['tiles'] if os.path.exists(f'ao/out/ao_{t[0]}_{t[1]}.png')]
COLS = 9; ROWS = (len(tiles) + COLS - 1) // COLS
PR, PG = 512, 256
R = np.full((ROWS * PR, COLS * PR), 255, np.uint8); G = np.full((ROWS * PG, COLS * PG), 255, np.uint8)
slots = []
for k, (tx, tz) in enumerate(tiles):
    im = np.array(Image.open(f'ao/out/ao_{tx}_{tz}.png').convert('RGB'))[::-1]  # row 0 = v 0
    c, r = k % COLS, k // COLS
    R[r*PR:(r+1)*PR, c*PR:(c+1)*PR] = cv2.resize(im[:, :, 0], (PR, PR), interpolation=cv2.INTER_AREA)
    G[r*PG:(r+1)*PG, c*PG:(c+1)*PG] = cv2.resize(im[:, :, 1], (PG, PG), interpolation=cv2.INTER_AREA)
    slots.append([tx, tz, c, r])
# webp keeps grey images in luma only; stored rows top-down = atlas row 0 first
Image.fromarray(R).save(f'{A}/../hanagiri-ao-near.webp', quality=88, method=6)
Image.fromarray(G).save(f'{A}/../hanagiri-ao-sky.webp', quality=88, method=6)
txs = [s[0] for s in slots]; tzs = [s[1] for s in slots]
meta = {'tile': 256, 'cols': COLS, 'rows': ROWS, 'x0': min(txs), 'z0': min(tzs), 'nx': max(txs) - min(txs) + 1, 'nz': max(tzs) - min(tzs) + 1, 'slots': slots}
json.dump(meta, open('/tmp/ao_meta.json', 'w'))
print('ao atlas', R.shape, G.shape, len(slots), os.path.getsize(f'{A}/../hanagiri-ao-near.webp')//1024, 'KB', os.path.getsize(f'{A}/../hanagiri-ao-sky.webp')//1024, 'KB')
# ── 2. skies: HDR -> 8-bit sRGB (Reinhard on luminance, normalised), sun azimuth ──
skies = {}
for fn in sorted(os.listdir('game/sky')):
    hdr = cv2.imread(f'game/sky/{fn}', cv2.IMREAD_ANYDEPTH | cv2.IMREAD_COLOR)[:, :, ::-1].astype(np.float32)
    h, w, _ = hdr.shape
    upper = hdr[: h // 2]
    lum = upper @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    yy, xx = np.unravel_index(np.argmax(cv2.GaussianBlur(lum, (31, 31), 0)), lum.shape)
    sun_u = xx / w  # 0..1 across the panorama
    sun_el = (0.5 - yy / h) * np.pi
    # exposure: put the median sky at mid grey, then a soft shoulder for the bright sun area
    key = np.median(lum[: h // 4 + 1]) + 1e-6
    x = hdr * (0.18 / key)
    L = x @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    Lt = L / (1 + L / 4.0)
    x = x * (Lt / np.maximum(L, 1e-6))[..., None]
    srgb = np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(np.clip(x, 0, None), 1 / 2.4) - 0.055)
    out = np.clip(srgb * 255 + 0.5, 0, 255).astype(np.uint8)
    out = out[: h // 2 + h // 16]  # only the sky (and a little below the horizon): half the size
    name = fn.split('__')[0]
    Image.fromarray(out).resize((2048, out.shape[0] * 2048 // w)).save(f'{A}/sky-{name}.webp', quality=82, method=6)
    # mean colour near the horizon and up high (linear, as stored) to match the game's own gradient
    lin = (np.power((out.astype(np.float32) / 255 + 0.055) / 1.055, 2.4))
    hh = out.shape[0]
    hor = lin[int(hh * 0.80): int(hh * 0.885)].reshape(-1, 3).mean(0); top = lin[: int(hh * 0.25)].reshape(-1, 3).mean(0)
    skies[name] = {'sunU': round(float(sun_u), 4), 'sunEl': round(float(sun_el), 3), 'hor': [round(float(v), 4) for v in hor], 'top': [round(float(v), 4) for v in top], 'rows': hh / (h)}
    print(name, fn.split('__')[1], skies[name], os.path.getsize(f'{A}/sky-{name}.webp') // 1024, 'KB')
json.dump(skies, open('/tmp/sky_meta.json', 'w'))
# ── 3. materials: 1k webp (colour) and normal maps ──
MAT = {'road': 'asphalt_02', 'cliff': 'rock_face_03', 'snow': 'snow_02', 'grass': 'leafy_grass', 'verge': 'forest_ground_04', 'roof': 'grey_roof_tiles_02', 'planks': 'weathered_planks', 'wall': 'concrete_wall_003'}
for use, aid in MAT.items():
    for m, tag in (('Diffuse', 'col'), ('nor_gl', 'nrm'), ('Rough', 'rgh')):
        f = f'game/tex/{use}__{aid}_{m}_1k.jpg'
        if not os.path.exists(f): print('missing', f); continue
        im = Image.open(f).convert('RGB' if tag != 'rgh' else 'L')
        if tag == 'rgh': im = im.resize((512, 512))
        im.save(f'{A}/{use}-{tag}.webp', quality=86 if tag != 'nrm' else 90, method=6)
print('materials', sum(os.path.getsize(f'{A}/{f}') for f in os.listdir(A) if not f.startswith('sky')) // 1024, 'KB total')
