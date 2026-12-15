"""Stations and room furniture (§6.3 → Faz 10). Each returns frames of (Canvas) with the world
origin at the footprint's back corner (tile x, y, z=0)."""
from lib import Canvas, c

T = 16  # world units per tile


def new(w_tiles=2, h_tiles=2, up=80):
    # big enough canvas; origin so that the footprint and `up` px of height fit
    W = (w_tiles + h_tiles) * T + 8
    H = (w_tiles + h_tiles) * T // 2 + up + 8
    return Canvas(W, H, h_tiles * T + 4, up + 4)


def desk(frame=0):
    k = new(1, 1, 40)
    # legs
    for (x, y) in ((1, 1), (13, 1), (1, 13), (13, 13)):
        k.box(x, y, 0, 2, 2, 11, "darkwood", outline=False)
    # drawer block under the right side
    k.box(9, 2, 0, 6, 12, 11, "wood")
    for i in range(2):
        a = k.face_right(15, 2, 0, 4, 3 + i * 4)
        k.px(a[0], a[1], c("amber"))
    # desk top
    k.box(0, 0, 11, 16, 16, 3, "wood")
    # monitor (screen faces +y, towards the chair)
    k.box(6, 3, 14, 3, 2, 2, "darkmetal")
    k.box(2, 2, 16, 11, 2, 10, "darkmetal")
    glow = ("sky", "cyan")[frame % 2]
    pts = [k.face_left(3, 4, 16, 0, 2), k.face_left(3, 4, 16, 9, 2), k.face_left(3, 4, 16, 9, 9), k.face_left(3, 4, 16, 0, 9)]
    k.poly(pts, c("blue"))
    # code lines on the screen
    for i, (u, n, col) in enumerate(((1, 5, glow), (2, 4, "green"), (1, 6, "white"), (3, 3, glow))):
        for j in range(n):
            p = k.face_left(3, 4, 16, u + j, 8 - i * 2)
            k.px(p[0], p[1], c(col))
    # keyboard + mouse
    k.box(3, 9, 14, 8, 4, 1, "metal")
    k.box(12, 10, 14, 2, 3, 1, "white", outline=False)
    # mug
    k.box(13, 3, 14, 2, 2, 3, "white", outline=False)
    return k


def bookshelf():
    k = new(2, 1, 48)
    k.box(0, 0, 0, 32, 12, 32, "darkwood")
    # open front (+y face): shelves with book spines
    books = ["red", "blue", "green", "amber", "plum", "sky", "rust", "forest", "yellow", "navy", "pink", "white"]
    for s, z0 in enumerate((2, 12, 22)):
        x = 2
        i = s * 5
        while x < 30:
            wd = 2 + (i * 7) % 2
            ht = 6 + (i * 5) % 3
            col = books[i % len(books)]
            for u in range(wd):
                for v in range(ht):
                    p = k.face_left(x + u, 12, z0, 0, v)
                    shade = c(col) if u < wd - 1 else c("outline")
                    k.px(p[0], p[1], shade)
            x += wd + (1 if i % 4 == 3 else 0)
            i += 1
        # shelf board
        for u in range(32):
            p = k.face_left(u, 12, z0 - 1, 0, 0)
            k.px(p[0], p[1], c("woodDark"))
    # top trim
    k.box(0, 0, 32, 32, 12, 2, "wood")
    return k


def cabinet():
    k = new(1, 1, 30)
    k.box(1, 0, 0, 14, 12, 20, "metal")
    for i in range(3):
        z = 2 + i * 6
        a, b = k.face_left(3, 12, z, 0, 4), k.face_left(13, 12, z, 0, 4)
        k.line([a, b], c("slate"))
        h = k.face_left(7, 12, z, 0, 2)
        k.rect(h[0], h[1], 3, 1, c("ink"))
    # plant on top
    k.box(5, 3, 20, 5, 5, 4, "orange")
    for (dx, dy, col) in ((-2, -10, "green"), (1, -12, "greenDark"), (3, -9, "green"), (-1, -7, "green"), (2, -6, "greenDark")):
        p = k.P(8, 6, 24)
        k.rect(p[0] + dx, p[1] + dy + 4, 2, 3, c(col))
    return k


