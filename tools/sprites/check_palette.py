"""Fails if any sprite uses a colour outside src/assets/palette.json.

    python tools/sprites/check_palette.py [png ...]   (default: src/assets/sprites/*.png)"""
import sys
from pathlib import Path

from PIL import Image

from lib import ROOT, check_palette

files = [Path(a) for a in sys.argv[1:]] or sorted((ROOT / "src/assets/sprites").rglob("*.png"))
bad = 0
for f in files:
    cols = check_palette(Image.open(f).convert("RGBA"))
    if cols:
        bad += 1
        print(f"PALET DIŞI {f.name}: {cols[:8]}")
print(f"{len(files)} dosya, {bad} hatalı")
sys.exit(1 if bad else 0)
