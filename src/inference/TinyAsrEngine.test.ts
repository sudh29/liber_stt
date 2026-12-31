import { describe, expect, it, vi } from "vitest";
import { TinyAsrEngine } from "./TinyAsrEngine";
import { EXPECTED_TINYASR_ABI_VERSION, TinyAsrWasmBindings } from "./TinyAsrWasmBindings";

function createFakeWasmModuleInstance() {
	const memory = new WebAssembly.Memory({ initial: 4, maximum: 16 });
	let heapPtr = 1024;
	const allocs = new Map<number, number>();
	const enc = new TextEncoder();

	const writeStr = (s: string): number => {
		const b = enc.encode(s + "\0");
		const p = heapPtr;
		heapPtr += (b.length + 15) & ~15;
		new Uint8Array(memory.buffer).set(b, p);
		return p;
	};

	const readStr = (p: number): string => {
		const m = new Uint8Array(memory.buffer);
		let e = p;
		while (m[e]) e++;
		return new TextDecoder().decode(m.subarray(p, e));
	};

	let sessionLang = "en";
	let fileCalls = 0;

	const exports = {
		memory,
		tinyasr_version: () => EXPECTED_TINYASR_ABI_VERSION,
		tinyasr_alloc: (n: number) => {
			const size = Math.max(1, n);
			const p = heapPtr;
			heapPtr += (size + 15) & ~15;
			allocs.set(p, size);
			return p;
		},
		tinyasr_dealloc: (p: number, _n: number) => {
			allocs.delete(p);
		},
		tinyasr_clock: () => 1,
		tinyasr_load: (_a: number, _al: number, _v: number, _vl: number, err: number) => {
			new Uint8Array(memory.buffer)[err] = 0;
			return 100;
		},
		tinyasr_set_para: () => 1,
		tinyasr_free: vi.fn(),
		tinyasr_chunk_ms: () => 640,
		tinyasr_lang_count: () => 2,
		tinyasr_lang: (_m: number, idx: number) => writeStr(idx === 0 ? "en" : "ru"),
		tinyasr_session_new: (_m: number, langPtr: number) => {
			sessionLang = readStr(langPtr);
			return 200;
		},
		tinyasr_session_set_context: vi.fn(),
		tinyasr_session_push: (_s: number, _p: number, _n: number) =>
			writeStr(JSON.stringify([{ type: "partial", open: [{ text: "hello", start: 0, end: 0.2 }], tail: [] }])),
		tinyasr_session_finish: () =>
			writeStr(JSON.stringify([{ type: "commit", words: [{ text: "Hello.", start: 0, end: 0.5 }] }])),
		tinyasr_session_lang: () => writeStr(sessionLang),
		tinyasr_session_free: vi.fn(),
		tinyasr_file_new: (_m: number, langPtr: number) => {
			sessionLang = readStr(langPtr);
			fileCalls = 0;
			return 300;
		},
		tinyasr_file_set_context: vi.fn(),
		tinyasr_file_push: vi.fn(),
		tinyasr_file_finish: vi.fn(),
		tinyasr_file_next: () => {
			if (fileCalls++ === 0) {
				return writeStr(JSON.stringify([{ text: "Done.", start: 0, end: 0.5 }]));
			}
			return 0;
		},
		tinyasr_file_progress: () => 1,
		tinyasr_file_position: () => 0.5,
		tinyasr_file_lang: () => writeStr(sessionLang),
		tinyasr_file_free: vi.fn(),
		tinylid_alloc: (n: number) => exports.tinyasr_alloc(n),
		tinylid_dealloc: (p: number, n: number) => exports.tinyasr_dealloc(p, n),
		tinylid_load: () => 400,
		tinylid_free: vi.fn(),
		tinylid_num_languages: () => 2,
		tinylid_language: (_h: number, idx: number) => writeStr(idx === 0 ? "en" : "fr"),
		tinylid_set_vad: () => 0,
		tinylid_speech: () => BigInt(1600),
		tinylid_predict: (_h: number, _a: number, _n: number, _sr: number, _ex: number, outPtr: number) => {
			new Float32Array(memory.buffer, outPtr, 2).set([0.92, 0.08]);
			return 0;
		},
		tinylid_detect: () => 1,
	};

	return { exports, allocs };
}

