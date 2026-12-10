"""9C: packs each city chunk (c_<x>_<z>.bin) into a PNG, byte for byte (RGB pixels, no colour
profile), so hosts that serve only images and scripts can carry it without base64's extra third.
  python bin2png.py <dir>"""
import sys, glob, os, struct
import numpy as np
from PIL import Image
W = 2048
for f in sorted(glob.glob(os.path.join(sys.argv[1], 'c_*.bin'))):
    b = open(f, 'rb').read()
    d = b'APX1' + struct.pack('<I', len(b)) + b
    n = -(-len(d) // 3)
    h = -(-n // W)
    a = np.zeros(W * h * 3, np.uint8); a[:len(d)] = np.frombuffer(d, np.uint8)
    Image.fromarray(a.reshape(h, W, 3), 'RGB').save(f[:-4] + '.png', compress_level=1)
