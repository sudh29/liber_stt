import type { TinyAsrEvent } from "@/types";
import type {
	ContextBiasPayload,
	FileTranscriptionResult,
	InferenceAdapter,
} from "./TinyAsrTypes";
import { TinyAsrWasmBindings } from "./TinyAsrWasmBindings";
import { TINYASR_WORKER_SOURCE } from "./TinyAsrWorkerScript";

interface PendingWorkerRequest {
	resolve: (value: unknown) => void;
	reject: (reason?: unknown) => void;
	onProgress?: (progress: number, lang: string) => void;
}

/**
 * Unified TinyASR inference adapter.
 * Runs TinyASR WebAssembly inside a dedicated Web Worker off the Obsidian UI thread when `Worker` is
 * available, and seamlessly falls back to in-process TinyAsrWasmBindings in headless/test environments.
 */
export class TinyAsrEngine implements InferenceAdapter {
	private worker: Worker | null = null;
	private directBindings: TinyAsrWasmBindings | null = null;
	private initialized = false;
	private loadedModels = new Set<string>();
	private seq = 0;
	private pending = new Map<number, PendingWorkerRequest>();
	private opQueue: Promise<unknown> = Promise.resolve();

	async initialize(
		wasmBytes: Uint8Array,
		vadBytes: Uint8Array,
		paraBytes: Uint8Array | null = null,
		lidBytes: Uint8Array | null = null
	): Promise<void> {
		if (this.initialized) return;

		if (typeof Worker === "function" && typeof Blob !== "undefined" && typeof URL?.createObjectURL === "function") {
			const blob = new Blob([TINYASR_WORKER_SOURCE], { type: "text/javascript" });
			const workerUrl = URL.createObjectURL(blob);
			try {
				const worker = new Worker(workerUrl);
				// WebKit requires delaying revocation until the worker reads the blob URL
				const release = () => URL.revokeObjectURL(workerUrl);
				worker.addEventListener("message", release, { once: true });
				worker.addEventListener("error", release, { once: true });

				worker.onmessage = (ev: MessageEvent) => this.handleWorkerMessage(ev);
				worker.onerror = (ev: ErrorEvent) => this.rejectAllPending(new Error(ev.message || "Worker error"));

				this.worker = worker;
				const transfer: Transferable[] = [wasmBytes.slice().buffer, vadBytes.slice().buffer];
				const initMsg: Record<string, unknown> = {
					type: "init",
					wasm: transfer[0],
					vad: transfer[1],
				};
				if (paraBytes) {
					const pb = paraBytes.slice().buffer;
					initMsg.para = pb;
					transfer.push(pb);
				}
				if (lidBytes) {
					const lb = lidBytes.slice().buffer;
					initMsg.lid = lb;
					transfer.push(lb);
				}
				await this.sendWorkerRequest(initMsg, transfer);
				this.initialized = true;
				return;
			} catch {
				// Clean up broken worker and fall back to direct WASM runner
				this.terminateWorker();
			}
		}

		const bindings = await TinyAsrWasmBindings.fromBytes(wasmBytes);
		bindings.setHelperModels(vadBytes, paraBytes);
		if (lidBytes) {
			try {
				bindings.loadLid(lidBytes);
			} catch (err) {
				console.warn("Optional tinylid failed to load:", err);
			}
		}
		this.directBindings = bindings;
		this.initialized = true;
	}

	isInitialized(): boolean {
		return this.initialized;
	}

	isModelLoaded(file: string): boolean {
		return this.loadedModels.has(file);
	}

	async loadModel(file: string, modelBytes: Uint8Array, unloadOthers = false): Promise<string[]> {
		return this.enqueue(async () => {
			if (!this.initialized) {
				throw new Error("TinyASR engine is not initialized.");
			}
			if (this.loadedModels.has(file)) {
				return [];
			}
			if (unloadOthers) {
				this.loadedModels.clear();
			}

			if (this.worker) {
				const copy = modelBytes.slice().buffer;
				const langs = (await this.sendWorkerRequest(
					{ type: "loadModel", file, buf: copy, unloadOthers },
					[copy]
				)) as string[];
				this.loadedModels.add(file);
				return langs;
			}

			if (!this.directBindings) throw new Error("WASM bindings unavailable.");
			const langs = this.directBindings.loadModel(file, modelBytes, unloadOthers);
			this.loadedModels.add(file);
			return langs;
		});
	}

	async unloadModel(file: string): Promise<void> {
		return this.enqueue(async () => {
			this.loadedModels.delete(file);
			if (this.worker) {
				await this.sendWorkerRequest({ type: "unloadModel", file });
			} else if (this.directBindings) {
				this.directBindings.unloadModel(file);
			}
		});
	}

	async startSession(options: {
		modelFile: string;
		lang: string;
		beam: 1 | 4;
		lowCpu: boolean;
		context?: ContextBiasPayload;
	}): Promise<string> {
		return this.enqueue(async () => {
			if (this.worker) {
				return (await this.sendWorkerRequest({ type: "startSession", ...options })) as string;
			}
			if (!this.directBindings) throw new Error("TinyASR engine not initialized.");
			return this.directBindings.startSession(
				options.modelFile,
				options.lang,
				options.beam,
				options.lowCpu,
				options.context
			);
		});
	}

	async pushAudio(pcm16k: Float32Array): Promise<TinyAsrEvent[]> {
		return this.enqueue(async () => {
			if (this.worker) {
				const copy = pcm16k.slice();
				return (await this.sendWorkerRequest(
					{ type: "pushAudio", pcm: copy },
					[copy.buffer]
				)) as TinyAsrEvent[];
			}
			if (!this.directBindings) return [];
			return this.directBindings.pushSessionAudio(pcm16k);
		});
	}

