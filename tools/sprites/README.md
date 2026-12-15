# Sprite hattı (Faz 10)

Tüm görseller kodla (Python + Pillow) ya da Blender'dan üretilir; palet `src/assets/palette.json` (32 renk).

| Dosya | İş |
|---|---|
| `lib.py` | palet, izometrik tuval (`Canvas.box`, yüzler, dış hat), palet kontrolü |
| `furniture.py` | istasyonlar (masa, kitaplık, sunucu, ekran… 2 kare animasyonlu olanlar) |
| `rooms.py` | oda kabuğu (zemin + duvarlar), koridor/lobi karoları, lobi dekoru |
| `chars.py` | karakter ve küçük alt ajan kareleri, anahtar renklerde (oyunda oturum rengine boyanır) |
| `cat.py` | kedi: walk, sit, sleep, hide, jump, rub, puff, purr |
| `props.py` | çöp kutusu (5 seviye + taşma), kağıt, zil, konfeti, roket, kalp, kupa, 20 rozet ikonu |
| `render_sheet.py` | Blender (headless) → 4 yön 64×64 render (orto, X 60°, Z 45°, AA kapalı) |
| `quantize.py` | render'ı palete oturtur, dış hat ekler |
| `check_palette.py` | palet dışı renk varsa hata verir |
| `build.py` | hepsini üretir, `src/assets/sprites/atlas.*`, `chars.*`, `badges/` yazar |
| `preview*.py` | inceleme için büyütülmüş kontakt sayfaları |

```powershell
python tools/sprites/build.py
```

Blender modeli eklemek: `render_sheet.py` içindeki `MODELS`'a fonksiyon ekle, sonra

```powershell
& "C:\Program Files\Blender Foundation\Blender 4.4\blender.exe" -b --factory-startup -P tools/sprites/render_sheet.py -- <model> tools/sprites/src/blender
python tools/sprites/quantize.py tools/sprites/src/blender
python tools/sprites/build.py
```

Pano yazıları, balonlar ve plakalar sprite'a gömülmez; oyunda pixel font ile çizilir.
