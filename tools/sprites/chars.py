"""Character sprite frames (§5.4 → Faz 10). Shirt / hair / trousers / skin use KEY colours that the
game swaps per session (palette → palette). Each figure comes in STYLES: hair cut + an accessory.

Frame canvas 24×38, feet centre at (12, 35). Drawn facing right; the game mirrors for left.
`back`: seen from behind (NE / NW)."""
from PIL import Image

from lib import c

KEYS = {  # key colour → role (the game replaces these)
    "hot": "shirt", "wine": "shirtDark", "yellow": "hair", "amber": "hairDark", "cyan": "pants", "sky": "pantsDark",
    "skin": "skin", "skinDark": "skinDark",
}
STYLES = ("short", "long", "bun", "curly", "beard", "cap")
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


def head_big(f, x, y, style, back):
    """Head (8×8 at x, y) with one of the STYLES; `y` is the forehead row."""
    f.r(x, y, 8, 7, "skin")
    f.r(x + 1, y + 7, 6, 1, "skin")  # rounded chin
    f.r(x + 6, y + 1, 2, 6, "skinDark")
    f.r(x + 5, y + 7, 2, 1, "skinDark")
    if back:
        f.r(x - 1, y + 3, 1, 2, "skin")  # ears
        f.r(x + 8, y + 3, 1, 2, "skinDark")
        f.r(x, y, 8, 5, "yellow")
        f.r(x + 1, y - 1, 6, 1, "yellow")
        f.r(x + 6, y, 2, 5, "amber")
        f.r(x + 1, y + 5, 6, 1, "amber")  # hairline above the nape
        f.r(x + 3, y + 1, 2, 1, "amber")  # crown whorl
    else:
        f.r(x + 1, y - 1, 6, 1, "yellow")
        f.r(x, y, 8, 2, "yellow")
        f.r(x + 6, y, 2, 1, "amber")
        f.r(x, y + 2, 2, 2, "yellow")  # sideburn
        f.r(x + 1, y + 4, 1, 1, "skinDark")  # ear
        f.r(x + 4, y + 3, 1, 2, "ink")  # eyes (3/4 view to the right)
        f.r(x + 7, y + 3, 1, 2, "ink")
        f.r(x + 5, y + 6, 2, 1, "wood")  # mouth
    if style == "short":
        if not back:
            f.r(x + 3, y + 2, 2, 1, "yellow")  # fringe
    elif style == "long":
        f.r(x - 1, y + 1, 2, 9, "yellow")
        f.r(x - 1, y + 9, 2, 1, "amber")
        if back:
            f.r(x, y + 1, 8, 9, "yellow")
            f.r(x + 6, y + 1, 3, 9, "amber")
            f.r(x + 2, y + 4, 1, 6, "amber")
        else:
            f.r(x + 1, y + 2, 2, 2, "yellow")
    elif style == "bun":
        f.r(x + 1, y - 4, 4, 3, "yellow")
        f.r(x + 4, y - 4, 1, 3, "amber")
        f.r(x + 1, y - 2, 4, 1, "amber")
        if not back:
            f.r(x + 2, y + 2, 1, 1, "yellow")
    elif style == "curly":
        for dx, dy in ((0, -2), (3, -3), (6, -2), (-1, 0), (8, 0), (-1, 3)):
            f.r(x + dx, y + dy, 2 if dx < 8 else 1, 2, "yellow")
        for dx, dy in ((2, -1), (5, -2), (7, 0), (0, 2), (4, 0)):
            f.r(x + dx, y + dy, 1, 1, "amber")
        if back:
            f.r(x + 7, y + 3, 2, 2, "amber")
    elif style == "beard":
        if not back:
            f.r(x + 1, y + 5, 7, 2, "yellow")
            f.r(x + 2, y + 7, 5, 1, "amber")
            f.r(x + 5, y + 6, 2, 1, "skinDark")
            # glasses
            f.r(x + 3, y + 2, 5, 1, "outline")
            f.r(x + 3, y + 3, 1, 2, "white")
            f.r(x + 6, y + 3, 1, 2, "white")
    elif style == "cap":
        f.r(x, y - 1, 8, 3, "hot")
        f.r(x + 1, y - 2, 6, 1, "hot")
        f.r(x + 6, y - 1, 2, 3, "wine")
        if back:
            f.r(x + 2, y + 1, 4, 1, "wine")  # strap
        else:
            f.r(x + 5, y + 1, 6, 1, "wine")  # peak


