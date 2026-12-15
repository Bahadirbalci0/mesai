"""Room shell (floor + two back walls + window), building floor tiles, lobby/corridor decor."""
from lib import Canvas, c

T = 16
ROOM_W, ROOM_H, WALL = 14, 10, 48  # keep in step with src/game/room.ts


def room_shell():
    W = (ROOM_W + ROOM_H) * T + 4
    H = (ROOM_W + ROOM_H) * T // 2 + WALL + 4
    k = Canvas(W, H, ROOM_H * T + 2, WALL + 2)
    # wooden plank floor: planks run along x, two tones, seams every tile
    for x in range(ROOM_W):
        for y in range(ROOM_H):
            X, Y = x * T, y * T
            base = "sand" if (y + (x // 3)) % 2 == 0 else "tan"
            k.poly([k.P(X, Y), k.P(X + T, Y), k.P(X + T, Y + T), k.P(X, Y + T)], c(base))
            # plank seam along x at mid tile + end joint
            k.line([k.P(X, Y + 8), k.P(X + T, Y + 8)], c("tan" if base == "sand" else "wood"))
            if (x + y) % 3 == 0:
                k.line([k.P(X + 6, Y), k.P(X + 6, Y + 8)], c("wood"))
    # rug under the four desks (desks at x 4/8, y 4/7)
    k.poly([k.P(3 * T, 3 * T + 8), k.P(10 * T, 3 * T + 8), k.P(10 * T, 9 * T + 8), k.P(3 * T, 9 * T + 8)], c("navy"))
    k.line([k.P(3 * T + 8, 4 * T), k.P(9 * T + 8, 4 * T), k.P(9 * T + 8, 9 * T), k.P(3 * T + 8, 9 * T), k.P(3 * T + 8, 4 * T)], c("slate"))
    # left back wall (x = 0), lit: plaster + wainscot
    for (y0, y1) in ((0, ROOM_H * T),):
        k.poly([k.P(0, y0, WALL), k.P(0, y1, WALL), k.P(0, y1, 0), k.P(0, y0, 0)], c("silver"))
        k.poly([k.P(0, y0, 16), k.P(0, y1, 16), k.P(0, y1, 0), k.P(0, y0, 0)], c("steel"))
        k.line([k.P(0, y0, 16), k.P(0, y1, 16)], c("white"))
        for yy in range(8, y1, 8):
            k.line([k.P(0, yy, 1), k.P(0, yy, 14)], c("slate"))
    # right back wall (y = 0), in shade
    k.poly([k.P(0, 0, WALL), k.P(ROOM_W * T, 0, WALL), k.P(ROOM_W * T, 0, 0), k.P(0, 0, 0)], c("steel"))
    k.poly([k.P(0, 0, 16), k.P(ROOM_W * T, 0, 16), k.P(ROOM_W * T, 0, 0), k.P(0, 0, 0)], c("slate"))
    k.line([k.P(0, 0, 16), k.P(ROOM_W * T, 0, 16)], c("silver"))
    for xx in range(8, ROOM_W * T, 8):
        k.line([k.P(xx, 0, 1), k.P(xx, 0, 14)], c("navy"))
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
        k.line([k.P(0, 0), k.P(T, 0)], c("steel"))
        k.line([k.P(0, 0), k.P(0, T)], c("steel"))
        k.px(*k.P(8, 8), c("steel"))
    elif kind == "lobby":
        k.poly(q, c("deepTeal"))
        k.line([k.P(0, 0), k.P(T, 0)], c("forest"))
        k.line([k.P(0, 0), k.P(0, T)], c("forest"))
    elif kind == "lobby2":
        k.poly(q, c("deepTeal"))
        k.line([k.P(0, 0), k.P(T, 0)], c("forest"))
        k.line([k.P(0, 0), k.P(0, T)], c("forest"))
        k.px(*k.P(8, 8), c("greenDark"))
    return k


def plant(big=False):
    k = Canvas(32, 56, 16, 50)
    k.box(4, 4, 0, 8, 8, 7, "orange")
    k.box(4, 4, 7, 8, 8, 1, "darkwood", outline=False)
    top = k.P(8, 8, 8)
    # leaf clumps (dark under, light on top-left)
    clumps = [(-5, -5, 5), (4, -6, 5), (0, -10, 6), (-3, -15, 4), (4, -14, 4)]
    if big:
        clumps += [(-6, -20, 4), (2, -21, 5), (0, -26, 4)]
    for dx, dy, r in clumps:
        cx, cy = top[0] + dx, top[1] + dy
        for y in range(-r, r + 1):
            for x in range(-r, r + 1):
                if x * x + y * y * 1.6 <= r * r:
                    col = "forest" if y > r // 3 else ("green" if x + y < -1 else "greenDark")
                    k.px(cx + x, cy + y, c(col))
    k.outline_silhouette()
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
