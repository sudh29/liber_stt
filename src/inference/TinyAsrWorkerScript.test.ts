import fs from "node:fs";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { gunzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { TINYASR_WORKER_SOURCE } from "./TinyAsrWorkerScript";

const SCRATCH_MODELS_DIR =
	"/home/liberprimus/.gemini/antigravity/brain/465f0ea3-e55f-475e-9aa1-81fc7d3fe0f5/scratch/models_test";

function createNodeWorkerHarness(): {
	call: <T>(msg: Record<string, unknown>, onProgress?: (ev: { progress: number; lang: string }) => void) => Promise<T>;
	terminate: () => Promise<number>;
} {
	const bootstrap = `
const { parentPort } = require("node:worker_threads");
globalThis.self = {
	postMessage: (msg) => parentPort.postMessage(msg),
	onmessage: null,
};
parentPort.on("message", (data) => {
	if (typeof globalThis.self.onmessage === "function") {
		globalThis.self.onmessage({ data });
	}
});
${TINYASR_WORKER_SOURCE}
`;

	const worker = new Worker(bootstrap, { eval: true });
	let nextId = 1;
	const pending = new Map<
		number,
		{
			resolve: (v: unknown) => void;
			reject: (e: Error) => void;
			onProgress?: (ev: { progress: number; lang: string }) => void;
		}
	>();

	worker.on("message", (msg: Record<string, unknown>) => {
		if (msg.type === "fileProgress") {
			const entry = pending.get(Number(msg.id));
			entry?.onProgress?.({ progress: Number(msg.progress), lang: String(msg.lang ?? "") });
			return;
		}
		const id = Number(msg.id);
		const entry = pending.get(id);
		if (!entry) return;
		pending.delete(id);
		if (msg.ok) {
			entry.resolve(msg.result);
		} else {
			entry.reject(new Error(String(msg.error ?? "Worker call failed")));
		}
	});

	return {
		call<T>(
			msg: Record<string, unknown>,
			onProgress?: (ev: { progress: number; lang: string }) => void
		): Promise<T> {
			return new Promise<T>((resolve, reject) => {
				const id = nextId++;
				pending.set(id, {
					resolve: resolve as (v: unknown) => void,
					reject,
					onProgress,
				});
				worker.postMessage({ ...msg, id });
			});
		},
		terminate: () => worker.terminate(),
	};
}

function parsePcm16MonoWav(wavBytes: Uint8Array): Float32Array {
	const view = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);
	let offset = 12;
	while (offset + 8 <= wavBytes.byteLength) {
		const id = String.fromCharCode(
			wavBytes[offset] ?? 0,
			wavBytes[offset + 1] ?? 0,
			wavBytes[offset + 2] ?? 0,
			wavBytes[offset + 3] ?? 0
		);
		const size = view.getUint32(offset + 4, true);
		offset += 8;
		if (id === "data") {
			const samples = Math.floor(size / 2);
			const out = new Float32Array(samples);
			for (let i = 0; i < samples; i++) {
				out[i] = view.getInt16(offset + i * 2, true) / 32768;
			}
			return out;
		}
		offset += size + (size % 2);
	}
	throw new Error("Missing WAV data chunk");
}

