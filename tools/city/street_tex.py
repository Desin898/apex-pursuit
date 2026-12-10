"""Apex Pursuit 10A: textures for the street: shop signs with Japanese words (made up, no brands),
shop interiors seen through the glass, the vending machine's front.
  python street_tex.py <font dir> <out dir>
Writes signs.png (2048x2048: 32 vertical signs 128x512 on top, 40 band signs 512x96 below; RGB colour,
A how much it glows at night), interiors.png (2048x1024: 8 rooms 512x512, the back wall and shelves),
vending.png (512x512)."""
import sys, os, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
FD, OUT = sys.argv[1], sys.argv[2]
R = random.Random(9)
FONTS = [os.path.join(FD, f) for f in ('noto.ttf', 'dela-gothic-one.ttf', 'm-plus-rounded-1c.ttf', 'yuji-syuku.ttf', 'reggae-one.ttf')]
WORDS = ['ラーメン', '居酒屋', '焼肉', '寿司', 'カフェ', '薬局', '書店', '喫茶', '美容室', '歯科', '不動産', 'カラオケ', '中華料理',
         'そば', 'うどん', '焼鳥', '弁当', '定食', '花屋', 'ホテル', '駐車場', '24時間', '営業中', 'クリーニング', '洋服', '時計',
         '眼鏡', '銭湯', '古着', '雑貨', '整骨院', '学習塾', 'パン', '和菓子', '牛丼', 'たこ焼', '餃子', 'バー', 'スナック', '麻雀',
         'ゲーム', 'マッサージ', 'ネットカフェ', '天ぷら', 'とんかつ', 'おでん', '酒', '質', '鍼灸', '動物病院']
NAMES = ['さくら', 'まるや', 'ひかり', 'はなまる', '大黒', '富士', '松屋', '竹の家', '一番', '花月', 'あさひ', '山田', '鈴木', '東京', '新宿', '月光', '銀河', '福', '夢', '桜']
STYLES = [  # background, text, glow of background, glow of text
    ((245, 245, 240), (200, 20, 30), 0.55, 0.6), ((250, 220, 40), (20, 20, 20), 0.5, 0.5), ((190, 20, 30), (255, 255, 255), 0.45, 0.9),
    ((20, 40, 140), (255, 255, 255), 0.4, 0.9), ((15, 15, 15), (255, 60, 160), 0.0, 1.0), ((15, 15, 15), (60, 220, 255), 0.0, 1.0),
    ((30, 120, 60), (255, 255, 255), 0.4, 0.9), ((245, 245, 240), (20, 60, 160), 0.55, 0.6), ((240, 120, 20), (255, 255, 255), 0.5, 0.9),
    ((15, 15, 15), (255, 220, 80), 0.0, 1.0), ((120, 60, 30), (250, 230, 200), 0.15, 0.7), ((230, 230, 225), (30, 30, 30), 0.5, 0.4)]

