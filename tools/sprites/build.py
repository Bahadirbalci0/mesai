"""Builds every sprite and packs them (Faz 10):
  src/assets/sprites/atlas.png + atlas.json   furniture, rooms, decor, cat, props
  src/assets/sprites/chars.png + chars.json   character frames in KEY colours (swapped in game)
  src/assets/sprites/badges/<id>.png          badge icons for the UI
Each frame has a pivot: the world origin (furniture / rooms / tiles) or the feet (figures).

    python tools/sprites/build.py
(Blender renders in tools/sprites/src/blender come from render_sheet.py + quantize.py.)"""
import json
from pathlib import Path

from PIL import Image

import cat
import chars
import furniture
import props
import rooms
from lib import ROOT, check_palette

OUT = ROOT / "src/assets/sprites"


def cropped(im, pivot):
    bb = im.getbbox() or (0, 0, 1, 1)
    return im.crop(bb), (pivot[0] - bb[0], pivot[1] - bb[1])


def collect():
    main, figs = {}, []
    for kind, (fn, n) in furniture.STATIONS.items():
        for f in range(n):
            k = fn(f) if fn.__code__.co_argcount else fn()
            main[f"st_{kind}_{f}"] = k.crop()
    for i in range(len(rooms.THEMES)):
        main["room_shell" + (f"_{i}" if i else "")] = rooms.room_shell(i).crop()
    for t in ("corridor", "lobby", "lobby2"):
        main[f"tile_{t}"] = rooms.tile(t).crop()
    decor = {
        "plant": rooms.plant(), "plant_big": rooms.plant(True), "sofa": rooms.sofa(), "reception": rooms.reception(),
        "water_cooler_0": rooms.water_cooler(0), "water_cooler_1": rooms.water_cooler(1), "news_stand": rooms.news_stand(),
        "trophy_case": rooms.trophy_case(), "basket": rooms.basket(),
        "chair_seat": rooms.chair("seat"), "chair_back": rooms.chair("back"), "floor_lamp": rooms.floor_lamp(),
        "elevator_0": rooms.elevator(0), "elevator_1": rooms.elevator(1),
    }
    for k, v in decor.items():
        main[k] = v.crop()
    for k, im in cat.all_frames().items():
        main[k] = cropped(im, (cat.FX, cat.FY))
    pv = {"bin": (8, 16), "paper": (5, 4), "bell": (8, 12), "confetti": (1, 1), "rocket": (6, 21), "heart": (4, 7), "cup": (3, 7)}
    for k, im in props.all_frames().items():
        if k.startswith("badge_"):
            continue
        main[k] = cropped(im, pv[k.split("_")[0]])
    for p in sorted((Path(__file__).parent / "src/blender").glob("*.png")):
        main[f"bl_{p.stem}"] = cropped(Image.open(p).convert("RGBA"), (32, 41))
    for i, style in enumerate(chars.STYLES):
        figs.append({k: cropped(im, (chars.FX, chars.FY)) for k, im in chars.all_frames(style).items()})
    return main, figs


def pack(frames, width):
    items = sorted(frames.items(), key=lambda kv: (-kv[1][0].height, kv[0]))
    x = y = row = 0
    place = {}
    for name, (im, _) in items:
        if x + im.width > width:
            x, y, row = 0, y + row + 1, 0
        place[name] = (x, y)
        x += im.width + 1
        row = max(row, im.height)
    h = y + row
    sheet = Image.new("RGBA", (width, h), (0, 0, 0, 0))
    meta = {}
    for name, (im, piv) in frames.items():
        px, py = place[name]
        sheet.alpha_composite(im, (px, py))
        meta[name] = [px, py, im.width, im.height, piv[0], piv[1]]
    return sheet, meta


def pack_styles(styles, width):
    """One band of the sheet per character style, so the game recolours only the band it needs.
    Frames of style n > 0 are named "<n>/<frame>"; bands = [[y, height], …]."""
    packed = [pack(fr, width) for fr in styles]
    sheet = Image.new("RGBA", (width, sum(s.height + 1 for s, _ in packed)), (0, 0, 0, 0))
    meta, bands, y = {}, [], 0
    for n, (s, m) in enumerate(packed):
        sheet.alpha_composite(s, (0, y))
        for k, (fx, fy, *rest) in m.items():
            meta[f"{n}/{k}" if n else k] = [fx, fy + y, *rest]
        bands.append([y, s.height])
        y += s.height + 1
    return (sheet, meta), bands


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    m, f = collect()
    for name, (sheet, meta), bands in (("atlas", pack(m, 1024), None), ("chars", *pack_styles(f, 512))):
        bad = check_palette(sheet)
        assert not bad, f"{name}: palet dışı renk {bad}"
        sheet.save(OUT / f"{name}.png", optimize=True)
        (OUT / f"{name}.json").write_text(json.dumps({"frames": meta, "keys": chars.KEYS if bands else None, "bands": bands}, separators=(",", ":")))
        print(name, sheet.size, len(meta), "kare")
    bd = OUT / "badges"
    bd.mkdir(exist_ok=True)
    for bid in props.BADGES:
        props.badge(bid).save(bd / f"{bid}.png")
        props.badge(bid, True).save(bd / f"{bid}_locked.png")
    print("rozet", len(props.BADGES))


if __name__ == "__main__":
    main()
