# Kararlar

- **Faz 0 — İskelet:** `create-tauri-app` 4.x (react-ts, pnpm) ile üretildi. Vite 8, React 19, TypeScript 6 (strict), PixiJS 8.23.
- **Faz 0 — Pixel-perfect:** `AbstractRenderer.defaultOptions.roundPixels = true` ve `TextureSource.defaultOptions.scaleMode = "nearest"` Pixi `init()` öncesinde ayarlanır (v8'de sonradan değiştirilemez).
- **Faz 0 — pnpm betik onayı:** `pixi.js` ve `skills` paketlerinin kurulum betikleri onaylanmadı (`pnpm approve` yapılmadı). Pixi bunlarsız çalışıyor; bilinmeyen topluluk skill'i kurulmasın diye bilinçli olarak bekletiliyor.
- **Faz 0 — MCP:** Context7 ve Playwright zaten eklenti olarak vardı; §14'teki komutlarla proje kapsamında (local) `context7` (HTTP), `serena`, `blender` eklendi. `uvx` PATH'te yoktu, `pip install --user uv` ile kuruldu ve tam yolla kaydedildi. Serena dashboard'u açılışta açılmıyor (`web_dashboard_open_on_launch: False`, yedek: `~/.serena/serena_config.yml.bak-ajan-ofisi`).
- **Faz 1 — JSONL konumu:** Bu bilgisayarda subagent'lar `<oturum>/subagents/agent-<id>.jsonl` + `agent-<id>.meta.json` (`agentType`) altında. Eski `agent-*.jsonl` düzeni de destekleniyor. Ana oturum dosyaları UUID adlı; başka `.jsonl` dosyaları (model-calls vb.) yok sayılıyor.
- **Faz 1 — Claude masaüstü uygulaması:** Masaüstü uygulamasındaki Code oturumları da `~/.claude/projects` altına yazıyor (bu oturumun kendisi debug ekranında görüldü). Ayrı bir kaynak gerekmiyor.
- **Faz 1 — Token tekilleştirme:** `message.id` tüm dosyalar genelinde tekil (aynı mesaj devam ettirilen/çatallanan oturumlarda farklı dosyalarda tekrarlanabiliyor). Nadiren aynı id sıfırlanmış usage ile tekrar yazılıyor; çakışmada toplamı büyük olan kayıt tutuluyor.
- **Faz 1 — Olay kimliği:** Transcript olaylarının id'si deterministik (`t:<oturum>:<uuid>:<blok>`), böylece dosya yeniden okunursa olay çoğalmaz. Hook olayları ulid kullanacak.
- **Faz 1 — Geri doldurma:** Tüm dosyalar okunur; token her zaman kaydedilir, olaylar yalnızca son 24 saat için. Olaylar 30 günden eski olunca silinir.
- **Faz 1 — Aktif oturum:** Son olaydan sonra 30 dk (hayalet oturum eşiği) içinde ve `session_end` almamış oturum.
- **Faz 2 — Interrupt:** Resmi hook olayları listesinde (code.claude.com/docs/en/hooks) `Interrupt` yok; ayarlara yazılmıyor. Normalizer bilinirse yine işler.
- **Faz 2 — Matcher:** `"matcher": "*"` yalnızca araç olaylarına (PreToolUse, PostToolUse, PostToolUseFailure, PermissionRequest) ekleniyor; diğerleri matcher desteklemiyor.
- **Faz 2 — Yanıt:** Sunucu her hook'a hemen boş 200 döner (karar yok), işleme ayrı iş parçacığında yapılır. Böylece veritabanı kilidi Claude Code'u bekletmez.
- **Faz 2 — Tekilleştirme:** Hook olayları önceliklidir. Transcript olayı (a) 5 sn içinde aynı oturum+tür+tool_use_id için hook geldiyse, (b) oturumdan son 10 dk içinde herhangi bir hook geldiyse atılır (transcript satırı çoğu zaman hook'tan önce yazıldığı için tek başına (a) yetmez). Token her zaman transcript'ten gelir.
- **Faz 2 — JSON sırası:** `serde_json` `preserve_order` ile; kaldırma sonrası dosya bayt bayt aynı kalıyor.
- **Faz 2 — hooks-cli:** `src-tauri/src/bin/hooks-cli.rs` (status / preview-install / install / preview-uninstall / uninstall / recent) uygulamanın veritabanındaki port ve token'ı kullanır. Geliştirme ve doğrulama içindir.
