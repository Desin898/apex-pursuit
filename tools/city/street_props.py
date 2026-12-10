"""Apex Pursuit 10A: the street props made here (not from Poly Haven): a Japanese concrete utility pole
(with and without a transformer), a vending machine, a city bicycle, a traffic cone, a red paper lantern
and two road signs. Each: <name>.npz (P, N, U, I; metres, y up) and <name>_col.png (RGB; A: 0 cut out,
128 solid, 255 glows at night) + <name>_nrm.png (flat; A roughness).
  python street_props.py <poly haven tex dir> <tex dir (vending.png)> <font dir> <out dir>"""
import sys, os, math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
PH, TX, FD, OUT = sys.argv[1:5]
S = 512

class Mesh:
    def __init__(s): s.P, s.N, s.U, s.I = [], [], [], []
    def tri(s, a, b, c, ua, ub, uc):
        n = np.cross(np.subtract(b, a), np.subtract(c, a)); l = np.linalg.norm(n); n = n / l if l > 0 else np.array([0, 1, 0.])
        k = len(s.P); s.P += [a, b, c]; s.N += [n, n, n]; s.U += [ua, ub, uc]; s.I += [k, k + 1, k + 2]
    def quad(s, a, b, c, d, r):  # r: uv rect (u0, v0, u1, v1), a b c d counter-clockwise from outside
        u0, v0, u1, v1 = r
        s.tri(a, b, c, (u0, v0), (u1, v0), (u1, v1)); s.tri(a, c, d, (u0, v0), (u1, v1), (u0, v1))
    def box(s, c, sz, r, rs=None, skip=()):
        x, y, z = c; a, b, h = sz[0] / 2, sz[1] / 2, sz[2] / 2
        p = lambda i, j, k: (x + i * a, y + j * b, z + k * h)
        F = {'f': (p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1)), 'b': (p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1)),
             'l': (p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1)), 'r': (p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1)),
             't': (p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1)), 'd': (p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1))}
        for k, q in F.items():
            if k in skip: continue
            s.quad(*q, r if (k == 'f' or rs is None) else rs)
    def cyl(s, base, r0, r1, h, seg, r, axis='y', caps=True):
        bx, by, bz = base; u0, v0, u1, v1 = r
        def P(ang, t, rad):
            cx, cy = math.cos(ang) * rad, math.sin(ang) * rad
            if axis == 'y': return (bx + cx, by + t * h, bz + cy)
            if axis == 'x': return (bx + t * h, by + cy, bz + cx)
            return (bx + cx, by + cy, bz + t * h)
        for i in range(seg):
            a0, a1 = 2 * math.pi * i / seg, 2 * math.pi * (i + 1) / seg
            ua, ub = u0 + (u1 - u0) * i / seg, u0 + (u1 - u0) * (i + 1) / seg
            s.tri(P(a0, 0, r0), P(a1, 1, r1), P(a1, 0, r0), (ua, v0), (ub, v1), (ub, v0))
            s.tri(P(a0, 0, r0), P(a0, 1, r1), P(a1, 1, r1), (ua, v0), (ua, v1), (ub, v1))
            if caps:
                cu, cv = (u0 + u1) / 2, (v0 + v1) / 2
                s.tri(P(0, 1, 0), P(a1, 1, r1), P(a0, 1, r1), (cu, cv), (cu, cv), (cu, cv))
        if axis != 'y':  # the winding above assumes y: flip the side faces for the others
            pass
    def ring(s, c, R, r, seg, side, rect):  # a wheel in the plane x = c.x
        u0, v0, u1, v1 = rect
        for i in range(seg):
            for j in range(side):
                def p(ii, jj):
                    a = 2 * math.pi * ii / seg; b = 2 * math.pi * jj / side
                    rr = R + r * math.cos(b)
                    return (c[0] + r * math.sin(b), c[1] + rr * math.sin(a), c[2] + rr * math.cos(a))
                s.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), rect)
    def ellipsoid(s, c, rx, ry, seg, rings, rect):
        u0, v0, u1, v1 = rect
        def p(i, j):
            a = 2 * math.pi * i / seg; b = math.pi * j / rings - math.pi / 2
            return (c[0] + rx * math.cos(b) * math.cos(a), c[1] + ry * math.sin(b), c[2] + rx * math.cos(b) * math.sin(a))
        for i in range(seg):
            for j in range(rings):
                uv = lambda ii, jj: (u0 + (u1 - u0) * ii / seg, v0 + (v1 - v0) * jj / rings)
                a, b, cc, d = p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)
                s.tri(a, cc, b, uv(i, j), uv(i + 1, j + 1), uv(i + 1, j)); s.tri(a, d, cc, uv(i, j), uv(i, j + 1), uv(i + 1, j + 1))
    def save(s, name, col, rough=0.7):
        P = np.array(s.P, np.float32); N = np.array(s.N, np.float32); U = np.array(s.U, np.float32)
        # faces made the wrong way round (axis cylinders): point every normal away from the part's middle
        np.savez(os.path.join(OUT, name + '.npz'), P=P, N=N, U=U, I=np.array(s.I, np.uint32), two=np.array([1]))
        col.save(os.path.join(OUT, name + '_col.png'))
        nrm = Image.new('RGBA', (S, S), (128, 128, 255, int(rough * 255))); nrm.save(os.path.join(OUT, name + '_nrm.png'))
        print('PROP', name, len(s.I) // 3, 'tris', (P.max(0) - P.min(0)).round(2).tolist(), flush=True)

def ph(name, size):
    p = os.path.join(PH, f'{name}_diff_1k.jpg')
    return Image.open(p).convert('RGB').resize(size) if os.path.exists(p) else Image.new('RGB', size, (128, 128, 128))
def rgba(im, a=128):
    im = im.convert('RGBA'); im.putalpha(a); return im
def fill(c, size): return Image.new('RGBA', size, tuple(c) + (128,))
R = lambda u0, v0, u1, v1: (u0, 1 - v1, u1, 1 - v0)  # rect in image terms (top-left origin) -> uv (v up)

# ── utility pole: tapered concrete, a crossarm, insulators, the plate, the striped guard at the foot ──
def pole(tr):
    m = Mesh(); col = Image.new('RGBA', (S, S))
    conc = ph('concrete_wall_008', (256, S)); d = ImageDraw.Draw(conc)
    for y in range(0, S, 4):  # grime gets heavier toward the foot
        d.line([(0, y), (256, y)], fill=(70, 66, 60), width=1) if np.random.rand() < (y / S) ** 3 * 0.5 else None
    col.paste(rgba(conc), (0, 0))
    col.paste(fill((95, 98, 100), (128, 256)), (256, 0))            # metal (crossarm)
    col.paste(fill((225, 222, 210), (64, 256)), (384, 0))           # porcelain
    col.paste(fill((120, 128, 125), (64, 256)), (448, 0))           # transformer
    st = Image.new('RGBA', (256, 128)); sd = ImageDraw.Draw(st)       # yellow and black guard
    for x in range(-128, 256, 32): sd.polygon([(x, 128), (x + 16, 128), (x + 144, 0), (x + 128, 0)], fill=(230, 190, 20, 128))
    st2 = Image.new('RGBA', (256, 128), (25, 25, 25, 128)); st2.alpha_composite(st); col.paste(st2, (256, 256))
    pl = Image.new('RGBA', (128, 128), (240, 240, 235, 128)); pd = ImageDraw.Draw(pl)  # number plate
    f = ImageFont.truetype(os.path.join(FD, 'noto.ttf'), 30); pd.text((64, 40), '新宿', fill=(20, 20, 20, 128), font=f, anchor='mm')
    pd.text((64, 88), f'{np.random.randint(10, 99)}', fill=(20, 20, 20, 128), font=f, anchor='mm'); col.paste(pl, (384, 256))
    H = 10.8
    m.cyl((0, 0, 0), 0.21, 0.13, H, 12, R(0, 0, 0.5, 1.0), caps=True)
    m.cyl((0, 0.2, 0), 0.225, 0.215, 1.6, 12, R(0.5, 0.5, 1.0, 0.75), caps=False)           # guard at the foot
    m.box((0, 2.6, 0.2), (0.3, 0.42, 0.02), R(0.75, 0.5, 1.0, 0.75), skip=('b',))          # plate
    for y, w in ((H - 0.5, 1.9), (H - 1.6, 1.4)):
        m.box((0, y, 0), (w, 0.09, 0.09), R(0.5, 0, 0.75, 0.5))                           # crossarms
        for x in np.linspace(-w / 2 + 0.12, w / 2 - 0.12, 3):
            m.cyl((x, y + 0.045, 0), 0.05, 0.035, 0.18, 6, R(0.75, 0, 0.875, 0.5))          # insulators
    if tr:
        m.cyl((0.0, H - 4.0, -0.48), 0.3, 0.3, 1.0, 10, R(0.875, 0, 1.0, 0.5))             # transformer drum
        m.box((0, H - 3.6, -0.2), (0.12, 0.08, 0.36), R(0.5, 0, 0.75, 0.5))
    m.save('epole_tr' if tr else 'epole', col, 0.85)

# ── vending machine ──
def vending():
    m = Mesh(); col = Image.new('RGBA', (S, S), (238, 240, 244, 128))
    vm = Image.open(os.path.join(TX, 'vending.png')).convert('RGBA').resize((384, 512)); a = np.asarray(vm)[..., 3]
    vm.putalpha(Image.fromarray(np.where(a > 100, 255, 128).astype(np.uint8)))
    col.paste(vm, (0, 0))
    band = Image.new('RGBA', (128, 512), (200, 30, 40, 128)); col.paste(band, (384, 0))  # side colour (tinted per machine)
    m.box((0, 0.915, 0), (1.0, 1.83, 0.72), R(0, 0, 0.75, 1.0), R(0.75, 0, 1.0, 1.0))
    m.save('vending', col, 0.35)

# ── a city bicycle (mamachari): two wheels, frame, basket, saddle ──
def bike():
    m = Mesh(); col = Image.new('RGBA', (S, S), (160, 165, 170, 128))
    ImageDraw.Draw(col).rectangle([0, 0, 255, 255], fill=(25, 25, 25, 128))  # tyres (top left)
    ImageDraw.Draw(col).rectangle([256, 0, 511, 255], fill=(180, 180, 185, 128))  # chrome
    bk = Image.new('RGBA', (256, 256), (0, 0, 0, 0)); bd = ImageDraw.Draw(bk)  # basket mesh (cut out)
    for i in range(0, 256, 32): bd.line([(i, 0), (i, 256)], fill=(170, 170, 175, 128), width=6); bd.line([(0, i), (256, i)], fill=(170, 170, 175, 128), width=6)
    col.paste(bk, (0, 256))
    tyre, chrome, frame, basket = R(0, 0, 0.5, 0.5), R(0.5, 0, 1, 0.5), R(0.5, 0.5, 1, 1), R(0, 0.5, 0.5, 1)
    for z in (-0.55, 0.55): m.ring((0, 0.33, z), 0.3, 0.025, 16, 4, tyre)
    def tube(a, b, w=0.035, r=frame):
        a, b = np.array(a, float), np.array(b, float); c = (a + b) / 2; L = np.linalg.norm(b - a)
        # an upright box rotated into place: build along y then rotate
        d = (b - a) / L; up = np.array([0, 1.0, 0]); ax = np.cross(up, d); s = np.linalg.norm(ax); ang = math.atan2(s, d @ up)
        k0 = len(m.P); m.box((0, 0, 0), (w, L, w), r)
        if s > 1e-6:
            ax /= s; K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); Rm = np.eye(3) + math.sin(ang) * K + (1 - math.cos(ang)) * K @ K
        else: Rm = np.eye(3)
        for i in range(k0, len(m.P)): m.P[i] = tuple(Rm @ np.array(m.P[i]) + c); m.N[i] = tuple(Rm @ np.array(m.N[i]))
    tube((0, 0.33, -0.55), (0, 0.85, -0.2)); tube((0, 0.85, -0.2), (0, 0.33, 0.1)); tube((0, 0.33, 0.1), (0, 0.33, -0.55))
    tube((0, 0.33, 0.1), (0, 0.95, 0.45)); tube((0, 0.95, 0.45), (0, 0.33, 0.55)); tube((0, 0.85, -0.2), (0, 0.95, 0.45))
    tube((-0.28, 1.05, 0.45), (0.28, 1.05, 0.45), 0.025, chrome); tube((0, 0.95, 0.45), (0, 1.05, 0.45), 0.03, chrome)
    m.box((0, 0.97, -0.22), (0.14, 0.06, 0.26), tyre)                                    # saddle
    m.box((0, 0.98, 0.72), (0.36, 0.26, 0.28), basket)                                    # basket
    m.box((0, 0.62, -0.62), (0.28, 0.02, 0.3), chrome)                                    # rear rack
    m.save('bike', col, 0.5)

