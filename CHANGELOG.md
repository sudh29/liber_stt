# Changelog

All notable changes to **Liber Voice** (`liber-stt`) are documented in this file.

## [1.5.7] - 2027-01-02
- **Clipboard privacy**: Removed browser clipboard APIs and the legacy copy fallback; transcript copy now uses a selected, read-only field and requires a user-initiated platform copy action.
- **Pinned TinyASR runtime integrity**: Verify the 38 language packs plus TinyLID and TinyPAR against upstream SHA-256 digests before installation.
- **Bounded model downloads**: Cap model responses at 160 MiB and use a preallocated/growing stream buffer to avoid the previous chunks-plus-merged memory peak.
- **Custom mirror hardening**: Reject local/private/reserved hosts and redirects; custom mirrors must support browser CORS.
- **Dictation hot-path optimization**: Track captured samples incrementally so meter updates no longer scan every recorded chunk.

## [1.5.6] - 2027-01-02
- **Pause/resume regression coverage**: Verified the pause and resume controls keep the current recording and TinyASR session alive until Stop finalizes it.

## [1.5.5] - 2027-01-01
- **Controller decomposition**: Extracted WAV clip storage and preview lifecycle, transcript reduction/editing, and TinyLID checkpoint coordination into focused services without changing the controller facade.
- **Test suite organization**: Split view coverage into focused Dictation, Transcribe/Models, and Sidebar suites; retained at least 95% statement coverage and removed React `act(...)` warnings from the lifecycle test.
- **Contributor experience**: Added contribution guidance and GitHub issue/pull request templates.
- **Scoped privacy access**: Removed whole-vault file and folder enumeration; the audio picker resolves only the path you provide, and transcript copy remains write-only after an explicit click.
- **Pause and resume dictation**: Pause mic processing and resume the same TinyASR session, or stop to finalize before starting a fresh recording.

## [1.5.4] - 2026-12-31
- **Separate `Ctrl+P` dictation targets**: Added `Dictate directly in active note` (`liber-stt:dictate-to-cursor`) and `Dictate in side panel` (`liber-stt:dictate-in-sidebar`) with per-session mode overrides, status bar target labels (`● Dictating → Note` / `● Dictating (Panel)`), mid-session conflict notices, and automatic Models tab fallback when models are missing.
- **Speech-to-Text (STT) tagline & registry alignment**: Updated the plugin description, README tagline, and banner to highlight on-device speech-to-text (STT) while keeping display name **Liber Voice** and plugin ID **`liber-stt`** aligned with Obsidian Community Plugins.
- **Cross-platform offline screenshots**: Added iPadOS and mobile Airplane Mode screenshots to the README preview.

## [1.5.3] - 2026-12-31
- **CSS compatibility fix**: Replaced `text-decoration` shorthand on inline editable transcript words with a universally supported dotted bottom border to clear the Obsidian 1.11.4 CSS lint warning.

## [1.5.2] - 2026-12-31
- **Manifest & README alignment**: Matched the README title exactly to `manifest.json` (`Liber Voice`), updated remaining `Liber STT` notice text, and synced version metadata.
- **CSS & release hygiene**: Removed duplicate `flex-wrap` and `!important` declarations flagged by Obsidian CSS lint, and enabled automatic GitHub Release notes generation in CI.

## [1.5.0] - 2026-12-31
- **Zero-crop bounded & responsive layout**: Constrained `.view-content.liber-voice` with `flex: 1 1 0`, `min-height: 0`, internal scrollable viewports, desktop status-bar + `env(safe-area-inset-bottom)` clearance, CSS Container Queries (`@container stt-shell (inline-size < 300px)`), and compact short-pane rules for Desktop, Android, and iPadOS.
- **Modern Material 3 controls & prose transcripts**: Replaced native `<audio controls>` with custom `AudioPlayerBar` (range scrubber, elapsed/duration readout, `1x`–`2x` speed cycle, quick save/download/discard actions), overrode global Obsidian button chrome on word timestamps so transcripts read as natural prose, added ambient listening aura + elevated record FAB + compact Language/Mic/Mode header strip, and added `All` / `Installed` / `Not installed` filter chips in `ModelsView`.
- **Transparent sidebar audio storage**: Privacy-first default (`Temporary` / `saveAudioClips: false`) with a one-click sidebar `Auto-save` / `Temporary` pill toggle, clickable vault `Folder:` selector backed by `FolderSuggestModal` + inline custom path edit, `Embed link` toggle (`![[clip.wav]]`), and explicit `Save to vault`, `Download WAV`, and `Discard audio` controls after capture.
- **Inline word & transcript editing**: Click any misrecognized committed word directly inside the visible transcript pane while dictating (or double-click after recording / use **Edit** in `DictationView` and `TranscribeView`) to fix typos, split/remove words, and sync corrections straight to your active Obsidian note without interrupting capture.
- **Security & integrity hardening**: Enforces `https://`-only custom mirror URLs (blocking loopback and link-local metadata targets), guards against `.` / `..` path traversal on vault/plugin folders, bounds gzip unpacking (`160 MB` ceiling), and validates headers on `.tzf`, `.tpar`, `.onnx`, and `TLID` `.bin` models.

## [1.0.0] - 2026-12-31
- **Inlined TinyASR WebAssembly engine (ABI v10)**: Single-threaded `tinyasr.wasm` (SIMD128) and `tinyasr-relaxed.wasm` (Relaxed SIMD) with zero `SharedArrayBuffer` / COOP/COEP dependencies.
- **3-tier cross-platform audio capture**: `AudioWorklet` (Blob URL), `AudioWorklet` (Base64 Data URI), and `ScriptProcessorNode` with 3-tap anti-aliased 16 kHz resampling and automatic silent-mic recovery.
- **Audio replay & clickable word timestamps**: Replay recordings and jump/highlight playback by word.
- **1-click Daily Note export**: Append timestamped transcripts under a configurable Daily Note heading without overwriting existing content.
- **Quota & SHA-256 model integrity checks**: Verifies storage quotas before download, stores SHA-256 digests in `models-meta.json`, and offers 1-click integrity verification.
- **Mobile drawer isolation**: Scoped `.liber-voice` CSS with touch-friendly targets across Desktop, Android, and iPadOS.
