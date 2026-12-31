# Liber Speech-to-Text (`liber-stt`) — Engineering Guide

## Overview
- Cross-platform Obsidian Community Plugin (`isDesktopOnly: false`) targeting Desktop (Linux/macOS/Windows Electron), Android (Chromium WebView), and iPadOS/iOS (WebKit WKWebView).
- Powered by **TinyASR** (`dkaraush/tinyasr` / `TelegramMessenger/TinyASR`) running locally in WebAssembly inside a Web Worker.
- Entry point: `src/main.ts` compiled to `dist/main.js` and `main.js`.

## Commands
- `npm install` — install dependencies
- `npm run lint` — Vite+ lint + ESLint (`eslint-plugin-obsidianmd`)
- `npx tsc --noEmit -skipLibCheck` — strict TypeScript check
- `npm run test:coverage` — Vitest suite with V8 coverage
- `npm run build` — full typecheck, production bundle, optional `.env` vault copy, and bundle size audit

## Architecture
1. **Microphone & Audio (`src/audio/`)**: `PlatformCapabilities`, `Resampler`, `AudioCaptureAdapter`, `AudioFileDecoder`.
2. **TinyASR Inference & Storage (`src/inference/`)**: `TinyAsrWasmBindings`, `TinyAsrWorkerScript`, `TinyAsrEngine`, `ModelStorageService`.
3. **Obsidian Editor Integration (`src/editor/`, `src/services/`)**: `EditorIntegrationService`, `ContextBiasService`, `DictationController`, `WakeLockService`.
4. **UI & Settings (`src/views/`, `src/components/`, `src/settings/`)**: `SttSidebarView`, `SttRoot`, `DictationView`, `TranscribeView`, `ModelsView`, `SttSettingTab`.

## Mobile & Privacy Rules
- Never import Node built-ins (`fs`, `path`, etc.) in `src/`. Use `app.vault.adapter` for binary model storage.
- Never make background network requests on startup; download models only on explicit user action.
- Preserve synchronous user-gesture chains before invoking `getUserMedia` / `AudioContext` on iPadOS/iOS.
- Clean up all Web Workers, AudioContexts, MediaStreams, and listeners on `onunload()`.
