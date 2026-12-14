# İlerleme

| Faz | Durum | Not |
|---|---|---|
| 0 | tamamlandı ✅ | Tauri 2 + Vite + React 19 + TS + PixiJS 8 iskeleti, lint/test, MCP'ler, GitHub reposu |
| 1 | başlamadı | |
| 2 | başlamadı | |
| 3 | başlamadı | |
| 4 | başlamadı | |
| 5 | başlamadı | |
| 6 | başlamadı | |
| 7 | başlamadı | |
| 8 | başlamadı | |
| 9 | başlamadı | |
| 10 | başlamadı | |
| 11 | başlamadı | |

## Faz 0 kabul kontrolü
- ✅ `pnpm tauri dev` "Ajan Ofisi" penceresini açıyor, Pixi canvas'ı var (Playwright `tests/e2e/smoke.spec.ts` canvas'ı doğruluyor; Tauri süreci pencere başlığıyla çalışırken görüldü).
- ✅ `pnpm test` (Vitest), `pnpm lint` (ESLint + Prettier), `pnpm typecheck`, `cargo test` geçiyor.
- ✅ Repo GitHub'da özel: `fatihmbnn/ajan-ofisi`.
- ✅ MCP'ler: context7, serena, playwright, blender bağlı (`claude mcp list`). Proje skill'i `izometrik-pixel-art` mevcut.

## Açık sorunlar
- Context7 eklentisi (`plugin:context7`) kimlik doğrulama istiyor; proje kapsamlı `context7` HTTP sunucusu ve `ctx7` CLI çalışıyor.
