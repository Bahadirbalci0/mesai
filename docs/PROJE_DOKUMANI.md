# AJAN OFİSİ: Claude Code Oturumlarını İzometrik Pixel-Art Ofiste Canlı İzleme

> **Bu doküman Claude Code için yazılmıştır.** Projenin tek doğruluk kaynağıdır. İlk oturumda tamamını oku. Sonraki oturumlarda önce `docs/ILERLEME.md`'yi, sonra yalnızca o anki fazla ilgili bölümleri oku. Fazları (§13) **sırayla** uygula. Her fazın sonunda kabul kriterlerini raporla ve kullanıcıdan onay al.

---

## 0. Özet

Windows'ta çalışan, hafif bir **masaüstü uygulaması** (Tauri 2). Bilgisayardaki **tüm projelerdeki** Claude Code oturumlarını tek ekranda, izometrik pixel-art bir ofis binası olarak gösterir:

- **Her proje bir oda.** Örneğin `ev3d` odası, `oyun` odası. Odalar projeler keşfedildikçe otomatik oluşur.
- **Her Claude Code oturumu bir karakter.** Karakter masasına oturur, yaptığı işe göre ofiste hareket eder: dosya okurken kitaplığa gider, kod yazarken masada yazar, test çalıştırırken test makinesinin başına geçer.
- **Subagent'lar ayrı karakterler.** Örneğin `visual-qa` çağrılınca kapıdan küçük bir karakter girer, işi bitince çıkar.
- **Durum balonları.** Karakterin üstünde "📖 okuyor", "⌨️ yazıyor", "🧪 test", "✋ onay bekliyor" gibi balonlar çıkar.
- **"Onay bekliyor" uyarısı.** Claude Code izin istediğinde oda kırmızı yanıp söner ve Windows bildirimi gelir. Uygulamanın en pratik özelliği budur.
- **"Seni bekleyenler" paneli ve her zaman üstte duran mini pencere.** Takılan ajanlar için ❓ uyarısı.
- **Proje panoları:** Duvarda faz ilerlemesi (ILERLEME.md) ve git durumu. Commit/push kutlamaları, bağlam doldukça dolan çöp kutusu, her akşam çıkan Ofis Gazetesi.
- **Ofis hayatı:** Ofis kedisi, boşta sohbet eden karakterler, başarımlar ve seviyeler, oda başına ses paketi.
- **Patron–çalışan çizgileri:** Fareyle bir ajanın üstüne gelince subagent'larıyla arasındaki bağlantı görünür.
- **Token ve kullanım paneli.** Proje başına günlük token, oturum sayısı, en çok kullanılan araçlar. Odanın duvarındaki pixel "pano" da günün tokenını gösterir.

**Hiçbir dış servise bağlanmaz.** Her şey yerelde çalışır, ücretsizdir ve veriler bilgisayardan çıkmaz.

---

## 1. Veri Kaynakları (Uygulamanın Temeli)

İki kaynak birlikte kullanılır:

### 1.1 Canlı olaylar: Claude Code HTTP hook'ları
Claude Code, `~/.claude/settings.json` (**genel = tüm projeler**) içinde tanımlı hook'ları her olayda tetikler. Hook türü olarak `"type": "http"` kullanılır. Claude Code olay JSON'unu doğrudan uygulamanın yerel sunucusuna POST eder. Shell script gerekmez, bu yüzden Windows'ta sorunsuz çalışır.

**Ortak alanlar** (her olayda gelir): `session_id`, `transcript_path`, `cwd`, `hook_event_name`, `permission_mode`. Olay bir subagent içinde tetiklendiyse `agent_id` ve `agent_type` da gelir.

**Kullanacağımız olaylar:**

| Olay | Ne zaman | Ofiste ne olur |
|---|---|---|
| `SessionStart` | Oturum başlar/devam eder | Karakter kapıdan girer, masasına oturur |
| `UserPromptSubmit` | Kullanıcı mesaj gönderir | Masadaki telefon/monitör yanar, "💭 düşünüyor" |
| `PreToolUse` | Araç çağrısından önce (`tool_name`, `tool_input`) | Araca göre istasyona yürür (§5.2) |
| `PostToolUse` | Araç başarılı | Kısa "✓" efekti |
| `PostToolUseFailure` | Araç başarısız | Ter damlası / kızgın animasyon |
| `PermissionRequest` | İzin gerekiyor | ✋ el kaldırır, oda kırmızı yanıp söner, Windows bildirimi |
| `Notification` | Claude Code bildirim gönderir | Balon + (ayara göre) Windows bildirimi |
| `SubagentStart` | Subagent başlar | Yeni küçük karakter kapıdan girer (üstünde `agent_type` etiketi) |
| `SubagentStop` | Subagent biter | Karakter rapor kağıdı bırakıp çıkar |
| `TaskCreated` / `TaskCompleted` | Görev listesi | Odadaki beyaz tahtaya not eklenir / üstü çizilir |
| `PreCompact` / `PostCompact` | Bağlam sıkıştırma | Karakter kağıtları toplayıp dosyalar |
| `Stop` | Claude cevabı bitirdi | Karakter arkasına yaslanır, uzun süre boşta kalırsa kahve makinesine gider |
| `StopFailure` | API hatası | Kafada şimşek animasyonu |
| `SessionEnd` | Oturum biter | Karakter ışığı kapatıp çıkar |
| `Interrupt` | Kullanıcı turu kesti (Esc) | Karakter masaya döner. Takılı ajan sayacı sıfırlanır |

**Hook kayıt şekli** (uygulamanın "Hook'ları kur" butonu bunu yazar; §7):
```json
{
  "hooks": {
    "PreToolUse": [
      { "matcher": "*", "hooks": [
        { "type": "http", "url": "http://127.0.0.1:47821/hook", "timeout": 2,
          "headers": { "X-Ajan-Ofisi": "$AJAN_OFISI_TOKEN" },
          "allowedEnvVars": ["AJAN_OFISI_TOKEN"] }
      ]}
    ]
  }
}
```
Kullanılan her olay için aynı handler eklenir. `timeout: 2` kısa tutulur: uygulama kapalıyken Claude Code'u **asla bekletmemeli**. HTTP hook hataları varsayılan olarak engelleyici değildir, `onFailure` alanı **eklenmez**.

> **Claude Code (Faz 2):** Hook olaylarının güncel tam alan listesini Context7 veya resmi hook dokümanından (code.claude.com/docs/en/hooks) doğrula. Özellikle `PostToolUse`, `SubagentStart/Stop`, `Notification` ve `PermissionRequest` alanları. Parser'ı bilinmeyen alanlara **toleranslı** yaz (fazladan alanı yok say, eksik alanda çökme).

