import type { TinyAsrEvent, WordToken } from "@/types";
import type { ContextBiasPayload, TinyAsrWasmExports } from "./TinyAsrTypes";

export const EXPECTED_TINYASR_ABI_VERSION = 10;

/**
 * Low-level TypeScript wrapper around TinyASR & TinyLID WebAssembly C exports.
 * Safe across memory growth (re-acquires ArrayBuffer views after every allocation)
 * and runs identically inside a Web Worker or directly in Node/Vitest.
 */
export class TinyAsrWasmBindings {
	private readonly exports: TinyAsrWasmExports;
	private readonly encoder = new TextEncoder();
	private readonly decoder = new TextDecoder("utf-8");

	private vadBytes: Uint8Array | null = null;
	private paraBytes: Uint8Array | null = null;
	private models = new Map<string, number>();
	private activeSession: number = 0;
	private lidHandle: number = 0;
	private lidLanguages: string[] = [];

	private constructor(exports: TinyAsrWasmExports) {
		this.exports = exports;
	}

	/** Instantiates TinyASR WASM from validated WebAssembly binary bytes. */
	static async fromBytes(wasmBytes: Uint8Array): Promise<TinyAsrWasmBindings> {
		const copy = wasmBytes.slice();
		const { instance } = await WebAssembly.instantiate(copy, {
			env: {
				now: () =>
					typeof performance !== "undefined" ? performance.now() / 1000 : Date.now() / 1000,
			},
		});
		const exports = instance.exports as unknown as TinyAsrWasmExports;
		const version = exports.tinyasr_version();
		if (version !== EXPECTED_TINYASR_ABI_VERSION) {
			throw new Error(
				`Unexpected TinyASR WASM ABI version ${version} (expected ${EXPECTED_TINYASR_ABI_VERSION})`
			);
		}
		return new TinyAsrWasmBindings(exports);
	}

	getAbiVersion(): number {
		return this.exports.tinyasr_version();
	}

	getMemoryByteLength(): number {
		return this.exports.memory.buffer.byteLength;
	}

	setHelperModels(vadBytes: Uint8Array, paraBytes?: Uint8Array | null): void {
		this.vadBytes = vadBytes;
		this.paraBytes = paraBytes ?? null;
		// Apply tinypar to any already-loaded models if provided later
		for (const ptr of this.models.values()) {
			this.applyParaToModel(ptr, this.paraBytes);
		}
	}

	private memU8(): Uint8Array {
		return new Uint8Array(this.exports.memory.buffer);
	}

	private readCStr(ptr: number): string {
		if (!ptr) return "";
		const mem = this.memU8();
		let end = ptr;
		while (end < mem.length && mem[end] !== 0) {
			end++;
		}
		return this.decoder.decode(mem.subarray(ptr, end));
	}

	private allocBytes(bytes: Uint8Array): [number, number] {
		const len = bytes.length;
		const ptr = this.exports.tinyasr_alloc(len);
		if (len > 0) {
			this.memU8().set(bytes, ptr);
		}
		return [ptr, len];
	}

	private allocCStr(str: string): [number, number] {
		const encoded = this.encoder.encode(str);
		const buf = new Uint8Array(encoded.length + 1);
		buf.set(encoded, 0);
		buf[encoded.length] = 0;
		return this.allocBytes(buf);
	}

	private withFloat32<T>(samples: Float32Array, fn: (ptr: number) => T): T {
		const byteLen = samples.length * 4;
		const ptr = this.exports.tinyasr_alloc(byteLen);
		if (samples.length > 0) {
			new Float32Array(this.exports.memory.buffer, ptr, samples.length).set(samples);
		}
		try {
			return fn(ptr);
		} finally {
			this.exports.tinyasr_dealloc(ptr, byteLen);
		}
	}

