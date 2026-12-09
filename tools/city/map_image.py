"""
Apex Pursuit 7D: the Tokyo city map (for the full-screen map and the minimap in free roam).
Draws OpenStreetMap data (© OpenStreetMap contributors, ODbL) in the game's coordinates:
water, parks, buildings, rail, roads by class. Writes art/tokyo-map.webp and the bounds.

Usage: map_image.py <work dir> <out.webp>
"""
import json, glob, sys
import numpy as np
from PIL import Image, ImageDraw

WORK, OUT = sys.argv[1], sys.argv[2]
H = json.load(open(f'{WORK}/tokyo4/heights.json'))
LAT0, LON0, KX, KZ = H['lat0'], H['lon0'], H['kx'], H['kz']
X0, Z0 = H['x0'], H['z0']; X1 = X0 + H['step'] * (H['nx'] - 1); Z1 = Z0 + H['step'] * (H['nz'] - 1)
PX = 3072
S = PX / max(X1 - X0, Z1 - Z0)  # px per metre
W = int((X1 - X0) * S); Hh = int((Z1 - Z0) * S)
SS = 2  # supersampling
img = Image.new('RGB', (W * SS, Hh * SS), (24, 27, 32))
d = ImageDraw.Draw(img)

def pts(w):
    g = w.get('geometry') or []
    out = []
    for p in g:
        if not p: continue
        x = (p['lon'] - LON0) * KX; z = -(p['lat'] - LAT0) * KZ
        out.append(((x - X0) * S * SS, (z - Z0) * S * SS))
    return out

ways = {}
for f in sorted(glob.glob(f'{WORK}/osm/part*.json')):
    for e in json.load(open(f))['elements']:
        if e['type'] == 'way': ways[e['id']] = e
W_ = list(ways.values())
def tags(w): return w.get('tags', {})

# water, parks
for w in W_:
    t = tags(w)
    if t.get('natural') == 'water' or t.get('waterway') == 'riverbank' or t.get('landuse') == 'reservoir':
        p = pts(w)
        if len(p) >= 3: d.polygon(p, fill=(22, 46, 68))
for w in W_:
    t = tags(w)
    if t.get('leisure') in ('park', 'garden') or t.get('landuse') in ('grass', 'forest', 'cemetery', 'meadow') or t.get('natural') in ('wood', 'scrub', 'grassland'):
        p = pts(w)
        if len(p) >= 3: d.polygon(p, fill=(30, 52, 38))
for w in W_:
    t = tags(w)
    if t.get('waterway') in ('river', 'canal', 'stream'):
        p = pts(w)
        if len(p) >= 2: d.line(p, fill=(30, 62, 92), width=int(6 * SS))
# buildings
for w in W_:
    if 'building' in tags(w):
        p = pts(w)
        if len(p) >= 3: d.polygon(p, fill=(44, 49, 57), outline=(52, 58, 67))
# rail
for w in W_:
    t = tags(w)
    if t.get('railway') in ('rail', 'subway', 'light_rail') and t.get('tunnel') not in ('yes',):
        p = pts(w)
        if len(p) >= 2: d.line(p, fill=(92, 84, 110), width=int(2.2 * SS))
# roads: minor first, majors on top
CLS = [
    (('service', 'living_street', 'pedestrian', 'unclassified', 'residential'), (70, 77, 87), 1.6),
    (('tertiary', 'tertiary_link'), (112, 121, 133), 2.6),
    (('secondary', 'secondary_link'), (150, 160, 172), 3.2),
    (('primary', 'primary_link', 'trunk', 'trunk_link'), (196, 204, 214), 4.0),
    (('motorway', 'motorway_link'), (224, 168, 72), 4.2),
]
for names, col, wd in CLS:
    for w in W_:
        t = tags(w)
        if t.get('highway') in names and t.get('tunnel') not in ('yes',) and t.get('area') != 'yes':
            p = pts(w)
            if len(p) >= 2: d.line(p, fill=col, width=max(1, int(wd * SS)), joint='curve')
img = img.resize((W, Hh), Image.LANCZOS)
img.save(OUT, 'WEBP', quality=82, method=6)
print(OUT, img.size, 'bounds', json.dumps({'x0': X0, 'z0': Z0, 'x1': X0 + W / S, 'z1': Z0 + Hh / S}))
