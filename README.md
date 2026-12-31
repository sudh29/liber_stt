# Liber Speech-to-Text (`liber-stt`)

<div align="center">
    <p>
        <a href="manifest.json"><img src="https://img.shields.io/badge/version-1.5.0-7f6df2?logo=obsidian" alt="Version 1.5.0"></a>
        <a href="https://obsidian.md"><img src="https://img.shields.io/badge/Obsidian-v1.13.4%2B-purple?logo=obsidian" alt="Obsidian minAppVersion: v1.13.4+"></a>
        <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a>
        <a href="https://github.com/sudh29/liber_stt/actions/workflows/lint.yml"><img src="https://github.com/sudh29/liber_stt/actions/workflows/lint.yml/badge.svg" alt="Node.js CI"></a>
        <img src="https://img.shields.io/badge/platforms-Linux%20%7C%20Android%20%7C%20iPadOS-informational" alt="Platforms: Linux | Android | iPadOS">
        <img src="https://img.shields.io/badge/TinyASR%20WASM-ABI%20v10%20%7C%20100%25%20Local-6d28d9" alt="TinyASR WASM ABI v10 | 100% Local">
        <img src="https://img.shields.io/badge/languages-38%20packs%20%7C%2075%20languages-0ea5e9" alt="Languages: 38 packs | 75 languages">
        <img src="https://img.shields.io/badge/tests-79%20passed-brightgreen" alt="Tests: 79 passed">
        <img src="https://img.shields.io/badge/coverage-90.67%25%20stmts-brightgreen" alt="Coverage: 90.67% stmts">
        <img src="https://img.shields.io/badge/toolchain-Vite%2B%20%7C%20Oxc-orange" alt="Toolchain: Vite+ | Oxc">
    </p>
    <p>A privacy-first, 100% on-device Speech-to-Text dictation and audio transcription plugin embedded directly in the Obsidian sidebar. Powered by Telegram's TinyASR running locally inside a single-threaded WebAssembly worker with zero cloud API keys, zero background telemetry, and cross-platform parity across Desktop Linux, Android, and iPadOS.</p>
    <br>
    <a href="./images/banner.svg"><img src="./images/banner.svg" alt="Liber Speech-to-Text Architecture Overview" width="850"></a>
</div>

---

## 📑 Table of Contents

