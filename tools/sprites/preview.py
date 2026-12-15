"""Quick contact sheet of all sprites (for eyeballing, 3× nearest)."""
import sys
from PIL import Image
import furniture

ims = []
for name, (fn, n) in furniture.STATIONS.items():
    for f in range(n):
        k = fn(f) if fn.__code__.co_argcount else fn()
        im, _ = k.crop()
        ims.append(im)
W = sum(i.width + 6 for i in ims)
H = max(i.height for i in ims) + 6
sheet = Image.new("RGBA", (W, H), (24, 20, 37, 255))
x = 3
for i in ims:
    sheet.alpha_composite(i, (x, H - i.height - 3))
    x += i.width + 6
sheet = sheet.resize((W * 3, H * 3), Image.NEAREST)
sheet.save(sys.argv[1] if len(sys.argv) > 1 else "preview.png")
