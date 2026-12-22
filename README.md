# Ajan Ofisi

Bilgisayarındaki tüm Claude Code oturumlarını izometrik, pixel-art bir ofiste canlı gösteren Windows masaüstü uygulaması. Her proje bir oda, her oturum bir karakter: dosya okuyunca kitaplığa, test çalıştırınca test tezgâhına yürür; onay isteyince el kaldırır, alt ajanlar küçük çalışanlar olarak gelir, iş bitince rapor kağıdı bırakır.

Her şey yerel çalışır: dış servis, hesap veya ücretli API yok.

> **Bu, [Bahadirbalci0](https://github.com/Bahadirbalci0) tarafından geliştirilen sürümdür.** [fatihmbnn/ajan-ofisi](https://github.com/fatihmbnn/ajan-ofisi) üzerine kuruludur; özgün uygulama ve çizim altyapısı için Fatih'e teşekkürler.

## Bu sürümde eklenenler

- **Yeni karakterler:** 6 farklı görünüm (kısa, uzun, topuz, kıvırcık, sakal ve gözlük, şapka) ve farklı ten renkleri; alt ajanlar dahil.
- **Yeni odalar:** her projeye 4 renk temasından biri, desenli halı, yeni parke, masalara sandalye, lambader ve yeni bitkiler.
- **Token tasarrufu:** bağlam büyüyünce uyarı, eskimiş dosya okumaları ve en uzun araç çıktıları.
- **Terminale git:** karakterden oturumun terminal penceresine geçiş, kapalı oturum için devam komutu.
- **Ajanlar arası iş:** kimin kime iş verdiğini gösterme ve iş verme metni hazırlama.
- **Düzeltme:** Claude 5 modellerinin 1 milyon token'lık bağlam penceresi doğru hesaplanır.

![Bina](docs/ekran/bina.png)

| Oda | Alt ajanlar |
|---|---|
| ![Oda](docs/ekran/oda.png) | ![Alt ajanlar](docs/ekran/alt-ajanlar.png) |
| **Başarımlar** | **Kullanım** |
| ![Başarımlar](docs/ekran/basarimlar.png) | ![Kullanım](docs/ekran/kullanim.png) |

## Neler var

- **Canlı ofis:** projeler oda, oturumlar karakter. Karakterler yaptıkları işe göre istasyona yürür (kitaplık, arama dolabı, beyaz tahta, test tezgâhı, sunucu, büyük ekran…), durum balonları Türkçe.
- **Seni bekleyenler:** onay isteyen oturumlar listede, Windows bildirimi, kırmızı vinyet; kamera o odaya kayar.
- **Alt ajanlar:** her subagent küçük bir karakter; fareyle patronun üstüne gelince ekip çizgileri, bitince masaya rapor kağıdı.
- **Takılı ajan uyarısı:** uzun süren araç çağrısı, cevapsız istek, hata serisi (eşikler ayarlanabilir).
- **Kullanım raporu:** gün / 7 / 30 gün token, proje tablosu, ısı haritası; odalarda bugünün token panosu ve bağlam çöp kutusu.
- **Token tasarrufu:** bağlam büyüyünce `/compact` veya `/clear` önerisi; bağlamda duran eskimiş dosya okumaları ve en uzun araç çıktıları.
- **Terminale git (Windows):** karaktere tıkla, oturumun terminal penceresi öne gelsin; kapalı oturum için devam komutunu kopyala.
- **Ajanlar arası iş:** bir oturum başka bir oturuma iş verince karakterin işinde "→ hedef" yazar; karakter panelinden iş verme metni hazırlanır.
- **Proje panoları:** `ILERLEME.md`'den faz durumu ve git dalı; commit'te zil, push'ta roket, faz bitince kutlama.
- **Ofis Gazetesi:** her gün 23:00'te o günün özeti, arşiviyle.
- **Kedi, sohbet, XP ve 20 rozet**, 3 ses paketi (varsayılan olarak yalnızca onay sesi açık).
- **Arşiv katı:** 14 gündür (ayarlanabilir) boş odalar Arşiv katına iner; lobideki asansörle gidip gelinir.
- **Mini pencere:** her zaman üstte duran küçük ofis penceresi (`Ctrl+Alt+O`).

## Kurulum

Bu sürümün hazır kurulum dosyası henüz yayınlanmadı; şimdilik [kaynaktan derle](#kaynaktan-derleme). Yayınlanınca **[Releases](../../releases)** bölümünde olacak. Hangi dosyayı indireceğin:

| Sistem | Dosya |
|---|---|
| Windows 10 / 11 | `Ajan.Ofisi_<sürüm>_x64-setup.exe` (önerilen) veya `.msi` |
| Linux (her dağıtım) | `Ajan.Ofisi_<sürüm>_amd64.AppImage` |
| Ubuntu / Debian | `Ajan.Ofisi_<sürüm>_amd64.deb` |
| Fedora / openSUSE | `Ajan.Ofisi-<sürüm>-1.x86_64.rpm` |
| macOS (Intel ve Apple Silicon) | `Ajan.Ofisi_<sürüm>_universal.dmg` |

Önce [Claude Code](https://claude.com/claude-code) kurulu olmalı; Ajan Ofisi onun oturumlarını gösterir.

### Windows
1. `Ajan.Ofisi_<sürüm>_x64-setup.exe` dosyasını çalıştır (yönetici izni gerekmez, kullanıcı klasörüne kurulur). İstersen `.msi` de var.
2. Dosya imzasız olduğu için Windows "Windows bilgisayarınızı korudu" diyebilir: **Ek bilgi → Yine de çalıştır**.
3. Windows 10'da WebView2 yoksa kurulum onu Microsoft'tan indirir (Windows 11'de hazır gelir).
4. Güncellemek için yeni sürümü eskisinin üzerine kurman yeterli; veriler `%APPDATA%\com.fatihmbnn.ajanofisi` altında kalır.

### Linux
- **AppImage** (her dağıtım, kurulum gerektirmez):
  ```bash
  chmod +x Ajan.Ofisi_<sürüm>_amd64.AppImage
  ./Ajan.Ofisi_<sürüm>_amd64.AppImage
  ```
  Açılmazsa `libfuse2` eksiktir: Ubuntu'da `sudo apt install libfuse2`.
- **Ubuntu / Debian:** `sudo apt install ./Ajan.Ofisi_<sürüm>_amd64.deb`
- **Fedora:** `sudo dnf install ./Ajan.Ofisi-<sürüm>-1.x86_64.rpm`
- Veriler `~/.local/share/com.fatihmbnn.ajanofisi` altında durur.
- Tepsi ikonu için masaüstünde AppIndicator desteği gerekir (GNOME'da "AppIndicator" uzantısı). Wayland'de `Ctrl+Alt+O` kısayolu çalışmayabilir; mini pencere tepsi menüsünden de açılır.

### macOS
1. `Ajan.Ofisi_<sürüm>_universal.dmg` dosyasını aç ve **Ajan Ofisi**'ni **Applications** klasörüne sürükle.
2. Uygulama imzasız olduğu için macOS ilk açılışta engeller. **Sistem Ayarları → Gizlilik ve Güvenlik**'te en altta **Yine de Aç**'a bas. Ya da Terminal'de:
   ```bash
   xattr -dr com.apple.quarantine "/Applications/Ajan Ofisi.app"
   ```
3. Veriler `~/Library/Application Support/com.fatihmbnn.ajanofisi` altında durur. Ajan Ofisi menü çubuğunda ikon olarak çalışır.

### Sonra (her sistemde)
1. Uygulamayı aç, **⚙ Ayarlar → Bağlantı → Hook'ları kur…** de. Ajan Ofisi `~/.claude/settings.json` dosyasında yapacağı değişikliği önce gösterir, onaylarsan **yedek alıp** yazar; diğer ayarlarına dokunmaz.
2. Açık Claude Code oturumlarını yeniden başlat (yeni oturumlar olayları göndermeye başlar). Hook'lar olmadan da çalışır: oturumlar `~/.claude/projects` altındaki kayıtlardan birkaç saniye gecikmeyle görünür.

### Kaynaktan derleme
Gerekenler: [Node.js](https://nodejs.org) 20+, [pnpm](https://pnpm.io), [Rust](https://rustup.rs) ve [Tauri'nin sistem bağımlılıkları](https://v2.tauri.app/start/prerequisites/) (Linux'ta `libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf`, macOS'ta Xcode Command Line Tools).
```bash
pnpm install
pnpm tauri build   # kurulum dosyaları src-tauri/target/release/bundle/ altına çıkar
pnpm tauri dev     # geliştirme modu
```

Yeni sürüm yayınlamak için GitHub'da **Actions → Sürüm → Run workflow** çalıştır ya da `v0.1.1` gibi bir etiket gönder; üç sistemin dosyaları otomatik üretilip Releases'a eklenir.

### Gizlilik ve güvenlik

- Hook sunucusu yalnızca `127.0.0.1`'i dinler ve her istekte rastgele bir token ister.
- Hook zaman aşımı 2 sn. "Kapanınca hook'ları kaldır" seçeneği (varsayılan açık) uygulama kapalıyken Claude Code'un hiç beklememesini sağlar.
- Prompt metinleri yalnızca bu bilgisayardaki SQLite veritabanında tutulur; olaylar 30 gün sonra silinir. Ayarlar'dan prompt metinlerini gizleyebilirsin.

## Geliştirme

Gerekenler: Node 20+, pnpm, Rust (stable), Windows'ta WebView2.

```powershell
pnpm install
pnpm tauri dev
```

| Komut | İş |
|---|---|
| `pnpm dev` | yalnızca arayüz, tarayıcıda (replay modu için) |
| `pnpm test` | Vitest birim testleri |
| `pnpm exec playwright test` | uçtan uca testler (replay modunda) |
| `cargo test` (`src-tauri/`) | Rust testleri |
| `pnpm exec playwright test --config tests/perf/playwright.perf.config.ts` | 30 karakter performans ölçümü |
| `pnpm tauri build` | NSIS + MSI kurulum dosyaları (`src-tauri/target/release/bundle/`) |
| `python tools/sprites/build.py` | sprite atlaslarını yeniden üretir ([tools/sprites](tools/sprites/README.md)) |

**Replay modu:** `http://localhost:1420/?replay=demo` kayıtlı olayları oynatır, `&freeze=12` 12. saniyede durdurur. Görsel testler ve ekran görüntüleri bununla alınır.

**Sessiz geliştirme:** `AJAN_OFISI_QUIET=1 pnpm tauri dev --no-watch` uygulamayı pencere açmadan tepside başlatır.

Belgeler: [proje dokümanı](docs/PROJE_DOKUMANI.md), [ilerleme](docs/ILERLEME.md), [kararlar](docs/KARARLAR.md).
