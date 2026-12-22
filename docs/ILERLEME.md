# İlerleme

| Faz | Durum | Not |
|---|---|---|
| 0 | tamamlandı ✅ | Tauri 2 + Vite + React 19 + TS + PixiJS 8 iskeleti, lint/test, MCP'ler, GitHub reposu |
| 1 | tamamlandı ✅ | JSONL keşif/parser, SQLite, geri doldurma, artımlı izleyici, token tekilleştirme, debug ekranı |
| 2 | tamamlandı ✅ | axum hook alıcı, token, normalizasyon, tekilleştirme, installer (önizleme/yedek/kur/kaldır), Bağlantı ekranı |
| 3 | tamamlandı ✅ | iso.ts, derinlik, kamera (tam sayı zoom/pan), bina/oda yerleşimi, istasyonlar, geçici asset'ler, gün/gece, replay |
| 4 | tamamlandı ✅ | A* yol bulma, durum makinesi, istasyon eşlemesi + son-kategori kuyruğu, oturum renkleri, 4 yönlü kapsül karakterler |
| 5 | tamamlandı ✅ | pixel font + balonlar, detay panelleri, onay alarmı/bildirim/durum çubuğu/vinyet, Seni bekleyenler, tepsi, mini pencere + Ctrl+Alt+O, takılı ajan + hayalet oturum |
| 6 | tamamlandı ✅ | subagent karakterleri (küçük sprite, agent_type etiketi), olay yönlendirme, rapor kağıdı, iç içe hiyerarşi, hover'da patron–çalışan çizgileri, Ekip bölümü |
| 7 | tamamlandı ✅ | kullanım raporu (gün/7/30, proje yığılmış çubuk, proje tablosu, ısı haritası, modeller), odadaki token panosu, bağlam çöp kutusu, opsiyonel maliyet tahmini |
| 8 | tamamlandı ✅ | odadaki proje panosu (faz + git, duvar eğimine uygun), commit zili / push roketi / faz kutlaması, lobide Ofis Gazetesi + arşiv + Şimdi bas, 23:00 baskısı |
| 9 | tamamlandı ✅ | ofis kedisi (davranış ağacı, sevme), boştaki karakterlerin dolaşması ve şablonlu sohbet, XP/seviye + 20 rozet + Başarımlar odası, 3 ses paketi + Sessiz, sessiz saatler, oda başına paket, kullanıcı paketi |
| 10 | tamamlandı ✅ | Kod + Blender sprite hattı (`tools/sprites/`), 32 renk palet, tüm istasyon/mobilya/oda/lobi asset'leri, karakter + alt ajan animasyonları (oturum rengine boyama), kedi, çöp kutusu, zil/konfeti/roket, 20 rozet ikonu, sessiz açılış |
| 11 | tamamlandı ✅ | Otomatik başlatma, sekmeli Ayarlar (tüm eşikler, bildirimler, oda adı/rengi, arşiv süresi, gizlilik, mini pencere, sesler, kedi, gazete), Arşiv katı + asansör, HiDPI, performans ölçümü ve düzeltmeleri, NSIS/MSI kurulum, uygulama ikonu, README |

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

## Faz 2 kabul kontrolü
- ✅ Kullanıcı onayıyla kuruldu: yedek `~/.claude/settings.json.ajan-ofisi-yedek-20261214-190006`, 16/16 handler, `AJAN_OFISI_TOKEN` `setx` ile ayarlı.
- ✅ Yeni bir `claude -p` oturumunun hook olayları (UserPromptSubmit, StopFailure, SessionEnd) sunucuya düştü ve kaydedildi.
- ✅ Gecikme: sunucu yanıtı ~2 ms; olay alındığı anda kaydedilip `agent-events` ile gönderiliyor. curl başlatma dahil gönderim→kayıt 118–178 ms (< 200 ms).
- ✅ Kaldırma sonrası `settings.json` kurulum öncesiyle **bayt bayt aynı** (`cmp`), sonra yeniden kuruldu.
- ✅ Güvenlik: yalnızca 127.0.0.1, token'sız/yanlış token → 401, gövde > 256 KB → 413 (testli). Installer testleri: boş dosya, başka hook'lar, bozuk JSON (yazmaz), iki kez kurma, port değişimi, kaldırma.
- ⚠️ "Uygulama kapalıyken hiç yavaşlamaz": **karşılanmıyor**, aşağıdaki açık soruna bakın.
- ⚠️ Gerçek oturumda araç çağrısı (PreToolUse) uçtan uca denenemedi: CLI'daki `claude` girişinin süresi dolmuş. Aynı yol sentetik PreToolUse ile doğrulandı.
- ⚠️ Bağlantı ekranı ekran görüntüsüyle görülemedi (ekran kilitliydi); aynı komutlar `hooks-cli` ile doğrulandı.