	private applyParaToModel(modelPtr: number, paraBytes: Uint8Array | null): void {
		const errLen = 256;
		const errPtr = this.exports.tinyasr_alloc(errLen);
		this.memU8()[errPtr] = 0;
		try {
			if (paraBytes && paraBytes.length > 0) {
				const [pPtr, pLen] = this.allocBytes(paraBytes);
				try {
					const ok = this.exports.tinyasr_set_para(modelPtr, pPtr, pLen, errPtr, errLen);
					if (!ok) {
						const reason = this.readCStr(errPtr);
						throw new Error(reason || "Failed to bind tinypar paragraph model");
					}
				} finally {
					this.exports.tinyasr_dealloc(pPtr, pLen);
				}
			} else {
				this.exports.tinyasr_set_para(modelPtr, 0, 0, errPtr, errLen);
			}
		} finally {
			this.exports.tinyasr_dealloc(errPtr, errLen);
		}
	}

	/** Loads a TinyASR `.tzf` model into WASM linear memory and returns its supported language codes. */
	loadModel(file: string, modelBytes: Uint8Array, unloadOthers = false): string[] {
		if (this.models.has(file)) {
			return this.getModelLanguages(file);
		}
		if (!this.vadBytes || this.vadBytes.length === 0) {
			throw new Error("Silero VAD model bytes must be initialized before loading a speech model.");
		}

		if (unloadOthers) {
			this.freeActiveSession();
			for (const existingFile of Array.from(this.models.keys())) {
				this.unloadModel(existingFile);
			}
		}

		const [asrPtr, asrLen] = this.allocBytes(modelBytes);
		const [vadPtr, vadLen] = this.allocBytes(this.vadBytes);
		const errLen = 512;
		const errPtr = this.exports.tinyasr_alloc(errLen);
		this.memU8()[errPtr] = 0;

		let modelPtr = 0;
		try {
			modelPtr = this.exports.tinyasr_load(asrPtr, asrLen, vadPtr, vadLen, errPtr, errLen);
			const errMsg = this.readCStr(errPtr);
			if (!modelPtr) {
				throw new Error(errMsg || `Failed to load TinyASR model "${file}"`);
			}
		} finally {
			this.exports.tinyasr_dealloc(asrPtr, asrLen);
			this.exports.tinyasr_dealloc(vadPtr, vadLen);
			this.exports.tinyasr_dealloc(errPtr, errLen);
		}

		if (this.paraBytes) {
			try {
				this.applyParaToModel(modelPtr, this.paraBytes);
			} catch (err) {
				// Paragraphing is optional; do not fail ASR model load
				console.warn("tinypar attachment skipped:", err);
			}
		}

		this.models.set(file, modelPtr);
		return this.getModelLanguages(file);
	}

	isModelLoaded(file: string): boolean {
		return this.models.has(file);
	}

	getModelLanguages(file: string): string[] {
		const ptr = this.models.get(file);
		if (!ptr) return [];
		const count = this.exports.tinyasr_lang_count(ptr);
		const langs: string[] = [];
		for (let i = 0; i < count; i++) {
			const langPtr = this.exports.tinyasr_lang(ptr, i);
			const code = this.readCStr(langPtr);
			if (code) langs.push(code);
		}
		return langs;
	}

	unloadModel(file: string): void {
		const ptr = this.models.get(file);
		if (!ptr) return;
		this.models.delete(file);
		this.exports.tinyasr_free(ptr);
	}

	startSession(
		modelFile: string,
		lang: string,
		beam: 1 | 4 = 1,
		lowCpu = false,
		context?: ContextBiasPayload
	): string {
		this.freeActiveSession();

		const modelPtr = this.models.get(modelFile);
		if (!modelPtr) {
			throw new Error(`TinyASR model "${modelFile}" is not loaded.`);
		}

		const [langPtr, langLen] = this.allocCStr(lang);
		const errLen = 512;
		const errPtr = this.exports.tinyasr_alloc(errLen);
		this.memU8()[errPtr] = 0;

		let sessionPtr = 0;
		try {
			sessionPtr = this.exports.tinyasr_session_new(
				modelPtr,
				langPtr,
				this.exports.tinyasr_clock(),
				beam,
				lowCpu ? 1 : 0,
				errPtr,
				errLen
			);
			const errMsg = this.readCStr(errPtr);
			if (!sessionPtr) {
				throw new Error(errMsg || `Could not start TinyASR session for "${lang}"`);
			}
		} finally {
			this.exports.tinyasr_dealloc(langPtr, langLen);
			this.exports.tinyasr_dealloc(errPtr, errLen);
		}

		this.activeSession = sessionPtr;
		if (context) {
			this.setSessionContext(sessionPtr, context);
		}
		return this.readCStr(this.exports.tinyasr_session_lang(sessionPtr)) || lang;
	}