# ── traffic cone ──
def cone():
    m = Mesh(); col = Image.new('RGBA', (S, S), (230, 80, 20, 128)); d = ImageDraw.Draw(col)
    for y0 in (130, 300): d.rectangle([0, y0, S, y0 + 70], fill=(240, 240, 240, 128))
    m.cyl((0, 0.03, 0), 0.15, 0.03, 0.68, 10, R(0, 0, 1, 0.9), caps=True)
    m.box((0, 0.015, 0), (0.38, 0.03, 0.38), R(0, 0.9, 1, 1.0))
    m.save('cone', col, 0.6)

# ── red paper lantern (glows) ──
def lantern():
    m = Mesh(); col = Image.new('RGBA', (S, S), (205, 30, 25, 255)); d = ImageDraw.Draw(col)
    for y in range(0, S, 24): d.line([(0, y), (S, y)], fill=(160, 20, 18, 255), width=3)
    f = ImageFont.truetype(os.path.join(FD, 'yuji-syuku.ttf'), 150)
    for x in (128, 384): d.text((x, 256), '酒', fill=(20, 10, 10, 200), font=f, anchor='mm')
    d.rectangle([0, 0, S, 40], fill=(20, 20, 20, 128)); d.rectangle([0, S - 40, S, S], fill=(20, 20, 20, 128))
    m.ellipsoid((0, 0.32, 0), 0.2, 0.32, 12, 8, (0, 0, 1, 1))
    m.save('lantern', col, 0.8)

