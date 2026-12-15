import sys
from PIL import Image
import cat, props
fr = {**cat.all_frames(), **props.all_frames()}
ims = list(fr.values())
cols = 20
cw = max(i.width for i in ims) + 2; ch = max(i.height for i in ims) + 2
rows = (len(ims) + cols - 1) // cols
sh = Image.new("RGBA", (cols * cw, rows * ch), (90, 105, 136, 255))
for n, im in enumerate(ims):
    sh.alpha_composite(im, ((n % cols) * cw, (n // cols) * ch))
sh.resize((sh.width * 4, sh.height * 4), Image.NEAREST).save(sys.argv[1])