	private setSessionContext(sessionPtr: number, ctx: ContextBiasPayload): void {
		const [tPtr, tLen] = this.allocCStr(ctx.title ?? "");
		const [dPtr, dLen] = this.allocCStr(ctx.description ?? "");
		const [cPtr, cLen] = this.allocCStr(ctx.caption ?? "");
		try {
			this.exports.tinyasr_session_set_context(
				sessionPtr,
				tPtr,
				dPtr,
				cPtr,
				ctx.score ?? 1.5
			);
		} finally {
			this.exports.tinyasr_dealloc(tPtr, tLen);
			this.exports.tinyasr_dealloc(dPtr, dLen);
			this.exports.tinyasr_dealloc(cPtr, cLen);
		}
	}

	pushSessionAudio(pcm16k: Float32Array): TinyAsrEvent[] {
		if (!this.activeSession || pcm16k.length === 0) return [];
		const jsonPtr = this.withFloat32(pcm16k, (ptr) =>
			this.exports.tinyasr_session_push(this.activeSession, ptr, pcm16k.length)
		);
		const json = this.readCStr(jsonPtr);
		return json ? (JSON.parse(json) as TinyAsrEvent[]) : [];
	}

	finishSession(): TinyAsrEvent[] {
		if (!this.activeSession) return [];
		const sessionPtr = this.activeSession;
		this.activeSession = 0;
		try {
			const jsonPtr = this.exports.tinyasr_session_finish(sessionPtr);
			const json = this.readCStr(jsonPtr);
			return json ? (JSON.parse(json) as TinyAsrEvent[]) : [];
		} finally {
			this.exports.tinyasr_session_free(sessionPtr);
		}
	}

	freeActiveSession(): void {
		if (this.activeSession) {
			const ptr = this.activeSession;
			this.activeSession = 0;
			this.exports.tinyasr_session_free(ptr);
		}
	}

	transcribeFile(
		modelFile: string,
		lang: string,
		beam: 1 | 4,
		pcm16k: Float32Array,
		context?: ContextBiasPayload,
		onBatch?: (words: WordToken[], progress: number, resolvedLang: string) => void
	): { words: WordToken[]; lang: string } {
		this.freeActiveSession();
		const modelPtr = this.models.get(modelFile);
		if (!modelPtr) {
			throw new Error(`TinyASR model "${modelFile}" is not loaded.`);
		}

		const [langPtr, langLen] = this.allocCStr(lang);
		const errLen = 512;
		const errPtr = this.exports.tinyasr_alloc(errLen);
		this.memU8()[errPtr] = 0;

		let filePtr = 0;
		try {
			filePtr = this.exports.tinyasr_file_new(modelPtr, langPtr, beam, errPtr, errLen);
			const errMsg = this.readCStr(errPtr);
			if (!filePtr) {
				throw new Error(errMsg || `Could not start file transcription for "${lang}"`);
			}
		} finally {
			this.exports.tinyasr_dealloc(langPtr, langLen);
			this.exports.tinyasr_dealloc(errPtr, errLen);
		}

		try {
			if (context) {
				const [tPtr, tLen] = this.allocCStr(context.title ?? "");
				const [dPtr, dLen] = this.allocCStr(context.description ?? "");
				const [cPtr, cLen] = this.allocCStr(context.caption ?? "");
				try {
					this.exports.tinyasr_file_set_context(
						filePtr,
						tPtr,
						dPtr,
						cPtr,
						context.score ?? 1.5
					);
				} finally {
					this.exports.tinyasr_dealloc(tPtr, tLen);
					this.exports.tinyasr_dealloc(dPtr, dLen);
					this.exports.tinyasr_dealloc(cPtr, cLen);
				}
			}

			const allWords: WordToken[] = [];
			const totalSec = pcm16k.length / 16000;
			const drain = () => {
				for (;;) {
					const nextPtr = this.exports.tinyasr_file_next(filePtr);
					if (!nextPtr) break;
					const batch = JSON.parse(this.readCStr(nextPtr)) as WordToken[];
					allWords.push(...batch);
					const pos = this.exports.tinyasr_file_position(filePtr);
					const progress = totalSec > 0 ? Math.min(1, Math.max(0, pos / totalSec)) : 1;
					const resolvedLang = this.readCStr(this.exports.tinyasr_file_lang(filePtr)) || lang;
					onBatch?.(batch, progress, resolvedLang);
				}
			};

			const CHUNK = 80000; // 5s at 16 kHz
			for (let off = 0; off < pcm16k.length; off += CHUNK) {
				const slice = pcm16k.subarray(off, Math.min(off + CHUNK, pcm16k.length));
				this.withFloat32(slice, (ptr) => {
					this.exports.tinyasr_file_push(filePtr, ptr, slice.length);
				});
				drain();
			}

			this.exports.tinyasr_file_finish(filePtr);
			drain();
			const finalLang = this.readCStr(this.exports.tinyasr_file_lang(filePtr)) || lang;
			return { words: allWords, lang: finalLang };
		} finally {
			this.exports.tinyasr_file_free(filePtr);
		}
	}

