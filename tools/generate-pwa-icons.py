#!/usr/bin/env python3
"""Regenera os ícones PWA (PNG) do SEO Livre e do wluizimoveis.com.br.

Os PNG ficam em public/icons/ (o GitHub só recebe texto pelo conector,
por isso este script guarda a receita). Requer Pillow: pip install pillow
Uso: python3 tools/generate-pwa-icons.py
"""
from PIL import Image, ImageDraw, ImageFont
import os

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "icons")


def seo(size):
    img = Image.new("RGB", (size, size), (255, 255, 255))
    d = ImageDraw.Draw(img)
    bars = [("#4285f4", 0.26), ("#ea4335", 0.46), ("#fbbc04", 0.34), ("#34a853", 0.62)]
    x0, ybase, w, gap = size * 0.14, size * 0.84, size * 0.12, size * 0.08
    for i, (c, h) in enumerate(bars):
        x = x0 + i * (w + gap)
        d.rounded_rectangle([x, ybase - size * h, x + w, ybase], radius=int(size * 0.04), fill=c)
    return img


def wluiz(size):
    img = Image.new("RGB", (size, size), (32, 43, 56))
    d = ImageDraw.Draw(img)
    d.text((size / 2, size * 0.44), "W", font=ImageFont.truetype(FONT, int(size * 0.52)),
           fill=(255, 255, 255), anchor="mm")
    bw, bh = size * 0.42, max(4, int(size * 0.045))
    x, y = (size - bw) / 2, size * 0.74
    d.rounded_rectangle([x, y, x + bw, y + bh], radius=bh / 2, fill=(37, 211, 102))
    return img


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for prefix, fn in (("", seo), ("wluiz-", wluiz)):
        for sz in (192, 512):
            fn(sz).save(os.path.join(OUT, f"{prefix}icon-{sz}.png"), "PNG", optimize=True)
        fn(512).save(os.path.join(OUT, f"{prefix}icon-maskable-512.png"), "PNG", optimize=True)
        fn(180).save(os.path.join(OUT, f"{prefix}apple-touch-icon.png"), "PNG", optimize=True)
    print("ícones gerados em", os.path.normpath(OUT))
