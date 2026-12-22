"""Room shell (floor + two back walls + window), building floor tiles, lobby/corridor decor."""
from lib import Canvas, c

T = 16
ROOM_W, ROOM_H, WALL = 14, 10, 48  # keep in step with src/game/room.ts


# one look per project: rug (base, border, motif) and wainscot (lit, shaded, seam, rail)
THEMES = (
    dict(rug=("navy", "steel", "slate"), wain=("steel", "slate", "slate", "white")),
    dict(rug=("forest", "greenDark", "green"), wain=("greenDark", "forest", "forest", "sand")),
    dict(rug=("wine", "rose", "plum"), wain=("plum", "outline", "outline", "rose")),
    dict(rug=("rust", "amber", "sand"), wain=("wood", "woodDark", "woodDark", "sand")),
)


def room_shell(theme=0):
    th = THEMES[theme]
    W = (ROOM_W + ROOM_H) * T + 4
    H = (ROOM_W + ROOM_H) * T // 2 + WALL + 4
    k = Canvas(W, H, ROOM_H * T + 2, WALL + 2)
    # calm plank floor: one tone, half-tile planks along x with staggered joints, a few darker planks
    w, h = ROOM_W * T, ROOM_H * T
    k.poly([k.P(0, 0), k.P(w, 0), k.P(w, h), k.P(0, h)], c("sand"))
    for r in range(ROOM_H * 2):
        Y = r * 8
        joints = list(range((r * 29) % 56 - 56, w, 56))
        for n, X in enumerate(joints):
            x0, x1 = max(0, X), min(w, X + 56)
            if (r * 5 + n * 3) % 7 == 0 and x1 > x0:
                k.poly([k.P(x0, Y), k.P(x1, Y), k.P(x1, Y + 8), k.P(x0, Y + 8)], c("tan"))
        k.line([k.P(0, Y), k.P(w, Y)], c("tan"))
        for X in joints:
            if 0 < X < w:
                k.line([k.P(X, Y), k.P(X, Y + 8)], c("wood"))
    # shade where the floor meets the walls
    k.poly([k.P(0, 0), k.P(w, 0), k.P(w, 5), k.P(5, 5), k.P(5, h), k.P(0, h)], c("tan"))
    # rug under the four desks (desks at x 4/8, y 4/7): border, inner line, diamonds
    base, border, motif = th["rug"]

    def ring(m, col, fill=False):
        q = [k.P(3 * T + m, 3 * T + 8 + m), k.P(10 * T - m, 3 * T + 8 + m), k.P(10 * T - m, 9 * T + 8 - m), k.P(3 * T + m, 9 * T + 8 - m)]
        k.poly(q, c(col)) if fill else k.line(q + [q[0]], c(col))

    ring(0, border, True)
    ring(4, base, True)
    ring(8, motif)
    for X in range(3 * T + 16, 10 * T - 8, 16):
        for Y in range(3 * T + 24, 9 * T, 16):
            if ((X + Y) // 16) % 2 == 0:
                p = k.P(X, Y)
                k.rect(p[0] - 1, p[1], 3, 1, c(motif))
                k.px(p[0], p[1] - 1, c(motif))
                k.px(p[0], p[1] + 1, c(motif))
    for Y in range(3 * T + 10, 9 * T + 8, 4):  # fringe on the two short ends
        for X in (3 * T - 2, 10 * T + 1):
            k.px(*k.P(X, Y), c("white"))
    lit, shaded, seam, rail = th["wain"]
    # left back wall (x = 0), lit: plaster + wainscot; right back wall (y = 0) in shade
    for side, n, plaster, panel, top in ((0, h, "silver", lit, rail), (1, w, "steel", shaded, lit)):
        at = (lambda u, z: k.P(0, u, z)) if side == 0 else (lambda u, z: k.P(u, 0, z))
        k.poly([at(0, WALL), at(n, WALL), at(n, 0), at(0, 0)], c(plaster))
        k.poly([at(0, 16), at(n, 16), at(n, 0), at(0, 0)], c(panel))
        for u in range(8, n, 8):
            k.line([at(u, 3), at(u, 14)], c(seam if side == 0 else "ink"))
        k.line([at(0, 16), at(n, 16)], c(top))
        k.line([at(0, 1), at(n, 1)], c("outline"))  # skirting
        k.line([at(0, WALL - 3), at(n, WALL - 3)], c("white" if side == 0 else "silver"))  # crown moulding
    # window above the telescope (x 1..2): frame, sky, sill
    x0, x1, z0, z1 = T + 1, 2 * T + 15, 20, 44
    k.poly([k.P(x0, 0, z1), k.P(x1, 0, z1), k.P(x1, 0, z0), k.P(x0, 0, z0)], c("white"))
    k.poly([k.P(x0 + 2, 0, z1 - 2), k.P(x1 - 2, 0, z1 - 2), k.P(x1 - 2, 0, z0 + 2), k.P(x0 + 2, 0, z0 + 2)], c("sky"))
    k.poly([k.P(x0 + 2, 0, z0 + 8), k.P(x1 - 2, 0, z0 + 8), k.P(x1 - 2, 0, z0 + 2), k.P(x0 + 2, 0, z0 + 2)], c("cyan"))
    mid = (x0 + x1) // 2
    k.line([k.P(mid, 0, z1 - 2), k.P(mid, 0, z0 + 2)], c("white"))
    k.line([k.P(x0 + 2, 0, 32), k.P(x1 - 2, 0, 32)], c("white"))
    # a cloud
    for i in range(5):
        p = k.P(x0 + 6 + i, 0, z1 - 6 - (i in (1, 2)))
        k.px(*p, c("white"))
    # clock on the right wall
    p = k.P(10 * T + 8, 0, 38)
    k.rect(p[0] - 3, p[1] - 3, 7, 7, c("outline"))
    k.rect(p[0] - 2, p[1] - 2, 5, 5, c("white"))
    k.px(p[0], p[1] - 1, c("ink"))
    k.px(p[0], p[1], c("ink"))
    k.px(p[0] + 1, p[1], c("ink"))
    # framed poster on the left wall: a little rocket on plum
    Y0, Y1, Z0, Z1 = 4 * T + 2, 4 * T + 14, 24, 40
    k.poly([k.P(0, Y0, Z1), k.P(0, Y1, Z1), k.P(0, Y1, Z0), k.P(0, Y0, Z0)], c("woodDark"))
    k.poly([k.P(0, Y0 + 1, Z1 - 1), k.P(0, Y1 - 1, Z1 - 1), k.P(0, Y1 - 1, Z0 + 1), k.P(0, Y0 + 1, Z0 + 1)], c("plum"))
    r = k.P(0, Y0 + 6, 32)
    k.rect(r[0] - 1, r[1] - 3, 2, 6, c("white"))
    k.px(r[0] - 1, r[1] + 3, c("flame"))
    k.px(r[0], r[1] + 3, c("yellow"))
    k.px(r[0] - 3, r[1] - 3, c("yellow"))
    k.px(r[0] + 3, r[1] - 1, c("white"))
    # wall top caps (thickness 3 px, darker)
    k.poly([k.P(0, 0, WALL), k.P(0, ROOM_H * T, WALL), k.P(-3, ROOM_H * T + 3, WALL), k.P(-3, -3, WALL)], c("navy"))
    k.poly([k.P(0, 0, WALL), k.P(ROOM_W * T, 0, WALL), k.P(ROOM_W * T + 3, -3, WALL), k.P(-3, -3, WALL)], c("navy"))
    k.line([k.P(-3, ROOM_H * T + 3, WALL), k.P(-3, -3, WALL), k.P(ROOM_W * T + 3, -3, WALL)], c("outline"))
    k.line([k.P(0, ROOM_H * T, WALL), k.P(0, ROOM_H * T, 0)], c("outline"))
    k.line([k.P(ROOM_W * T, 0, WALL), k.P(ROOM_W * T, 0, 0)], c("outline"))
    # front floor edge
    k.line([k.P(0, ROOM_H * T), k.P(ROOM_W * T, ROOM_H * T), k.P(ROOM_W * T, 0)], c("woodDark"))
    return k


def tile(kind):
    """One floor tile (32×16), origin at the tile's back corner."""
    k = Canvas(34, 18, 17, 1)
    q = [k.P(0, 0), k.P(T, 0), k.P(T, T), k.P(0, T)]
    if kind == "corridor":
        k.poly(q, c("slate"))
        k.line([k.P(0, 0), k.P(T, 0)], c("navy"))
        k.line([k.P(0, 0), k.P(0, T)], c("navy"))
    else:
        k.poly(q, c("forest"))
        if kind == "lobby2":  # small woven diamond on every other tile
            k.poly([k.P(5, 5), k.P(11, 5), k.P(11, 11), k.P(5, 11)], c("greenDark"))
            k.poly([k.P(7, 7), k.P(9, 7), k.P(9, 9), k.P(7, 9)], c("forest"))
        else:
            k.px(*k.P(8, 8), c("greenDark"))
    return k


def chair(part):
    """Office chair on a desk's access tile, facing the desk (-y). Two sprites, because the sitter
    goes between them: "seat" behind, "back" in front."""
    k = Canvas(34, 40, 17, 22)
    if part == "seat":
        for dx, dy in ((3, 8), (13, 8), (8, 3), (8, 13)):
            k.line([k.P(8, 8, 1), k.P(dx, dy, 0)], c("ink"))
        k.box(7, 7, 1, 2, 2, 5, "darkmetal", outline=False)
        k.box(3, 3, 6, 10, 10, 2, "blue")
    else:
        k.box(7, 13, 5, 2, 1, 4, "darkmetal", outline=False)
        k.box(3, 12, 9, 10, 2, 9, "blue")
        a, b = k.face_left(5, 14, 9, 0, 6), k.face_left(11, 14, 9, 0, 6)
        k.line([a, b], c("sky"))
    return k


def floor_lamp():
    k = Canvas(34, 64, 17, 52)
    k.box(5, 5, 0, 6, 6, 1, "darkmetal")
    p = k.P(8, 8, 1)
    k.rect(p[0], p[1] - 30, 1, 30, c("ink"))
    for i in range(9):  # shade: a cone, lit on the left
        r = 3 + i // 2
        y = p[1] - 38 + i
        k.rect(p[0] - r, y, r * 2 + 1, 1, c("yellow"))
        k.rect(p[0] + r // 2, y, r - r // 2 + 1, 1, c("amber"))
    k.rect(p[0] - 5, p[1] - 30, 11, 1, c("white"))
    k.outline_silhouette()
    k.rect(p[0], p[1] - 28, 1, 26, c("steel"))
    return k


def plant(big=False):
    k = Canvas(48, 64, 24, 54)
    k.box(4, 4, 0, 8, 8, 7, "white")
    k.box(3, 3, 7, 10, 10, 2, "white")
    k.poly([k.P(5, 5, 9), k.P(11, 5, 9), k.P(11, 11, 9), k.P(5, 11, 9)], c("woodDark"))
    x0, y0 = k.P(8, 8, 9)
    # arching leaves (tip dx, tip dy, width), back ones first; each has a dark rim and a light rib
    leaves = [(-3, -17, 3), (5, -16, 3), (-10, -11, 3), (11, -10, 3), (-11, -4, 2), (11, -3, 2), (1, -12, 3)]
    if big:
        leaves = [(-2, -30, 3), (6, -27, 3), (-9, -23, 3), (12, -20, 3)] + leaves
    for n, (tx, ty, wd) in enumerate(leaves):
        steps = max(abs(tx), abs(ty)) * 2
        dark = n % 2 == 1 or tx > 6
        pts = []
        for i in range(steps + 1):
            t = i / steps
            pts.append((t, round(x0 + tx * t * t * 0.5 + tx * t * 0.5), round(y0 + ty * (1 - (1 - t) ** 2))))
        for grow, col in ((1, "deepTeal"), (0, "greenDark" if dark else "green")):
            for t, x, y in pts:
                r = round(wd * (1 - abs(2 * t - 1.2) / 1.2)) if t > 0.3 else 0
                r = max(0, r)
                k.rect(x - r - grow, y - (1 if r else 0) - grow, 2 * (r + grow) + 1, (3 if r else 1) + 2 * grow, c(col))
        for t, x, y in pts:
            if 0.3 < t < 0.95:
                k.px(x, y, c("forest" if dark else "greenDark"))
    return k


def sofa():
    k = Canvas(80, 50, 34, 30)
    k.box(0, 0, 0, 40, 14, 8, "blue")
    k.box(0, 0, 8, 40, 4, 12, "blue")
    k.box(0, 0, 8, 4, 14, 6, "blue")
    k.box(36, 0, 8, 4, 14, 6, "blue")
    for x in (6, 20):
        k.box(x, 4, 8, 12, 10, 2, "cyan", outline=False)
    return k


def reception():
    k = Canvas(80, 56, 34, 34)
    k.box(0, 0, 0, 40, 12, 14, "darkwood")
    k.box(0, 0, 14, 40, 12, 2, "sand")
    for u in range(4, 38, 6):
        a, b = k.face_left(u, 12, 0, 0, 2), k.face_left(u, 12, 0, 0, 12)
        k.line([a, b], c("wood"))
    # bell + lamp on the counter
    p = k.P(30, 6, 16)
    k.rect(p[0] - 2, p[1] - 2, 5, 2, c("amber"))
    k.px(p[0], p[1] - 3, c("yellow"))
    k.box(6, 3, 16, 3, 3, 8, "darkmetal")
    k.box(5, 2, 24, 5, 5, 3, "yellow")
    return k


def water_cooler(frame=0):
    k = Canvas(32, 52, 16, 46)
    k.box(3, 3, 0, 10, 10, 16, "white")
    k.box(4, 4, 16, 8, 8, 12, "cyan")
    k.box(4, 4, 16, 8, 8, 3, "cyan", outline=False)
    p = k.face_left(5, 13, 0, 0, 11)
    k.rect(p[0], p[1], 2, 2, c("red"))
    p = k.face_left(9, 13, 0, 0, 11)
    k.rect(p[0], p[1], 2, 2, c("blue"))
    if frame:
        b = k.P(8, 8, 25)
        k.px(b[0], b[1] - frame, c("white"))
    return k


def news_stand():
    k = Canvas(40, 48, 18, 38)
    k.box(0, 0, 0, 14, 10, 14, "darkwood")
    k.box(0, 0, 14, 14, 3, 12, "wood")
    for i, col in enumerate(("white", "sand", "white")):
        p = k.face_left(2 + i * 4, 10, 4, 0, 9)
        k.rect(p[0], p[1], 3, 5, c(col))
        k.px(p[0] + 1, p[1] + 1, c("ink"))
        k.px(p[0] + 1, p[1] + 3, c("steel"))
    # sign on top
    k.box(-1, 0, 26, 16, 2, 7, "yellow")
    p = k.face_left(2, 2, 26, 0, 4)
    k.rect(p[0], p[1], 9, 1, c("ink"))
    return k


def trophy_case():
    """Glass cabinet; cups for earned badges are drawn on top in code."""
    k = Canvas(40, 64, 18, 56)
    k.box(0, 0, 0, 14, 10, 34, "darkwood")
    pts = [k.face_left(2, 10, 3, 0, 0), k.face_left(12, 10, 3, 0, 0), k.face_left(12, 10, 3, 0, 28), k.face_left(2, 10, 3, 0, 28)]
    k.poly(pts, c("navy"))
    for z in (12, 21):
        k.line([k.face_left(2, 10, z, 0, 0), k.face_left(12, 10, z, 0, 0)], c("woodDark"))
    # glass glint
    for i in range(5):
        k.px(*k.face_left(3 + i, 10, 22 + i, 0, 0), c("sky"))
    return k


def basket(frame=0):
    k = Canvas(40, 30, 18, 18)
    k.box(1, 1, 0, 14, 14, 5, "wood")
    k.poly([k.P(3, 3, 5), k.P(13, 3, 5), k.P(13, 13, 5), k.P(3, 13, 5)], c("rose"))
    for i in range(1, 15, 3):
        k.px(*k.face_left(i, 15, 0, 0, 2), c("woodDark"))
        k.px(*k.face_right(15, i, 0, 0, 3), c("tan"))
    return k


def elevator(frame=0):
    """Elevator to the Archive floor, against the lobby's back edge (2 tiles wide).
    frame 0: doors closed, ▼ lit; frame 1: doors open (on the archive floor, ▲ lit)."""
    k = Canvas(52, 76, 12, 54)
    k.box(0, 0, 0, 32, 6, 46, "darkmetal")  # shaft frame
    # door opening on the +y face
    if frame:
        a, b = k.face_left(5, 6, 0, 0, 0), k.face_left(5, 6, 0, 22, 36)
        k.poly([k.face_left(5, 6, 0, 0, 0), k.face_left(5, 6, 0, 22, 0), k.face_left(5, 6, 0, 22, 36), k.face_left(5, 6, 0, 0, 36)], c("night"))
        k.poly([k.face_left(5, 6, 0, 0, 0), k.face_left(5, 6, 0, 3, 0), k.face_left(5, 6, 0, 3, 36), k.face_left(5, 6, 0, 0, 36)], c("silver"))
        k.poly([k.face_left(5, 6, 0, 19, 0), k.face_left(5, 6, 0, 22, 0), k.face_left(5, 6, 0, 22, 36), k.face_left(5, 6, 0, 19, 36)], c("steel"))
        p = k.face_left(5, 6, 0, 8, 2)
        k.rect(p[0], p[1] - 2, 6, 1, c("amber"))  # warm light on the cabin floor
    else:
        for u0, col in ((0, "silver"), (11, "steel")):
            k.poly([k.face_left(5, 6, 0, u0, 0), k.face_left(5, 6, 0, u0 + 11, 0), k.face_left(5, 6, 0, u0 + 11, 36), k.face_left(5, 6, 0, u0, 36)], c(col))
        k.line([k.face_left(5, 6, 0, 11, 0), k.face_left(5, 6, 0, 11, 36)], c("slate"))
        k.line([k.face_left(5, 6, 0, 2, 34), k.face_left(5, 6, 0, 9, 34)], c("white"))  # light from the top left
    # floor indicator above the door
    p = k.face_left(12, 6, 0, 0, 41)
    k.rect(p[0], p[1] - 1, 8, 4, c("ink"))
    k.px(p[0] + 2, p[1] + (0 if frame else 1), c("yellow" if not frame else "slate"))
    k.px(p[0] + 5, p[1] + 1, c("green" if frame else "slate"))
    # call button
    p = k.face_left(28, 6, 0, 0, 18)
    k.rect(p[0], p[1], 2, 3, c("amber"))
    return k
