/**
 * Plugin settings definitions and defaults for Liber Speech-to-Text.
 */

export type InsertionMode = "live-cursor" | "commit-only" | "manual";

export type AudioProcessingMode = "auto" | "raw" | "processed";

export type ModelMirrorSource = "github" | "huggingface" | "custom";

export interface DictationHistoryEntry {
	id: string;
	timestamp: string;
	language: string;
	modelFile: string;
	text: string;
	durationSec: number;
	targetNotePath?: string;
	source: "microphone" | "file";
}

export interface SttSettings {
	/** Default language code ("auto" for tinylid auto-detect, or specific code like "en", "hi", "ja"). */
	defaultLanguage: string;
	/** Explicit model filename override when not using auto-detect, or empty to infer from language. */
	selectedModelFile: string;
	/** How recognized speech is written into the active Markdown note. */
	insertionMode: InsertionMode;
	/** Automatically insert a leading space when cursor follows non-whitespace text. */
	smartSpacing: boolean;
	/** Append a trailing space after completed insertions. */
	trailingSpace: boolean;
	/** Optional tinypar paragraph / line-break formatting model on finish. */
	enableParagraphing: boolean;
	/** Beam width for full-context second pass (1 = fastest greedy, 4 = highest accuracy). */
	beamWidth: 1 | 4;
	/** Reduce CPU load during live streaming on slower mobile devices. */
	lowCpuMode: boolean;
	/** Prefer Relaxed SIMD WASM build when validated by the runtime. */
	preferRelaxedSimd: boolean;
	/** Unload previous language model when switching packs to keep mobile RAM under ~140 MB. */
	singleModelMemoryMode: boolean;
	/** Microphone deviceId ("default" uses OS default). */
	microphoneDeviceId: string;
	/** Raw vs browser-processed audio constraints ("auto" falls back to processed if mic is silent). */
	audioProcessingMode: AudioProcessingMode;
	/** Keep screen awake via Wake Lock API while dictating on phones/tablets. */
	keepScreenAwake: boolean;
	/** Bias recognition toward active note title and headings. */
	enableContextBiasing: boolean;
	/** Save recorded 16 kHz mono WAV audio files into the vault. */
	saveAudioClips: boolean;
	/** Vault folder for saved dictation clips. */
	audioClipsFolder: string;
	/** Embed saved audio link next to transcribed text when saveAudioClips is enabled. */
	embedAudioLink: boolean;
	/** Section heading used when appending transcripts to today's Daily Note. */
	dailyNoteHeading: string;
	/** Mirror source for user-initiated model downloads. */
	modelMirror: ModelMirrorSource;
	/** Optional custom mirror base URL (must expose TinyASR model files). */
	customMirrorUrl: string;
	/** Custom subfolder relative to plugin dir for storing models (default: "models"). */
	modelsSubdir: string;
	/** Maximum number of recent dictation entries stored in history.json. */
	maxHistoryEntries: number;
	/** Persisted recent transcriptions summary (lightweight; full log in history.json). */
	recentVariantByLang: Record<string, string>;
}

export const DEFAULT_SETTINGS: SttSettings = {
	defaultLanguage: "en",
	selectedModelFile: "en-ru-uk.tzf",
	insertionMode: "live-cursor",
	smartSpacing: true,
	trailingSpace: true,
	enableParagraphing: true,
	beamWidth: 1,
	lowCpuMode: false,
	preferRelaxedSimd: true,
	singleModelMemoryMode: true,
	microphoneDeviceId: "default",
	audioProcessingMode: "auto",
	keepScreenAwake: true,
	enableContextBiasing: true,
	saveAudioClips: false,
	audioClipsFolder: "Voice Notes",
	embedAudioLink: true,
	dailyNoteHeading: "## 🎙️ Voice notes",
	modelMirror: "github",
	customMirrorUrl: "",
	modelsSubdir: "models",
	maxHistoryEntries: 200,
	recentVariantByLang: {},
};
