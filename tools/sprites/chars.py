"""Character sprite frames (§5.4 → Faz 10). Shirt / hair / trousers use KEY colours that the
game swaps per session (palette → palette), skin and the rest are fixed.

Frame canvas 24×38, feet centre at (12, 35). Drawn facing right; the game mirrors for left.
`back`: seen from behind (NE / NW)."""
from PIL import Image

from lib import c

KEYS = {  # key colour → role (the game replaces these)
    "hot": "shirt", "wine": "shirtDark", "yellow": "hair", "amber": "hairDark", "cyan": "pants", "sky": "pantsDark",
}
W, H, FX, FY = 24, 38, 12, 35

FRAMES = {
    "idle": 1, "sit": 1, "walk": 4, "sit_type": 2, "read": 2, "search": 2, "press_button": 2, "look": 2,
    "write_board": 2, "raise_hand": 2, "error": 2, "drink": 4, "wave": 2, "cheer": 2,
}


class Fig:
    def __init__(self):
        self.im = Image.new("RGBA", (W, H), (0, 0, 0, 0))

    def r(self, x, y, w, h, col):
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                if 0 <= FX + xx < W and 0 <= FY + yy < H:
                    self.im.putpixel((FX + xx, FY + yy), c(col))

    def outline(self):
        a = self.im.split()[3]
        out = self.im.copy()
        px = a.load()
        for y in range(H):
            for x in range(W):
                if px[x, y]:
                    continue
                if any(0 <= x + dx < W and 0 <= y + dy < H and px[x + dx, y + dy] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                    out.putpixel((x, y), c("outline"))
        self.im = out


def big(anim, i, back):
    f = Fig()
    sitting = anim in ("sit", "sit_type")
    bob = -1 if anim == "walk" and i % 2 == 1 else 0
    shake = (-1, 1)[i % 2] if anim == "error" else 0
    down = 4 if sitting else 0
    y0 = bob + down  # body offset
    s = shake
    # --- legs + shoes
    if sitting:
        # thighs forward (towards +x), shins down
        f.r(-3, -9 + 4, 7, 3, "cyan")
        f.r(-3, -7 + 4, 7, 1, "sky")
        f.r(3, -6 + 4, 2, 4, "cyan")
        f.r(3, -2 + 4 - 1, 3, 1, "woodDark")
    else:
        step = (0, 2, 0, -2)[i] if anim == "walk" else 0
        # back leg (left) and front leg (right)
        f.r(-4 - step // 2, -9, 3, 7, "sky")
        f.r(1 + step // 2, -9, 3, 7, "cyan")
        f.r(-4 - step // 2, -2, 3, 2, "outline")
        f.r(1 + step // 2, -2, 4, 2, "woodDark")
    # --- torso (shirt), shade on the right
    f.r(-5 + s, -18 + y0, 10, 9, "hot")
    f.r(3 + s, -18 + y0, 2, 9, "wine")
    f.r(-5 + s, -10 + y0, 10, 1, "wine")  # belt line / hem
    if not back:
        f.r(0 + s, -18 + y0, 2, 2, "skin")  # collar opening
    else:
        f.r(-3 + s, -18 + y0, 6, 1, "wine")  # collar seen from behind
    # --- head
    hy = -26 + y0
    f.r(-4 + s, hy, 8, 8, "skin")
    f.r(2 + s, hy + 1, 2, 7, "skinDark")
    if back:
        # hair down to the nape, ears at the sides, a crown whorl: reads as a head, not a block
        f.r(-4 + s, hy - 1, 8, 7, "yellow")
        f.r(2 + s, hy, 2, 6, "amber")
        f.r(-1 + s, hy + 1, 2, 1, "amber")
        f.r(0 + s, hy + 2, 1, 1, "amber")
        f.r(-3 + s, hy + 6, 6, 2, "skin")  # nape
        f.r(1 + s, hy + 6, 2, 2, "skinDark")
        f.r(-5 + s, hy + 3, 1, 2, "skin")  # ears, one pixel outside the hair
        f.r(4 + s, hy + 3, 1, 2, "skinDark")
        f.r(-3 + s, hy + 5, 6, 1, "amber")  # hairline
    else:
        f.r(-4 + s, hy - 1, 8, 3, "yellow")
        f.r(-4 + s, hy + 2, 2, 3, "yellow")  # hair at the back of the head (left)
        f.r(2 + s, hy - 1, 2, 2, "amber")
        f.r(1 + s, hy + 4, 1, 1, "ink")  # eyes (3/4 view to the right)
        f.r(3 + s, hy + 4, 1, 1, "ink")
        f.r(2 + s, hy + 6, 2, 1, "skinDark")  # mouth
    # --- arms
    def arm_down(x, swing=0):
        f.r(x + s, -17 + y0 + swing, 2, 5, "hot")
        f.r(x + s, -12 + y0 + swing, 2, 2, "skin")

    def arm_up(x, lift=0):
        f.r(x, -26 + y0 - lift, 2, 9, "hot")
        f.r(x, -28 + y0 - lift, 2, 2, "skin")

    def arm_fwd(y, reach=4, col="skin"):
        f.r(5 + s, y + y0, 2, 2, "hot")
        f.r(7 + s, y + y0, reach - 2, 2, col)

    j = i % 2
    if anim == "walk":
        sw = (0, 1, 0, -1)[i]
        arm_down(-7, sw)
        arm_down(5, -sw)
    elif anim == "cheer":
        arm_up(-7, j)
        arm_up(5, j)
    elif anim == "raise_hand":
        arm_down(-7)
        arm_up(5, j)
    elif anim == "wave":
        arm_down(-7)
        f.r(5, -21 + y0, 2, 4, "hot")
        f.r(6 + j, -24 + y0, 2, 3, "skin")
    elif anim == "write_board":
        arm_down(-7)
        arm_fwd(-20 + j, 4)
        f.r(9 + s, -21 + y0 + j, 1, 2, "navy")  # marker
    elif anim == "read":
        arm_down(-7)
        if not back:  # from behind the book is hidden by the body
            f.r(3 + s, -15 + y0 + j, 6, 4, "rust")  # book
            f.r(3 + s, -15 + y0 + j, 6, 1, "sand")
            f.r(6 + s, -15 + y0 + j, 1, 4, "woodDark")
        else:
            f.r(5 + s, -16 + y0, 2, 4, "hot")  # elbow out: holding something in front
    elif anim == "search":
        arm_down(-7)
        arm_fwd(-15, 3)
        f.r(9 + s, -18 + y0 + j, 3, 3, "silver")  # magnifier
        f.r(10 + s, -17 + y0 + j, 1, 1, "blue")
    elif anim == "press_button":
        arm_down(-7)
        arm_fwd(-15 + j, 4 + j)
    elif anim == "look":
        arm_down(-7)
        f.r(4 + s, -21 + y0, 2, 4, "hot")
        f.r(4 + s, -23 + y0 - j, 4, 2, "skin")  # hand shading the eyes
    elif anim == "sit_type":
        arm_fwd(-15 + j, 4)
        f.r(-7 + s, -16 + y0, 2, 4, "hot")
        f.r(-5 + s, -13 + y0 + (1 - j), 2, 2, "skin")
    elif anim == "drink":
        arm_down(-7)
        lift = (0, 3, 4, 3)[i]
        f.r(5 + s, -17 + y0, 2, 4 - lift // 2, "hot")
        f.r(5 + s, -14 + y0 - lift, 2, 2, "skin")
        f.r(6 + s, -17 + y0 - lift, 3, 3, "white")  # mug
        f.r(8 + s, -16 + y0 - lift, 1, 1, "silver")
    elif anim == "error":
        arm_down(-7)
        arm_down(5)
        if j == 0:
            f.r(-1, -35 + y0, 2, 4, "red")
            f.r(-1, -30 + y0, 2, 1, "red")
    else:
        arm_down(-7)
        arm_down(5)
    f.outline()
    return f.im


def small(anim, i, back):
    """Subagent: its own ~18 px sprite (no fractional scaling)."""
    f = Fig()
    bob = -1 if anim == "walk" and i % 2 == 1 else 0
    s = (-1, 1)[i % 2] if anim == "error" else 0
    step = (0, 1, 0, -1)[i] if anim == "walk" else 0
    f.r(-3 - step, -6, 2, 5, "sky")
    f.r(1 + step, -6, 2, 5, "cyan")
    f.r(-3 - step, -1, 2, 1, "outline")
    f.r(1 + step, -1, 3, 1, "woodDark")
    f.r(-3 + s, -12 + bob, 7, 6, "hot")
    f.r(2 + s, -12 + bob, 2, 6, "wine")
    hy = -18 + bob
    f.r(-3 + s, hy, 6, 6, "skin")
    f.r(1 + s, hy + 1, 2, 5, "skinDark")
    if back:
        f.r(-3 + s, hy - 1, 6, 5, "yellow")
        f.r(1 + s, hy, 2, 4, "amber")
        f.r(-2 + s, hy + 4, 4, 2, "skin")  # nape
        f.r(-4 + s, hy + 2, 1, 1, "skin")  # ears
        f.r(3 + s, hy + 2, 1, 1, "skinDark")
    else:
        f.r(-3 + s, hy - 1, 6, 2, "yellow")
        f.r(-3 + s, hy + 1, 1, 2, "yellow")
        f.r(1 + s, hy + 3, 1, 1, "ink")
        f.r(3 + s, hy + 3, 1, 1, "ink")
    j = i % 2
    if anim in ("raise_hand", "cheer"):
        f.r(-5, -11 + bob, 2, 4, "hot")
        f.r(4, -21 + bob - j, 2, 9, "hot")
        f.r(4, -22 + bob - j, 2, 1, "skin")
    elif anim in ("read", "search", "look", "press_button", "write_board", "sit_type"):
        f.r(-5, -11 + bob, 2, 4, "hot")
        f.r(4 + s, -10 + bob, 3 + j, 2, "skin")
    elif anim == "error":
        f.r(-5, -11, 2, 4, "hot")
        f.r(4, -11, 2, 4, "hot")
        if j == 0:
            f.r(0, -25, 1, 3, "red")
            f.r(0, -21 , 1, 1, "red")
    else:
        sw = (0, 1, 0, -1)[i] if anim == "walk" else 0
        f.r(-5 + s, -11 + bob + sw, 2, 4, "hot")
        f.r(4 + s, -11 + bob - sw, 2, 4, "hot")
        f.r(-5 + s, -7 + bob + sw, 2, 1, "skin")
        f.r(4 + s, -7 + bob - sw, 2, 1, "skin")
    f.outline()
    return f.im


def all_frames():
    out = {}
    for anim, n in FRAMES.items():
        for view in ("front", "back"):
            for i in range(n):
                out[f"char_{anim}_{view}_{i}"] = big(anim, i, view == "back")
                out[f"sub_{anim}_{view}_{i}"] = small(anim, i, view == "back")
    return out


if __name__ == "__main__":
    import sys
    fr = all_frames()
    names = [k for k in fr if k.startswith("char_")]
    cols = 16
    rows = (len(names) + cols - 1) // cols
    sh = Image.new("RGBA", (cols * (W + 2), rows * (H + 2) * 2), (90, 105, 136, 255))
    for n, k in enumerate(names):
        x, y = (n % cols) * (W + 2), (n // cols) * (H + 2)
        sh.alpha_composite(fr[k], (x, y))
        sh.alpha_composite(fr["sub" + k[4:]], (x, y + rows * (H + 2)))
    sh.resize((sh.width * 3, sh.height * 3), Image.NEAREST).save(sys.argv[1])