	async replaySession(options: {
		modelFile: string;
		lang: string;
		beam: 1 | 4;
		lowCpu: boolean;
		chunks: Float32Array[];
		finish?: boolean;
		context?: ContextBiasPayload;
	}): Promise<TinyAsrEvent[]> {
		return this.enqueue(async () => {
			if (this.worker) {
				const copies = options.chunks.map((c) => c.slice());
				const transfer = copies.map((c) => c.buffer);
				return (await this.sendWorkerRequest(
					{ type: "replaySession", ...options, chunks: copies },
					transfer
				)) as TinyAsrEvent[];
			}
			if (!this.directBindings) throw new Error("TinyASR engine not initialized.");
			this.directBindings.startSession(
				options.modelFile,
				options.lang,
				options.beam,
				options.lowCpu,
				options.context
			);
			const events: TinyAsrEvent[] = [];
			for (const chunk of options.chunks) {
				events.push(...this.directBindings.pushSessionAudio(chunk));
			}
			if (options.finish) {
				events.push(...this.directBindings.finishSession());
			}
			return events;
		});
	}

	async finishSession(): Promise<TinyAsrEvent[]> {
		return this.enqueue(async () => {
			if (this.worker) {
				return (await this.sendWorkerRequest({ type: "finishSession" })) as TinyAsrEvent[];
			}
			if (!this.directBindings) return [];
			return this.directBindings.finishSession();
		});
	}

	async transcribeFile(options: {
		modelFile: string;
		lang: string;
		beam: 1 | 4;
		pcm16k: Float32Array;
		context?: ContextBiasPayload;
		onProgress?: (progress: number, lang: string) => void;
	}): Promise<FileTranscriptionResult> {
		return this.enqueue(async () => {
			if (this.worker) {
				const copy = options.pcm16k.slice();
				return (await this.sendWorkerRequest(
					{
						type: "transcribeFile",
						modelFile: options.modelFile,
						lang: options.lang,
						beam: options.beam,
						pcm: copy,
						context: options.context,
					},
					[copy.buffer],
					options.onProgress
				)) as FileTranscriptionResult;
			}
			if (!this.directBindings) throw new Error("TinyASR engine not initialized.");
			const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
			const result = this.directBindings.transcribeFile(
				options.modelFile,
				options.lang,
				options.beam,
				options.pcm16k,
				options.context,
				(_batch, progress, lang) => options.onProgress?.(progress, lang)
			);
			const elapsedSec = ((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0) / 1000;
			const durationSec = options.pcm16k.length / 16000;
			return {
				words: result.words,
				lang: result.lang,
				durationSec,
				rtf: durationSec > 0 ? elapsedSec / durationSec : 0,
			};
		});
	}

	async predictLanguage(
		pcm16k: Float32Array
	): Promise<{ lang: string; p: number; top: Array<{ lang: string; p: number }> } | null> {
		return this.enqueue(async () => {
			if (this.worker) {
				const copy = pcm16k.slice();
				return (await this.sendWorkerRequest(
					{ type: "predictLanguage", pcm: copy },
					[copy.buffer]
				)) as { lang: string; p: number; top: Array<{ lang: string; p: number }> } | null;
			}
			if (!this.directBindings) return null;
			return this.directBindings.predictLanguage(pcm16k);
		});
	}

	async dispose(): Promise<void> {
		this.initialized = false;
		this.loadedModels.clear();
		if (this.worker) {
			try {
				await this.sendWorkerRequest({ type: "dispose" });
			} catch {
				// Ignore teardown error
			}
			this.terminateWorker();
		}
		if (this.directBindings) {
			this.directBindings.dispose();
			this.directBindings = null;
		}
	}

	private enqueue<T>(fn: () => Promise<T>): Promise<T> {
		const next = this.opQueue.then(fn, fn);
		this.opQueue = next.then(
			() => undefined,
			() => undefined
		);
		return next;
	}

	private sendWorkerRequest(
		payload: Record<string, unknown>,
		transfer: Transferable[] = [],
		onProgress?: (progress: number, lang: string) => void
	): Promise<unknown> {
		const worker = this.worker;
		if (!worker) {
			return Promise.reject(new Error("TinyASR worker is not running."));
		}
		const id = ++this.seq;
		return new Promise((resolve, reject) => {
			this.pending.set(id, { resolve, reject, onProgress });
			worker.postMessage({ ...payload, id }, transfer);
		});
	}

	private handleWorkerMessage(ev: MessageEvent): void {
		const data = ev.data as {
			id?: number;
			type?: string;
			ok?: boolean;
			result?: unknown;
			error?: string;
			progress?: number;
			lang?: string;
		};
		if (!data || typeof data.id !== "number") return;
		const req = this.pending.get(data.id);
		if (!req) return;

		if (data.type === "fileProgress") {
			req.onProgress?.(data.progress ?? 0, data.lang ?? "");
			return;
		}

		this.pending.delete(data.id);
		if (data.ok) {
			req.resolve(data.result);
		} else {
			req.reject(new Error(data.error || "TinyASR worker request failed."));
		}
	}

	private rejectAllPending(err: Error): void {
		for (const req of this.pending.values()) {
			req.reject(err);
		}
		this.pending.clear();
	}

	private terminateWorker(): void {
		if (this.worker) {
			this.worker.terminate();
			this.worker = null;
		}
		this.rejectAllPending(new Error("TinyASR worker terminated."));
	}
}