## Faz 3 kabul kontrolü
- ✅ Replay ile 3 oda görünüyor (`?replay=demo&freeze=2` → ev3d, ajan-ofisi, oyun; e2e testi).
- ✅ Zoom her seviyede bulanıklaşmıyor: e2e testi gerçek ekran görüntüsünde 2× ve 3× için tüm blokların tekdüze olduğunu (0 hata), zoom'un 1–4 tam sayı olduğunu ve canvas'ın tam zoom katı `pixelated` büyütüldüğünü doğruluyor.
- ✅ Nesneler doğru sırayla örtüşüyor: visual-qa raporu, 5 karenin hepsi ✅ (`test-results/visual-qa-faz3/`).
- visual-qa önerilerinden uygulananlar: gece filtresi oda plakalarına uygulanmıyor, odalar arası boşluk 3 tile. Ertelenen: 8 px katı pixel font (Faz 5), baseline kaydı (kullanıcı onayı gerekir), palet kontrol aracına gece tint istisnası (Faz 10).
- Gerçek uygulamada son 14 günde aktif 6 proje oda olarak görünüyor; klavye `1–9`/`0`, sürükle-kaydır, tekerlek zoom, odaya çift tıklama çalışıyor (e2e + elle).

## Faz 4 kabul kontrolü
- ✅ Gerçek oturumda (bu Claude Code oturumu, transcript yolu) Debug → "Karakter hareketleri": Read → **kitaplık**, Edit → **masa**, test komutu → **test tezgâhı**, MCP/bilinmeyen araç → **büyük ekran** (2026-12-14 20:12).
- ✅ Oturum bitince çıkış: gerçek hook sunucusuna Claude Code biçiminde SessionStart → PreToolUse(Read) → PostToolUse → SessionEnd gönderildi; iz: masa → kitaplık → masa → **kapıdan çıktı**. (Komut satırı `claude -p` girişi süresi dolduğu için gerçek bir yeni oturum açılamadı; aynı HTTP yolu kullanıldı.)
- ✅ Hiç görülmemiş MCP adı (`yepyeni-sunucu`) kod değişmeden büyük ekrana gidiyor (birim + e2e).
- Birim testleri: A* (duvarlar/mobilya, tüm istasyonlara erişim), durum makinesi (linger 1,5 sn, hata 1 sn, onay → el kaldırma, 60 sn boşta → kahve, iki oturum aynı karoyu paylaşmaz, hızlı ardışık çağrılarda yalnız son istasyon). e2e: demo replay'de 6 karede konum/animasyon.
- Not: Aynı olay grubunda Edit'ten hemen sonra test gelirse karakter masaya varmadan test tezgâhına döner (§5.2 "en son kategoriye gider" kuralı).
- Düzeltilen iki hata: React StrictMode'un ikinci Pixi uygulaması Pixi'nin ortak batcher havuzunu bozuyordu (render hatası) → uygulama/sahne pencere başına tek örnek; replay iki kez oynuyordu → iptal bayrağı.

## Faz 5 kabul kontrolü
- ✅ Onay isteği (gerçek uygulama, hook sunucusuna Claude Code biçiminde PermissionRequest): durum çubuğunda "✋ 1 onay bekliyor", kamera odaya kaydı, kırmızı vinyet + yanıp sönen oda çerçevesi, karakter elini kaldırıyor, balonda "Onay: git push". PostToolUse gelince bekleme kalktı, balon küçüldü, satır "git push" oldu (2026-12-14 20:58).
- ✅ Mini pencere (gerçek uygulama): çerçevesiz, her zaman üstte; otomatik modda onay bekleyen odayı ("ajan-ofisi", ✋ 1) gösterdi. Toolbar "▣ Mini" ile açılıp kapandı. e2e'de de doğrulandı.
- ✅ Takılı araç: `stuck.jsonl` fixture'ında tamamlanmayan Read 3 dk eşiğinde ❓ ("Read 3 dk sürüyor") — Rust watchdog birim testi + e2e (189 sn'de yok, 191 sn'de var).
- ⚠️ Windows bildirimi: kod yolu (tauri-plugin-notification, `notify_permission` tercihi) çalışıyor ve hata vermiyor, ancak bildirim balonunu ekran görüntüsüyle göremedim (pencere görüntüsü masaüstü bildirimini içermiyor). Bir sonraki gerçek onay isteğinde gözle kontrol edilmeli.
- Karakter detay paneli (gerçek uygulama): proje, oturum kimliği, başlangıç, şu anki iş, token, son 20 olay. Oda paneli: aktif oturumlar, bugünkü token, en çok kullanılan araçlar, 7 günlük çubuk grafik.
- Testler: 48 Vitest, 8 Playwright, 45 Rust. Düzeltilenler: oda panelinde her çizimde yeni dizi döndüren seçici sonsuz render döngüsüne giriyordu; senkron `mini_toggle` komutundan pencere oluşturma Windows'ta kilitlenme riski → async; onay yanıtlanınca yapışkan balon kalıyordu; geliştirme modunda HMR ikinci sim/sahne oluşturuyordu → App değişince tam sayfa yenileme.