### 1.2 Geçmiş ve token: oturum dosyaları (JSONL)
Claude Code her oturumu `~/.claude/projects/<kodlanmış-yol>/<session-id>.jsonl` dosyasına yazar. Windows'ta bu klasör `%USERPROFILE%\.claude\projects`. Subagent oturumları ayrı JSONL dosyalarındadır. Konumları sürüme göre değişebilir (`agent-*.jsonl` veya `<session-id>/subagents/…`), bu yüzden **ikisini de keşfet**.

Kullanım alanları:
- **Uygulama açılınca geri doldurma:** Son 24 saatte değişmiş dosyalar okunur. Hâlâ aktif olan oturumlar (son 2 dk içinde yazılmış) ofiste karakter olarak belirir.
- **Hook kurulmamışsa yedek mod:** Dosya izleyici (Rust `notify` crate) yeni satırları okuyup kaba olay üretir. Örneğin `assistant` mesajındaki `tool_use` bloğu → `PreToolUse` benzeri olay. Hook'lar kadar anlık değildir ama çalışır.
- **Token istatistiği:** `assistant` satırlarındaki `message.usage` alanından `input_tokens`, `output_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens` ve `message.model` okunur. **Aynı `message.id` birden çok satırda tekrarlanabilir**, bu yüzden toplamadan önce `message.id` ile tekilleştir.

> **Claude Code (Faz 1):** JSONL formatı resmi olarak sabitlenmiş bir API değildir. Kendi bilgisayardaki gerçek dosyalardan 3–4 örnek al, **kişisel içeriği temizleyip** `tests/fixtures/transcripts/` altına koy ve parser'ı bunlara göre yaz. Bilinmeyen `type` değerlerini yok say.

