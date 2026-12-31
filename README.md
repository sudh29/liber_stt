# Liber Speech-to-Text (`liber-stt`)

Cross-platform, 100% on-device speech-to-text dictation and audio transcription plugin for **Obsidian**, powered by **Telegram TinyASR** (`dkaraush/tinyasr` / `TelegramMessenger/TinyASR`).

Speak naturally on **Linux**, **Android**, and **iPadOS** to stream recognized speech directly into your Markdown notes with zero cloud API costs and complete audio privacy.

---

## Architecture

`liber-stt` separates speech recognition into four modular layers with a shared TypeScript core and platform-aware adapters:

1. **Microphone & Audio Capture (`src/audio/`)**
   - `AudioCaptureAdapter`: Captures microphone input on user gesture (required by iPadOS/iOS WKWebView) and resamples to TinyASR's required **16 kHz mono `Float32Array`** via a 3-tap anti-aliased linear resampler (`StreamingResampler16k`).
   - Supports **microphone device selection & hot-refresh** (`enumerateDevices`, automatic retry without stale `deviceId` on `OverconstrainedError`) and monitors track/context interruptions (`ended` / `interrupted` state recovery).
   - 3-tier WebAudio capture pipeline: `AudioWorklet` (Blob URL) → `AudioWorklet` (Base64 Data URI fallback for WKWebView) → `ScriptProcessorNode` fallback.
   - Automatic silent-microphone recovery: starts in raw capture mode (matching TinyASR training), automatically falls back to processed browser audio if silence persists, and warns if audio stays silent.
   - `AudioFileDecoder`: Decodes vault/external audio and video files (`.wav`, `.mp3`, `.m4a`, `.aac`, `.ogg`, `.opus`, `.flac`, `.webm`, `.mp4`, `.mov`) via `AudioContext.decodeAudioData` + `OfflineAudioContext`, with a pure-TypeScript RIFF WAV fallback.

2. **TinyASR WebAssembly Inference & Model Storage (`src/inference/`)**
   - **Bundled WASM Engine**: Bundles compressed single-threaded `tinyasr.wasm` (SIMD128) and `tinyasr-relaxed.wasm` (Relaxed SIMD) from `dkaraush/tinyasr` (Apache 2.0) directly inside `main.js`. At runtime, `WebAssembly.validate()` selects the fastest supported binary automatically.
   - **Off-Main-Thread Worker**: Runs `TinyAsrWorkerScript` inside a Web Worker so Obsidian typing and scrolling stay smooth during live dictation and file transcription (with an in-process WASM fallback for headless environments).
   - **On-Device Model Packs**: `ModelStorageService` manages quantized INT4 `.tzf` language packs (~30–39 MB each covering 75 languages/script variants), **Silero VAD** (`silero_vad.onnx`, ~1.9 MB), **tinypar** (`tinypar.tpar`, ~0.7 MB paragraphing), and **tinylid** (`tinylid.bin`, ~3.9 MB auto-language ID) inside `.obsidian/plugins/liber-stt/models/` via `app.vault.adapter` (no Node `fs` APIs, full mobile compatibility).
   - **Quota & SHA-256 Integrity Verification**: Checks available browser storage via `navigator.storage.estimate()` before downloading models, records SHA-256 digests + byte sizes in `models-meta.json`, and provides one-click **Verify integrity** checks in the Models tab to detect corrupt or truncated packs.
   - Models are **never** downloaded silently on startup — downloads occur only when you click Download or import local files manually.

3. **Obsidian Editor Integration & Export (`src/editor/`, `src/services/`)**
   - `EditorIntegrationService`: Supports **live cursor streaming**, **finalized sentence-only insertion**, and **manual sidebar preview**.
   - Preserves existing note content and undo history, anchors to the active Markdown cursor, and checks span integrity before updating so concurrent manual edits are never overwritten.
   - `DailyNoteExportService`: One-click **Daily note** append adds timestamped transcripts (with optional embedded audio links) under a configurable heading (`## 🎙️ Voice notes` by default), respecting Obsidian's Daily Notes folder setting and creating parent folders or today's note when needed.
   - `ContextBiasService`: Passes active note title and headings to `tinyasr_session_set_context` to improve recognition of note-specific names and terminology locally.
   - `WakeLockService`: Prevents mobile/iPadOS displays from sleeping during long dictation sessions.

