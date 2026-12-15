"""Snap rendered sprites to the palette (nearest colour, alpha thresholded), add an outline.

    python tools/sprites/quantize.py <dir>   (rewrites every PNG in place)"""
import sys
from pathlib import Path

from PIL import Image

from lib import PALETTE, c


def nearest(rgb):
    return min(PALETTE, key=lambda p: (p[0] - rgb[0]) ** 2 * 0.3 + (p[1] - rgb[1]) ** 2 * 0.59 + (p[2] - rgb[2]) ** 2 * 0.11)


def quantize(im: Image.Image) -> Image.Image:
    im = im.convert("RGBA")
    out = Image.new("RGBA", im.size, (0, 0, 0, 0))
    cache = {}
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = im.getpixel((x, y))
            if a < 128:
                continue
            k = (r, g, b)
            if k not in cache:
                cache[k] = nearest(k)
            out.putpixel((x, y), (*cache[k], 255))
    # 1px dark outline outside the silhouette
    a = out.split()[3].load()
    res = out.copy()
    for y in range(out.height):
        for x in range(out.width):
            if a[x, y]:
                continue
            if any(0 <= x + dx < out.width and 0 <= y + dy < out.height and a[x + dx, y + dy] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                res.putpixel((x, y), c("outline"))
    return res


if __name__ == "__main__":
    for p in Path(sys.argv[1]).glob("*.png"):
        quantize(Image.open(p)).save(p)
        print("ok", p.name)