def skillshelf():
    k = new(2, 1, 48)
    k.box(0, 0, 0, 32, 12, 30, "plum")
    cols = ["pink", "rose", "white", "sky", "yellow", "pink", "white", "rose"]
    for s, z0 in enumerate((3, 15)):
        for i in range(7):
            x = 2 + i * 4
            col = cols[(i + s * 3) % len(cols)]
            for u in range(3):
                for v in range(9):
                    p = k.face_left(x + u, 12, z0, 0, v)
                    k.px(p[0], p[1], c(col) if u < 2 else c("outline"))
            p = k.face_left(x, 12, z0, 0, 6)
            k.px(p[0], p[1], c("plum"))
        for u in range(32):
            p = k.face_left(u, 12, z0 - 1, 0, 0)
            k.px(p[0], p[1], c("outline"))
    k.box(0, 0, 30, 32, 12, 2, "rose")
    return k


def whiteboard():
    k = new(2, 1, 48)
    k.box(3, 6, 0, 2, 2, 14, "metal", outline=False)
    k.box(27, 6, 0, 2, 2, 14, "metal", outline=False)
    k.box(0, 4, 12, 32, 3, 22, "white")
    # frame bottom tray
    k.box(1, 7, 12, 30, 2, 1, "metal")
    # scribbles on the +y face
    marks = [("blue", 3, 28, 12), ("red", 4, 24, 8), ("green", 18, 27, 9), ("blue", 18, 22, 6), ("navy", 5, 19, 14)]
    for col, u0, v0, n in marks:
        for j in range(n):
            p = k.face_left(u0 + j, 7, 12, 0, v0 - 12 - (j % 3 == 0))
            k.px(p[0], p[1], c(col))
    # a little chart
    for i, hgt in enumerate((3, 5, 4, 7)):
        for v in range(hgt):
            p = k.face_left(20 + i * 2, 7, 12, 0, 4 + v)
            k.px(p[0], p[1], c("amber"))
    return k


def workshop():
    k = new(1, 1, 36)
    k.box(0, 1, 0, 16, 14, 12, "orange")
    k.box(0, 1, 12, 16, 14, 2, "wood")
    # vise and tools
    k.box(2, 3, 14, 4, 4, 4, "darkmetal")
    k.box(9, 5, 14, 5, 2, 1, "metal", outline=False)
    k.box(9, 9, 14, 2, 4, 3, "red", outline=False)
    # pegboard behind
    k.box(0, 0, 14, 16, 1, 16, "sand")
    for (u, v) in ((3, 12), (7, 9), (11, 13), (13, 7), (5, 5)):
        p = k.face_left(u, 1, 14, 0, v)
        k.rect(p[0], p[1], 1, 3, c("steel"))
    return k


def telescope():
    k = new(1, 1, 40)
    top = k.P(8, 8, 17)
    for (dx, dy) in ((-6, 4), (5, 4), (0, -5)):
        b = k.P(8 + dx, 8 + dy, 0)
        k.line([top, b], c("woodDark"))
    # tube aimed up-right, at the window on the back wall
    for i in range(12):
        x, y = top[0] - 4 + i, top[1] - 2 - (i * 2) // 3
        k.rect(x, y - 1, 1, 3, c("blue"))
        k.px(x, y - 1, c("sky"))
        k.px(x, y + 1, c("navy"))
    end = (top[0] + 8, top[1] - 10)
    k.rect(end[0], end[1] - 2, 2, 5, c("navy"))
    k.rect(top[0] - 6, top[1] - 1, 2, 3, c("ink"))
    k.rect(top[0] - 1, top[1] - 1, 3, 3, c("steel"))
    k.outline_silhouette()
    return k


def testbench(frame=0):
    k = new(1, 2, 40)
    k.box(0, 0, 0, 13, 32, 12, "green")
    k.box(0, 0, 12, 13, 32, 2, "metal")
    # rack of test tubes on the top
    k.box(2, 3, 14, 4, 10, 2, "darkwood")
    tube = ["green", "red", "green", "yellow"]
    for i in range(4):
        b = k.P(4, 4 + i * 2.5, 16)
        k.rect(b[0], b[1] - 6, 1, 6, c("white"))
        k.rect(b[0], b[1] - 3, 1, 3, c(tube[(i + frame) % 4] if i == 3 else tube[i]))
    # status lights on the +x face
    for i in range(5):
        p = k.face_right(13, 0, 0, 18 + i * 3, 7)
        on = (i + frame) % 3 != 0
        k.rect(p[0], p[1], 2, 1, c("green" if on else "forest"))
    # little monitor with a green check
    k.box(3, 18, 14, 2, 10, 9, "darkmetal")
    p = k.face_right(5, 18, 14, 3, 6)
    k.rect(p[0], p[1] - 1, 1, 1, c("green"))
    k.rect(p[0] + 1, p[1], 1, 1, c("green"))
    k.rect(p[0] + 2, p[1] - 2, 1, 1, c("green"))
    k.rect(p[0] + 3, p[1] - 3, 1, 1, c("green"))
    return k