# ── road signs: a blue round sign (cycles and pedestrians) and a red triangle (止まれ) on a pole ──
def sign(kind):
    m = Mesh(); col = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(col)
    d.rectangle([256, 0, S, S], fill=(170, 172, 175, 128))  # pole
    if kind == 'blue':
        d.ellipse([10, 10, 246, 246], fill=(240, 240, 240, 128)); d.ellipse([20, 20, 236, 236], fill=(25, 80, 180, 128))
        d.polygon([(128, 60), (170, 130), (140, 130), (140, 200), (116, 200), (116, 130), (86, 130)], fill=(245, 245, 245, 128))
    else:
        d.polygon([(10, 20), (246, 20), (128, 236)], fill=(245, 245, 245, 128)); d.polygon([(30, 32), (226, 32), (128, 210)], fill=(200, 25, 35, 128))
        f = ImageFont.truetype(os.path.join(FD, 'noto.ttf'), 44); d.text((128, 80), '止まれ', fill=(250, 250, 250, 128), font=f, anchor='mm')
    m.cyl((0, 0, 0), 0.04, 0.04, 2.9, 8, R(0.5, 0, 1, 1), caps=True)
    m.quad((-0.3, 2.35, 0.05), (0.3, 2.35, 0.05), (0.3, 2.95, 0.05), (-0.3, 2.95, 0.05), R(0, 0, 0.5, 0.5))
    m.quad((0.3, 2.35, 0.04), (-0.3, 2.35, 0.04), (-0.3, 2.95, 0.04), (0.3, 2.95, 0.04), R(0.5, 0.6, 0.6, 0.7))
    m.save('sign_' + kind, col, 0.4)

np.random.seed(3)
pole(True); pole(False); vending(); bike(); cone(); lantern(); sign('blue'); sign('stop')