def head_small(f, x, y, style, back):
    """Subagent head (6×6)."""
    f.r(x, y, 6, 6, "skin")
    f.r(x + 4, y + 1, 2, 5, "skinDark")
    if back:
        f.r(x - 1, y + 2, 1, 1, "skin")
        f.r(x + 6, y + 2, 1, 1, "skinDark")
        f.r(x, y - 1, 6, 5, "yellow")
        f.r(x + 4, y, 2, 4, "amber")
    else:
        f.r(x, y - 1, 6, 2, "yellow")
        f.r(x, y + 1, 1, 2, "yellow")
        f.r(x + 3, y + 2, 1, 2, "ink")
        f.r(x + 5, y + 2, 1, 2, "ink")
    if style == "long":
        f.r(x - 1, y, 1, 7, "yellow")
        if back:
            f.r(x, y + 3, 6, 4, "yellow")
            f.r(x + 4, y + 3, 2, 4, "amber")
    elif style == "bun":
        f.r(x + 1, y - 3, 3, 2, "yellow")
        f.r(x + 3, y - 3, 1, 2, "amber")
    elif style == "curly":
        for dx, dy in ((0, -2), (3, -2), (-1, 0), (6, 0)):
            f.r(x + dx, y + dy, 2 if dx < 6 else 1, 2, "yellow")
        f.r(x + 2, y - 1, 1, 1, "amber")
    elif style == "beard" and not back:
        f.r(x + 1, y + 4, 5, 2, "yellow")
        f.r(x + 4, y + 4, 1, 1, "skinDark")
    elif style == "cap":
        f.r(x, y - 2, 6, 3, "hot")
        f.r(x + 4, y - 2, 2, 3, "wine")
        if not back:
            f.r(x + 4, y, 4, 1, "wine")


def big(anim, i, back, style="short"):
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
    if style == "curly" and not back:  # stripe across the chest
        f.r(-5 + s, -14 + y0, 8, 1, "white")
        f.r(3 + s, -14 + y0, 2, 1, "silver")
    elif style == "beard" and not back:  # tie
        f.r(1 + s, -16 + y0, 1, 5, "ink")
    elif style == "bun" and not back:  # lanyard with a badge
        f.r(0 + s, -16 + y0, 1, 2, "white")
        f.r(-1 + s, -14 + y0, 3, 2, "white")
        f.r(0 + s, -13 + y0, 1, 1, "blue")
    f.r(-5 + s, -10 + y0, 10, 1, "wine")  # belt line / hem
    if not back:
        f.r(0 + s, -18 + y0, 2, 2, "skin")  # collar opening
    else:
        f.r(-3 + s, -18 + y0, 6, 1, "wine")  # collar seen from behind
    # --- head
    hy = -26 + y0
    head_big(f, -4 + s, hy, style, back)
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


def small(anim, i, back, style="short"):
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
    head_small(f, -3 + s, hy, style, back)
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


def all_frames(style="short"):
    out = {}
    for anim, n in FRAMES.items():
        for view in ("front", "back"):
            for i in range(n):
                out[f"char_{anim}_{view}_{i}"] = big(anim, i, view == "back", style)
                out[f"sub_{anim}_{view}_{i}"] = small(anim, i, view == "back", style)
    return out


if __name__ == "__main__":
    import sys
    fr = all_frames(sys.argv[2] if len(sys.argv) > 2 else "short")
    names = [k for k in fr if k.startswith("char_")]
    cols = 16
    rows = (len(names) + cols - 1) // cols
    sh = Image.new("RGBA", (cols * (W + 2), rows * (H + 2) * 2), (90, 105, 136, 255))
    for n, k in enumerate(names):
        x, y = (n % cols) * (W + 2), (n // cols) * (H + 2)
        sh.alpha_composite(fr[k], (x, y))
        sh.alpha_composite(fr["sub" + k[4:]], (x, y + rows * (H + 2)))
    sh.resize((sh.width * 3, sh.height * 3), Image.NEAREST).save(sys.argv[1])
