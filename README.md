# Liber Voice

<div align="center">
    <p>
        <a href="manifest.json"><img src="https://img.shields.io/badge/version-1.5.7-7f6df2?logo=obsidian" alt="Version 1.5.7"></a>
        <a href="https://obsidian.md"><img src="https://img.shields.io/badge/Obsidian-v1.13.4%2B-purple?logo=obsidian" alt="Obsidian minAppVersion: v1.13.4+"></a>
        <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a>
        <a href="https://github.com/sudh29/liber_voice/actions/workflows/lint.yml"><img src="https://github.com/sudh29/liber_voice/actions/workflows/lint.yml/badge.svg" alt="Node.js CI"></a>
        <img src="https://img.shields.io/badge/platforms-Linux%20%7C%20Android%20%7C%20iPadOS-informational" alt="Platforms: Linux | Android | iPadOS">
        <img src="https://img.shields.io/badge/TinyASR%20WASM-100%25%20Local-6d28d9" alt="TinyASR WASM | 100% Local">
    </p>
    <p>A privacy-first, 100% on-device <strong>speech-to-text (STT)</strong> dictation and audio transcription plugin for Obsidian. Powered by Telegram's TinyASR running locally inside a single-threaded WebAssembly worker with zero cloud API keys, zero background telemetry, and offline parity across Desktop Linux, Android, and iPadOS.</p>
    <br>
    <a href="./images/banner%20(1).svg"><img src="./images/banner%20(1).svg" alt="Liber Voice Architecture Overview" width="850"></a>
</div>

---

## 📸 Preview

<div align="center">
    <a href="./images/screenshot.png"><img src="./images/screenshot.png" alt="Liber Voice running inside Obsidian Desktop sidebar with live dictation, Material 3 audio player, and vault storage controls" width="850"></a>
    <p><em><strong>Desktop (Linux)</strong> — prose transcript preview, custom Material 3 audio player, vault storage controls, and compact pill actions.</em></p>
    <br>
    <table>
        <tr>
            <td align="center" valign="top" width="66%">
                <a href="./images/screenshot-ipad.jpg"><img src="./images/screenshot-ipad.jpg" alt="Liber Voice running offline in Airplane Mode on iPadOS Obsidian sidebar with active word highlight during playback" width="520"></a>
                <br>
                <em><strong>iPadOS (Airplane Mode / 100% Offline)</strong> — sidebar dictation, word-level playback highlight, and Material 3 audio bar.</em>
            </td>
            <td align="center" valign="top" width="34%">
                <a href="./images/screenshot-mobile.jpg"><img src="./images/screenshot-mobile.jpg" alt="Liber Voice running offline in Airplane Mode in the Obsidian mobile drawer" width="230"></a>
                <br>
                <em><strong>Mobile (Airplane Mode / 100% Offline)</strong> — responsive drawer layout and touch-friendly controls.</em>
            </td>
        </tr>
    </table>
</div>

---

## 📑 Table of Contents

