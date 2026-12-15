"""Pixel-art helpers for Ajan Ofisi sprites (palette-only, crisp, iso 2:1).

World units: 1 tile = 16 units in x and y, height in screen pixels.
Projection (same as src/game/iso.ts): sx = X - Y, sy = (X + Y) / 2 - Z.
Light comes from the top left: top face lightest, +y face (front-left) mid, +x face (front-right) dark.
"""
from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
PALETTE = [tuple(int(h[i : i + 2], 16) for i in (1, 3, 5)) for h in json.loads((ROOT / "src/assets/palette.json").read_text())["colors"]]

# names → palette index (Endesga 32), same names as src/game/palette.ts
N = dict(
    rust=0, orange=1, sand=2, tan=3, wood=4, woodDark=5, outline=6, wine=7, red=8, flame=9, amber=10,
    yellow=11, green=12, greenDark=13, forest=14, deepTeal=15, blue=16, sky=17, cyan=18, white=19,
    silver=20, steel=21, slate=22, navy=23, ink=24, night=25, hot=26, plum=27, pink=28, rose=29,
    skin=30, skinDark=31,
)


def c(name: str) -> tuple[int, int, int, int]:
    r, g, b = PALETTE[N[name]]
    return (r, g, b, 255)


# light / mid / dark ramps per material
RAMP = {
    "wood": ("tan", "wood", "woodDark"),
    "darkwood": ("wood", "woodDark", "outline"),
    "metal": ("silver", "steel", "slate"),
    "darkmetal": ("slate", "navy", "ink"),
    "green": ("green", "greenDark", "forest"),
    "blue": ("sky", "blue", "navy"),
    "cyan": ("cyan", "sky", "blue"),
    "white": ("white", "silver", "steel"),
    "red": ("red", "wine", "outline"),
    "orange": ("amber", "flame", "rust"),
    "yellow": ("yellow", "amber", "flame"),
    "plum": ("pink", "plum", "outline"),
    "sand": ("sand", "tan", "wood"),
    "rose": ("rose", "pink", "plum"),
    "teal": ("greenDark", "forest", "deepTeal"),
}


class Canvas:
    """Transparent RGBA canvas with a world origin at pixel (ox, oy)."""

    def __init__(self, w: int, h: int, ox: int, oy: int):
        self.im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.im)
        self.ox, self.oy = ox, oy

    def P(self, X: float, Y: float, Z: float = 0) -> tuple[int, int]:
        return (round(self.ox + X - Y), round(self.oy + (X + Y) / 2 - Z))

    def poly(self, pts, col):
        self.d.polygon(pts, fill=col)

    def px(self, x: int, y: int, col):
        if 0 <= x < self.im.width and 0 <= y < self.im.height:
            self.im.putpixel((x, y), col)

    def rect(self, x: int, y: int, w: int, h: int, col):
        if w > 0 and h > 0:
            self.d.rectangle([x, y, x + w - 1, y + h - 1], fill=col)

    def line(self, pts, col):
        self.d.line(pts, fill=col, width=1)

    def box(self, X, Y, Z, w, h, d, ramp="wood", top=None, left=None, right=None, outline=True):
        """Box from (X,Y,Z) with size w×h (world units) and height d (px)."""
        L, M, D = (c(n) for n in RAMP[ramp])
        top, left, right = top or L, left or M, right or D
        A, B, C_, Dd = self.P(X, Y, Z + d), self.P(X + w, Y, Z + d), self.P(X + w, Y + h, Z + d), self.P(X, Y + h, Z + d)
        b, c2, dd = self.P(X + w, Y, Z), self.P(X + w, Y + h, Z), self.P(X, Y + h, Z)
        self.poly([Dd, C_, c2, dd], left)
        self.poly([B, C_, c2, b], right)
        self.poly([A, B, C_, Dd], top)
        if outline:
            col = c("outline")
            self.line([A, B, b, c2, dd, Dd, A], col)
        return self

    def face_left(self, X, Y, Z, u, v):
        """Point on the +y face plane at y=Y: u along x, v up."""
        return self.P(X + u, Y, Z + v)

    def face_right(self, X, Y, Z, u, v):
        """Point on the +x face plane at x=X: u along y, v up."""
        return self.P(X, Y + u, Z + v)

    def outline_silhouette(self, col=None):
        """Darken pixels on the outer edge (inner outline, keeps the size)."""
        col = col or c("outline")
        a = self.im.split()[3].load()
        w, h = self.im.size
        edge = []
        for y in range(h):
            for x in range(w):
                if a[x, y] == 0:
                    continue
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = x + dx, y + dy
                    if not (0 <= nx < w and 0 <= ny < h) or a[nx, ny] == 0:
                        edge.append((x, y))
                        break
        for p in edge:
            self.im.putpixel(p, col)

    def crop(self) -> tuple[Image.Image, tuple[int, int]]:
        """Trim transparent borders; returns the image and the world origin inside it."""
        bb = self.im.getbbox() or (0, 0, 1, 1)
        return self.im.crop(bb), (self.ox - bb[0], self.oy - bb[1])


def check_palette(im: Image.Image) -> list[tuple[int, int, int]]:
    """Colours of opaque pixels that are not in the palette (should be empty)."""
    pal = set(PALETTE)
    bad = set()
    for r, g, b, a in im.getdata():
        if a and (r, g, b) not in pal:
            bad.add((r, g, b))
    return sorted(bad)