## Faz 6 kabul kontrolü
- ✅ `visual-qa` girişi/çıkışı: replay `subagents.jsonl` (ev3d odası): SubagentStart → `visual-qa` etiketli küçük karakter kapıdan girip patronun yanına geliyor, kendi Read'i onu kitaplığa götürüyor (patron yerinde kalıyor), SubagentStop → masaya rapor kağıdı bırakıp kapıdan çıkıyor. Kağıt 10 sn görünüyor; tıklayınca son mesaj özeti açılıyor (e2e).
- ✅ Aynı anda 3+ subagent: visual-qa, data-qa, Explore ve Explore'un altında iç içe general-purpose aynı anda doğru karakterlerde (birim + e2e). Etiketler çakışmasın diye üst üste yığılıyor.
- ✅ Çizgiler: fare üstüne gelmeden çizgi yok; patronun üstüne gelince 4 çizgi (iç içe olan Explore'a bağlı), iç içe subagent'ın üstüne gelince yalnızca patrona giden zincir; fare çekilince 300 ms'de soluyor (e2e). Mini pencerede/dokunmatikte tıklayınca 3 sn görünüyor.
- ✅ Ekip bölümü: patronun detay panelinde 4 çalıştırma, süre ve sonuç; iç içe olan "alt ajanın alt ajanı" olarak işaretli (e2e).
- Gerçek uygulama: ev3d çalışma klasörüyle Claude Code biçiminde SessionStart → 3×SubagentStart → subagent PreToolUse → SubagentStop (`last_assistant_message` ile) → Stop → SessionEnd gönderildi; hepsi 200 döndü ve doğru normalize edildi. Ana pencere kullanıcı tarafından simge durumundaydı ve mini pencere ajan-ofisi odasını gösteriyordu; kullanıcının pencerelerine dokunmamak için ev3d odasının görüntüsü yalnızca replay e2e'de kontrol edildi. Gerçek bir `visual-qa` çağrısı (komut satırı `claude` girişinin süresi dolduğu için) bir sonraki gerçek kullanımda gözle doğrulanmalı.
- Testler: 49 Vitest, 11 Playwright, 46 Rust.

## Faz 7 kabul kontrolü
- ✅ **data-qa: fark %0.** Ajan, uygulamanın kodunu ve veritabanını kullanmadan 21 JSONL dosyasından (subagent dosyaları dahil, `message.id` ile tekilleştirilmiş 4.143 mesaj) kendi betiğiyle hesapladı ve `hooks-cli usage 1/7/30` çıktısıyla (panelin kullandığı aynı `usage::report`) karşılaştırdı: bugün/7/30 gün toplamları, her projenin 4 token türü, mesaj/oturum/alt ajan sayıları, günlük diziler, ısı haritası toplamı ve hücreleri, model toplamları birebir aynı (2026-12-14 23:38). Kontrol sırasında yazılan 1+4 mesaj zaman damgasıyla ayrıştırıldı (hata değil).
- data-qa önerisiyle: tekrarlanan `message.id`'de zaman damgası artık dosya okuma sırasından bağımsız olarak en erken olan (ısı haritası/gün sınırında deterministik).
- ✅ Bağlam çöp kutusu (replay `context.jsonl`): son ana-zincir mesajına göre %63 → seviye 3, %88 → taşma + titreme (4 fps zamanlayıcı, kare döngüsü değil), PreCompact'ta karakter kutuya basıyor, PostCompact'ta kutu boş; fareyle "Bağlam: yaklaşık %63 (126k / 200k)" (e2e).
- ✅ Odadaki pano bugünkü tokenı kısaltılmış gösteriyor ("1.2M"); kullanım paneli: toplam kartları, 4 renkli seri + "Diğer", proje tablosu, ısı haritası, çubuk üzerinde ipucu (e2e). Kategorik palet doğrulayıcıdan geçti (koyu yüzey, CVD ΔE ≥ 8).
- Gerçek uygulama: ana pencere tepside/gizliydi, kullanıcının pencerelerine dokunulmadı; panelin gerçek verideki değerleri data-qa ile doğrulandı.
- Testler: 51 Vitest, 14 Playwright, 49 Rust.

## Faz 11 sonrası iyileştirmeler (kullanıcı isteği)
- **Daha geniş ofis:** odalar 10×8'den 14×10 kareye, koridorlar 3'ten 6 kareye çıktı; istasyonlar aralıklı. Arka duvarlar artık arkadaki odanın üstüne taşmıyor, oda adları kendi odalarının üstünde (30 karakterde 60 fps korunuyor).
- **Alt ajanlar transkriptten de sayılıyor:** `subagents/agent-*.jsonl` dosyasının ilk satırı `subagent_start` üretiyor (türü `.meta.json`'dan). Gazete aynı alt ajanı hook ve transkriptten iki kez saymıyor.
- **XP ve rozetler geçmişten:** ilk açılışta bir kez (`ach_history`), tüm transkriptler, projelerin tüm commit ve push geçmişi ve ILERLEME dosyalarındaki biten fazlar zaman sırasıyla yeniden oynatılıyor. Kedi sevme sayısı ve gazete okuma günleri korunuyor. Gerçek veride kuru deneme: 12.637 olay, seviye 10, 20 rozetin 16'sı.
- **Veritabanı onarımı:** açılışta `quick_check`; bozuksa okunabilen her satır yeni dosyaya taşınıyor, bozuk dosya `ajan-ofisi.db.bozuk-<zaman>` olarak saklanıyor, transkriptler baştan okunuyor. Token, onarılan veritabanında yoksa Windows ortam değişkenindeki mevcut değerden alınıyor (hook'lar kopmuyor). Bağlantılara 5 sn `busy_timeout`.
- **Sanat:** arkadan bakan karakterlerde saç/ense/kulak/tepe ayrı okunuyor; yan yana karakterlerin balonları çakışmıyor (öndeki yerinde kalır, arkadaki yukarı kayar); lobi tabelası asansörün üstünde koyu levhada.
- Geçici klasörlerdeki oturumlar (`%TEMP%`, `/tmp`; test ve deneme oturumları) oda olarak gösterilmiyor; kayıtları silinmiyor. Ayarlar → Odalar'da her oda için "Gizle" var. Claude masaüstünün `scratch-workspaces` oturumları gerçek konuşma olduğu için oda olarak kalıyor.
- visual-qa sonrası: mini pencere 420×300 (bir oda 1×'de tam sığıyor), balonlar saçın üstünde, sayaç panosu duvarın içinde, tabela "AJAN OFİSİ · LOBİ" / "ARŞİV KATI", arkadan bakan karakterde kulaklar görünür ve kitap gizli, saat raftan uzak.

## v0.1.1: lobi molası, Ajanlar ekranı, veritabanı önlemleri
- **Lobi molası:** Boşta kalan ana ajan 1 dk sonra kahve makinesine, 1 dk daha iş gelmezse kapıdan çıkıp lobiye iner; kanepeye/koltuğa oturur, su sebili, gazete standı veya kupa dolabında durur. Lobide farklı odaların ajanları birbiriyle sohbet eder. Yeni iş, onay isteği veya oturum sonu gelince odasına döner (onayda koşarak, masasında el kaldırır). Lobi genişledikçe her ~16 karede bir oturma köşesi (kanepe, koltuk, saksı) eklenir. Testler: `sim.test.ts` (lobby break), `tests/e2e/lobby.spec.ts`.
- **🤖 Ajanlar ekranı:** Kullanıcının (`~/.claude/agents`), her bilinen projenin (`<proje>/.claude/agents`) ve açık eklentilerin ajan tanımları; her birinin açıklaması, modeli, son 30 gündeki kullanım sayısı ve son görevleri (transkriptlerdeki `Agent` çağrılarının `description` alanı). Tanım dosyası olmayan ama kullanılmış ajanlar (Claude Code'un yerleşikleri) "Claude Code" grubunda son görevleriyle görünür. Ajan adları koda yazılmadı. Gerçek veriyle denendi: `visual-qa`, `data-qa` (proje) ve `web-fetch` (yerleşik) doğru geldi.
- **Veritabanı önlemleri** (16.12'de veritabanı yine bozuk bulundu, aşağıya bak): aynı anda tek Ajan Ofisi çalışır (`tauri-plugin-single-instance`; ikinci açılış çalışanı öne getirir); günlük (WAL) her 5 dakikada ve kapanışta ana dosyaya aktarılır; açılıştaki onarım yalnızca SQLite gerçekten "bozuk" derse çalışır (dosya meşgulken çalışmaz).
- Yan panellerin başlığı artık üst düğme çubuğunun altında kalmıyor.
- `hooks-cli` yalnızca `--features dev-cli` ile derlenir (sürüm paketine girmez; macOS paketlemesi bu yüzden başarısızdı).

## Sürüm dağıtımı
- GitHub Actions `Sürüm` akışı (`.github/workflows/release.yml`): Actions'tan elle ya da `v*` etiketiyle çalışır, Windows (`.exe`, `.msi`) ve Linux (`.AppImage`, `.deb`, `.rpm`) dosyalarını üretip Releases'a ekler. İlk sürüm `v0.1.0` yayında.
- Linux'ta hook token'ı ortam değişkeni yerine doğrudan hook başlığına yazılıyor (Windows'taki `setx`'in Linux'ta karşılığı yok).
- ⚠️ Linux sürümü yalnızca derlendi; gerçek bir Linux masaüstünde açılıp denenmedi.

## Faz 11 kabul kontrolü
- ✅ **§12 bütçesi ölçülerek raporlandı** (release derlemesi, bu bilgisayar: 20 iş parçacıklı CPU, RTX 4060; ölçüm betikleri `tools/perf_idle.ps1`, `tools/perf_latency.py`, `tests/perf/`):

| Ölçü | Hedef | Ölçülen | |
|---|---|---|---|
| Kurulum boyutu | < 15 MB | NSIS 3,2 MiB · MSI 5,4 MiB | ✅ |
| Boşta CPU (tepside) | < %1 | makinenin %0,07'si (tek çekirdeğin %1,3'ü) | ✅ |
| Boşta RAM (tepside) | < 150 MB | 60 MB (Görev Yöneticisi "Bellek" = özel çalışma kümesi, uygulama + WebView2 süreçleri) | ✅ |
| Boşta CPU, mini pencere açık | < %1 | makinenin %0,46'sı | ✅ |
| Boşta RAM, mini pencere açık | < 150 MB | 158 MB (mini pencerenin ayrı WebView2 süreci ~50 MB) | ⚠️ 8 MB fazla |
| Olay → ekranda | < 200 ms | hook → kayıt + pencereye gönderim: medyan 32 ms, en çok 37 ms; pencere → çizilen kare: medyan 12 ms, en çok 79 ms; toplam ≈ 45 ms (en kötü ≈ 116 ms) | ✅ |
| 30 karakter | 60 fps | 60,0 fps, p95 kare süresi 16,7 ms, çizim ort. 2,7 ms (30 oturum, 8 oda, sürekli yürüyen ajanlar) | ✅ |
| Uygulama kapalıyken Claude Code'a etkisi | sıfır | kapanışta hook'lar kaldırılıyor (Faz 2 kararı), değişmedi | ✅ |

  - İlk ölçümde boşta CPU tek çekirdeğin %39'u, RAM 475 MB çıktı: gizli pencere kedi/sohbet animasyonlarını 60 fps çizmeye devam ediyordu. Düzeltmeler: pencere tepsideyken sahne hiç çizmiyor, WebView2'ye görünmez olduğu ve az bellek kullanması gerektiği söyleniyor (`SetIsVisible`, `MemoryUsageTargetLevel`), ortam animasyonu 20 fps ile sınırlı (simülasyon zaten 50 ms adımla ilerliyor).
- ⚠️ **Kurulum dosyası temiz bir Windows'ta çalışır:** bu bilgisayarda Windows Sandbox yok, temiz kurulumda deneyemedim. Kontrol ettiklerim: NSIS kurulumu kullanıcı klasörüne kuruyor (yönetici izni yok), exe VC++ çalışma zamanına bağlı değil (CRT statik; yalnızca Windows'un kendi UCRT'si), WebView2 yoksa kurulum Microsoft'tan indiriyor (Windows 11'de hazır). "Açık sorunlar"a yazıldı.
- Otomatik başlatma: Ayarlar → Genel; Windows girişinde `--autostart` ile tepside, pencere açmadan başlıyor.
- Ayarlar sekmeli: Genel (otomatik başlatma, kamera, arşiv süresi, gizlilik, mini pencere), Bağlantı, Uyarılar (6 eşik + bildirimler, "oturum bitti" bildirimi yeni), Odalar (ad + paletten renk), Sesler, Kedi ve gazete, Kullanım. Eşikler yeniden başlatmadan uygulanıyor; ayar değişiklikleri iki pencereye de anında yansıyor.
- Arşiv katı: lobideki asansör; tıklayınca Arşiv katına iniliyor (yalnızca arşivdeki odalar, tabelada "ARŞİV KATI"), tekrar tıklayınca dönülüyor (e2e testli).
- HiDPI: sahne fiziksel pikselde çalışıyor; %125 ölçeklemede 2× ve 3× zoom'da her dünya pikseli tam blok (e2e testli, `deviceScaleFactor 1.25`).
- Pixel-art uygulama ikonu (`tools/sprites/icon.py`), README ekran görüntüleriyle (`docs/ekran/`).
- Testler: 65 Vitest, 25 Playwright, 2 performans testi, 62 Rust.

## Faz 10 kabul kontrolü
- ✅ **Tüm geçici asset'ler değişti:** kodla çizilmiş kutular ve kapsül karakterler kaldırıldı (`placeholders.ts` → `art.ts`, artık yalnızca atlas çiziyor). Atlas: `src/assets/sprites/atlas.png` (71 kare: 13 istasyon + animasyon kareleri, oda kabuğu, 3 zemin karosu, lobi dekoru, kedi 18 kare, çöp kutusu 0–3 + taşma, kağıt, zil, konfeti, roket, kalp, kupa, Blender koltuğu) ve `chars.png` (120 kare: 14 animasyon × ön/arka × büyük/alt ajan). 20 rozet ikonu `badges/` (kilitli sürümleriyle). Eksik kare olmadığı Vitest ile testli (`sprites.test.ts`).
- ✅ **Palet:** `check_palette.py` 42 dosyada 0 palet dışı renk; `build.py` palet dışı renkte durur.
- ✅ **Blender → sprite hattı:** `render_sheet.py` (Blender 4.4 headless, orto, X 60° Z 45°, 4 yön, 64×64, AA kapalı) → `quantize.py` (palete oturtma + dış hat). Lobideki mavi koltuk bu hattan geliyor.
- ✅ **visual-qa stil tutarlılığı:** 9 sabit kare (bina 1×, oda 3×, alt ajan 4×, çöp kutusu, pano + kutlama, kedi, saklanan kedi, başarımlar, lobi). İlk turda iki engel çıktı ve düzeltildi: duvar panosundaki eğik yazı kırılıyordu (artık duvara asılı düz tabela), saklanan kedi düz siyah kutu gibiydi (yeniden çizildi: yatık kulak, iri gözler, kuyruk ucu, gölge). Ayrıca lobi dekoru çakışmaları ve başarımlar panelinin alt kenarı düzeltildi. Bulanıklık yok (tüm zoom'larda tam piksel blok), derinlik sırası doğru, Türkçe karakterler doğru.
- Çalışma zamanı: tek atlas dokusundan `g.texture()` ile çizim; karakterler oturum renklerine kanvasta bir kez boyanıp önbelleğe alınıyor; çalışılan istasyonun ekranı/ışıkları 2 fps animasyonlu; detay panelindeki portre aynı sprite'tan.
- Kullanıcı isteği üzerine: uygulama geliştirme sırasında `AJAN_OFISI_QUIET=1` ile tepside sessiz başlıyor, pencere öne gelmiyor; Rust değişikliklerinde kendiliğinden yeniden başlamıyor (`--no-watch`).
- Testler: 65 Vitest, 22 Playwright, 61 Rust.

## Faz 9 kabul kontrolü
- ✅ **Kedi hata serisinde saklanır:** hata serisi uyarısı alan karakterin masasının altına gidiyor, yalnızca gözleri görünüyor (birim testi + replay e2e `faz9-errors` + ekran görüntüsü).
- ✅ **Kedi onay bekleyenin yanına gider:** 2 karo içinde oturup "miyav?" diyor, miyavlama sesi bir kez çalıyor; onay cevaplanınca balon kalkıyor (birim testi + replay e2e `faz9`).
- ✅ **Sohbette gerçek içerik asla görünmez:** iki boştaki karakter dolaşıp 3 karo içinde buluşunca 4–6 sn sohbet ediyor; balon yalnızca `chatter.tr.json`'daki ikon ve sabit cümleler. Test: istem, araç özeti ve yanıtlara "GIZLI" işaretli metin konuldu; 5 dakikalık simülasyonda hiçbir sohbet balonunda görünmedi (Vitest + Playwright). Yeni olay sohbeti kesiyor, karakter iki kat hızla masasına dönüyor (test).
- ✅ **Rozet koşulları fixture olaylarıyla testli:** 20 rozetin hepsi Rust testlerinde olay/kilometre taşı dizileriyle açılıyor; aynı rozet iki kez verilmiyor; sıfırlama ve kalıcılık testli. Seviye eğrisi `100 × seviye^1,5` testli.
- ✅ **Sessiz saatlerde yalnızca onay sesi çalar:** `shouldPlay` testleri (gece yarısını aşan aralık, gün içi aralık, eşit uçlar = kapalı); varsayılan olarak da yalnızca onay sesi açık; aynı ses 300 ms içinde tekrar çalmıyor.
- Gerçek uygulamada: bu oturumun olaylarıyla XP birikiyor (başarılı her araç +1), "İlk Adım" rozeti 00:37'de verildi.
- Testler: 61 Vitest, 22 Playwright, 61 Rust.

## Faz 8 kabul kontrolü
- ✅ **Doğru faz sayısı:** gerçek uygulamada ev3d panosu `FAZ 9/9` (9 satır, hepsi bitti), ajan-ofisi `FAZ 8/12`.
- ✅ **2 sn içinde güncelleme:** gerçek uygulamada geçici bir projenin `docs/ILERLEME.md`'si değiştirildi; pano **385 ms** sonra güncellendi ve "Faz 1 bitti" kutlaması tetiklendi.
- ✅ **Commit zili / push roketi:** aynı projede commit → 211 ms sonra zil + konfeti; push → ~540 ms sonra roket + karakter kollarını kaldırıyor (log + replay e2e). Sesler WebAudio ile üretiliyor, ayardan kapatılabilir.
- ✅ **Şimdi bas:** bugünün sayısı doğru haberlerle basıldı (f8proj Faz 1 manşet, 2 commit, 2 push). Uygulama açılırken kaçırılan dünkü sayı da basılıyor (artık geri doldurma bitince).
- ✅ **data-qa: PASS.** 2026-12-14 sayısındaki 16 sayının hepsi bağımsız hesapla aynı (commit/push git'ten, token/mesaj JSONL'dan, oturum/istek/araç/test/maraton transkriptten + yalnızca hook'tan gelen sahte oturumlar tablodan).
- data-qa uyarılarıyla düzeltilenler: "test" kategorisi artık yalnızca gerçek test çalıştırmalarını sayıyor (playwright'ı import eden betikler sayılmıyor; yeni olaylar için geçerli); alt ajan haberi eşitlikte yanıltıcı metin üretmiyor; transkriptten gelen araç sonuçlarının kategorisi `tool_use_id` ile başlangıç olayından alınıyor.
- Yolda düzeltilen iki yarış: sahneden önce gelen kutlamalar ve otomatik odak artık bekletiliyor; ekip çizgisi solması son karede takılı kalmıyor.
- Testler: 51 Vitest, 17 Playwright, 56 Rust.

## Açık sorunlar
- **8 odalı bina 1× zoom'da 1600×900'e sığmıyor** (odalar büyüdü; kaydırarak geziliyor). Kaydırılan balonun kuyruğu sahibini değil alttaki balonu gösteriyor; balon yerleşimi alt ajan etiketlerini hesaba katmıyor. Oda sayısı azalınca (arşiv katına geçiş) kedi zeminin dışında kalabilir (visual-qa, düşük güven).
- **Veritabanı bozulması incelemesi (22.12.2026), kök neden hâlâ kanıtlanamadı** (bozuk dosyalar bu bilgisayarda yok). Elenenler: SQLite'ın "WAL-reset" hatası uygulamanın kendisinde yok (gömülü sürüm 3.55.0, düzeltme 3.51.3'te); Store Python'un `%APPDATA%` yönlendirmesi `-wal` dosyasını ayırmıyor. Yük testinde (2 süreç, 6 yazan bağlantı, sık checkpoint, 40 sn'de ~50 zorla kapatma) dosya sağlam kaldı; Python 3.49.1 aynı anda yazarken de öyle. Geriye kalan olasılık, dosyayı yazma modunda açan eski SQLite'lı bir dış program: belirti WAL-reset'e uyuyor ama üretilemedi. Uygulama açıkken veritabanını dış araçla yalnızca `mode=ro` ile aç. Onarımda bulunan açık düzeltildi: dosya kullanımdayken onarıma girişip `-wal` dosyasını silmeyi deniyordu. Test: `cargo test --lib many_writers -- --ignored --nocapture` (`AJAN_STRESS_DIR`).
- **Veritabanı yine bozuldu (16.12.2026), kök neden kesin değil:** yine `events` tablosu (sayfa 766–782). İz: ana dosya 15.12 16:39'dan (onarım) beri hiç yazılmamış, ama WAL üç kez sıfırlanmış (`ckpt_seq` 3); yani günlükteki sayfalar ana dosyaya aktarılmadan siliniyor. Aynı anda iki süreç görülmedi (tek süreç, port tek); yine de en olası neden aynı dosyaya uyumsuz erişen ikinci bir süreç. v0.1.1'deki önlemler (tek kopya, düzenli checkpoint) bunu daraltmak için. Uygulama açılırken bozuk dosyayı kendisi onarır. Tekrar ederse: `PRAGMA quick_check` çıktısı, `-wal` başlığındaki `ckpt_seq` ve ana dosyanın son yazılma zamanı not edilmeli.
- **Veritabanı bozulması (15.12.2026), nedeni bulunamadı:** `events`, `gazette` ve `milestones` tablolarının sayfaları birbirine karışmıştı. Kodda dosyayı silen/kopyalayan bir yer yok; WAL kullanılıyor ve birden çok bağlantı aynı dosyaya yazıyor. Onarıldı (bozuk dosya `%APPDATA%\com.fatihmbnn.ajanofisi\ajan-ofisi.db.bozuk-20261215-163849`); geçmiş gazeteler ve uygulama tercihlerinin bir kısmı kurtarılamadı. Artık her açılışta kontrol ve gerekirse otomatik onarım var. Tekrar ederse: hangi süreçlerin açık olduğu ve çökme olup olmadığı not edilmeli.
- **Temiz Windows'ta kurulum denenmedi:** Windows Sandbox / sanal makine yok. Kurulum dosyası: `pnpm tauri build` → `src-tauri/target/release/bundle/nsis/`. Temiz bir Windows 10/11'de kurup açılışı, hook kurulumunu ve tepsiyi denemek gerekiyor.
- **Mini pencere açıkken RAM 158 MB** (hedef 150 MB): mini pencere ikinci bir WebView2 süreci açıyor. İyileştirme fikri: mini pencereyi ana pencerenin WebView'ında ikinci bir görünüm olarak çizmek.
- **Sanat (kalan):** karakterlerin yalnız ön/arka kareleri var (yan yönler aynalama); `chat`/`stomp` için ayrı animasyon yok (wave/press_button kullanılıyor); alt ajan etiketi küçük sprite'ın başına yakın.
- Kedinin sevilme sayısı, gazete açma günleri gibi sayaçlar `settings` tablosunda `ach_state` JSON'unda; "Başarımları sıfırla" hepsini siliyor.
- "En çok kullanılan araçlar" olay tablosundan geliyor; geri doldurma olayları yalnızca son 24 saat için yazıyor, bu yüzden 7/30 günlük araç listesi uygulamanın açık olduğu zamanlarla sınırlı (token sayıları tam).
- ~~**Uygulama kapalıyken gecikme (Faz 2)**~~ **Çözüldü (kullanıcı kararı: kapanışta kaldır).** Bu Windows'ta kapalı porta bağlantı ~2,0–2,3 sn sürüyor. Artık "⚙ Bağlantı" ekranındaki seçenek açıkken uygulama normal kapanışta hook'ları kaldırıyor, açılışta yeniden kuruyor (her yazımdan önce yedek; en yeni 5 yedek tutuluyor). Gerçek uygulamada doğrulandı: kapanıştan sonra `settings.json` kurulum öncesiyle bayt bayt aynı, açılışta 16/16 hook geri geldi. Kalan risk: uygulama çökerse veya zorla sonlandırılırsa hook'lar kalır; bir sonraki açılış/kapanışta düzelir ya da "Hook'ları kaldır" ile elle temizlenir.
- Context7 eklentisi (`plugin:context7`) kimlik doğrulama istiyor; proje kapsamlı `context7` HTTP sunucusu ve `ctx7` CLI çalışıyor.