describe("TinyAsrWorkerScript", () => {
	it("initializes real tinyasr.wasm ABI v10 inside worker_threads and handles error/null branches", async () => {
		const wasmGz = fs.readFileSync(path.resolve(process.cwd(), "src/assets/wasm/tinyasr.wasm.gz"));
		const wasm = gunzipSync(new Uint8Array(wasmGz));

		const harness = createNodeWorkerHarness();
		try {
			const initRes = await harness.call<{ abiVersion: number }>({
				type: "init",
				wasm: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength),
				vad: new ArrayBuffer(0),
			});
			expect(initRes.abiVersion).toBe(10);

			await expect(
				harness.call({
					type: "loadModel",
					file: "corrupt.tzf",
					buf: new Uint8Array([1, 2, 3, 4, 5, 6]).buffer,
				})
			).rejects.toThrow();

			const lidWhenUnloaded = await harness.call<null>({
				type: "predictLanguage",
				pcm: new Float32Array(1600),
			});
			expect(lidWhenUnloaded).toBeNull();

			const pushWhenNoSession = await harness.call<unknown[]>({
				type: "pushAudio",
				pcm: new Float32Array(320),
			});
			expect(pushWhenNoSession).toEqual([]);

			const finishedEmpty = await harness.call<unknown[]>({ type: "finishSession" });
			expect(finishedEmpty).toEqual([]);

			const disposeRes = await harness.call<null>({ type: "dispose" });
			expect(disposeRes).toBeNull();
		} finally {
			await harness.terminate();
		}
	});

	const hasLocalModels =
		fs.existsSync(path.join(SCRATCH_MODELS_DIR, "en-ru-uk.tzf.gz")) &&
		fs.existsSync(path.join(SCRATCH_MODELS_DIR, "silero_vad.onnx.gz")) &&
		fs.existsSync(path.join(SCRATCH_MODELS_DIR, "jfk.wav"));

	it.skipIf(!hasLocalModels)(
		"transcribes spoken English speech end-to-end when local TinyASR model files exist",
		async () => {
			const wasm = gunzipSync(
				new Uint8Array(fs.readFileSync(path.resolve(process.cwd(), "src/assets/wasm/tinyasr.wasm.gz")))
			);
			const vad = gunzipSync(new Uint8Array(fs.readFileSync(path.join(SCRATCH_MODELS_DIR, "silero_vad.onnx.gz"))));
			const model = gunzipSync(new Uint8Array(fs.readFileSync(path.join(SCRATCH_MODELS_DIR, "en-ru-uk.tzf.gz"))));
			const paraPath = path.join(SCRATCH_MODELS_DIR, "tinypar.tpar.gz");
			const lidPath = path.join(SCRATCH_MODELS_DIR, "tinylid.bin.gz");
			const para = fs.existsSync(paraPath) ? gunzipSync(new Uint8Array(fs.readFileSync(paraPath))) : null;
			const lid = fs.existsSync(lidPath) ? gunzipSync(new Uint8Array(fs.readFileSync(lidPath))) : null;
			const pcm = parsePcm16MonoWav(new Uint8Array(fs.readFileSync(path.join(SCRATCH_MODELS_DIR, "jfk.wav"))));

			const harness = createNodeWorkerHarness();
			try {
				const initRes = await harness.call<{ abiVersion: number }>({
					type: "init",
					wasm: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength),
					vad: vad.buffer.slice(vad.byteOffset, vad.byteOffset + vad.byteLength),
					para: para ? para.buffer.slice(para.byteOffset, para.byteOffset + para.byteLength) : undefined,
					lid: lid ? lid.buffer.slice(lid.byteOffset, lid.byteOffset + lid.byteLength) : undefined,
				});
				expect(initRes.abiVersion).toBe(10);

				if (lid) {
					const lidRes = await harness.call<{ lang: string; p: number } | null>({
						type: "predictLanguage",
						pcm: pcm.slice(0, 16000 * 5),
					});
					expect(lidRes?.lang).toBe("en");
					expect(lidRes?.p).toBeGreaterThan(0.5);
				}

				const langs = await harness.call<string[]>({
					type: "loadModel",
					file: "en-ru-uk.tzf",
					buf: model.buffer.slice(model.byteOffset, model.byteOffset + model.byteLength),
					unloadOthers: true,
				});
				expect(langs).toContain("en");

				const progressUpdates: number[] = [];
				const res = await harness.call<{
					words: Array<{ text?: string }>;
					lang: string;
					durationSec: number;
				}>(
					{
						type: "transcribeFile",
						modelFile: "en-ru-uk.tzf",
						lang: "en",
						beam: 1,
						pcm,
					},
					(ev) => progressUpdates.push(ev.progress)
				);

				const text = res.words
					.map((item) => item.text ?? "")
					.join(" ")
					.toLowerCase();
				expect(progressUpdates.length).toBeGreaterThan(0);
				expect(text).toContain("fellow americans");
				expect(text).toContain("country can do for you");
				await harness.call({ type: "dispose" });
			} finally {
				await harness.terminate();
			}
		},
		30_000
	);
});