- [🚀 Quick Start](#-quick-start)
- [📦 Installation](#-installation)
- [✨ Highlights](#-highlights)
- [🎹 Commands and Hotkeys](#-commands-and-hotkeys)
- [🔒 Privacy & Permissions](#-privacy--permissions)
- [📱 Platform Compatibility](#-platform-compatibility)
- [🔧 Settings Reference](#-settings-reference)
- [🌍 Language Packs & Models](#-language-packs--models)
- [🛠️ Troubleshooting](#️-troubleshooting)
- [🔧 Architecture & Development](#-architecture--development)
- [🤝 Contributing & Sponsoring](#-contributing--sponsoring)
- [📄 License & Notices](#-license--notices)

---

## 🚀 Quick Start

1. **Open Liber Voice**: Click the **microphone** ribbon icon, click **`Voice`** in the desktop status bar, or press <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>P</kbd> and run `Liber Voice: Open voice sidebar`.
2. **Download a Local Language Pack** *(only on explicit user action)*: Click **Download required models** (or open the **Models** tab) to fetch **Silero VAD**, **tinypar**, **tinylid**, and your language pack into `.obsidian/plugins/liber-stt/models/`.
3. **Dictate or Transcribe**:
   - **Directly in your note**: Place your cursor in any Markdown note and run `Liber Voice: Dictate directly in active note` to stream text live at the cursor without opening the side panel.
   - **In the side panel**: Run `Liber Voice: Dictate in side panel` to preview, edit words inline, replay audio, and choose when to insert.
   - **From a file**: Open the **Transcribe** tab to pick a vault file or drop an `.m4a`, `.mp3`, `.wav`, or `.mp4` clip.
4. **Seek & Export**: Click any word to jump playback to that timestamp, then use **Insert**, **Daily note**, **New note**, or **Copy**.

---

## 📦 Installation

### Option 1: Obsidian42 - BRAT
1. Install [BRAT](https://github.com/TfTHacker/obsidian42-brat) from Obsidian Community plugins.
2. Open BRAT settings → **Add Beta plugin**.
3. Enter `sudh29/liber_voice` and click **Add Plugin**.
4. Enable **Liber Voice** in **Settings → Community plugins**.

### Option 2: Manual Installation
1. Download `main.js`, `manifest.json`, and `styles.css` from [GitHub Releases](https://github.com/sudh29/liber_voice/releases) (or run `npm run build` and grab them from `dist/`).
2. Create `<YourVault>/.obsidian/plugins/liber-stt/` and copy those three files into it.
3. Reload plugins in **Settings → Community plugins** and enable **Liber Voice**.

---

## ✨ Highlights

> See [CHANGELOG.md](CHANGELOG.md) for full release history (latest: **v1.5.7**).

- **Separate Dictation Targets**: Choose `Dictate directly in active note` (live cursor streaming, side panel closed), `Dictate in side panel` (safe preview without editing the note), or `Toggle voice dictation` (uses your saved default mode)—without overwriting saved settings.
- **Pause and Resume**: Pause microphone processing without ending the current TinyASR session, resume the same recording, or stop to finalize it before starting a new recording.
- **100% On-Device TinyASR WASM (ABI v10)**: Inlined single-threaded `tinyasr.wasm` (SIMD128) and `tinyasr-relaxed.wasm` (Relaxed SIMD) with zero `SharedArrayBuffer` / COOP/COEP dependencies.
- **3-Tier Cross-Platform Audio Capture**: Preserves synchronous iPadOS/iOS `WKWebView` user-gesture chains and falls back cleanly across `AudioWorklet` (Blob URL), `AudioWorklet` (Base64 Data URI), and `ScriptProcessorNode`, with 16 kHz anti-aliased resampling and silent-mic auto-fallback.
- **Inline Word & Transcript Editing**: Click any committed word while dictating (or click **Edit**) to fix typos, split/remove words, and sync corrections directly into your active note and history.
- **Material 3 Audio Player & Transparent Storage**: Custom [`AudioPlayerBar`](src/components/shared/AudioPlayerBar.tsx) with scrubbing, `1x`–`2x` speed cycling, and clickable word-timestamp seeking via [`TimestampedTranscript`](src/components/stt/TimestampedTranscript.tsx). Recordings default to **Temporary** (`saveAudioClips: false`) with one-click `Save to vault`, `Download WAV`, and `Discard audio` controls plus a clickable `Folder:` picker.
- **PKM Integration**: Active-note heading/title context biasing ([`ContextBiasService`](src/editor/ContextBiasService.ts)), 1-click Daily Note append ([`DailyNoteExportService`](src/editor/DailyNoteExportService.ts)), and span-safe conflict detection if you edit a note mid-dictation.
- **10 Media Formats Offline**: `.wav`, `.mp3`, `.m4a`, `.aac`, `.ogg`, `.opus`, `.flac`, `.webm`, `.mp4`, `.mov` with vault fuzzy picker, drag-and-drop, RTF readout, and local history (`history.json`).
- **Security & Integrity Hardening**: HTTPS-only custom mirrors (blocking local/private/reserved hosts and redirects), `.` / `..` path-traversal guards, bounded model downloads and gzip unpacking (`160 MiB` ceilings), storage quota checks, header validation, upstream-pinned TinyASR runtime SHA-256 checks, and installed-file SHA-256 verification (`models-meta.json`).

---

## 🎹 Commands and Hotkeys

Bind any command to custom hotkeys in **Obsidian Settings → Hotkeys**:

| Command Name | Command ID | Action |
| :--- | :--- | :--- |
| **Toggle voice dictation** | `liber-stt:toggle-dictation` | Starts or stops live dictation using your saved default mode |
| **Dictate directly in active note** | `liber-stt:dictate-to-cursor` | Streams dictation directly at the active Markdown cursor (keeps side panel closed) |
| **Dictate in side panel** | `liber-stt:dictate-in-sidebar` | Opens the side panel and dictates into the preview without editing the note |
| **Open voice sidebar** | `liber-stt:open-view` | Opens or focuses the Liber Voice sidebar |
| **Transcribe vault audio file** | `liber-stt:transcribe-file` | Opens the fuzzy audio file picker and transcribes locally |
| **Insert last transcript at cursor** | `liber-stt:insert-last` | Inserts the current/latest transcript into the active note |
| **Append last transcript to daily note** | `liber-stt:append-daily-note` | Appends the latest transcript under your Daily Note heading |
| **Open voice settings** | `liber-stt:open-settings` | Opens the Liber Voice settings tab |

On Desktop, clicking (or pressing <kbd>Enter</kbd>/<kbd>Space</kbd> on) the status bar **`Voice`** item toggles dictation and shows `● Dictating → Note` or `● Dictating (Panel)` while active.

---

## 🔒 Privacy & Permissions

- **Zero background network requests**: Nothing is downloaded on startup; models are fetched only when you explicitly click download.
- **Local-only inference**: Microphone audio and media files are processed strictly on-device in WebAssembly and never leave Obsidian.
- **Vault file paths**: The audio picker ([`VaultAudioPathModal`](src/components/modal/VaultAudioPathModal.ts)) resolves only the path you enter (or the supported active file path it pre-fills); it does not enumerate vault files or folders. Audio contents are read only after you select a file, and paths/audio stay on-device. The recordings-folder picker uses only suggested/current paths and does not enumerate the vault.
- **No programmatic clipboard access**: Transcript actions open a selected, read-only text field. You must use your platform copy shortcut or text-selection menu; Liber Voice does not read clipboard contents or write to the clipboard directly.

---

## 📱 Platform Compatibility

| Platform | Runtime Engine | Audio Capture Pipeline | TinyASR WASM Target | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Linux (Desktop)** | Electron / Chromium | `AudioWorklet` (raw + silent auto-fallback) | `relaxed-simd` / `simd128` | Status bar pill (`Voice` / `● Dictating…`), hotkeys, drag-and-drop |
| **Android** | Android System WebView | `AudioWorklet` (with `ScriptProcessorNode` fallback) | `relaxed-simd` / `simd128` | Wake Lock support; Obsidian `requestUrl` CORS fallback for mirrors |
| **iPadOS / iOS** | WebKit (`WKWebView`) | `AudioWorklet` (Data URI fallback) / `ScriptProcessorNode` | `simd128` (iPadOS 16.4+) | Synchronous user-gesture `getUserMedia`; single-model RAM saver; `.m4a` Voice Memos |

> **Why single-threaded WASM?** Obsidian Desktop and Mobile WebViews do not run under `crossOriginIsolated` headers (`SharedArrayBuffer`), so `liber-stt` runs single-threaded TinyASR inside an off-main-thread classic Web Worker (`TinyAsrWorkerScript`) to keep scrolling smooth and avoid CSP issues.

### Manual QA Checklist (Before Tagging a Release)
- **Linux Desktop**: Status bar toggle, pause/resume then stop-to-finalize, mic dropdown hot-switch, drag-and-drop transcription, and word-timestamp seeking.
- **Android**: Mic permission prompt, pause/resume, Wake Lock during active dictation, and mirror download fallback.
- **iPadOS / iOS**: Synchronous tap-to-dictate, pause/resume, Voice Memos `.m4a` import, single-model RAM mode, and mobile drawer scrolling.

---

## 🔧 Settings Reference

All settings use Obsidian 1.13+'s declarative `getSettingDefinitions()` API so every option is searchable in Settings:

| Setting | Default | Description |
| :--- | :--- | :--- |
| **Default language** | `en` | Language pack / dialect code or `auto` for `tinylid` auto-detection |
| **Preferred language pack** | `en-ru-uk.tzf` | Active `.tzf` acoustic/ASR model pack |
| **Insertion mode** | `live-cursor` | `Live cursor streaming`, `Finalized sentences only`, or `Manual` |
| **Smart leading space** | `true` | Inserts spaces cleanly around existing cursor text and punctuation |
| **Trailing space** | `true` | Appends a trailing space after finalized insertions |
| **Automatic paragraph splitting** | `true` | Enables `tinypar.tpar` paragraph/newline breaks |
| **Active note context biasing** | `true` | Hints TinyASR with the active note title and headings |
| **Microphone processing mode** | `auto` | `Auto (raw with silent fallback)`, `Raw`, or `Browser processed` |
| **Microphone input device** | `default` | Preferred `audioinput` device ID or system default |
| **Daily note heading** | `## 🎙️ Voice notes` | Heading under which Daily Note exports are appended |
| **Keep screen awake** | `true` | Uses Screen Wake Lock during active dictation on supported devices |
| **Save recorded WAV clips** | `false` | Auto-saves captured audio (`Temporary` by default; toggleable in sidebar) |
| **Recordings folder** | `Voice Notes` | Vault folder for saved WAV clips |
| **Embed audio link in note** | `true` | Inserts `![[clip.wav]]` when saved audio exists |
| **Second-pass decoding accuracy** | `1` (Greedy) | `1` (fastest streaming) or `4` (highest accuracy beam search) |
| **Low-CPU streaming mode** | `false` | Reduces streaming CPU usage on slower mobile devices |
| **Prefer Relaxed SIMD WASM** | `true` | Uses `tinyasr-relaxed.wasm` when validated by `WebAssembly.validate()` |
| **Single-model memory saver** | `true` | Unloads the previous `.tzf` pack before loading another (~90–140 MB RAM) |
| **Model download source** | `github` | `GitHub mirror`, `Hugging Face mirror`, or `Custom mirror URL` |
| **Custom mirror URL** | `""` | Public HTTPS base URL; the server must allow browser CORS and not redirect |
| **Model storage subfolder** | `models` | Subfolder inside `.obsidian/plugins/liber-stt/` holding unpacked models |

---

## 🌍 Language Packs & Models

`liber-stt` indexes **38 verified quantized INT4 `.tzf` language packs** (~30–38 MB compressed each) covering **75 language/script codes** (English, Russian, Ukrainian, Spanish, Italian, Portuguese, French, German, Chinese, Japanese, Korean, Hindi, Marathi, Urdu, Arabic + 11 dialects, Indonesian, Malay, Turkish, Azerbaijani, Vietnamese, Polish, Czech, Slovak, Dutch, Nordic languages, Balkan languages, Bengali, Tamil/Telugu/Kannada/Malayalam, Persian, Hebrew, Thai, Uzbek, Kazakh, Khmer, and more), alongside 3 compact helpers:

- `silero_vad.onnx` (~1.9 MB) — Voice Activity Detection
- `tinypar.tpar` (~0.7 MB) — Automatic paragraph segmentation
- `tinylid.bin` (~3.9 MB) — Offline spoken language identification

Browse, search, download, delete, import locally, or verify SHA-256 checksums inside the sidebar **Models** tab.

---

## 🛠️ Troubleshooting

- **Microphone access denied (iPadOS / Android)**: Open system **Settings → Obsidian → Microphone** and allow access, then reload Obsidian.
- **No audio detected / silent mic**: Leave **Microphone processing mode** on `Auto` (automatically falls back from raw to browser-processed capture after 2 seconds of silence), or pick another input device in the Dictate header.
- **Model download fails or is slow**: Switch **Model download source** between **GitHub mirror** and **Hugging Face mirror** (or import locally downloaded files in the **Models** tab).
- **Corrupted model warning**: Open the **Models** tab, click **Verify integrity**, delete the flagged file, and re-download it.
- **Dictation stopped writing to my note**: If you edited the note or switched files mid-dictation, conflict protection pauses editor updates and preserves the full transcript safely in the sidebar.

---

## 🔧 Architecture & Development

```mermaid
flowchart LR
    A["Microphone / Media File"] --> B["src/audio/\nResampler & AudioCaptureAdapter\nAudioFileDecoder & Capabilities"]
    B -->|"16 kHz Mono Float32Array"| C["src/inference/\nTinyAsrWorkerScript & WASM\nModelStorageService"]
    C -->|"Words + Timestamps + LID"| D["src/services/ & src/editor/\nDictationController & EditorIntegration\nContextBias & DailyNoteExport"]
    D --> E["src/components/ & src/views/\nSttSidebarView & SttRoot\nDictation · Transcribe · Models"]
```

### Architecture Layers
1. **Microphone & Audio Capture ([`src/audio/`](src/audio/index.ts))**: `PlatformCapabilities`, `Resampler`, `AudioCaptureAdapter`, `AudioFileDecoder`.
2. **TinyASR WASM & Storage ([`src/inference/`](src/inference/index.ts))**: `TinyAsrWasmBindings`, `TinyAsrWorkerScript`, `TinyAsrEngine`, `ModelStorageService`.
3. **Editor, Services & Utils ([`src/editor/`](src/editor/index.ts), [`src/services/`](src/services/index.ts), [`src/utils/`](src/utils/path.ts))**: `EditorIntegrationService`, `DailyNoteExportService`, `ContextBiasService`, `TranscriptFormatter`, `DictationController`, `DictationAudioSession`, `ModelLibraryService`, `DictationHistoryService`, `WakeLockService`, `ViewSetupService`, `path.ts`, `gzip.ts`.
4. **UI & Settings ([`src/views/`](src/views/SttSidebarView.ts), [`src/components/`](src/components/index.ts), [`src/settings/`](src/settings/SettingTab.ts))**: `SttSidebarView`, `SttRoot`, `DictationView`, `TranscribeView`, `ModelsView`, `AudioPlayerBar`, `TimestampedTranscript`, `ConfirmModal`, `VaultAudioPathModal`, `FolderSuggestModal`, `SttSettingTab`.

### Commands

```bash
git clone https://github.com/sudh29/liber_voice.git
cd liber_voice
npm install

# Optional: configure vault path for auto-deploy
cp .env.example .env

npm run dev                  # Live dev watch & vault deploy
npm run lint                 # Vite+ lint + ESLint (eslint-plugin-obsidianmd)
npx tsc --noEmit -skipLibCheck
npm run test:coverage        # Vitest suite with V8 coverage
npm run build                # Production bundle (dist/ & root) + size audit
```

### Tech Stack
- **Language**: TypeScript 5.8+ (`strictNullChecks`, `noImplicitAny`, `noUncheckedIndexedAccess`)
- **UI**: React 18 & scoped CSS isolation (`.liber-voice`)
- **Toolchain & Linter**: **Vite+** (`vp`) + **ESLint 9** (`eslint-plugin-obsidianmd`)
- **Tests**: **Vitest 5**, including worker-thread and TinyASR WASM verification. CI enforces the coverage thresholds configured in [`vite.config.ts`](vite.config.ts), so test counts and percentages are taken from the current run instead of duplicated here.
- **Bundler**: **esbuild** with production distribution size and asset-integrity ceilings enforced by [`check-bundle-size.mjs`](scripts/check-bundle-size.mjs); generated bundle sizes are intentionally not hard-coded in this document.

---

## 🤝 Contributing & Sponsoring

- 🐛 **Report a Bug / Request a Feature**: [Open an issue](https://github.com/sudh29/liber_voice/issues/new)
- 💬 **Discussions**: [GitHub Discussions](https://github.com/sudh29/liber_voice/discussions)
- 🔧 **Engineering Rules**: Read [AGENTS.md](AGENTS.md) before modifying `src/`.
- 💖 **Support Development**: [Sponsor on GitHub Sponsors](https://github.com/sponsors/sudh29) or star the repo!

---

## 📄 License & Notices

- **Plugin Source Code**: [MIT License](LICENSE)
- **TinyASR Engine & WASM**: [dkaraush/tinyasr](https://github.com/dkaraush/tinyasr) & [TelegramMessenger/TinyASR](https://huggingface.co/TelegramMessenger/TinyASR) — Apache License 2.0
- **Silero VAD**: [snakers4/silero-vad](https://github.com/snakers4/silero-vad) — MIT License
- **Architecture Reference**: Inspired by [Liber Music Player](https://github.com/sudh29/liber_music)
- Full attributions: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
