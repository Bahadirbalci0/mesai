# MESAİ: Claude Code Proje Talimatları

Bu repo: bilgisayardaki tüm Claude Code oturumlarını izometrik pixel-art bir ofiste canlı gösteren Tauri 2 masaüstü uygulaması.

## Önce oku

- Tek doğruluk kaynağı: `docs/PROJE_DOKUMANI.md`. Oturum başında önce `docs/ILERLEME.md`'yi oku, sonra yalnızca mevcut fazın bölümlerini oku.
- Çizim/sprite/izometrik işlerde `izometrik-pixel-art` skill'ini kullan.

## Değişmez kurallar

- Veri kaynakları: genel `~/.claude/settings.json` HTTP hook'ları (ana kaynak) + `~/.claude/projects/**/*.jsonl` (geri doldurma, token, yedek mod).
- Hook sunucusu yalnızca `127.0.0.1`'e bind edilir. Hook timeout 2 sn. Uygulama kapalıyken Claude Code asla yavaşlamamalı.
- Kullanıcının `~/.claude/settings.json` dosyasına **önizleme ve yedek olmadan asla yazma**. Mevcut hook'lara ve ayarlara dokunma.
- Parser'lar toleranslı olsun: bilinmeyen alanlar yok sayılır, eksik alan çökertmez.
- Pixel-perfect: nearest filtre, tam sayı zoom, tam piksel konum.
- Dış servis ve ücretli API yok. Her şey yerel.
- Arayüz Türkçe ve İngilizce. Yeni metin kodda `tr("Türkçe metin")` olarak yazılır, İngilizcesi `src/i18n/en.json`'a eklenir (eksikse vitest hata verir). Kod, değişken ve commit mesajları İngilizce.

## Bağlamı küçük tut

- Kod ararken Serena'nın sembol araçlarını kullan, büyük dosyaları baştan sona okuma.
- Tauri, PixiJS ve axum API'leri için tahmin etme, Context7'den güncel dokümanı al.
- Faz bitince ILERLEME.md'yi güncelle ve kullanıcıya `/clear` öner.

## Git / GitHub

- Hesap: **Bahadirbalci0**. Repo: **Bahadirbalci0/mesai** (public). gh girişi kullanıcının bilgisayarında zaten yapılı.
- Her faz sonunda commit + push (`feat(faz-N): ...`).

## Subagent'lar

- `visual-qa`: replay modunda ekran görüntüsü kontrolü (ekran görüntülerini okuyabilmesi gerekir, `tests/visual` okuma yasağı **koyma**)
- `data-qa`: parser ve token doğrulama