4. **Cross-Platform UI & Commands (`src/components/`, `src/views/`, `src/settings/`)**
   - Isolated `.liber-stt` sidebar shell and `.workspace-drawer` CSS rules inspired by `liber_music`, with `44px × 44px` touch targets on coarse-pointer devices.
   - **Interactive Audio Preview & Clickable Word Timestamps** (`TimestampedTranscript`): Replay captured dictation or transcribed audio files in-sidebar and click any recognized word to seek and highlight playback in real time.
   - Declarative Obsidian 1.13+ `getSettingDefinitions()` settings tab integrated with Obsidian settings search (including microphone selection and Daily Note heading settings).

---

## Verified Platform Compatibility Matrix

| Platform | Runtime Engine | Audio Pipeline | TinyASR WASM Support | Notes |
| --- | --- | --- | --- | --- |
| **Linux (Desktop)** | Electron / Chromium | `AudioWorklet` (raw + silent auto-fallback) | `relaxed-simd` / `simd128` | Full desktop status bar pill, hotkeys, and file drop |
| **Android** | Android System WebView (Chromium) | `AudioWorklet` (with `ScriptProcessorNode` fallback) | `relaxed-simd` / `simd128` | Requires Obsidian Android microphone permission; Wake Lock supported |
| **iPadOS / iOS** | WebKit (`WKWebView`) | `AudioWorklet` (Data URI fallback) / `ScriptProcessorNode` | `simd128` (iPadOS 16.4+) | Preserves synchronous user gesture for `getUserMedia`; single-model RAM saver keeps WASM ~90–140 MB; file transcription supports Voice Memos `.m4a` / `.wav` |

> **Why single-threaded WASM?** Obsidian Desktop and Mobile webviews do not expose `crossOriginIsolated` / `SharedArrayBuffer` headers, so `liber-stt` runs single-threaded `tinyasr.wasm` / `tinyasr-relaxed.wasm` inside a dedicated Web Worker (achieving tens of times faster than real-time decoding without COOP/COEP headers).

---

## Commands

- **Toggle voice dictation** (`liber-stt:toggle-dictation`)
- **Open speech-to-text sidebar** (`liber-stt:open-view`)
- **Transcribe vault audio file** (`liber-stt:transcribe-file`)
- **Insert last transcript at cursor** (`liber-stt:insert-last`)
- **Append last transcript to daily note** (`liber-stt:append-daily-note`)
- **Open speech-to-text settings** (`liber-stt:open-settings`)

---

## Cross-Platform Manual QA Checklist

Before tagging a mobile/desktop release, validate these manual device checks in Obsidian:
- **Linux Desktop (Electron)**: Verify status bar pill toggling, microphone device dropdown hot-switch, drag-and-drop file transcription, and clickable word seeking.
- **Android WebView**: Verify system microphone permission prompt, screen wake-lock behavior during dictation, and CORS fallback downloads when CDN headers restrict `fetch`.
- **iPadOS / iOS (`WKWebView`)**: Verify synchronous user-gesture `getUserMedia`, Voice Memos `.m4a` import & file transcription, single-model RAM mode, and mobile drawer `.liber-stt` scrolling/touch target layout (`44px × 44px`).

---

## Development

```bash
npm install
npm run lint
npx tsc --noEmit -skipLibCheck
npm run test:coverage
npm run build
```

For local vault deployment, copy `.env.example` to `.env` and set `VAULT_PATH=/path/to/your/vault`, then run `npm run dev` or `npm run build`.

---

## Credits & Licenses

- **Plugin Code**: MIT License (`LICENSE`)
- **TinyASR**: [dkaraush/tinyasr](https://github.com/dkaraush/tinyasr) & [TelegramMessenger/TinyASR](https://huggingface.co/TelegramMessenger/TinyASR) — Apache License 2.0
- **Silero VAD**: [snakers4/silero-vad](https://github.com/snakers4/silero-vad) — MIT License
- **Architecture Reference**: Inspired by [Liber Music Player](https://github.com/sudh29/liber_music)
