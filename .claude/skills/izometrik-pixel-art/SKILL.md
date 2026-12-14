---
name: izometrik-pixel-art
description: Ajan Ofisi'nde izometrik sahne, PixiJS çizimi, sprite/animasyon, pixel-art asset, palet, Blender'dan sprite render veya kamera/zoom üzerinde çalışırken kullan. İzometrik matematik, derinlik sıralama, pixel-perfect kurallar ve asset adlandırmasını içerir.
---

# İzometrik Pixel-Art Kuralları

## Izgara ve matematik

- Tile 2:1, zemin karosu 32×16 px. Duvar yüksekliği 3 tile (48 px).
- Dünya (x, y, z) → ekran: `sx = (x - y) * 16`, `sy = (x + y) * 8 - z * 16`.
- Ekran → tile (fare): `x = (sx/16 + sy/8) / 2`, `y = (sy/8 - sx/16) / 2`, sonra `Math.floor`.
- Derinlik: `zIndex = (x + y) * 100 + z`. Çok tile'lı nesnede en ön köşe (en büyük x+y). Karakterler ayak tile'ına göre sıralanır.
- Yönler: KD (+x), GB (-x), GD (+y), KB (-y). Sprite sheet'te bu sırayla.

## Pixel-perfect (ihlal etme)

- `TextureStyle.defaultOptions.scaleMode = 'nearest'`
- Renderer: `antialias: false`, `roundPixels: true`, `resolution: 1`, CSS `image-rendering: pixelated`.
- Zoom yalnızca tam sayı (1×–4×). Sprite ve kamera konumları `Math.round`.
- Sprite'ları asla kesirli ölçekleme. Subagent 0.75 ölçeği yerine **ayrı küçük sprite** kullan (veya 2×'de 1.5 = 3/2 ile tam piksele oturan bir oran seç).

## Stil

- 32 renklik sabit palet (`src/assets/palette.json`). Yeni asset bu paletin dışına çıkamaz (`tools/sprites/check_palette.py`).
- Işık sol üstten. Dış hat koyu ton (saf siyah değil).
- Font: Türkçe karakter destekli pixel font, 8 px'in katları.

## Animasyon

- 8–10 fps. Döngüler 4–8 kare.
- Adlandırma: `karakter_<anim>_<yön>_<kare>.png` → atlas `karakter.json`.
- Animasyonlar: idle, walk, sit_type, read, search, press_button, look, write_board, raise_hand, error, drink, wave.
- Ek animasyonlar: chat (sohbet), celebrate (kollar havada), stomp (çöp kutusuna basma). Kedi: walk, sleep, sit, puff (kabarma), jump, purr.
- Çöp kutusu 5 doluluk seviyesi + taşma. Panolar (faz, git) yazı alanları pixel font ile kod tarafında çizilir, sprite'a gömülmez.

## Blender → sprite

- Ortografik kamera, rot X 60°, Z 45° (+90° adımlarla 4 yön). Ortho scale karakter 64 px'e sığacak şekilde.
- Render 64×64, Filter Size 0, AA kapalı, flat shading (Workbench/Eevee), saydam arka plan.
- Render sonrası palete kuantala, atlas paketle: `tools/sprites/render_sheet.py` (headless) → `quantize.py` → atlas.

## Sıfır yapılandırma

- Skill, subagent, MCP ve araç adları asla sabit listeye yazılmaz; olaylardan dinamik okunur. Özel görseller yalnızca `station_overrides.json` ile, tabloda yoksa varsayılan görsel.

## Performans

- Boştayken ticker durur veya 5 fps. Ekran dışı odalar `visible = false`.
- Aynı doku atlasından çizim yap (batch). Her karakter için ayrı texture yükleme.

## Görsel QA

- Replay ile sabit kareler: `?replay=demo&freeze=<sn>`. Kontrol listesi: bulanıklık yok, derinlik sırası doğru, balon okunur, Türkçe karakterler doğru, palet dışı renk yok.
