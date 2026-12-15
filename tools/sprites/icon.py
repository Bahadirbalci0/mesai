"""App icon (Faz 11): a cheering agent at their desk on a navy tile, 44×44 → 1024 px nearest.
    python tools/sprites/icon.py <out.png>   then: pnpm tauri icon <out.png>"""
import sys

from PIL import Image

import chars
import furniture
from lib import c

KEY = {"hot": "blue", "wine": "navy", "yellow": "rust", "amber": "woodDark", "cyan": "ink", "sky": "night"}


def recolor(im):
    out = im.copy()
    px = out.load()
    swap = {c(k)[:3]: c(v) for k, v in KEY.items()}
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a and (r, g, b) in swap:
                px[x, y] = swap[(r, g, b)]
    return out


def icon():
    S = 44
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    # rounded navy plate with a lighter rim (light from the top left)
    for y in range(S):
        for x in range(S):
            corner = min(x, S - 1 - x) + min(y, S - 1 - y)
            if corner < 3:
                continue
            col = "navy"
            if y < 2 or x < 2:
                col = "slate"
            if y > S - 3 or x > S - 3:
                col = "ink"
            im.putpixel((x, y), c(col))
    desk, (dx, dy) = furniture.STATIONS["desk"][0](0).crop()
    desk = desk.resize((desk.width // 2, desk.height // 2), Image.NEAREST) if desk.width > 30 else desk
    fig = recolor(chars.big("cheer", 1, False))
    bb = fig.getbbox()
    fig = fig.crop(bb)
    im.alpha_composite(fig, ((S - fig.width) // 2 - 6, S - 5 - fig.height))
    im.alpha_composite(desk, ((S - desk.width) // 2 + 7, S - 4 - desk.height))
    return im


if __name__ == "__main__":
    out = sys.argv[1]
    icon().resize((44 * 23, 44 * 23), Image.NEAREST).save(out)
    print("ok", out)