def server(frame=0):
    k = new(1, 2, 48)
    k.box(0, 1, 0, 14, 30, 32, "darkmetal")
    # rack units with LEDs on the +x face
    for r in range(6):
        z = 3 + r * 5
        a, b = k.face_right(14, 1, 0, 2, z + 3), k.face_right(14, 1, 0, 28, z + 3)
        k.line([a, b], c("ink"))
        for i in range(4):
            p = k.face_right(14, 1, 0, 4 + i * 3, z + 1)
            blink = (r * 3 + i + frame * 5) % 7
            col = "green" if blink < 4 else ("amber" if blink == 4 else "forest")
            k.px(p[0], p[1], c(col))
        p = k.face_right(14, 1, 0, 20, z + 1)
        k.rect(p[0], p[1] - 1, 4, 1, c("slate"))
    k.box(0, 1, 32, 14, 30, 1, "metal")
    return k


def bigscreen(frame=0):
    k = new(1, 2, 52)
    k.box(0, 1, 0, 6, 30, 6, "darkwood")
    k.box(1, 15, 6, 2, 2, 10, "darkmetal", outline=False)
    k.box(0, 0, 14, 4, 32, 24, "darkmetal")
    # screen on the +x face
    pts = [k.face_right(4, 0, 14, 2, 2), k.face_right(4, 0, 14, 30, 2), k.face_right(4, 0, 14, 30, 22), k.face_right(4, 0, 14, 2, 22)]
    k.poly(pts, c("blue"))
    # chart line + bars (two frames)
    bars = (5, 9, 7, 13, 10, 15) if frame % 2 == 0 else (6, 8, 10, 11, 13, 14)
    for i, hgt in enumerate(bars):
        for v in range(hgt):
            p = k.face_right(4, 0, 14, 5 + i * 4, 4 + v)
            k.rect(p[0], p[1], 2, 1, c("cyan" if i % 2 else "sky"))
    for u in range(4, 28):
        p = k.face_right(4, 0, 14, u, 19 - ((u * 3) % 5))
        k.px(p[0], p[1], c("yellow"))
    return k


def coffee(frame=0):
    k = new(1, 1, 44)
    k.box(1, 1, 0, 14, 14, 12, "darkwood")
    k.box(1, 1, 12, 14, 14, 1, "sand", outline=False)
    k.box(3, 2, 13, 9, 8, 14, "red")
    k.box(3, 2, 27, 9, 8, 2, "darkmetal")
    # nozzle + cup on the +y side
    p = k.face_left(5, 10, 13, 0, 9)
    k.rect(p[0], p[1], 3, 2, c("ink"))
    cup = k.P(7, 12, 13)
    k.rect(cup[0], cup[1] - 4, 3, 4, c("white"))
    k.px(cup[0] + 3, cup[1] - 3, c("white"))
    # steam
    for i in range(3):
        y = cup[1] - 7 - i * 3 - frame
        k.px(cup[0] + 1 + ((i + frame) % 2), y, c("silver"))
    # light
    p = k.face_left(9, 10, 13, 0, 11)
    k.px(p[0], p[1], c("green"))
    return k


def door():
    k = new(1, 1, 4)
    # doormat
    pts = [k.P(1, 2), k.P(15, 2), k.P(15, 14), k.P(1, 14)]
    k.poly(pts, c("rust"))
    for i in range(3, 14, 3):
        k.line([k.P(2, i), k.P(14, i)], c("orange"))
    k.line(pts + [pts[0]], c("woodDark"))
    return k


STATIONS = {
    "desk": (desk, 2),
    "bookshelf": (bookshelf, 1),
    "cabinet": (cabinet, 1),
    "skillshelf": (skillshelf, 1),
    "whiteboard": (whiteboard, 1),
    "workshop": (workshop, 1),
    "telescope": (telescope, 1),
    "testbench": (testbench, 2),
    "server": (server, 2),
    "bigscreen": (bigscreen, 2),
    "coffee": (coffee, 2),
    "door": (door, 1),
}
