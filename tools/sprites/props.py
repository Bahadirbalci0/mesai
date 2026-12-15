"""Small props: context bin (5 levels + overflow), report paper, bell, confetti, rocket, heart,
trophy cup, board frames, badge icons (16×16)."""
from PIL import Image

from lib import Canvas, c


def img(w, h):
    return Image.new("RGBA", (w, h), (0, 0, 0, 0))


def put(im, x, y, w, h, col):
    for yy in range(y, y + h):
        for xx in range(x, x + w):
            if 0 <= xx < im.width and 0 <= yy < im.height:
                im.putpixel((xx, yy), c(col))


def outline(im):
    a = im.split()[3].load()
    out = im.copy()
    for y in range(im.height):
        for x in range(im.width):
            if a[x, y]:
                continue
            if any(0 <= x + dx < im.width and 0 <= y + dy < im.height and a[x + dx, y + dy] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                out.putpixel((x, y), c("outline"))
    return out


def bin_(level):
    """Wire bin 10×12 (+ margin), feet at bottom centre. level 0..4, 5 = overflowing."""
    im = img(16, 18)
    # body: wire mesh
    put(im, 3, 6, 10, 10, "steel")
    for x in range(4, 12, 2):
        put(im, x, 7, 1, 8, "slate")
    put(im, 3, 6, 10, 1, "silver")
    put(im, 3, 15, 10, 1, "slate")
    fill = min(level, 4)
    if fill:
        h = fill * 2
        put(im, 4, 15 - h, 8, h, "white")
        for i in range(fill):
            put(im, 5 + (i * 3) % 6, 15 - h + i * 2, 2, 1, "silver")
    if level >= 5:
        # papers spilling over the rim and on the floor
        put(im, 4, 3, 8, 3, "white")
        put(im, 2, 2, 3, 2, "white")
        put(im, 10, 1, 3, 3, "sand")
        put(im, 0, 15, 3, 2, "white")
        put(im, 13, 16, 3, 1, "white")
        put(im, 6, 2, 1, 1, "silver")
    return outline(im)


def paper():
    im = img(10, 9)
    put(im, 1, 1, 7, 6, "white")
    put(im, 2, 2, 5, 1, "steel")
    put(im, 2, 4, 4, 1, "silver")
    put(im, 6, 5, 1, 1, "silver")
    return outline(im)


def bell(i):
    im = img(16, 14)
    sw = (0, 1, 0, -1)[i]
    put(im, 4 + sw, 3, 7, 6, "amber")
    put(im, 5 + sw, 2, 5, 1, "amber")
    put(im, 7 + sw, 1, 1, 1, "flame")
    put(im, 5 + sw, 3, 1, 4, "yellow")
    put(im, 3, 9, 10, 2, "flame")
    put(im, 3, 11, 10, 1, "rust")
    if sw:
        put(im, 1 if sw < 0 else 13, 4, 1, 2, "white")
    return outline(im)


def confetti(i):
    cols = ["yellow", "pink", "sky", "green", "white", "flame"]
    im = img(4, 4)
    shape = [(0, 0, 3, 1), (1, 0, 1, 3), (0, 0, 2, 2), (0, 1, 3, 1)][i % 4]
    put(im, *shape, cols[i % len(cols)])
    return im


def rocket(i):
    im = img(12, 24)
    put(im, 4, 3, 4, 12, "white")
    put(im, 5, 1, 2, 2, "red")
    put(im, 4, 3, 4, 1, "red")
    put(im, 5, 6, 2, 2, "blue")
    put(im, 2, 12, 2, 4, "red")
    put(im, 8, 12, 2, 4, "red")
    put(im, 7, 3, 1, 12, "silver")
    flame = [(4, 15, 4, 3, "yellow"), (5, 18, 2, 2 + i, "flame")]
    for f in flame:
        put(im, *f)
    return outline(im)


def heart():
    im = img(9, 8)
    for y, row in enumerate([".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."]):
        for x, ch in enumerate(row):
            if ch == "#":
                put(im, x + 1, y + 1, 1, 1, "red")
    put(im, 2, 2, 1, 1, "rose")
    return outline(im)


def cup():
    im = img(7, 8)
    put(im, 1, 1, 5, 3, "yellow")
    put(im, 0, 1, 1, 2, "amber")
    put(im, 6, 1, 1, 2, "amber")
    put(im, 2, 4, 3, 1, "amber")
    put(im, 3, 5, 1, 1, "amber")
    put(im, 2, 6, 3, 1, "flame")
    put(im, 2, 1, 1, 2, "white")
    return im


# ---------- badge icons 16×16 (§5.7.10) ----------
def _grid(rows, cols):
    im = img(16, 16)
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch in cols:
                put(im, x, y, 1, 1, cols[ch])
    return outline(im)


def _medal(inner_rows, inner_cols, ring="amber", face="yellow"):
    """Round medal with a ribbon; inner 8×8 picture."""
    base = [
        "................",
        "...rr......bb...",
        "....rr....bb....",
        ".....rr..bb.....",
        "......RRRR......",
        "....oooooooo....",
        "...offffffffo...",
        "..offffffffffo..",
        "..offffffffffo..",
        "..offffffffffo..",
        "..offffffffffo..",
        "..offffffffffo..",
        "..offffffffffo..",
        "...offffffffo...",
        "....oooooooo....",
        "................",
    ]
    cols = {"r": "red", "b": "blue", "R": "wine", "o": ring, "f": face}
    im = img(16, 16)
    for y, row in enumerate(base):
        for x, ch in enumerate(row):
            if ch in cols:
                put(im, x, y, 1, 1, cols[ch])
    for y, row in enumerate(inner_rows):
        for x, ch in enumerate(row):
            if ch in inner_cols:
                put(im, 4 + x, 6 + y, 1, 1, inner_cols[ch])
    return outline(im)


I = "outline"
BADGES = {
    "first_session": ([".##.....", ".##.....", "..#..##.", "..#..##.", "......#.", "......#.", "........"], {"#": "woodDark"}),
    "phase_hunter": (["..####..", ".#....#.", "#..##..#", "#.#..#.#", "#..##..#", ".#....#.", "..####.."], {"#": "red"}),
    "project_finisher": (["#.#.#.#.", ".#.#.#.#", "#.#.#.#.", ".#.#.#.#", "#.......", "#.......", "#......."], {"#": "ink"}),
    "clean_streak": ([".......#", "......#.", ".....#..", "#...#...", ".#.#....", "..#.....", "........"], {"#": "greenDark"}),
    "recovery": (["...##...", "...##...", ".######.", ".######.", "...##...", "...##...", "........"], {"#": "red"}),
    "push_master": (["...#....", "..###...", "..#.#...", "..###...", ".#####..", ".#.#.#..", "...#...."], {"#": "blue"}),
    "team_lead": ([".#...#..", "###.###.", ".#...#..", "........", "..###...", ".#####..", ".#####.."], {"#": "navy"}),
    "cleaner": ([".....#..", "....#...", "...#....", "..#.....", ".###....", "#####...", "#.#.#..."], {"#": "woodDark"}),
    "night_owl": (["#.....#.", "##...##.", ".#####..", "#.#.#.#.", "#######.", ".#####..", "..#.#..."], {"#": "plum"}),
    "early_bird": (["...#....", "..###...", ".#####..", "#######.", "........", "#.#.#.#.", "........"], {"#": "flame"}),
    "multi_arm": (["..###...", ".#####..", ".#.#.#..", ".#####..", "#.#.#.#.", "#.#.#.#.", ".#...#.."], {"#": "plum"}),
    "cat_friend": (["#.....#.", "##...##.", "#######.", "#.#.#.#.", "#######.", ".#####..", "........"], {"#": "rust"}),
    "gazette_reader": (["#######.", "#.....#.", "#.###.#.", "#.....#.", "#.###.#.", "#######.", "........"], {"#": "ink"}),
    "librarian": (["#.#.##..", "#.#.##..", "#.#.##.#", "#.#.##.#", "#.#.##.#", "########", "........"], {"#": "greenDark"}),
    "toolbox": (["..###...", ".#...#..", "#######.", "#..#..#.", "#######.", "#######.", "........"], {"#": "rust"}),
    "first_commit": (["...#....", "..###...", ".#####..", ".#####..", "#######.", "...#....", "........"], {"#": "flame"}),
    "first_push": (["#......#", ".#....#.", "..####..", "..#..#..", "..####..", ".#....#.", "#......#"], {"#": "blue"}),
    "century": (["#.##.##.", "#.#..#..", "#.#..#..", "#.#..#..", "#.##.##.", "........", "........"], {"#": "red"}),
    "marathon": (["....#...", "...###..", "..#.#...", "....##..", "...#..#.", "..#....#", "........"], {"#": "navy"}),
    "level_10": (["...#....", "...#....", "#######.", ".#####..", "..###...", ".##.##..", "#.....#."], {"#": "flame"}),
}


def badge(bid, locked=False):
    rows, cols = BADGES[bid]
    if locked:
        return _medal(rows, {k: "slate" for k in cols}, ring="steel", face="silver")
    return _medal(rows, cols)


def board_frame(w, h):
    """Cork board frame for the token board (text drawn in code)."""
    im = img(w, h)
    put(im, 0, 0, w, h, "woodDark")
    put(im, 1, 1, w - 2, h - 2, "ink")
    put(im, 1, 1, w - 2, 1, "navy")
    put(im, 2, h - 2, 3, 1, "white")  # chalk
    return im


def all_frames():
    out = {}
    for lv in range(6):
        out[f"bin_{lv}"] = bin_(lv)
    out["paper"] = paper()
    for i in range(4):
        out[f"bell_{i}"] = bell(i)
        out[f"confetti_{i}"] = confetti(i)
    for i in range(2):
        out[f"rocket_{i}"] = rocket(i)
    out["heart"] = heart()
    out["cup"] = cup()
    for b in BADGES:
        out[f"badge_{b}"] = badge(b)
        out[f"badge_{b}_locked"] = badge(b, True)
    return out
