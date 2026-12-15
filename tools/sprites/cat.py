"""Office cat (§5.7.8): walk, sit, sleep, hide, jump, rub, puff (uneasy), purr. Faces right.
Canvas 24×20, feet centre at (12, 18)."""
from PIL import Image

from lib import c

W, H, FX, FY = 24, 20, 12, 18
FRAMES = {"walk": 4, "sit": 2, "sleep": 2, "hide": 2, "jump": 2, "rub": 2, "puff": 2, "purr": 2}


class P:
    def __init__(self):
        self.im = Image.new("RGBA", (W, H), (0, 0, 0, 0))

    def r(self, x, y, w, h, col):
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                if 0 <= FX + xx < W and 0 <= FY + yy < H:
                    self.im.putpixel((FX + xx, FY + yy), c(col))

    def outline(self):
        a = self.im.split()[3].load()
        out = self.im.copy()
        for y in range(H):
            for x in range(W):
                if a[x, y]:
                    continue
                if any(0 <= x + dx < W and 0 <= y + dy < H and a[x + dx, y + dy] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                    out.putpixel((x, y), c("outline"))
        self.im = out


def head(p, x, y, eyes="open"):
    p.r(x, y, 5, 4, "orange")
    p.r(x, y - 1, 1, 1, "orange")
    p.r(x + 4, y - 1, 1, 1, "orange")
    p.r(x + 1, y, 1, 1, "rust")  # forehead stripe
    p.r(x + 3, y, 1, 1, "rust")
    p.r(x + 4, y + 2, 1, 1, "rose")  # nose
    if eyes == "open":
        p.r(x + 3, y + 1, 1, 1, "greenDark")
    elif eyes == "closed":
        p.r(x + 2, y + 1, 2, 1, "rust")
    elif eyes == "wide":
        p.r(x + 2, y + 1, 1, 1, "yellow")
        p.r(x + 3, y + 1, 1, 1, "yellow")


def body(p, x, y, w=9, h=4, stripes=True):
    p.r(x, y, w, h, "orange")
    p.r(x, y + h - 1, w, 1, "flame")
    p.r(x + 1, y + h - 1, w - 2, 1, "sand")  # belly
    if stripes:
        for i in range(1, w - 1, 3):
            p.r(x + i, y, 1, 2, "rust")


def frame(anim, i):
    p = P()
    j = i % 2
    if anim == "sleep":
        b = j  # breathing
        body(p, -6, -5 - b, 11, 5 + b)
        head(p, 2, -6 - b, "closed")
        p.r(-7, -1, 7, 1, "rust")  # tail curled around
        p.r(-7, -2, 1, 1, "orange")
        if j:
            p.r(7, -10, 1, 1, "silver")  # z
            p.r(8, -11, 2, 1, "silver")
    elif anim == "hide":
        # crouched low under the desk: flattened ears, wide eyes, tail tip poking out
        p.r(-4, -4, 9, 3, "rust")  # body in the desk's shadow
        p.r(-3, -5, 6, 1, "rust")
        p.r(1, -7, 5, 3, "orange")  # head, low
        p.r(1, -8, 1, 1, "flame")  # flattened ears
        p.r(5, -8, 1, 1, "flame")
        p.r(2, -7, 1, 1, "sand")  # light from the top left
        blink = j == 1
        p.r(2, -6, 1, 1, "rust" if blink else "yellow")
        p.r(4, -6, 1, 1, "rust" if blink else "yellow")
        p.r(5, -5, 1, 1, "rose")
        p.r(-6, -2, 2, 1, "orange")  # tail tip
        p.r(-7, -3, 1, 1, "orange")
        p.r(-5, -1, 10, 1, "night")  # contact shadow
    elif anim in ("sit", "purr", "puff"):
        puff = anim == "puff"
        body(p, -4 - puff, -8 - puff, 7 + 2 * puff, 7 + puff, stripes=True)
        p.r(-4, -1, 7, 1, "flame")
        p.r(2, -1, 2, 1, "orange")  # front paws
        head(p, 0, -12 - puff, "closed" if anim == "purr" else ("wide" if puff else "open"))
        if puff:
            p.r(-7, -10 - j, 2, 7, "orange")  # bottle-brush tail
            p.r(-8, -9 - j, 1, 5, "orange")
            p.r(-5, -9, 1, 1, "orange")  # raised fur
            p.r(-2, -10, 1, 1, "orange")
        else:
            p.r(-6, -2, 2, 1, "orange")
            p.r(-7, -4 + j, 1, 3, "orange")
        if anim == "purr":
            p.r(6, -14 + j, 1, 1, "rose")
    else:
        lift = (-5, -7)[j] if anim == "jump" else 0
        body(p, -5, -7 + lift, 10, 4)
        head(p, 4, -10 + lift, "open")
        step = (0, 1, 0, -1)[i] if anim == "walk" else 0
        legs = [(-5, step), (-3, -step), (2, -step), (4, step)]
        for x, st in legs:
            h = 3 - abs(st) if anim != "jump" else 2
            p.r(x, -3 + lift + (st > 0), 1, h, "flame")
        # tail
        if anim == "rub":
            p.r(-7, -10 + j, 1, 4, "orange")
            p.r(-6, -11 + j, 1, 1, "orange")
        elif anim == "jump":
            p.r(-8, -8 + lift, 3, 1, "orange")
        else:
            p.r(-6, -10 - (i % 2), 1, 4, "orange")
            p.r(-7, -11 - (i % 2), 1, 2, "orange")
    p.outline()
    if anim != "hide" and anim != "jump":
        sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        for x in range(-5, 6):
            sh.putpixel((FX + x, FY), c("night"))
        sh.alpha_composite(p.im)
        p.im = sh
    return p.im


def all_frames():
    return {f"cat_{a}_{i}": frame(a, i) for a, n in FRAMES.items() for i in range(n)}
