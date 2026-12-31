import type {
	LanguageDetectionResult,
	ModelDownloadProgress,
	TinyAsrEvent,
	WordToken,
} from "@/types";

export interface TinyAsrWasmExports {
	memory: WebAssembly.Memory;
	tinyasr_version(): number;
	tinyasr_alloc(n: number): number;
	tinyasr_dealloc(p: number, n: number): void;
	tinyasr_clock(): number;
	tinyasr_load(
		asrPtr: number,
		asrLen: number,
		vadPtr: number,
		vadLen: number,
		errPtr: number,
		errLen: number
	): number;
	tinyasr_set_para(
		model: number,
		paraPtr: number,
		paraLen: number,
		errPtr: number,
		errLen: number
	): number;
	tinyasr_free(model: number): void;
	tinyasr_chunk_ms(model: number): number;
	tinyasr_lang_count(model: number): number;
	tinyasr_lang(model: number, index: number): number;
	tinyasr_session_new(
		model: number,
		langPtr: number,
		clockPtr: number,
		beam: number,
		lowCpu: number,
		errPtr: number,
		errLen: number
	): number;
	tinyasr_session_set_context(
		session: number,
		titlePtr: number,
		descPtr: number,
		captionPtr: number,
		score: number
	): void;
	tinyasr_session_push(session: number, pcmPtr: number, n: number): number;
	tinyasr_session_finish(session: number): number;
	tinyasr_session_lang(session: number): number;
	tinyasr_session_free(session: number): void;
	tinyasr_file_new(
		model: number,
		langPtr: number,
		beam: number,
		errPtr: number,
		errLen: number
	): number;
	tinyasr_file_set_context(
		file: number,
		titlePtr: number,
		descPtr: number,
		captionPtr: number,
		score: number
	): void;
	tinyasr_file_push(file: number, pcmPtr: number, n: number): void;
	tinyasr_file_finish(file: number): void;
	tinyasr_file_next(file: number): number;
	tinyasr_file_progress(file: number): number;
	tinyasr_file_position(file: number): number;
	tinyasr_file_lang(file: number): number;
	tinyasr_file_free(file: number): void;
	tinylid_alloc(n: number): number;
	tinylid_dealloc(p: number, n: number): void;
	tinylid_load(modelPtr: number, len: number): number;
	tinylid_free(handle: number): void;
	tinylid_num_languages(handle: number): number;
	tinylid_language(handle: number, index: number): number;
	tinylid_set_vad(handle: number, vadPtr: number, len: number): number;
	tinylid_speech(handle: number, audioPtr: number, n: number, outPtr: number): bigint | number;
	tinylid_predict(
		handle: number,
		audioPtr: number,
		n: number,
		sampleRate: number,
		exact: number,
		probsOutPtr: number
	): number;
	tinylid_detect(
		handle: number,
		audioPtr: number,
		n: number,
		candidatesPtr: number,
		langOutPtr: number,
		langLen: number,
		pOutPtr: number
	): number;
}

export interface ContextBiasPayload {
	title?: string;
	description?: string;
	caption?: string;
	score?: number;
}

export interface FileTranscriptionResult {
	words: WordToken[];
	lang: string;
	rtf: number;
	durationSec: number;
}

export interface InferenceEngineCallbacks {
	onEvents?: (events: TinyAsrEvent[], reset?: boolean) => void;
	onFileProgress?: (progress: number, lang: string) => void;
	onLanguageDetected?: (result: LanguageDetectionResult) => void;
	onDownloadProgress?: (progress: ModelDownloadProgress) => void;
}

export interface InferenceAdapter {
	initialize(wasmBytes: Uint8Array, vadBytes: Uint8Array, paraBytes?: Uint8Array | null, lidBytes?: Uint8Array | null): Promise<void>;
	isInitialized(): boolean;
	loadModel(file: string, modelBytes: Uint8Array, unloadOthers?: boolean): Promise<string[]>;
	isModelLoaded(file: string): boolean;
	unloadModel(file: string): Promise<void>;
	startSession(options: {
		modelFile: string;
		lang: string;
		beam: 1 | 4;
		lowCpu: boolean;
		context?: ContextBiasPayload;
	}): Promise<string>;
	pushAudio(pcm16k: Float32Array): Promise<TinyAsrEvent[]>;
	replaySession(options: {
		modelFile: string;
		lang: string;
		beam: 1 | 4;
		lowCpu: boolean;
		chunks: Float32Array[];
		finish?: boolean;
		context?: ContextBiasPayload;
	}): Promise<TinyAsrEvent[]>;
	finishSession(): Promise<TinyAsrEvent[]>;
	transcribeFile(options: {
		modelFile: string;
		lang: string;
		beam: 1 | 4;
		pcm16k: Float32Array;
		context?: ContextBiasPayload;
		onProgress?: (progress: number, lang: string) => void;
	}): Promise<FileTranscriptionResult>;
	predictLanguage(pcm16k: Float32Array): Promise<{ lang: string; p: number; top: Array<{ lang: string; p: number }> } | null>;
	dispose(): Promise<void>;
}