describe("TinyAsrWasmBindings & TinyAsrEngine Full Lifecycle", () => {
	it("executes all C-ABI bindings without memory leaks on synthetic WASM instance", async () => {
		const { exports, allocs } = createFakeWasmModuleInstance();
		vi.spyOn(WebAssembly, "instantiate").mockResolvedValue({
			instance: { exports } as unknown as WebAssembly.Instance,
			module: {} as WebAssembly.Module,
		});

		const bindings = await TinyAsrWasmBindings.fromBytes(new Uint8Array([0, 97, 115, 109]));
		bindings.setHelperModels(new Uint8Array(16), new Uint8Array(16));
		const langs = bindings.loadModel("en-ru-uk.tzf", new Uint8Array(32), true);
		expect(langs).toEqual(["en", "ru"]);
		expect(bindings.isModelLoaded("en-ru-uk.tzf")).toBe(true);

		const resolved = bindings.startSession("en-ru-uk.tzf", "en", 1, false, {
			title: "Note Title",
			description: "Heading",
		});
		expect(resolved).toBe("en");

		const pushed = bindings.pushSessionAudio(new Float32Array(640));
		expect(pushed[0]?.type).toBe("partial");

		const finished = bindings.finishSession();
		expect(finished[0]?.type).toBe("commit");

		const progressHits: number[] = [];
		const fileRes = bindings.transcribeFile(
			"en-ru-uk.tzf",
			"en",
			4,
			new Float32Array(16000),
			{ title: "Audio Note" },
			(_w, prog) => progressHits.push(prog)
		);
		expect(fileRes.words[0]?.text).toBe("Done.");
		expect(progressHits.length).toBe(1);

		const lidLangs = bindings.loadLid(new Uint8Array(16));
		expect(lidLangs).toEqual(["en", "fr"]);
		expect(bindings.isLidLoaded()).toBe(true);
		const pred = bindings.predictLanguage(new Float32Array(1600));
		expect(pred?.lang).toBe("en");
		expect(pred?.p).toBeCloseTo(0.92, 2);

		bindings.dispose();
		expect(allocs.size).toBe(0);
	});

	it("runs TinyAsrEngine through Web Worker RPC when Worker global is available", async () => {
		class FakeWorker {
			onmessage: ((ev: MessageEvent) => void) | null = null;
			onerror: ((ev: ErrorEvent) => void) | null = null;
			addEventListener = vi.fn((_ev: string, cb: () => void) => cb());
			terminate = vi.fn();
			postMessage = vi.fn((msg: any) => {
				queueMicrotask(() => {
					if (msg.type === "transcribeFile") {
						this.onmessage?.({
							data: { type: "fileProgress", id: msg.id, progress: 0.5, lang: "en" },
						} as MessageEvent);
						this.onmessage?.({
							data: {
								id: msg.id,
								ok: true,
								result: { words: [{ text: "Hi.", start: 0, end: 0.2 }], lang: "en", rtf: 0.05, durationSec: 1 },
							},
						} as MessageEvent);
					} else if (msg.type === "loadModel") {
						this.onmessage?.({ data: { id: msg.id, ok: true, result: ["en", "ru"] } } as MessageEvent);
					} else if (msg.type === "startSession") {
						this.onmessage?.({ data: { id: msg.id, ok: true, result: "en" } } as MessageEvent);
					} else if (msg.type === "pushAudio") {
						this.onmessage?.({ data: { id: msg.id, ok: true, result: [] } } as MessageEvent);
					} else if (msg.type === "replaySession" || msg.type === "finishSession") {
						this.onmessage?.({
							data: { id: msg.id, ok: true, result: [{ type: "commit", words: [{ text: "Replay.", start: 0, end: 0.2 }] }] },
						} as MessageEvent);
					} else if (msg.type === "predictLanguage") {
						this.onmessage?.({
							data: { id: msg.id, ok: true, result: { lang: "en", p: 0.95, top: [{ lang: "en", p: 0.95 }] } },
						} as MessageEvent);
					} else {
						this.onmessage?.({ data: { id: msg.id, ok: true, result: null } } as MessageEvent);
					}
				});
			});
		}

		vi.stubGlobal("Worker", FakeWorker);
		vi.stubGlobal("Blob", class {});
		vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:worker"), revokeObjectURL: vi.fn() });

		const engine = new TinyAsrEngine();
		await engine.initialize(new Uint8Array(8), new Uint8Array(8), new Uint8Array(8), new Uint8Array(8));
		expect(engine.isInitialized()).toBe(true);

		const langs = await engine.loadModel("en-ru-uk.tzf", new Uint8Array(16), true);
		expect(langs).toEqual(["en", "ru"]);
		expect(engine.isModelLoaded("en-ru-uk.tzf")).toBe(true);

		expect(await engine.startSession({ modelFile: "en-ru-uk.tzf", lang: "en", beam: 1, lowCpu: false })).toBe("en");
		expect(await engine.pushAudio(new Float32Array(640))).toEqual([]);
		expect((await engine.replaySession({ modelFile: "en-ru-uk.tzf", lang: "en", beam: 1, lowCpu: false, chunks: [new Float32Array(640)], finish: true }))[0]?.type).toBe("commit");
		expect((await engine.finishSession())[0]?.type).toBe("commit");

		const progressValues: number[] = [];
		const fileResult = await engine.transcribeFile({
			modelFile: "en-ru-uk.tzf",
			lang: "en",
			beam: 1,
			pcm16k: new Float32Array(16000),
			onProgress: (p) => progressValues.push(p),
		});
		expect(fileResult.words[0]?.text).toBe("Hi.");
		expect(progressValues).toEqual([0.5]);

		const lidRes = await engine.predictLanguage(new Float32Array(1600));
		expect(lidRes?.lang).toBe("en");

		await engine.unloadModel("en-ru-uk.tzf");
		expect(engine.isModelLoaded("en-ru-uk.tzf")).toBe(false);

		await engine.dispose();
		expect(engine.isInitialized()).toBe(false);
	});

	it("runs TinyAsrEngine in-process mode for replaySession, transcribeFile, predictLanguage, and unloadModel", async () => {
		const { exports } = createFakeWasmModuleInstance();
		vi.spyOn(WebAssembly, "instantiate").mockResolvedValue({
			instance: { exports } as unknown as WebAssembly.Instance,
			module: {} as WebAssembly.Module,
		});
		vi.stubGlobal("Worker", undefined);

		const engine = new TinyAsrEngine();
		await engine.initialize(new Uint8Array(8), new Uint8Array(8), new Uint8Array(8), new Uint8Array(8));
		expect(await engine.loadModel("en-ru-uk.tzf", new Uint8Array(16))).toEqual(["en", "ru"]);
		expect(await engine.startSession({ modelFile: "en-ru-uk.tzf", lang: "en", beam: 1, lowCpu: false })).toBe("en");
		expect((await engine.pushAudio(new Float32Array(640)))[0]?.type).toBe("partial");
		expect((await engine.replaySession({ modelFile: "en-ru-uk.tzf", lang: "en", beam: 1, lowCpu: false, chunks: [new Float32Array(640)], finish: true })).length).toBe(2);
		const fileRes = await engine.transcribeFile({ modelFile: "en-ru-uk.tzf", lang: "en", beam: 1, pcm16k: new Float32Array(1600) });
		expect(fileRes.words[0]?.text).toBe("Done.");
		expect((await engine.predictLanguage(new Float32Array(1600)))?.lang).toBe("en");
		await engine.unloadModel("en-ru-uk.tzf");
		expect(engine.isModelLoaded("en-ru-uk.tzf")).toBe(false);
		await engine.dispose();
	});

	it("rejects calls before initialize or for unloaded models and supports in-process cleanup", async () => {
		const engine = new TinyAsrEngine();
		expect(engine.isInitialized()).toBe(false);
		await expect(engine.loadModel("en-ru-uk.tzf", new Uint8Array(8))).rejects.toThrow();
		await expect(engine.transcribeFile({ modelFile: "en-ru-uk.tzf", lang: "en", beam: 1, pcm16k: new Float32Array(0) })).rejects.toThrow();
		await expect(engine.startSession({ modelFile: "en-ru-uk.tzf", lang: "en", beam: 1, lowCpu: false })).rejects.toThrow();
		await expect(engine.pushAudio(new Float32Array(0))).resolves.toEqual([]);
		await expect(engine.predictLanguage(new Float32Array(160))).resolves.toBeNull();
		await expect(engine.finishSession()).resolves.toEqual([]);
		await expect(engine.unloadModel("missing.tzf")).resolves.toBeUndefined();
		await expect(engine.dispose()).resolves.toBeUndefined();
	});

	it("handles WASM error returns and propagates descriptive messages without leaking allocations", () => {
		const { exports, allocs } = createFakeWasmModuleInstance();
		const writeErr = (errPtr: number, msg: string) => {
			const b = new TextEncoder().encode(msg + "\0");
			new Uint8Array(exports.memory.buffer).set(b, errPtr);
		};
		exports.tinyasr_load = (_a: number, _al: number, _v: number, _vl: number, err: number) => {
			writeErr(err, "Bad TZF header");
			return 0;
		};
		exports.tinyasr_session_new = (_m: number, _l: number, _c: number, _b: number, _lc: number, err: number) => {
			writeErr(err, "Bad session");
			return 0;
		};
		exports.tinyasr_file_new = (_m: number, _l: number, _b: number, err: number) => {
			writeErr(err, "Bad file decode");
			return 0;
		};
		exports.tinylid_load = () => 0;
		exports.tinylid_predict = () => 1;

		const bindings = new TinyAsrWasmBindings(
			exports as unknown as ConstructorParameters<typeof TinyAsrWasmBindings>[0]
		);
		expect(() => bindings.loadModel("en-ru-uk.tzf", new Uint8Array(8))).toThrow(/Silero VAD/i);
		bindings.setHelperModels(new Uint8Array(8), null);
		expect(() => bindings.loadModel("bad.tzf", new Uint8Array(8))).toThrow("Bad TZF header");
		expect(() => bindings.startSession("missing.tzf", "en", 1, false)).toThrow(/not loaded/i);
		expect(() => bindings.transcribeFile("missing.tzf", "en", 1, new Float32Array(16))).toThrow(/not loaded/i);

		exports.tinyasr_load = (_a: number, _al: number, _v: number, _vl: number, err: number) => {
			new Uint8Array(exports.memory.buffer)[err] = 0;
			return 100;
		};
		bindings.loadModel("ok.tzf", new Uint8Array(8));
		expect(() => bindings.startSession("ok.tzf", "en", 1, false)).toThrow("Bad session");
		expect(() => bindings.transcribeFile("ok.tzf", "en", 1, new Float32Array(16))).toThrow("Bad file decode");
		expect(() => bindings.loadLid(new Uint8Array(8))).toThrow(/Invalid tinylid/i);
		expect(bindings.isLidLoaded()).toBe(false);
		expect(bindings.predictLanguage(new Float32Array(160))).toBeNull();
		bindings.dispose();
		expect(allocs.size).toBe(0);
	});
});
