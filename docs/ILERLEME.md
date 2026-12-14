# İlerleme

| Faz | Durum | Not |
|---|---|---|
| 0 | tamamlandı ✅ | Tauri 2 + Vite + React 19 + TS + PixiJS 8 iskeleti, lint/test, MCP'ler, GitHub reposu |
| 1 | tamamlandı ✅ | JSONL keşif/parser, SQLite, geri doldurma, artımlı izleyici, token tekilleştirme, debug ekranı |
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

## Faz 1 kabul kontrolü
- ✅ Mevcut projeler listede: ajan-ofisi, ev3d, Signify, web ve scratch klasörleri (uygulama ekran görüntüsüyle doğrulandı).
- ✅ Canlı güncelleme: bu oturumdaki araç çağrıları debug ekranına birkaç saniye içinde düştü (notify + 3 sn yoklama yedeği).
- ✅ Token toplamları testle doğrulandı: `ingest::tests::token_totals_match_independent_script` değerleri bağımsız `tools/fixtures/expected_tokens.py` ile birebir aynı (105 mesaj, girdi 304, çıktı 111 222, cache yazma 376 088, cache okuma 12 829 768).
- ✅ Fixture'lar gerçek dosyalardan `tools/fixtures/sanitize_transcript.py` ile temizlenerek üretildi (ev3d + visual-qa subagent'ı, Signify) + elle yazılmış uç durum fixture'ı (bozuk satır, bilinmeyen tür, yeni skill/MCP/araç adı).

## Açık sorunlar
- Context7 eklentisi (`plugin:context7`) kimlik doğrulama istiyor; proje kapsamlı `context7` HTTP sunucusu ve `ctx7` CLI çalışıyor.