- [✨ What's New in v1.5.0](#-whats-new-in-v150)
- [📱 Platform Compatibility Matrix](#-platform-compatibility-matrix)
- [🚀 Quick Start](#-quick-start)
- [📦 Installation](#-installation)
- [🌟 Key Features](#-key-features)
- [🎹 Commands and Hotkeys](#-commands-and-hotkeys)
- [🔧 Settings Configuration](#-settings-configuration)
- [🌍 Language Packs and Companion Models](#-language-packs-and-companion-models)
- [🔧 Architecture and Development](#-architecture-and-development)
- [🤝 Contributing and Feedback](#-contributing-and-feedback)
- [💖 Sponsoring and Donations](#-sponsoring-and-donations)
- [📄 License and Third-Party Notices](#-license-and-third-party-notices)

---

## ✨ What's New in v1.5.0

Liber Speech-to-Text **v1.5.0** modernizes the UI with Material 3 inspiration, eliminates bottom viewport cropping across Obsidian panes, and puts full control over audio clip storage directly inside the sidebar:

- **📐 Zero-Crop Bounded & Responsive Layout**: Constrained `.view-content.liber-stt` with `flex: 1 1 0`, `min-height: 0`, internal scrollable viewports, desktop status-bar + `env(safe-area-inset-bottom)` clearance, CSS Container Queries (`@container stt-shell (inline-size < 300px)`), and compact short-pane rules for Desktop, Android, and iPadOS.
- **🎨 Modern Material 3 Controls & Prose Transcripts**: Replaced native `<audio controls>` with custom [`AudioPlayerBar`](src/components/shared/AudioPlayerBar.tsx) (range scrubber, elapsed/duration readout, `1x`–`2x` speed cycle, quick save/download/discard actions), overrode global Obsidian button chrome on word timestamps so transcripts read as natural prose, added ambient listening aura + elevated record FAB + compact Language/Mic/Mode header strip, and added `All` / `Installed` / `Not installed` filter chips in [`ModelsView`](src/components/stt/ModelsView.tsx).
- **💾 Transparent Sidebar Audio Storage**: Privacy-first default (`Temporary` / `saveAudioClips: false`) with a one-click sidebar `Auto-save` / `Temporary` pill toggle, clickable vault `Folder:` selector backed by [`FolderSuggestModal`](src/components/modal/FolderSuggestModal.ts) + inline custom path edit, `Embed link` toggle (`![[clip.wav]]`), and explicit `Save to vault`, `Download WAV`, and `Discard audio` controls after capture.
- **🔒 Security & Integrity Hardening**: Enforces `https://`-only custom mirror URLs (blocking loopback and link-local metadata targets), guards against `.` / `..` path traversal on vault/plugin folders, bounds gzip unpacking (`160 MB` ceiling), and validates headers on `.tzf`, `.tpar`, `.onnx`, and `TLID` `.bin` models.

### Foundation (v1.0.0 Core)

Liber Speech-to-Text delivers local, private voice dictation and file transcription directly inside Obsidian without relying on external cloud endpoints:

- 🧠 **Inlined TinyASR WebAssembly Engine (ABI v10)**: Bundles compressed single-threaded `tinyasr.wasm` (SIMD128) and `tinyasr-relaxed.wasm` (Relaxed SIMD) inside `main.js`, validating hardware SIMD support automatically with zero `SharedArrayBuffer` / COOP/COEP header dependencies.
- 🎙️ **3-Tier Cross-Platform Audio Capture**: Preserves synchronous iPadOS/iOS `WKWebView` user-gesture chains and steps gracefully across `AudioWorklet` (Blob URL), `AudioWorklet` (Base64 Data URI), and `ScriptProcessorNode`, complete with 3-tap anti-aliased 16 kHz resampling and automatic silent-mic recovery.
- 🔊 **Audio Replay & Clickable Word Timestamps**: Replay recorded speech or transcribed audio clips directly inside the sidebar and click any word token to seek and highlight playback in real time.
- 📓 **1-Click Daily Note Journal Append**: Append timestamped voice transcripts (with optional embedded audio links) directly under a configurable Daily Note heading without overwriting existing content.
- 🔒 **Quota & SHA-256 Model Integrity Checks**: Verifies browser storage quotas before downloading, persists SHA-256 digests in `models-meta.json`, and offers 1-click integrity verification from the Models tab.
- 📱 **Obsidian Mobile Drawer Isolation**: Adopts [Liber Music Player's](https://github.com/sudh29/liber_music) `.liber-stt` CSS isolation and `44px × 44px` coarse-pointer touch targets so controls stay crisp inside mobile drawers.

---

## 📱 Platform Compatibility Matrix

| Platform | Runtime Engine | Audio Capture Pipeline | TinyASR WASM Target | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Linux (Desktop)** | Electron / Chromium | `AudioWorklet` (raw + silent auto-fallback) | `relaxed-simd` / `simd128` | Status bar pill toggle (`STT` / `● Dictating…`), hotkeys, drag-and-drop |
| **Android** | Android System WebView (Chromium) | `AudioWorklet` (with `ScriptProcessorNode` fallback) | `relaxed-simd` / `simd128` | Screen Wake Lock support; Obsidian `requestUrl` CORS fallback for model mirrors |
| **iPadOS / iOS** | WebKit (`WKWebView`) | `AudioWorklet` (Data URI fallback) / `ScriptProcessorNode` | `simd128` (iPadOS 16.4+) | Synchronous user-gesture `getUserMedia`; single-model RAM saver; `.m4a` Voice Memos support |

> **Why single-threaded WASM?** Obsidian Desktop and Mobile WebViews do not run under `crossOriginIsolated` headers (`SharedArrayBuffer`), so `liber-stt` runs single-threaded TinyASR WebAssembly inside an off-main-thread classic Web Worker (`TinyAsrWorkerScript`) — keeping UI scrolling smooth and avoiding worker-CSP header issues across mobile WebViews.

### Cross-Platform Manual QA Checklist

Automated CI verifies Linux CI (`ubuntu-latest`, Node `22.x` & `24.x`), happy-dom UI interactions, and real TinyASR WebAssembly worker execution. Before tagging a public release, verify these live device checks inside the Obsidian app:
- **Linux Desktop (Electron)**: Status bar pill toggling, microphone input dropdown hot-switching, drag-and-drop audio transcription, and word-timestamp seeking.
- **Android WebView**: System microphone permission prompt, Screen Wake Lock keeping the display awake during dictation, and mirror download fallback.
- **iPadOS / iOS (`WKWebView`)**: Synchronous tap-to-dictate microphone startup, Voice Memos `.m4a` import, single-model RAM mode, and mobile drawer `.liber-stt` layout/scrolling.

---

## 🚀 Quick Start

1. **Open Liber Speech-to-Text**:
   - Click the **🎙️ microphone** ribbon icon on Obsidian's left sidebar, click **STT** in the desktop status bar, or
   - Press <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>P</kbd> and run `Liber Speech-to-Text: Open speech-to-text sidebar`.
2. **Download a Local Language Pack**:
   - No models are fetched in the background on startup.
   - Click **Download required models** on the welcome banner (or open the **Models** tab) to download **Silero VAD**, **tinypar**, **tinylid**, and your language pack into `.obsidian/plugins/liber-stt/models/`.
3. **Dictate or Transcribe**:
   - Switch to **Dictate**, pick your microphone and language (or **Auto-detect**), press **Start dictation**, and watch speech stream into your active Markdown note.
   - Or open **Transcribe**, pick an audio file from your vault or drop an `.m4a`, `.mp3`, `.wav`, or `.mp4` clip directly into the sidebar.
4. **Seek & Export**:
   - Click any word in the recognized transcript to jump the sidebar `<audio>` player to that exact timestamp, or click **Daily note** / **Create note** / **Insert at cursor**.

---

## 📦 Installation

### Option 1: Obsidian42 - BRAT (Beta / Pre-Community Release)
1. Install the [BRAT plugin](https://github.com/TfTHacker/obsidian42-brat) from Obsidian Community plugins.
2. Open BRAT settings and click **Add Beta plugin**.
3. Enter repository path: `sudh29/liber_stt` (or `https://github.com/sudh29/liber_stt`).
4. Click **Add Plugin** and enable **Liber Speech-to-Text** in **Settings → Community plugins**.

### Option 2: Manual Installation
1. Download `main.js`, `manifest.json`, and `styles.css` from the [GitHub Releases](https://github.com/sudh29/liber_stt/releases) page (or build locally with `npm run build` from `dist/`).
2. Inside your vault, create `.obsidian/plugins/liber-stt/`.
3. Copy `main.js`, `manifest.json`, and `styles.css` into `<YourVault>/.obsidian/plugins/liber-stt/`.
4. Reload plugins in Obsidian **Settings → Community plugins** and toggle **Liber Speech-to-Text** on.

---

## 🌟 Key Features

### 🎙️ Live Dictation & Smart Microphone Recovery
- **3-Tier WebAudio Pipeline**: Tries `AudioWorklet` (Blob URL) → `AudioWorklet` (Base64 Data URI for `WKWebView`) → `ScriptProcessorNode`, downsampling cleanly to TinyASR's exact `16 kHz` mono `Float32Array` via `StreamingResampler16k`.
- **Microphone Device Selector & Hot-Refresh**: Switch input microphones directly in the Dictate header or refresh available devices cleanly; gracefully recovers if a selected `deviceId` triggers `OverconstrainedError`.
- **Silent-Mic Auto-Fallback & Track Monitoring**: Starts in TinyASR-matched raw capture (`auto`), automatically switches to browser audio processing if 2 seconds of silence occur, warns if silence persists, and surfaces track `ended` / `AudioContext` `interrupted` state transitions cleanly.
- **Span-Safe Editor Insertion**: Streams partial + committed text at the active Markdown cursor, supports **Live cursor streaming**, **Finalized sentences only**, or **Manual preview**, and aborts updates if concurrent manual edits alter the anchored span.

### 🔊 Interactive Audio Preview & Clickable Word Timestamps
- **In-Sidebar Media Replay**: Automatically creates safe object URLs (revoked cleanly on clear/unload) for both live microphone recordings and transcribed audio files.
- **Word-Level Seeking & Active Highlighting**: Rendered via [`TimestampedTranscript`](src/components/stt/TimestampedTranscript.tsx) — click any recognized word button to jump `<audio>.currentTime` to that word's timestamp and highlight spoken words dynamically during playback.

### 📝 PKM Integration: Context Biasing & Daily Note Append
- **Local Vocabulary Context Biasing**: [`ContextBiasService`](src/editor/ContextBiasService.ts) feeds the active Markdown note's title and headings into `tinyasr_session_set_context` / `tinyasr_file_set_context` so domain terms, people, and project names are recognized more accurately offline.
- **1-Click Daily Note Export**: [`DailyNoteExportService`](src/editor/DailyNoteExportService.ts) respects Obsidian's core Daily Notes folder setting, creates parent folders or today's `YYYY-MM-DD.md` if missing, and appends timestamped entries cleanly under your configured heading (`## 🎙️ Voice notes` by default).
- **Audio Clip Archiving & Clipboard Fallback**: Save recorded clips to a vault WAV folder (optionally embedding `![[...]]` links) and copy transcripts via `navigator.clipboard` with `execCommand` fallback.

### 📂 Offline Multi-Format File & Video Transcription
- **10 Media Formats Supported**: `.wav`, `.mp3`, `.m4a`, `.aac`, `.ogg`, `.opus`, `.flac`, `.webm`, `.mp4`, `.mov`.
- **Dual Decode Engine**: Decodes container formats via `AudioContext.decodeAudioData` + `OfflineAudioContext` resampling, backed by a pure-TypeScript RIFF PCM/Float32 WAV parser inside [`AudioFileDecoder`](src/audio/AudioFileDecoder.ts) when headless or constrained runtimes lack Web Audio nodes.
- **Vault Fuzzy Picker & Drag-and-Drop**: Select files across your vault with [`AudioFileSuggestModal`](src/components/modal/AudioFileSuggestModal.ts), drop external files onto the Transcribe zone, track live batch progress + Real-Time Factor (`RTF`), and revisit offline history entries (`history.json`).

### 🧠 TinyASR Engine, Storage Integrity & Mobile Memory Safety
- **Zero-Server-Request Startup**: Models are stored inside `.obsidian/plugins/liber-stt/models/` through Obsidian's `app.vault.adapter` (zero Node `fs`/`path` imports in `src/`) and are downloaded only on explicit user action.
- **CORS-Safe Mirror Fallback**: Streams download byte progress via `fetch()` (`Raw GitHub` → `Hugging Face` → custom mirror) and automatically falls back to Obsidian's CORS-free `requestUrl()` when WebView origins reject CDN redirects.
- **Quota & SHA-256 Verification**: Checks available quota via `navigator.storage.estimate()`, records SHA-256 hashes + exact byte sizes inside `models-meta.json`, validates TZF/TPAR headers, and provides a 1-click **Verify integrity** check in the Models tab.
- **Single-Model RAM Mode**: Unloads inactive `.tzf` weights before loading another language pack so peak WASM memory remains modest (~90–140 MB) on iPadOS and mobile WebViews.

---

## 🎹 Commands and Hotkeys

Bind any command to custom hotkeys in **Obsidian Settings → Hotkeys**:

| Command Name | Command ID | Action |
| :--- | :--- | :--- |
| **Toggle voice dictation** | `liber-stt:toggle-dictation` | Starts or stops live microphone dictation |
| **Open speech-to-text sidebar** | `liber-stt:open-view` | Opens or focuses the Liber Speech-to-Text sidebar |
| **Transcribe vault audio file** | `liber-stt:transcribe-file` | Opens the fuzzy audio file picker and transcribes locally |
| **Insert last transcript at cursor** | `liber-stt:insert-last` | Inserts the current/latest transcript into the active note |
| **Append last transcript to daily note** | `liber-stt:append-daily-note` | Appends the latest transcript under your Daily Note heading |
| **Open speech-to-text settings** | `liber-stt:open-settings` | Opens the Liber Speech-to-Text settings tab |

On Desktop, clicking (or pressing <kbd>Enter</kbd>/<kbd>Space</kbd> on) the status bar **STT** / **● Dictating…** item also toggles dictation immediately.

---

## 🔧 Settings Configuration

All settings use Obsidian 1.13+'s declarative `getSettingDefinitions()` API so every option is searchable directly in Obsidian Settings:

| Setting | Default | Description |
| :--- | :--- | :--- |
| **Default dictation language** | `en` | Language pack / dialect code or `auto` for automatic `tinylid` detection |
| **Selected TinyASR model pack** | `en-ru-uk.tzf` | Active `.tzf` acoustic/ASR pack |
| **Editor insertion mode** | `live-cursor` | `Live cursor streaming`, `Finalized sentences only`, or `Manual` |
| **Smart spacing** | `true` | Inserts spaces cleanly around existing cursor text and punctuation |
| **Trailing space** | `true` | Appends a trailing space after each finalized span |
| **Auto paragraphing** | `true` | Enables `tinypar.tpar` automatic paragraph/newline breaks |
| **Context biasing from active note** | `true` | Supplies active note title and headings to TinyASR context biasing |
| **Audio processing mode** | `auto` | `Auto (raw with silent fallback)`, `Raw`, or `Browser processed` |
| **Microphone device** | `default` | Preferred `audioinput` device ID or system default |
| **Daily note heading** | `## 🎙️ Voice notes` | Heading under which 1-click Daily Note exports are inserted |
| **Keep screen awake** | `true` | Acquires Screen Wake Lock during active dictation on supported devices |
| **Save recorded WAV clips** | `false` | Saves captured dictation audio clips automatically (`Temporary` by default; toggleable in the sidebar) |
| **Audio clips folder** | `Voice Notes` | Destination vault folder for saved WAV clips (configurable via sidebar folder picker or settings) |
| **Embed saved audio link** | `true` | Inserts `![[clip.wav]]` into Daily Notes when saved audio exists |
| **Decoding beam width** | `1` (Greedy) | `1` (fastest streaming) or `4` (highest accuracy beam search) |
| **Low CPU mode** | `false` | Reduces TinyASR inference work for slower mobile CPUs |
| **Prefer Relaxed SIMD WASM** | `true` | Uses `tinyasr-relaxed.wasm` when `WebAssembly.validate()` succeeds |
| **Single-model memory mode** | `false` | Frees previous `.tzf` model memory before loading a new model |
| **Model download mirror** | `github` | `GitHub mirror`, `Hugging Face mirror`, or `Custom mirror URL` |
| **Custom mirror URL** | `""` | Base HTTPS URL hosting `.tzf.gz` and companion TinyASR files |
| **Models subfolder** | `models` | Subfolder inside `.obsidian/plugins/liber-stt/` holding unpacked models |

---

## 🌍 Language Packs and Companion Models

`liber-stt` indexes **38 verified quantized INT4 `.tzf` language packs** (~30–38 MB compressed each) covering **75 language/script codes** (including English, Russian, Ukrainian, Spanish, Italian, Portuguese, French, German, Chinese, Japanese, Korean, Hindi, Marathi, Urdu, Arabic + 11 dialects, Indonesian, Malay, Turkish, Azerbaijani, Vietnamese, Polish, Czech, Slovak, Dutch, Nordic languages, Balkan languages, Bengali, Tamil/Telugu/Kannada/Malayalam, Persian, Hebrew, Thai, Uzbek, Kazakh, Khmer, and more), alongside 3 compact helper files:

- `silero_vad.onnx` (~1.9 MB) — Voice Activity Detection
- `tinypar.tpar` (~0.7 MB) — Automatic paragraph segmentation
- `tinylid.bin` (~3.9 MB) — Offline spoken language identification

Browse, search, download, delete, import locally, or verify SHA-256 checksums for any pack inside the sidebar **Models** tab.

---

## 🔧 Architecture and Development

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
3. **Obsidian Editor & Services ([`src/editor/`](src/editor/index.ts), [`src/services/`](src/services/index.ts))**: `EditorIntegrationService`, `DailyNoteExportService`, `ContextBiasService`, `TranscriptFormatter`, `DictationController`, `DictationHistoryService`, `WakeLockService`, `ViewSetupService`.
4. **UI & Settings ([`src/views/`](src/views/SttSidebarView.ts), [`src/components/`](src/components/index.ts), [`src/settings/`](src/settings/SettingTab.ts))**: `SttSidebarView`, `SttRoot`, `DictationView`, `TranscribeView`, `ModelsView`, `AudioPlayerBar`, `TimestampedTranscript`, `ConfirmModal`, `AudioFileSuggestModal`, `FolderSuggestModal`, `SttSettingTab`.

### Prerequisites
- Node.js **22.x** or **24.x** (`vite-plus` requires `^22.18.0 || ^24.11.0 || >=26.0.0`)
- npm package manager

### Commands

```bash
# Clone repository
git clone https://github.com/sudh29/liber_stt.git
cd liber_stt

# Install dependencies
npm install

# (Optional) Configure vault path for automatic local dev deployment
cp .env.example .env
# Edit .env and set VAULT_PATH=/path/to/your/obsidian/vault

# Start live dev watch & vault deployment
npm run dev

# Lint with Vite+ (vp lint) and ESLint (eslint-plugin-obsidianmd)
npm run lint

# Strict TypeScript typecheck
npx tsc --noEmit -skipLibCheck

# Run full Vitest suite with V8 coverage thresholds
npm run test:coverage

# Build production bundle (dist/ & root) and run bundle size audit
npm run build
```

### Tech Stack
- **Language**: TypeScript 5.8+ (`strictNullChecks`, `noImplicitAny`, `noUncheckedIndexedAccess`)
- **UI Framework**: React 18 & scoped CSS isolation (`.liber-stt`)
- **Toolchain & Linter**: **Vite+** (`vp`) + **ESLint 9** (`eslint-plugin-obsidianmd`)
- **Test Runner**: **Vitest 5** via `vp test run --coverage` (**17 suites, 79 passing tests**, **90.67%** statements / **76.30%** branches / **87.58%** functions / **92.71%** lines, plus real `node:worker_threads` + `tinyasr.wasm` verification)
- **Bundler & Size Guard**: **esbuild** compressing inlined WASM (~1.03 MB `main.js` / 2.00 MB limit, ~24.50 KB `styles.css` / 120 KB limit) audited by [`check-bundle-size.mjs`](scripts/check-bundle-size.mjs)

---

## 🤝 Contributing and Feedback

Contributions, bug reports, and device compatibility reports are warmly welcome!

- 🐛 **Report a Bug**: [Open an issue on GitHub](https://github.com/sudh29/liber_stt/issues/new) with reproduction steps, OS/device, and Obsidian version.
- 💡 **Request a Feature**: [Open a feature request](https://github.com/sudh29/liber_stt/issues/new) describing your dictation or PKM workflow.
- 💬 **Discussions & Questions**: Join discussions on [GitHub Discussions](https://github.com/sudh29/liber_stt/discussions).
- 🔧 **Engineering Rules**: Check [AGENTS.md](AGENTS.md) before modifying `src/` to preserve mobile compatibility and zero-startup-network guarantees.

---

## 💖 Sponsoring and Donations

Liber Speech-to-Text is free and open-source software built for privacy-conscious Obsidian users. If this plugin improves your writing and note-taking workflow, consider supporting development:

- 🌟 **[Sponsor on GitHub Sponsors](https://github.com/sponsors/sudh29)**
- ⭐ Star the repository on GitHub to help others discover it!

---

## 📄 License and Third-Party Notices

- **Plugin Source Code**: [MIT License](LICENSE)
- **TinyASR Engine & WASM**: [dkaraush/tinyasr](https://github.com/dkaraush/tinyasr) & [TelegramMessenger/TinyASR](https://huggingface.co/TelegramMessenger/TinyASR) — Apache License 2.0
- **Silero VAD**: [snakers4/silero-vad](https://github.com/snakers4/silero-vad) — MIT License
- **Architecture Reference**: Inspired by [Liber Music Player](https://github.com/sudh29/liber_music)
- Full license texts and bundled WASM attributions: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