def panel(w, h, text, vertical, st, font):
    bg, fg, gb, gt = st
    im = Image.new('RGB', (w, h), bg); gl = Image.new('L', (w, h), int(gb * 255))
    d = ImageDraw.Draw(im); g = ImageDraw.Draw(gl)
    # a border, sometimes a second colour band
    bw = max(3, w // 40) if vertical else max(3, h // 16)
    d.rectangle([0, 0, w - 1, h - 1], outline=fg, width=bw); g.rectangle([0, 0, w - 1, h - 1], outline=int(gt * 200), width=bw)
    chars = list(text)
    if vertical:
        n = len(chars); size = min(int(w * 0.72), int((h - 30) / max(n, 1) * 0.92))
        f = ImageFont.truetype(font, size)
        y = (h - n * size * 1.05) / 2
        for c in chars:
            d.text((w / 2, y + size / 2), c, fill=fg, font=f, anchor='mm'); g.text((w / 2, y + size / 2), c, fill=int(gt * 255), font=f, anchor='mm')
            y += size * 1.05
    else:
        size = int(h * 0.62)
        f = ImageFont.truetype(font, size)
        while f.getlength(text) > w * 0.9 and size > 10:
            size -= 2; f = ImageFont.truetype(font, size)
        d.text((w / 2, h / 2), text, fill=fg, font=f, anchor='mm'); g.text((w / 2, h / 2), text, fill=int(gt * 255), font=f, anchor='mm')
    if gb == 0:  # neon: a soft halo round the letters
        halo = gl.filter(ImageFilter.GaussianBlur(3)); gl = Image.fromarray(np.maximum(np.asarray(gl), (np.asarray(halo) * 0.5).astype(np.uint8)))
    return Image.merge('RGBA', (*im.split(), gl))

atlas = Image.new('RGBA', (2048, 2048), (0, 0, 0, 0))
for i in range(32):
    t = R.choice(WORDS if R.random() < 0.7 else NAMES)
    if len(t) < 3 and R.random() < 0.5: t = t + R.choice(WORDS)[:2]
    atlas.paste(panel(128, 512, t, True, R.choice(STYLES), R.choice(FONTS)), ((i % 16) * 128, (i // 16) * 512))
for i in range(40):
    t = R.choice(NAMES) + R.choice(WORDS) if R.random() < 0.6 else R.choice(WORDS)
    atlas.paste(panel(512, 96, t, False, R.choice(STYLES), R.choice(FONTS)), ((i % 4) * 512, 1024 + (i // 4) * 96))
atlas.save(os.path.join(OUT, 'signs.png'))

# ── shop interiors: the back wall seen through the glass (shelves, counters, lights) ──
def shelves(d, x0, y0, w, h, rows, bright):
    for r in range(rows):
        y = y0 + r * h / rows
        d.rectangle([x0, y + h / rows - 8, x0 + w, y + h / rows - 2], fill=(200, 200, 205) if bright else (90, 70, 50))
        x = x0 + 4
        while x < x0 + w - 10:
            pw = R.randint(10, 26); ph = R.randint(int(h / rows * 0.45), int(h / rows * 0.8))
            col = tuple(R.randint(40, 255) for _ in range(3))
            d.rectangle([x, y + h / rows - 8 - ph, x + pw - 2, y + h / rows - 8], fill=col); x += pw
ROOMS = []
def room(kind):
    im = Image.new('RGB', (512, 512)); d = ImageDraw.Draw(im)
    if kind == 'konbini':
        d.rectangle([0, 0, 512, 512], fill=(235, 238, 240)); shelves(d, 10, 60, 492, 330, 5, True)
        d.rectangle([0, 0, 512, 40], fill=(250, 250, 255))
        for x in range(20, 512, 90): d.rectangle([x, 8, x + 60, 20], fill=(255, 255, 255))
        d.rectangle([0, 400, 512, 512], fill=(210, 210, 214))
    elif kind == 'izakaya':
        d.rectangle([0, 0, 512, 512], fill=(70, 40, 25)); d.rectangle([0, 330, 512, 512], fill=(110, 70, 40))
        for x in range(30, 512, 110):
            d.ellipse([x, 60, x + 60, 140], fill=(230, 60, 40)); d.rectangle([x + 25, 40, x + 35, 60], fill=(30, 20, 10))
        shelves(d, 40, 160, 430, 150, 2, False)
        f = ImageFont.truetype(FONTS[3], 40); d.text((256, 380), '本日のおすすめ', fill=(240, 230, 210), font=f, anchor='mm')
    elif kind == 'cafe':
        d.rectangle([0, 0, 512, 512], fill=(150, 110, 80)); d.rectangle([0, 300, 512, 512], fill=(90, 60, 40))
        for x in range(40, 512, 120): d.rectangle([x, 330, x + 80, 345], fill=(60, 40, 25)); d.ellipse([x + 20, 60, x + 60, 100], fill=(255, 230, 170))
        shelves(d, 60, 140, 390, 140, 2, False)
    elif kind == 'clothes':
        d.rectangle([0, 0, 512, 512], fill=(230, 225, 215)); d.rectangle([0, 420, 512, 512], fill=(170, 150, 130))
        d.rectangle([20, 120, 492, 126], fill=(60, 60, 60))
        x = 30
        while x < 480:
            c = tuple(R.randint(30, 230) for _ in range(3)); d.rectangle([x, 126, x + 22, 300], fill=c); x += 26
    elif kind == 'pharmacy':
        d.rectangle([0, 0, 512, 512], fill=(245, 250, 250)); shelves(d, 10, 40, 492, 360, 6, True)
        d.rectangle([0, 0, 512, 30], fill=(40, 160, 90))
    elif kind == 'bar':
        d.rectangle([0, 0, 512, 512], fill=(25, 18, 30)); shelves(d, 60, 80, 390, 220, 3, False)
        d.rectangle([0, 320, 512, 360], fill=(80, 50, 30)); d.rectangle([0, 0, 512, 10], fill=(200, 80, 160))
    elif kind == 'laundry':
        d.rectangle([0, 0, 512, 512], fill=(220, 225, 230))
        for x in range(20, 500, 120):
            for y in (80, 260):
                d.rectangle([x, y, x + 100, y + 150], fill=(240, 240, 240), outline=(150, 150, 150), width=3); d.ellipse([x + 15, y + 30, x + 85, y + 100], fill=(60, 70, 80))
    else:  # office / lobby
        d.rectangle([0, 0, 512, 512], fill=(200, 200, 195)); d.rectangle([150, 220, 360, 330], fill=(120, 100, 80))
        for x in range(40, 512, 150): d.rectangle([x, 60, x + 90, 180], fill=(170, 190, 200))
    return im
inter = Image.new('RGB', (2048, 1024))
for i, k in enumerate(['konbini', 'izakaya', 'cafe', 'clothes', 'pharmacy', 'bar', 'laundry', 'office']):
    inter.paste(room(k), ((i % 4) * 512, (i // 4) * 512))
inter.save(os.path.join(OUT, 'interiors.png'))

# ── vending machine front ──
vm = Image.new('RGBA', (512, 512), (240, 240, 245, 0)); d = ImageDraw.Draw(vm)
d.rectangle([0, 0, 512, 512], fill=(235, 236, 240, 0))
d.rectangle([24, 24, 488, 300], fill=(250, 252, 255, 230))  # the lit window with the drinks
for r in range(3):
    y = 40 + r * 88
    for c in range(8):
        x = 36 + c * 56
        col = R.choice([(200, 30, 30), (30, 90, 200), (240, 200, 40), (30, 150, 70), (240, 240, 240), (120, 70, 30), (230, 110, 20), (20, 20, 20)])
        d.rounded_rectangle([x, y, x + 40, y + 62], 8, fill=col + (230,)); d.rectangle([x + 6, y + 20, x + 34, y + 34], fill=(255, 255, 255, 230))
        d.rectangle([x + 10, y + 68, x + 30, y + 76], fill=(40, 200, 90, 255))  # price button light
d.rectangle([60, 330, 300, 380], fill=(30, 30, 35, 0)); d.rectangle([340, 320, 470, 420], fill=(70, 70, 75, 0))
d.rectangle([60, 420, 452, 480], fill=(25, 25, 28, 0))  # the slot
f = ImageFont.truetype(FONTS[0], 26); d.text((180, 355), 'つめた〜い', fill=(30, 120, 255, 255), font=f, anchor='mm')
vm.save(os.path.join(OUT, 'vending.png'))
print('ok')
