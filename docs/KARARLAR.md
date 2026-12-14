# Kararlar

- **Faz 0 — İskelet:** `create-tauri-app` 4.x (react-ts, pnpm) ile üretildi. Vite 8, React 19, TypeScript 6 (strict), PixiJS 8.23.
- **Faz 0 — Pixel-perfect:** `AbstractRenderer.defaultOptions.roundPixels = true` ve `TextureSource.defaultOptions.scaleMode = "nearest"` Pixi `init()` öncesinde ayarlanır (v8'de sonradan değiştirilemez).
- **Faz 0 — pnpm betik onayı:** `pixi.js` ve `skills` paketlerinin kurulum betikleri onaylanmadı (`pnpm approve` yapılmadı). Pixi bunlarsız çalışıyor; bilinmeyen topluluk skill'i kurulmasın diye bilinçli olarak bekletiliyor.
- **Faz 0 — MCP:** Context7 ve Playwright zaten eklenti olarak vardı; §14'teki komutlarla proje kapsamında (local) `context7` (HTTP), `serena`, `blender` eklendi. `uvx` PATH'te yoktu, `pip install --user uv` ile kuruldu ve tam yolla kaydedildi. Serena dashboard'u açılışta açılmıyor (`web_dashboard_open_on_launch: False`, yedek: `~/.serena/serena_config.yml.bak-ajan-ofisi`).
