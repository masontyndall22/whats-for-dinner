#!/usr/bin/env python3
"""Make every app icon from one square picture.

    pip3 install pillow
    python3 scripts/make-icons.py my-logo.png              # dark background (#0b0d10)
    python3 scripts/make-icons.py my-logo.png "#ffffff"    # any background colour

Writes icons/icon-192.png, icon-512.png, icon-maskable-512.png (artwork shrunk to the 80% safe zone
so Android's circle/squircle crop never cuts it) and apple-touch-icon-180.png (no transparency, as
iOS needs). Use a square image at least 512x512. Then bump VERSION in sw.js.
"""
import sys
from pathlib import Path
from PIL import Image

if len(sys.argv) < 2:
    sys.exit(__doc__)
src = Image.open(sys.argv[1]).convert('RGBA')
bg = sys.argv[2] if len(sys.argv) > 2 else '#0b0d10'
out = Path(__file__).resolve().parent.parent / 'icons'
out.mkdir(exist_ok=True)

def fit(size, scale=1.0):
    canvas = Image.new('RGBA', (size, size), bg)
    inner = int(size * scale)
    art = src.copy()
    art.thumbnail((inner, inner), Image.LANCZOS)
    canvas.alpha_composite(art, ((size - art.width) // 2, (size - art.height) // 2))
    return canvas

fit(192).save(out / 'icon-192.png')
fit(512).save(out / 'icon-512.png')
fit(512, 0.8).save(out / 'icon-maskable-512.png')
fit(180).convert('RGB').save(out / 'apple-touch-icon-180.png')
print('Wrote 4 icons to', out)