	/** Loads optional tinylid spoken language ID model (~4 MB). */
	loadLid(lidBytes: Uint8Array): string[] {
		this.freeLid();
		const ptr = this.exports.tinylid_alloc(lidBytes.length);
		this.memU8().set(lidBytes, ptr);
		let handle = 0;
		try {
			handle = this.exports.tinylid_load(ptr, lidBytes.length);
		} finally {
			this.exports.tinylid_dealloc(ptr, lidBytes.length);
		}
		if (!handle) {
			throw new Error("Invalid tinylid.bin model file.");
		}
		this.lidHandle = handle;

		const count = this.exports.tinylid_num_languages(handle);
		const langs: string[] = [];
		for (let i = 0; i < count; i++) {
			langs.push(this.readCStr(this.exports.tinylid_language(handle, i)));
		}
		this.lidLanguages = langs;
		return langs;
	}

	isLidLoaded(): boolean {
		return this.lidHandle !== 0;
	}

	predictLanguage(
		pcm16k: Float32Array
	): { lang: string; p: number; top: Array<{ lang: string; p: number }> } | null {
		if (!this.lidHandle || this.lidLanguages.length === 0 || pcm16k.length === 0) {
			return null;
		}
		const nLangs = this.lidLanguages.length;
		const audioPtr = this.exports.tinylid_alloc(pcm16k.length * 4);
		const outPtr = this.exports.tinylid_alloc(nLangs * 4);
		new Float32Array(this.exports.memory.buffer, audioPtr, pcm16k.length).set(pcm16k);
		try {
			const rc = this.exports.tinylid_predict(
				this.lidHandle,
				audioPtr,
				pcm16k.length,
				16000,
				0,
				outPtr
			);
			if (rc !== 0) return null;
			const probs = new Float32Array(this.exports.memory.buffer, outPtr, nLangs).slice();
			const top = Array.from(probs, (p, idx) => ({
				lang: this.lidLanguages[idx] ?? "unknown",
				p,
			}))
				.sort((a, b) => b.p - a.p)
				.slice(0, 5);
			const best = top[0];
			if (!best) return null;
			return { lang: best.lang, p: best.p, top };
		} finally {
			this.exports.tinylid_dealloc(audioPtr, pcm16k.length * 4);
			this.exports.tinylid_dealloc(outPtr, nLangs * 4);
		}
	}

	freeLid(): void {
		if (this.lidHandle) {
			const h = this.lidHandle;
			this.lidHandle = 0;
			this.lidLanguages = [];
			this.exports.tinylid_free(h);
		}
	}

	dispose(): void {
		this.freeActiveSession();
		for (const file of Array.from(this.models.keys())) {
			this.unloadModel(file);
		}
		this.freeLid();
		this.vadBytes = null;
		this.paraBytes = null;
	}
}
