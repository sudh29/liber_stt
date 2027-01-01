import type { InsertionMode } from "./settings";

/**
 * Core Speech-to-Text domain types shared across audio capture, inference engine,
 * Obsidian editor integration, and UI layers.
 */

export interface WordToken {
	text: string;
	start: number;
	end: number;
	/** When true (e.g., CJK characters, Khmer syllables, newlines), write without a preceding space. */
	join?: boolean;
}

export interface TinyAsrCommitEvent {
	type: "commit";
	words: WordToken[];
}

export interface TinyAsrReplaceEvent {
	type: "replace";
	words: WordToken[];
}

export interface TinyAsrPartialEvent {
	type: "partial";
	open: WordToken[];
	tail: WordToken[];
}

export interface TinyAsrEouEvent {
	type: "eou";
	at: number;
	p: number;
}

export type TinyAsrEvent =
	| TinyAsrCommitEvent
	| TinyAsrReplaceEvent
	| TinyAsrPartialEvent
	| TinyAsrEouEvent;

export type DictationStatus =
	| "idle"
	| "starting"
	| "downloading"
	| "listening"
	| "paused"
	| "finalizing"
	| "transcribing-file"
	| "error";

export interface AudioMeterSample {
	peak: number;
	rms: number;
	dbFs: number;
}

export interface LanguageDetectionCandidate {
	lang: string;
	p: number;
}

export interface LanguageDetectionResult {
	lang: string;
	p: number;
	sure: boolean;
	top: LanguageDetectionCandidate[];
}

export interface PlatformCapabilitiesReport {
	osClass: "desktop" | "android" | "ios" | "unknown";
	hasMediaDevices: boolean;
	hasAudioContext: boolean;
	hasAudioWorklet: boolean;
	hasScriptProcessor: boolean;
	hasWebWorker: boolean;
	hasWebAssembly: boolean;
	supportsSimd128: boolean;
	supportsRelaxedSimd: boolean;
	supportsWakeLock: boolean;
	supportsDecompressionStream: boolean;
	supportsOfflineAudioContext: boolean;
	activeWasmVariant: "relaxed-simd" | "simd128" | "unsupported";
	recommendedAudioBackend: "audio-worklet" | "script-processor" | "file-only";
}

export interface TinyAsrModelSpec {
	/** Uncompressed model filename (e.g. "en-ru-uk.tzf"). */
	file: string;
	/** Human-readable group name. */
	name: string;
	/** Supported language / script codes in this pack. */
	langs: readonly string[];
	/** Approximate gzip download size in MB. */
	mb: number;
}

export interface InstalledModelInfo {
	file: string;
	sizeBytes: number;
	installedAt: number;
	sha256?: string;
}

export interface ModelIntegrityReport {
	valid: string[];
	corrupted: string[];
}

export interface StorageQuotaCheck {
	ok: boolean;
	availableBytes: number | null;
	quotaBytes: number | null;
}

export interface ModelDownloadProgress {
	file: string;
	loadedBytes: number;
	totalBytes: number;
	phase: "downloading" | "unpacking" | "verifying" | "saving";
}

export interface MicrophoneDeviceSummary {
	deviceId: string;
	label: string;
}

export interface DictationSnapshot {
	status: DictationStatus;
	statusDetail: string;
	activeLanguage: string;
	detectedLanguage: LanguageDetectionResult | null;
	activeModelFile: string;
	committedWords: WordToken[];
	openWords: WordToken[];
	tailWords: WordToken[];
	fullText: string;
	partialText: string;
	durationSec: number;
	meter: AudioMeterSample;
	targetNotePath: string | null;
	activeInsertionMode: InsertionMode | null;
	fileProgress: number;
	lastRtf: number | null;
	hasRecordedAudio: boolean;
	audioPreviewUrl: string | null;
	savedAudioVaultPath: string | null;
	availableMicrophones: MicrophoneDeviceSummary[];
	errorMessage: string | null;
}

export interface SttTabState {
	activeTab: "dictate" | "transcribe" | "models";
}