### 1.3 Sıfır yapılandırma ilkesi (yeni skill/ajan/MCP)
Hiçbir skill, subagent veya MCP adı koda **sabit liste** olarak yazılmaz. Hepsi olaylardaki adlardan dinamik okunur:
- Yeni **subagent** → `agent_type` etiketiyle yeni karakter.
- Yeni **MCP** → `mcp__<sunucu>__` önekinden sunucu adı, "büyük ekran" istasyonu. Özel istasyonlar (blender, playwright) yalnızca **isteğe bağlı eşleme tablosundadır** (`station_overrides.json`). Tabloda olmayan her ad varsayılan istasyona gider.
- Yeni **skill** → "el kitapları rafı"nda yeni bir cilt belirir. Rengi skill adının hash'inden gelir. İlk kullanımda oda panelinde "Yeni skill: <ad>" notu çıkar.
- Bilinmeyen yeni bir **araç adı** (Claude Code'a ileride eklenecek araçlar) → "other" kategorisi, balonda araç adı yazar, çökme yok.
- Oda panelinde ve token panelinde "Kullanılan skill'ler / ajanlar / MCP'ler" listesi tamamen olaylardan üretilir.
- Kabul testi (Faz 4 ve 6): fixture'a hiç görülmemiş bir skill, ajan ve MCP adı eklenince kod değişmeden doğru görünmeli.

### 1.4 Proje → oda eşleme
- `cwd` alanından proje kökü bulunur: yukarı doğru `.git` veya `CLAUDE.md` aranır, yoksa `cwd` kullanılır. Oda adı klasör adıdır (`ev3d`).
- Kullanıcı ayarlardan oda adını, rengini ve ikonunu değiştirebilir. Birden çok klasör tek odada birleştirilebilir.
- 14 gün aktivitesiz odalar **"Arşiv katına"** iner (gizlenir). Ayarlardan süre değiştirilebilir.

---

## 2. Teknoloji Yığını

| Katman | Seçim | Not |
|---|---|---|
| Masaüstü kabuk | **Tauri 2** (Rust) | Hafif (~10 MB), Windows WebView2 |
| Hook alıcı | **axum** (Rust), yalnızca `127.0.0.1:47821` | Port doluysa 47822–47830 dene. Seçilen port hook'lara yazılır |
| Dosya izleme | **notify** crate | `~/.claude/projects` recursive |
| Veritabanı | **SQLite** (`rusqlite`, bundled) | Olaylar, oturumlar, token istatistikleri |
| Frontend | **Vite + React 19 + TypeScript (strict)** | Paneller, ayarlar |
| Oyun/çizim | **PixiJS v8** | İzometrik sahne, sprite animasyonları, WebGL |
| State | **zustand** | Frontend durum |
| Grafikler | **uPlot** veya Recharts | Token paneli |
| Bildirim | `tauri-plugin-notification` | "Onay bekliyor" |
| Tepsi ikonu | Tauri tray API | Arka planda çalışma |
| Otomatik başlatma | `tauri-plugin-autostart` | Ayarlardan |
| Test | Rust `cargo test` + Vitest + Playwright (frontend'i tarayıcıda **replay modu** ile) | |
| Pixel art | **Aseprite** (ücretli) veya ücretsiz **LibreSprite / Piskel**. Alternatif: **Blender'dan ortografik render** (§6.4) | |

Rust ↔ frontend iletişimi: Tauri event'leri (`emit("agent-event", payload)`) + `invoke` komutları (istatistik sorguları, ayarlar).

---

## 3. Klasör Yapısı

```
ajan-ofisi/
├─ CLAUDE.md
├─ docs/ (PROJE_DOKUMANI.md, ILERLEME.md, KARARLAR.md)
├─ .claude/ (skills/izometrik-pixel-art, agents/, settings.json)
├─ src-tauri/
│  ├─ src/
│  │  ├─ main.rs
│  │  ├─ hook_server.rs      # axum: POST /hook, GET /health
│  │  ├─ transcript/         # watcher.rs, parser.rs, backfill.rs
│  │  ├─ events.rs           # normalize: hook veya JSONL → AgentEvent
│  │  ├─ projects.rs         # cwd → proje kökü → oda
│  │  ├─ db.rs               # SQLite şema + sorgular
│  │  ├─ hooks_installer.rs  # ~/.claude/settings.json güvenli birleştirme
│  │  ├─ watchdog.rs         # takılı ajan, hata serisi, hayalet oturum
│  │  ├─ progress_md.rs      # ILERLEME.md parser
│  │  ├─ git_status.rs       # git panosu
│  │  ├─ achievements.rs     # XP, seviye, rozetler
│  │  └─ gazette.rs          # günlük haber üretimi
│  │  └─ commands.rs         # Tauri invoke komutları
│  └─ tests/                 # parser ve installer testleri
├─ src/                      # frontend
│  ├─ game/
│  │  ├─ iso.ts              # izometrik dönüşümler, derinlik sıralama
│  │  ├─ building.ts         # odaları bina ızgarasına yerleştirme
│  │  ├─ room.ts             # oda düzeni, istasyonlar
│  │  ├─ pathfinding.ts      # A* (ızgara)
│  │  ├─ character.ts        # durum makinesi + animasyon
│  │  ├─ bubbles.ts
│  │  ├─ camera.ts           # pan/zoom (tam sayı ölçek)
│  │  ├─ replay.ts           # fixture olaylarını oynatma (geliştirme + QA)
│  │  ├─ cat.ts              # ofis kedisi davranış ağacı
│  │  ├─ chatter.ts          # boştaki karakter sohbetleri
│  │  ├─ hierarchy.ts        # patron–çalışan hover çizgileri
│  │  ├─ boards.ts           # faz/git panoları, çöp kutusu
│  │  ├─ audio.ts            # ses paketleri
│  │  └─ gazette/            # gazete düzeni + templates.tr.json
│  ├─ ui/                    # React paneller: Detay, Token, Ayarlar
│  ├─ store/
│  └─ assets/                # sprite sheet'ler (PNG + JSON atlas)
├─ tests/
│  ├─ fixtures/ (transcripts/, hook-events/)
│  └─ visual/ (baseline/)
└─ tools/
   └─ sprites/               # Blender render scriptleri, atlas paketleyici
```

---

## 4. Ortak Olay Modeli

Rust tarafında her kaynak (hook veya JSONL) şu yapıya çevrilir ve frontend'e gönderilir:

```ts
type AgentEvent = {
  id: string;                 // ulid
  ts: number;                 // epoch ms
  source: "hook" | "transcript";
  kind:
    | "session_start" | "session_end" | "prompt" | "tool_start" | "tool_ok" | "tool_fail"
    | "permission_wait" | "notification" | "subagent_start" | "subagent_stop"
    | "task_created" | "task_done" | "compact_start" | "compact_end" | "idle" | "api_error";
  sessionId: string;
  agentId?: string;           // subagent ise
  agentType?: string;         // "visual-qa" vb.
  projectId: string;          // oda
  cwd: string;
  tool?: { name: string; category: ToolCategory; summary: string }; // summary: "npm test", "schema.ts"
  text?: string;              // prompt'un ilk 80 karakteri, bildirim metni (ayarla kapatılabilir)
};

type ToolCategory = "read" | "search" | "edit" | "shell" | "test" | "git" | "install"
                  | "web" | "mcp" | "agent" | "skill" | "task" | "other";
```

**Kategori kuralları** (`events.rs`):
- `Read`, `NotebookRead` → read. `Grep`, `Glob` → search. `Edit`, `Write`, `NotebookEdit` → edit.
- `Bash` / `PowerShell`: komut `test|vitest|jest|pytest|cargo test|playwright` içeriyorsa → test; `git` ile başlıyorsa → git; `npm|pnpm|pip|cargo` + `install|add` → install; diğerleri → shell.
- `Skill` aracı → skill (`summary` = skill adı, `tool_input` içindeki skill alanından; alan adını gerçek fixture ile doğrula). Ayrıca `Read` hedefi `/skills/<ad>/SKILL.md` ise → skill (`summary` = `<ad>`). Skill içinden çalışan shell komutları (`PreSkillShellCommand` olayı) → skill + shell.
- `WebSearch`, `WebFetch` → web. `mcp__<sunucu>__*` → mcp (sunucu adı `summary`'ye yazılır: blender, playwright, serena, context7). `Task`/`Agent` → agent. `TaskCreate`/`TaskUpdate` → task.
- **Tekilleştirme:** Aynı olay hem hook'tan hem JSONL'dan gelebilir. Hook olayı önceliklidir. JSONL'dan gelen olay, son 5 sn içinde aynı `session_id` + `tool_use_id` için hook olayı geldiyse atılır.

**Gizlilik:** Prompt metni ve komut özetleri yalnızca yerel SQLite'ta tutulur. Ayarlar'da "Prompt metinlerini gösterme" seçeneği vardır. Olaylar 30 gün sonra silinir, istatistikler kalır.

---

## 5. Ofis Tasarımı

### 5.1 İzometrik ızgara
- Tile oranı **2:1**, taban tile **32×16 px** (zemin karosu). Duvar yüksekliği 3 tile.
- Ekran koordinatı: `sx = (x - y) * 16`, `sy = (x + y) * 8 - z * 16`.
- **Derinlik sıralama:** `zIndex = (x + y) * 100 + z`. Çok tile'lı nesneler için en ön (en büyük x+y) köşe kullanılır.
- **Pixel-perfect:** `TextureStyle.defaultOptions.scaleMode = 'nearest'`, kamera zoom'u **yalnızca tam sayı** (1×, 2×, 3×, 4×), sprite konumları tam piksele yuvarlanır. `antialias: false`, `roundPixels: true`.

### 5.2 Oda düzeni ve istasyonlar
Her oda 10×8 tile. Odanın içinde sabit **istasyonlar** var. Karakter, aracın kategorisine göre ilgili istasyona A* ile yürür ve orada çalışma animasyonunu oynatır:

| İstasyon | Kategori | Animasyon |
|---|---|---|
| Masa + monitör (oturuma özel, en fazla 4 masa) | edit, prompt | oturup yazma |
| Kitaplık | read | kitap karıştırma |
| Dosya dolabı | search | çekmece karıştırma |
| Test tezgâhı (yanıp sönen ışıklı makine) | test | düğmeye basma, ışık yeşil/kırmızı |
| Sunucu rafı | shell, install | kablo takma / bekleme |
| Pencere kenarı teleskop/dünya küresi | web | dürbünle bakma |
| Atölye köşesi (3D yazıcı) | mcp: blender | yazıcıyı izleme |
| Büyük ekran | mcp: playwright, diğer MCP | ekrana işaret etme |
| El kitapları rafı (renkli ciltler, her skill bir cilt) | skill | rafdan kitap alıp açma; balonda "📘 <skill adı>" |
| Beyaz tahta | task, compact | not yazma / silme |
| Kahve makinesi | idle (> 60 sn boşta) | kahve içme |
| Kapı | session/subagent giriş-çıkış | yürüme |

İstasyon dolu ise karakter yanındaki boş tile'da bekler. Aynı oturum için arka arkaya gelen kısa araç çağrıları (< 1.5 sn) **kuyruğa** alınır. Karakter sürekli koşturmaz, en son kategoriye gider. Okuma gibi hızlı tekrar eden işlerde istasyonda kalır.

### 5.3 Bina
- Odalar bina ızgarasına **satır satır** yerleşir (ör. 3 sütun). En son aktif olan oda öne gelir.
- Koridor, giriş lobisi (uygulama logosu, saat) ve asansör (Arşiv katına geçiş) bulunur.
- Kamera: fare ile sürükle (pan), tekerlek ile zoom (tam sayı adım). Odaya çift tıklayınca o odaya yakınlaşır. Klavyede `1–9` ile odalar arasında geçilir, `0` tüm bina.
- **Gün/gece:** Gerçek saate göre pencere ışığı ve oda aydınlatması değişir (renk filtresi). Gece boş odalarda ışıklar kapalı olur.

### 5.4 Karakter durum makinesi
```
Girme → Masaya yürü → Otur(boşta)
Otur(boşta) ─prompt→ Düşünüyor ─tool_start→ İstasyona yürü → Çalış(kategori)
Çalış ─tool_ok→ (kuyrukta iş var mı? → sonraki istasyon) / Masaya dön
Çalış ─tool_fail→ Hata animasyonu (1 sn) → Masaya dön
herhangi ─permission_wait→ El kaldır (bekler; oda kırmızı yanıp söner) ─sonraki olay→ devam
Otur ─stop + 60 sn→ Kahve makinesi ─prompt→ Masaya dön
herhangi ─session_end→ Işığı kapat → Kapıdan çık → yok ol
```
- **Animasyon seti** (4 izometrik yön: KD, KB, GD, GB): `idle`, `walk`, `sit_type`, `read`, `search`, `press_button`, `look`, `write_board`, `raise_hand`, `error`, `drink`, `wave`. Her biri 4–8 kare, **8–10 fps**.
- **Karakter görünümü:** Oturum başına renk paleti (session_id hash'i → gömlek/saç rengi). Aynı projede birden çok oturum farklı görünür.
- **Subagent karakterleri:** Daha küçük **ayrı sprite** (kesirli ölçekleme yok, bkz. izometrik-pixel-art skill), kafasında `agent_type` adlı etiket (`visual-qa`). Ana karakterin yanında belirir, işi bitince masaya bir "rapor kağıdı" bırakıp çıkar. Kağıt 10 sn görünür, tıklanırsa son mesajın özeti açılır.

### 5.5 Durum balonları
- Karakterin üstünde pixel-art konuşma balonu: ikon + kısa metin ("📖 schema.ts", "🧪 npm test", "✋ Onay bekliyor").
- Balon 3 sn sonra küçülüp yalnızca ikona döner. `permission_wait` balonu kullanıcı karar verene kadar kalır ve nabız gibi atar.
- Font: pixel font (ör. "Press Start 2P", OFL lisanslı) 8 px; Türkçe karakter desteği kontrol edilmeli (ş, ğ, ı, İ). Yoksa Türkçe karakterli bir pixel font seç.

### 5.6 Etkileşim
- **Karaktere tıkla → Detay paneli (sağ):** Proje, oturum id, başlangıç saati, şu anki iş, son 20 olay (zaman çizelgesi), bu oturumun tokenı, subagent'ları.
- **Odaya tıkla → Oda paneli:** Aktif oturumlar, bugünkü token, en çok kullanılan araçlar, son 7 gün mini grafiği.
- **Sağ tık → "Klasörü aç"** (Explorer'da proje klasörü), "Terminalde aç".
- **Onay bildirimi tıklanınca** ilgili terminal penceresine geçmek Windows'ta güvenilir değildir. Bunun yerine bildirim yalnızca hangi projede onay beklendiğini söyler.

---

## 5.7 Ek Özellikler

### 5.7.1 "Seni bekleyenler" paneli
- Sol kenarda daraltılabilir panel. Oturumlar gruplu listelenir:
  - ✋ **Onay bekliyor**
  - ⚠️ **Takılı / hata**
  - ⚙️ **Çalışıyor**
  - ✅ **Bitti** (son 30 dk içinde `Stop`)
  - 💤 **Boşta**
- Her satırda oda adı, karakterin küçük portresi, beklediği süre ("3 dk") ve mevcut iş ("🧪 npm test") yer alır.
- Satıra tıklayınca kamera o karaktere kayar.
- **Kamera otomatik odaklama:** `permission_wait` gelince kamera o odaya kayar ve ekran kenarında kırmızı nabız efekti (vignette) belirir.
  - Kullanıcı son 5 sn içinde fareyle sahneyle etkileşime girdiyse kamera kaymaz, yalnızca panel satırı yanıp söner.
  - Ayarlardan kapatılabilir.
- Durum çubuğundaki "✋ 1 onay bekliyor" yazısı bu paneli açar.

### 5.7.2 Mini pencere (her zaman üstte)
- İkinci bir Tauri penceresi: çerçevesiz, `always_on_top`, varsayılan 360×220. Boyut ve konumu hatırlanır.
- **İçerik modu:**
  - (a) **Otomatik:** Onay bekleyen varsa o oda, yoksa en son aktif oda gösterilir.
  - (b) **Sabit oda:** Kullanıcının seçtiği oda.
  - (c) **Pano:** Bina küçük ölçekte ve "Seni bekleyenler" özeti.
- Saydamlık ayarı (%40–100) var. Çift tıklayınca ana pencere açılır, sağ tıkla mod değiştirilir.
- Tepsi menüsünden ve genel kısayolla (`Ctrl+Alt+O`, `tauri-plugin-global-shortcut`) açılıp kapanır.
- Mini pencerede render 15 fps ile sınırlıdır. Olay yoksa durur.

### 5.7.3 Takılı ajan uyarısı (watchdog, Rust tarafında)
- **Uzun süren araç:** Araç başladı (`tool_start`) ama sonucu gelmedi. Eşik: Bash/PowerShell 15 dk, diğer araçlar 3 dk. Süre aşılırsa karakterin kafasında **❓** belirir ve panelde "Takılı" grubuna geçer.
- **Cevapsız prompt:** Prompt geldi ama 5 dk boyunca hiçbir olay gelmedi ve JSONL dosyası da değişmedi. Bu durumda da ❓ gösterilir.
- **Hata serisi:** 2 dk içinde 3 veya daha fazla `tool_fail` ya da `api_error` gelirse karakterde ⚠️ ve kafada şimşek belirir. Ayara göre Windows bildirimi de gider.
- **Hayalet oturum temizliği:** 30 dk boyunca olay gelmeyen ve JSONL dosyası değişmeyen oturum "bitti" sayılır, karakter çıkar. Claude Code çökmüş veya terminal kapatılmış olabilir.
- Eşikler ayarlardan değiştirilir. Aynı oturum için uyarı 10 dk içinde tekrarlanmaz (cooldown).

### 5.7.4 Faz panosu (ILERLEME.md)
- Her proje kökünde `docs/ILERLEME.md` (yoksa kökte `ILERLEME.md` veya `PROGRESS.md`) aranır ve dosya değişince yeniden okunur (`notify`).
- **Parser (toleranslı):** İlk markdown tablosunda "Faz" ve "Durum" sütunlarını bulur. Durum metni şöyle sınıflandırılır:
  - `tamamlandı|bitti|done|✅` → bitti
  - `devam|başladı|in progress|🔄` → sürüyor
  - Diğer her şey → bekliyor
- **Odanın duvarında pixel-art pano:** "FAZ 4/10" yazısı ve ilerleme çubuğu. Tıklanınca faz listesi ve "Açık sorunlar" bölümü açılır.
- Bir faz "bitti"ye geçince odada kutlama animasyonu oynar, gazeteye haber düşer ve başarım XP'si verilir (§5.7.9).
- Dosya yoksa veya tablo okunamıyorsa pano görünmez. Uygulama çökmez.

### 5.7.5 Git panosu + commit kutlaması
- Proje git deposuysa Rust tarafı `git` CLI ile şunları okur (zaman aşımı 3 sn):
  - Dal adı
  - Commit'lenmemiş dosya sayısı (`status --porcelain`)
  - Upstream'e göre ileri/geri (`rev-list --left-right --count`)
  - Son commit mesajı ve zamanı
- **Yenileme:** `.git/HEAD` ve `.git/refs` değişince, `git` içeren bir Bash/PowerShell aracı bitince ve yedek olarak 60 sn'de bir.
- **Duvardaki küçük pano:** `main` · `●3 değişiklik` · `↑2`.
- **Kutlamalar:**
  - Yeni commit hash'i görülünce masadaki zil çalar ve küçük kağıt konfeti düşer.
  - Push sonrası "ileri" sayısı sıfıra inerse karakter kollarını kaldırır ve odanın üstünde 🚀 belirir.
- Git yoksa veya proje depo değilse pano gizlenir.

### 5.7.6 Bağlam çöp kutusu
- Her oturumun masasının yanında bir çöp kutusu var. **Doluluk oranı = son ana-zincir `assistant` mesajındaki `input_tokens + cache_read_input_tokens + cache_creation_input_tokens` / model bağlam penceresi.**
- Model → bağlam penceresi tablosu ayarlarda düzenlenebilir (varsayılan 200k). Model adı bilinmiyorsa varsayılan kullanılır.
- **5 doluluk sprite'ı** (%0–20 … %80+). %80'in üstünde kağıtlar taşar ve hafif titrer.
- `PreCompact` gelince karakter kutuya basarak sıkıştırır (animasyon), `PostCompact` gelince kutu boşalır.
- Fareyle üstüne gelince "Bağlam: %63 (126k / 200k)" yazar.
- Bu bir tahmindir. Tooltip'te "yaklaşık" ibaresi bulunur.

### 5.7.7 Günlük Ofis Gazetesi
- Lobide gazete standı. Tıklanınca **"Ofis Gazetesi — 14 Aralık 2026"** sayfası açılır: pixel-art gazete düzeni, manşet ve kısa haberler.
- **Haberler kural tabanlı üretilir** (yapay zekâ yok, tamamen yerel). Örnekler:
  - "EV3D'de Faz 6 tamamlandı!"
  - "En çalışkan oda: ajan-ofisi (14 oturum)"
  - "visual-qa bugün 7 kez göreve çağrıldı"
  - "3 commit, 2 push"
  - "Günün maratonu: 2 sa 14 dk süren oturum"
  - "Test tezgâhında 5 arıza, 4'ü giderildi"
  - "Kedi bugün 3 kez klavyede uyudu"
- Toplam token haberin alt köşesinde küçük bir "ekonomi" kutusunda verilir, manşete çıkmaz.
- Her gün ayarlanan saatte (varsayılan 23:00) basılır ve ayara göre Windows bildirimi gider. İstenince "Şimdi bas" ile anında üretilir.
- Geçmiş sayılar arşivde saklanır (SQLite) ve önceki/sonraki gün oklarıyla gezilir.
- Haber metinleri şablonlardan seçilir (`src/game/gazette/templates.tr.json`), aynı tür haber için 3–5 farklı kalıp bulunur.

### 5.7.8 Ofis kedisi
- Binada dolaşan tek bir kedi. Adı ayarlardan değiştirilir, varsayılan "Tekir".
- Basit davranış ağacı:
  - Varsayılan olarak rastgele bir odaya gider, güneş alan pencere önünde veya boş bir masanın klavyesinde uyur.
  - Aktif bir karakterin yanına gidip ayaklarına sürtünür.
  - **Onay bekleyen** bir karakter varsa onun yanına gidip oturur ve miyavlar (balonda "miyav?"). İkinci bir dikkat çekici işlevi görür.
  - **Hata serisi** varsa tüyleri kabarır ve masanın altına saklanır.
  - **Push kutlamasında** zıplar.
  - Gece ve herkes boştayken lobideki sepetinde uyur.
- Tıklanınca mırlar ve kalp çıkar (sevme sayısı başarıma sayılır).
- Kedinin genel ruh hali tüm ofisin durumunu yansıtır: sakin, meşgul, tedirgin.

### 5.7.9 Boştaki karakterler sohbet eder
- `Stop` sonrası 60 sn boşta kalan karakterler kendi odalarında dolaşmaya başlar, ara sıra koridora ya da kahve makinesine gider.
- İki boşta karakter 3 tile yakınlaşırsa birbirine döner ve 4–6 sn "sohbet" eder.
- **Sohbet balonları yalnızca ikon ve hazır kalıplardan oluşur** (☕ 💬 😂 👍 veya "Testler geçti mi?", "Kahve?", "Şu bug'ı gördün mü?"). Gerçek prompt veya kod içeriği **asla** gösterilmez. Kalıplar `chatter.tr.json` dosyasındadır.
- Yeni bir olay gelince karakter sohbeti keser ve hızlı yürüyüşle masasına döner.

### 5.7.10 Başarımlar ve seviye
- **XP kuralları** (`achievements.rs`, ayarlanabilir tablo):
  - Başarılı araç: +1
  - Başarısız testten sonra gelen başarılı test: +15
  - Commit: +10
  - Push: +20
  - Faz tamamlama: +100
  - Subagent görevi başarıyla bitti: +5
- **Token harcamak XP kazandırmaz.** Gereksiz kullanımı teşvik etmemek için ilerleme, kalite ve tamamlanan işe göre ödül verilir.
- **Seviye:** Proje bazında (odanın kapısında "Sv. 7" plaketi) ve genel (lobide). Seviye eğrisi: `xp_gerek = 100 * seviye^1.5`.
- **Rozetler (ilk set, ~20):**

| Rozet | Koşul |
|---|---|
| İlk Adım | İlk oturum |
| Faz Avcısı | 5 faz tamamlandı |
| Proje Bitiren | Bir projede tüm fazlar tamam |
| Hatasız Seri | 20 test arka arkaya başarılı |
| Toparlanma | Kırmızı testi 10 dk içinde yeşile çevirme |
| Push Ustası | 50 push |
| Ekip Lideri | Bir oturumda 5 farklı subagent |
| Temizlikçi | 10 compact |
| Gece Kuşu | 02:00'den sonra commit |
| Erkenci | 07:00'den önce oturum |
| Çok Kollu | Aynı anda 3 projede aktif oturum |
| Kedi Dostu | Kediyi 50 kez sevmek |
| Gazete Okuru | 7 gün üst üste gazete açmak |
| Kütüphaneci | 5 farklı skill kullanmak |
| Alet Çantası | 5 farklı MCP kullanmak |

- **Kazanınca:** Ekranın üstünde pixel-art rozet bildirimi, ses ve gazeteye haber. **Başarımlar odası** (lobiden erişilir): rozet duvarı, kilitli olanlar gri, koşulları görünür.
- Tüm XP ve rozetler SQLite'ta tutulur ve sıfırlanabilir.

### 5.7.11 Oda başına ses paketi
- `src/assets/sounds/<paket>/` klasöründe olay başına ses dosyaları: `tool_start`, `tool_ok`, `tool_fail`, `permission`, `done`, `commit`, `push`, `subagent_in`, `subagent_out`, `achievement`, `phase_done`, `cat`. Eksik dosya sessiz geçer.
- **Hazır paketler** (ücretsiz, `jsfxr`/sfxr ile üretilip repoya eklenir):
  - "Klasik 8-bit"
  - "Yumuşak" (düşük ses, tık tık)
  - "Retro ofis" (daktilo, zil)
  - "Sessiz" (yalnızca onay ve hata)
- Her odaya ayrı paket atanabilir. Böylece hangi projeden ses geldiği gözü kapalı anlaşılır.
- **Ana ses düzeyi** ve **sessiz saatler** (ör. 00:00–08:00 yalnızca onay sesi) ayarlanabilir. Aynı ses 300 ms içinde tekrar çalmaz.
- Kullanıcı kendi klasörünü "Ses paketi ekle" ile yükleyebilir (WAV/OGG/MP3).
- **Varsayılan:** Yalnızca "onay bekliyor" sesi açık, diğerleri kullanıcı açınca çalar.

### 5.7.12 Patron–çalışan bağlantı çizgisi (yalnızca fareyle üstüne gelince)
- Ana oturum karakteri "patron", subagent'lar "çalışan" sayılır. Hiyerarşi `agent_id` ve ebeveyn `session_id` ilişkisinden kurulur. İç içe subagent varsa ağaç olarak çizilir.
- **Çizgi sürekli görünmez.** Yalnızca:
  - Fare bir **ana karakterin** üstüne gelince: ondan tüm aktif subagent'larına noktalı pixel çizgiler çizilir (oturumun renginde), subagent'ların etiketleri vurgulanır.
  - Fare bir **subagent'ın** üstüne gelince: ondan patronuna (ve varsa ara ebeveynlere) giden çizgi çizilir.
  - Fare çekilince çizgiler 300 ms'de solar.
- Mini pencerede ve dokunmatik ekranda hover olmadığı için çizgi, karaktere bir kez tıklayınca 3 sn görünür.
- Patronun detay panelinde "Ekip" bölümü bulunur: aktif ve bugün çalışmış subagent'lar, her birinin süresi ve sonucu.

## 6. Görsel Varlıklar (Assets)

### 6.1 Stil kuralları
- Kısıtlı palet: **32 renk** (ör. "Endesga 32" veya "Resurrect 64" içinden seçme). Tüm asset'ler bu paletle uyumlu olmalı.
- Tek piksel siyah olmayan dış hat (koyu ton), ışık sol üstten.
- Sprite sheet'ler: PNG + TexturePacker/`free-tex-packer` JSON atlası. Adlandırma: `karakter_<anim>_<yön>_<kare>.png`.

### 6.2 Kaynaklar
- Ücretsiz izometrik ofis/mobilya paketleri: itch.io'da "isometric office pixel" (lisansı CC0 veya ticari kullanıma açık olanlar). Kenney izometrik paketleri (CC0).
- Lisanslar `docs/LISANSLAR.md`'ye yazılır.

### 6.3 Geçici asset'ler (Faz 3–5)
Gerçek asset gelene kadar kod ile üretilen yer tutucular kullanılır: renkli izometrik kutular, kapsül karakterler, ikonlu istasyonlar. **Oyun mantığı asset'lerden bağımsız olmalı.**

### 6.4 Blender'dan pixel-art karakter (önerilen yöntem)
Kendi karakterini Blender'da low-poly modelleyip **ortografik izometrik kamerayla düşük çözünürlükte** render alırsın:
1. Kamera: ortografik, X rotasyonu 60°, Z rotasyonu 45° (+ 4 yön için 90°'lik adımlar).
2. Render 64×64 px, filtre 0 (Filter Size 0), anti-aliasing kapalı, Workbench veya Eevee flat shading, palete indirgeme (post-process: `tools/sprites/quantize.py` ile palete eşleme).
3. Animasyonlar Blender'da (yürüme, oturma, yazma…) hazırlanır. `tools/sprites/render_sheet.py` (headless Blender) tüm animasyon × yön × kare'yi render eder ve atlas paketler.
4. Blender MCP bağlıysa Claude Code bu adımları Blender içinde yürütebilir.

Böylece karakter tasarımını bir kere yaparsın, tüm yön ve animasyonlar otomatik çıkar. Oyun geliştirme hedefinle de doğrudan örtüşür.

---

## 7. Hook Kurulumu (Uygulama İçinden)

Ayarlar → "Claude Code bağlantısı" ekranı:
- **Durum:** "Hook'lar kurulu ✓ / değil", son olay zamanı, sunucu portu.
- **"Hook'ları kur" butonu (`hooks_installer.rs`):**
  1. `~/.claude/settings.json`'ı oku. Yoksa oluştur.
  2. **Önce yedek al:** `settings.json.ajan-ofisi-yedek-<tarih>`.
  3. Her olay için handler'ı **birleştirerek** ekle. Mevcut hook'lara ve diğer ayarlara **dokunma**. Bizim handler'ları `url` alanındaki `127.0.0.1:<port>/hook` ile tanı. Zaten varsa tekrar ekleme (idempotent).
  4. Rastgele bir token üret. Windows kullanıcı ortam değişkeni `AJAN_OFISI_TOKEN` olarak kaydet (`setx`) ve uygulama ayarlarına yaz. Sunucu bu header'ı doğrular, yanlışsa 401 döner.
  5. Kullanıcıya göster: "Açık Claude Code oturumlarını yeniden başlatman gerekebilir."
- **"Hook'ları kaldır" butonu:** Yalnızca bizim handler'ları siler, boş kalan dizileri temizler.
- **Önizleme:** Kurmadan önce `settings.json`'a eklenecek JSON farkı gösterilir. Kullanıcı onaylamadan yazılmaz.
- Testler: boş dosya, mevcut başka hook'lar, bozuk JSON (yazma, hata göster), iki kez kurma, kaldırma.

**Sunucu güvenliği:** Yalnızca `127.0.0.1`'e bind edilir, dış ağa asla açılmaz. Gövde boyutu 256 KB ile sınırlıdır. `tool_input` gibi büyük alanlar kırpılır.

---

## 8. Token ve Kullanım Paneli

- **Veri:** JSONL `message.usage` (tekilleştirilmiş) → SQLite `usage(project_id, session_id, agent_id, day, model, input, output, cache_create, cache_read)`.
- **Panel (alt çekmece veya ayrı sekme):**
  - Bugün / 7 gün / 30 gün toplamları: proje bazında yığılmış çubuk grafik.
  - Proje tablosu: oturum sayısı, toplam token, cache okuma oranı, en çok kullanılan 5 araç, subagent sayısı.
  - Saat bazında ısı haritası (hangi saatlerde çalışıyorsun).
- **Odadaki pano:** Duvardaki pixel-art pano bugünkü toplam tokenı kısaltılmış gösterir ("1.2M").
- **Not:** Abonelikle kullanımda token ücrete doğrudan karşılık gelmez. Bu yüzden varsayılan olarak **yalnızca token** gösterilir. "Tahmini API maliyeti" ayardan açılabilir (fiyat tablosu ayarlardan düzenlenebilir, varsayılan boş).

---

## 9. Performans

- Hedef: boştayken **< %1 CPU**, < 150 MB RAM.
- Aktivite yokken Pixi ticker **durdurulur** ya da 5 fps'e düşürülür. Olay gelince 60 fps'e çıkar. Pencere küçültülmüş veya tepsideyken render tamamen durur, olaylar yalnızca kaydedilir.
- Odalar ekran dışındaysa `visible = false` (culling).
- JSONL okuma artımlıdır (dosya başına son okunan bayt offset'i saklanır), dosya baştan okunmaz.
- SQLite yazmaları toplu (batch, 500 ms).

---

## 10. Arayüz (Türkçe)

- **Ana ekran:** Bina görünümü (tam pencere). Sol üstte küçük durum çubuğu: aktif oturum sayısı, "✋ 1 onay bekliyor" (tıklanınca o odaya gider), saat.
- **Paneller:** Detay (sağ), Token (alt çekmece), Ayarlar (dişli).
- **Tepsi menüsü:** Göster/Gizle, "Onay bekleyenler", Ayarlar, Çıkış. Pencere kapatınca tepsiye iner.
- **Ayarlar:** Hook bağlantısı, oda adları/renkleri, arşiv süresi, bildirimler (onay / hata / oturum bitti), prompt metni gizliliği, otomatik başlatma, ses efektleri (8-bit "bip"; varsayılan kapalı).

---

## 11. Replay (Geliştirme ve QA Modu)

`?replay=<fixture>` ile frontend tarayıcıda (Tauri olmadan) çalışabilir. `tests/fixtures/hook-events/*.jsonl` dosyasındaki olaylar zaman damgalarıyla (veya 4× hızlı) oynatılır. Böylece:
- Görsel geliştirme Claude Code oturumu açmadan yapılır.
- `visual-qa` ajanı Playwright ile sabit karelerin ekran görüntüsünü alır (`?replay=demo&freeze=12.5` → 12.5. saniyede dondur).
- Fixture seti: 3 projede eşzamanlı oturumlar, bir subagent zinciri (iç içe dahil), bir izin bekleme, bir test hatası serisi, bir takılan araç, bir compact, commit + push, ILERLEME.md'de faz tamamlama, boşta kalan iki karakter (sohbet), bir rozet kazanımı.

---

## 12. Kalite Bütçesi

| Ölçü | Hedef |
|---|---|
| Kurulum boyutu | < 15 MB |
| Boşta CPU / RAM | < %1 / < 150 MB |
| Olay → ekranda görünme | < 200 ms |
| Aynı anda karakter | 30 karakterde 60 fps |
| Uygulama kapalıyken Claude Code'a etkisi | Sıfır (hook timeout 2 sn, hata engelleyici değil) |

---

## 13. Geliştirme Fazları (Sırayla Uygula)

### Faz 0: Kurulum
- Tauri 2 + Vite + React + TS + PixiJS v8 iskeleti, ESLint/Prettier, Vitest, Playwright, `cargo test`.
- §14'teki MCP'leri ve skill'leri kur.
- Git: `gh auth status` ile kontrol et (kullanıcının gh girişi zaten yapılı) → `git init` → ilk commit → `gh repo create fatihmbnn/ajan-ofisi --private --source=. --remote=origin --push`.
- **Kabul:** `pnpm tauri dev` boş bir pencerede Pixi canvas'ı açar. Testler ve lint geçer. Repo GitHub'da özel olarak görünür.

### Faz 1: Transcript okuyucu + veritabanı (görsel yok)
- `~/.claude/projects` keşfi, JSONL parser (toleranslı), proje kökü bulma, SQLite şeması, geri doldurma, artımlı izleyici, token tekilleştirme.
- Gerçek dosyalardan temizlenmiş fixture'lar ve testler.
- Geçici React debug ekranı: projeler, aktif oturumlar, son 50 olay, bugünkü token.
- **Kabul:** Kullanıcının mevcut projeleri (ör. ev3d) listede görünür. Açık bir Claude Code oturumunda araç kullanılınca debug ekranı birkaç saniye içinde güncellenir. Token toplamları testle doğrulanır.

### Faz 2: HTTP hook alıcı + kurulum ekranı
- axum sunucu, token doğrulama, olay normalizasyonu, hook/JSONL tekilleştirme, `hooks_installer` (önizleme, yedek, kur, kaldır) ve testleri.
- **Kabul:** "Hook'ları kur" sonrası yeni bir Claude Code oturumundaki her araç çağrısı < 200 ms'de debug ekranına düşer. Uygulama kapalıyken Claude Code hiç yavaşlamaz (elle test). Kaldırma sonrası `settings.json` kurulum öncesiyle aynıdır (diğer ayarlar korunmuş).

### Faz 3: İzometrik motor
- `iso.ts`, derinlik sıralama, kamera (tam sayı zoom, pan), bina ve oda yerleşimi, istasyon tanımları, geçici asset'ler, gün/gece filtresi, replay modu.
- **Kabul:** Replay ile 3 oda görünür. Zoom her seviyede bulanıklaşmaz (pixel-perfect). Nesneler doğru sırayla örtüşür (visual-qa).

### Faz 4: Karakterler
- Durum makinesi, A* yol bulma, istasyon kuyruğu, kategori → istasyon eşlemesi, oturum renk paleti, geçici kapsül karakterler + yön.
- **Kabul:** Gerçek bir Claude Code oturumunda karakter okurken kitaplığa, yazarken masaya, test çalıştırırken test tezgâhına gider. Oturum bitince çıkar.

### Faz 5: Balonlar, detay paneli, onay uyarısı
- Balonlar (pixel font, Türkçe karakter kontrolü), karakter ve oda detay panelleri, "onay bekliyor" (kırmızı yanıp sönme + Windows bildirimi + durum çubuğu), tepsi ikonu.
- **"Seni bekleyenler" paneli + kamera odaklama (§5.7.1), mini pencere (§5.7.2), takılı ajan uyarısı ve hayalet oturum temizliği (§5.7.3).**
- **Kabul:** Claude Code izin istediğinde 1 sn içinde bildirim gelir, karakter el kaldırır. Onay verilince normale döner. Mini pencere her zaman üstte kalır, otomatik modda onay bekleyen odayı gösterir. Bir aracı yapay olarak bekletince (test fixture'ı) ❓ uyarısı eşikte çıkar.

### Faz 6: Subagent karakterleri
- `SubagentStart/Stop` → küçük karakter giriş/çıkış, etiket, rapor kağıdı, subagent olaylarını (`agent_id`) doğru karaktere yönlendirme.
- **Patron–çalışan hiyerarşisi ve yalnızca hover'da görünen bağlantı çizgileri (§5.7.12), patron detay panelinde "Ekip" bölümü.**
- **Kabul:** EV3D'de `visual-qa` çağrılınca ev3d odasına `visual-qa` etiketli karakter girer, işi bitince çıkar. Aynı anda 3 subagent doğru izlenir. Çizgiler fare üstüne gelmeden görünmez, gelince doğru ebeveyn/çocuk arasında çizilir.

### Faz 7: Token ve kullanım paneli
- SQLite sorguları, panel grafikleri, ısı haritası, odadaki pano, opsiyonel maliyet tahmini.
- **Bağlam çöp kutusu (§5.7.6).**
- **Kabul:** `data-qa` ajanı panel değerlerini doğrudan JSONL'dan hesapladığı değerlerle karşılaştırır (fark %0).

### Faz 8: Proje panoları
- Faz panosu (§5.7.4), git panosu ve commit/push kutlamaları (§5.7.5), Günlük Ofis Gazetesi ve arşivi (§5.7.7).
- **Kabul:** EV3D odasında doğru faz sayısı görünür, ILERLEME.md değişince 2 sn içinde güncellenir. Commit atılınca zil, push'ta 🚀 oynar. "Şimdi bas" ile o günün gazetesi doğru haberlerle üretilir. `data-qa` gazetedeki sayıları doğrular.

### Faz 9: Ofis hayatı
- Ofis kedisi (§5.7.8), boştaki karakterlerin dolaşması ve sohbeti (§5.7.9), başarımlar/seviye ve başarımlar odası (§5.7.10), oda başına ses paketleri ve 4 hazır paket (§5.7.11).
- **Kabul:** Kedi hata serisinde saklanır, onay bekleyen karakterin yanına gider. Sohbet balonlarında gerçek içerik asla görünmez (test). Rozet koşulları fixture olaylarıyla testli. Sessiz saatlerde yalnızca onay sesi çalar.

### Faz 10: Gerçek pixel art
- Palet seçimi, mobilya ve istasyon asset'leri (paket veya kendi çizimin), Blender → sprite hattı (`tools/sprites/`), karakter animasyonlarının tamamı, lobi ve koridor dekoru.
- Ek sprite'lar: kedi (yürüme, uyuma, oturma, kabarma, zıplama, mırlama), çöp kutusu 5 doluluk seviyesi ve taşma, faz/git panoları, zil ve konfeti, gazete standı ve gazete sayfası, rozet ikonları, başarımlar odası.
- **Kabul:** Tüm geçici asset'ler değişmiş. visual-qa sabit karelerde stil tutarlılığını onaylar.

### Faz 11: Cila
- Otomatik başlatma, ayarlar ekranının tamamı (tüm eşikler, sesler, kedi adı, gazete saati, kamera odaklama, mini pencere), Arşiv katı/asansör, performans ölçümü (§12), Windows installer (`tauri build`, MSI/NSIS), README (ekran görüntüleriyle).
- **Kabul:** §12 bütçesi ölçülerek raporlanır (mini pencere açıkken dahil). Kurulum dosyası temiz bir Windows'ta çalışır.

---

## 14. Skill'ler, MCP'ler, Subagent'lar

**MCP'ler:**
```bash
claude mcp add --transport http context7 https://mcp.context7.com/mcp   # güncel Tauri/Pixi/axum dokümanı
# Serena (sembol düzeyinde kod okuma, token tasarrufu): oraios/serena README'deki Claude Code komutu.
#   Dashboard'un tarayıcıda açılmasını kapat: ~/.serena/serena_config.yml → web_dashboard_open_on_launch: False
claude mcp add playwright npx @playwright/mcp@latest                    # visual-qa için
claude mcp add blender uvx blender-mcp                                   # Faz 10: sprite render (Blender açıkken)
```

**Proje skill'i:** `.claude/skills/izometrik-pixel-art/SKILL.md`: izometrik matematik, pixel-perfect kuralları, palet, sprite adlandırma, animasyon fps, Blender render ayarları.

**Subagent'lar (`.claude/agents/`):**
| Ajan | Görev |
|---|---|
| `visual-qa` | Replay modunda sabit karelerde ekran görüntüsü alır, kontrol listesine göre değerlendirir (pixel-perfect, derinlik sırası, balon okunurluğu, stil tutarlılığı) |
| `data-qa` | Parser ve token sayılarını fixture'lar ve gerçek JSONL'lar üzerinde bağımsız olarak doğrular |

---

## 15. Bilinen Riskler

| Risk | Çözüm |
|---|---|
| JSONL formatı Claude Code sürümüyle değişebilir | Toleranslı parser, fixture testleri, hook'lar ana kaynak |
| Hook alan adları değişebilir | Context7/resmi dokümandan doğrulama, bilinmeyen alanları yok sayma, eksik alanda varsayılan |
| Claude masaüstü uygulamasındaki Code oturumları farklı yerde loglanabilir | Faz 1'de kontrol et. Hook'lar genel `settings.json`'dan okunuyorsa yine yakalanır. Durumu KARARLAR.md'ye yaz |
| `settings.json` bozulursa Claude Code çalışmaz | Yedek, önizleme, JSON doğrulaması, bozuk dosyaya asla yazmama |
| Port çakışması | 47821–47830 aralığı, seçilen port hook'lara yazılır, değişirse kurulum ekranı uyarır |
| Pixel font Türkçe karakter eksikliği | Faz 5'te kontrol, gerekirse Türkçe destekli font |

---

## 16. Claude Code'a Çalışma Talimatı

0. Oturum başında `docs/ILERLEME.md`'yi oku, yalnızca mevcut fazın bölümlerini oku. Faz bitince ILERLEME.md'yi güncelle ve kullanıcıya `/clear` öner.
1. Her fazda görev listesi tut. Faz sonunda kabul kriterlerini tek tek raporla ve onay iste.
2. Parser, normalizasyon, installer, izometrik matematik ve yol bulma **saf fonksiyon + test** olarak yazılır.
3. Kullanıcının `~/.claude/settings.json` dosyasını değiştiren her işlem **önce önizleme ve yedek** gerektirir. Geliştirme sırasında bile kullanıcıya göstermeden yazma.
4. Görsel değişiklikten sonra `visual-qa` çalıştır.
5. Her faz sonunda commit + push (`feat(faz-N): ...`).
6. Arayüz metinleri Türkçe. Kod, değişken ve commit mesajları İngilizce.
7. Kararları `docs/KARARLAR.md`'ye kısa notlarla ekle.
