# Mesai

[Türkçe](README.md) | **English**

A desktop app that shows every Claude Code session on your computer live in an isometric pixel-art office. Each project is a room and each session is a character. It walks to the bookshelf to read a file and to the test bench to run tests, and raises a hand when it needs your approval. Subagents arrive as small workers and leave a report on the desk when they finish.

"Mesai" is Turkish for "working hours". The app is available in English and Turkish: it follows your system language, and you can change it in **Settings → General → Language**.

Everything runs locally: no external service, account or paid API.

> Developed by [Bahadirbalci0](https://github.com/Bahadirbalci0). Built on [fatihmbnn/ajan-ofisi](https://github.com/fatihmbnn/ajan-ofisi).

![Mesai: subagents working in a room](docs/ekran/demo.gif)

![The building](docs/ekran/bina.png)

| Room | Subagents |
|---|---|
| ![Room](docs/ekran/oda.png) | ![Subagents](docs/ekran/alt-ajanlar.png) |
| **Achievements** | **Usage** |
| ![Achievements](docs/ekran/basarimlar.png) | ![Usage](docs/ekran/kullanim.png) |

## Features

- **Live office:** projects are rooms, sessions are characters. They walk to the station that matches their work (bookshelf, filing cabinet, whiteboard, test bench, server, big screen…), with status balloons above them.
- **Waiting for you:** a list of the sessions that need approval, a Windows notification and a red vignette; the camera moves to that room.
- **Subagents:** each one is a small character. Hover over the boss to see the team lines; a finished subagent leaves a report on the desk.
- **Stuck agent alerts:** long tool calls, unanswered prompts and error streaks, with adjustable thresholds.
- **Usage report:** tokens for today, 7 days and 30 days, a project table and a heat map; each room has a board with today's tokens and a bin that fills up with the context.
- **Token savings:** suggests `/compact` or `/clear` when the context grows, and lists stale file reads and the longest tool outputs still in it.
- **Go to terminal (Windows):** click a character to bring its terminal window to the front, or copy the resume command of a closed session.
- **Work between agents:** when a session hands work to another one, its character shows "→ target"; the character panel prepares the text for handing over a task.
- **Project boards:** phase progress from `ILERLEME.md` and the git branch; a bell on commit, a rocket on push and a celebration when a phase is done.
- **Office Gazette:** a summary of the day at 23:00, with an archive.
- **A cat, small talk, XP and 20 badges**, plus 3 sound packs (only the approval sound is on by default).
- **Archive floor:** rooms that have been empty for 14 days (adjustable) move to the Archive floor; take the lobby elevator to get there.
- **Mini window:** a small office window that stays on top (`Ctrl+Alt+O`).

## Installation

The installers are under **[Releases](../../releases/latest)**. Which file to download:

| System | File |
|---|---|
| Windows 10 / 11 | `Mesai_<version>_x64-setup.exe` (recommended) or `.msi` |
| Linux (any distribution) | `Mesai_<version>_amd64.AppImage` |
| Ubuntu / Debian | `Mesai_<version>_amd64.deb` |
| Fedora / openSUSE | `Mesai-<version>-1.x86_64.rpm` |
| macOS (Intel and Apple Silicon) | `Mesai_<version>_universal.dmg` |

[Claude Code](https://claude.com/claude-code) must be installed first; Mesai shows its sessions.

### Windows
1. Run `Mesai_<version>_x64-setup.exe`. It installs into your user folder and needs no administrator rights.
2. The file is unsigned, so Windows may say "Windows protected your PC": choose **More info → Run anyway**.
3. If WebView2 is missing on Windows 10, the installer downloads it from Microsoft (Windows 11 already has it).
4. To update, install the new version over the old one. Your data stays in `%APPDATA%\com.bahadirbalci0.mesai`.

### Linux
- **AppImage** (any distribution, no installation):
  ```bash
  chmod +x Mesai_<version>_amd64.AppImage
  ./Mesai_<version>_amd64.AppImage
  ```
  If it does not start, `libfuse2` is missing: `sudo apt install libfuse2` on Ubuntu.
- **Ubuntu / Debian:** `sudo apt install ./Mesai_<version>_amd64.deb`
- **Fedora:** `sudo dnf install ./Mesai-<version>-1.x86_64.rpm`
- Data is kept in `~/.local/share/com.bahadirbalci0.mesai`.
- The tray icon needs AppIndicator support (the "AppIndicator" extension on GNOME). On Wayland the `Ctrl+Alt+O` shortcut may not work; you can also open the mini window from the tray menu.

### macOS
1. Open `Mesai_<version>_universal.dmg` and drag **Mesai** into **Applications**.
2. The app is unsigned, so macOS blocks the first launch. Click **Open Anyway** at the bottom of **System Settings → Privacy & Security**, or run this in Terminal:
   ```bash
   xattr -dr com.apple.quarantine "/Applications/Mesai.app"
   ```
3. Data is kept in `~/Library/Application Support/com.bahadirbalci0.mesai`. Mesai runs as an icon in the menu bar.

### After installing (all systems)
1. Open the app and choose **⚙ Ayarlar → Bağlantı → Hook'ları kur…** (Settings → Connection → Install hooks). Mesai first shows the change it will make to `~/.claude/settings.json`. If you approve, it **makes a backup** and then writes it; your other settings are left alone.
2. Restart your open Claude Code sessions so that they start sending events. Mesai also works without hooks: sessions then appear with a few seconds' delay, read from the records under `~/.claude/projects`.

### Building from source
You need [Node.js](https://nodejs.org) 20+, [pnpm](https://pnpm.io), [Rust](https://rustup.rs) and [Tauri's system dependencies](https://v2.tauri.app/start/prerequisites/) (`libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf` on Linux, Xcode Command Line Tools on macOS).
```bash
pnpm install
pnpm tauri build   # installers are written to src-tauri/target/release/bundle/
pnpm tauri dev     # development mode
```

### Privacy and security

- The hook server listens only on `127.0.0.1` and requires a random token with every request.
- Hooks time out after 2 seconds. The "remove hooks on exit" option (turned on when you approve the hook installation) means Claude Code never waits while the app is closed.
- Prompt texts are kept only in an SQLite database on this computer, and events are deleted after 30 days. You can hide prompt texts in the settings.

## Development

| Command | What it does |
|---|---|
| `pnpm dev` | the interface only, in the browser (for replay mode) |
| `pnpm test` | Vitest unit tests |
| `pnpm exec playwright test` | end-to-end tests (in replay mode) |
| `cargo test` (in `src-tauri/`) | Rust tests |
| `pnpm exec playwright test --config tests/perf/playwright.perf.config.ts` | performance measurement with 30 characters |
| `pnpm tauri build` | installers for your system |
| `python tools/sprites/build.py` | rebuilds the sprite atlases ([tools/sprites](tools/sprites/README.md)) |

**Replay mode:** `http://localhost:1420/?replay=demo` plays recorded events, and `&freeze=12` stops at second 12. The visual tests and screenshots use it.

**Quiet development:** `AJAN_OFISI_QUIET=1 pnpm tauri dev --no-watch` starts the app in the tray without opening a window.

**Releasing:** run **Actions → Sürüm → Run workflow** on GitHub or push a tag such as `v0.2.0`. The files for all three systems are built and attached to a draft release, which you check and publish by hand.

The project documents are in Turkish: [design](docs/PROJE_DOKUMANI.md), [progress](docs/ILERLEME.md), [decisions](docs/KARARLAR.md).

## License and thanks

[MIT](LICENSE). Many thanks to [Fatih](https://github.com/fatihmbnn), who wrote [Ajan Ofisi](https://github.com/fatihmbnn/ajan-ofisi), the foundation of this app, and let me build on it.
