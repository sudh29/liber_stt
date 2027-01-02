import { describe, expect, it, vi } from "vitest";
import { gzipSync } from "fflate";
import * as obsidian from "obsidian";
import { App, Plugin } from "obsidian";
import { gunzipBytes } from "@/utils/gzip";
import { sanitizePluginSubdir, sanitizeVaultFolderPath } from "@/utils/path";
import { ModelStorageService, validateModelMagic } from "./ModelStorageService";

function makeMockVadBytes(): Uint8Array {
	const buf = new Uint8Array(32).fill(7);
	buf[0] = 0x08;
	buf[1] = 0x08;
	return buf;
}

describe("ModelStorageService", () => {
	it("validates TZF, TPAR, TLID, and ONNX headers and rejects corrupt files", () => {
		const validTzf = new Uint8Array(32);
		validTzf.set(new TextEncoder().encode("TZF7"));
		expect(() => validateModelMagic("en-ru-uk.tzf", validTzf)).not.toThrow();

		const invalidTzf = new Uint8Array(32);
		invalidTzf.set(new TextEncoder().encode("HTML"));
		expect(() => validateModelMagic("en-ru-uk.tzf", invalidTzf)).toThrow(/Invalid TinyASR/);

		const validTpar = new Uint8Array(32);
		validTpar.set(new TextEncoder().encode("TPAR4"));
		expect(() => validateModelMagic("tinypar.tpar", validTpar)).not.toThrow();

		const validTlid = new Uint8Array(32);
		validTlid.set(new TextEncoder().encode("TLID\x01\x00\x00\x00"));
		expect(() => validateModelMagic("tinylid.bin", validTlid)).not.toThrow();

		const htmlPayload = new Uint8Array(32);
		htmlPayload.set(new TextEncoder().encode("<html>error</html>"));
		expect(() => validateModelMagic("tinylid.bin", htmlPayload)).toThrow(/Invalid tinylid/);
		expect(() => validateModelMagic("silero_vad.onnx", htmlPayload)).toThrow(/Invalid ONNX/);
		expect(() => validateModelMagic("silero_vad.onnx", makeMockVadBytes())).not.toThrow();
	});

	it("saves gzipped models unpacked to vault adapter, reads, lists, and deletes them", async () => {
		const app = new App();
		const plugin = new Plugin(app as any, { id: "liber-voice" });
		const storage = new ModelStorageService(app as any, plugin as any);

		const rawModel = new Uint8Array(64);
		rawModel.set(new TextEncoder().encode("TZF7payload"));
		const gzipped = gzipSync(rawModel);

		await storage.saveModel("en-ru-uk.tzf.gz", gzipped);
		expect(await storage.hasModel("en-ru-uk.tzf")).toBe(true);

		const readBack = await storage.readModel("en-ru-uk.tzf");
		expect(readBack).toEqual(rawModel);

		const list = await storage.listInstalledModels();
		expect(list.some((m) => m.file === "en-ru-uk.tzf" && m.sizeBytes === 64)).toBe(true);

		await storage.deleteModel("en-ru-uk.tzf");
		expect(await storage.hasModel("en-ru-uk.tzf")).toBe(false);

		await expect(storage.saveModel("silero_vad.onnx", makeMockVadBytes(), "0".repeat(64))).rejects.toThrow(
			/integrity check failed/i
		);
		expect(await storage.hasModel("silero_vad.onnx")).toBe(false);
	});

	it("falls back to Hugging Face mirror when primary GitHub download fails", async () => {
		const app = new App();
		const plugin = new Plugin(app as any, { id: "liber-voice" });
		const storage = new ModelStorageService(app as any, plugin as any);

		const rawVad = makeMockVadBytes();
		const gzVad = gzipSync(rawVad);

		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(new Response("Not Found", { status: 404 }))
			.mockResolvedValueOnce(new Response("Not Found", { status: 404 }))
			.mockResolvedValueOnce(new Response(gzVad.buffer as ArrayBuffer, { status: 200 }));
		vi.stubGlobal("fetch", fetchMock);

		const progressEvents: number[] = [];
		const saved = await storage.downloadModel("silero_vad.onnx", {
			mirror: "github",
			onProgress: (p) => progressEvents.push(p.loadedBytes),
		});

		expect(saved).toEqual(rawVad);
		expect(fetchMock).toHaveBeenCalledTimes(3);
		expect(progressEvents.length).toBeGreaterThan(0);
	});

	it("uses Obsidian requestUrl fallback for built-in mirrors when fetch throws a CORS/network error", async () => {
		const app = new App();
		const plugin = new Plugin(app as any, { id: "liber-voice" });
		const storage = new ModelStorageService(app as any, plugin as any);

		const rawVad = makeMockVadBytes();
		const gzVad = gzipSync(rawVad);

		vi.stubGlobal(
			"fetch",
			vi.fn().mockRejectedValue(new TypeError("CORS blocked"))
		);
		const requestUrlSpy = vi.spyOn(obsidian, "requestUrl").mockResolvedValue({
			status: 200,
			arrayBuffer: gzVad.buffer.slice(gzVad.byteOffset, gzVad.byteOffset + gzVad.byteLength) as ArrayBuffer,
			text: "",
		});

		const saved = await storage.downloadModel("silero_vad.onnx", { mirror: "github" });
		expect(requestUrlSpy).toHaveBeenCalled();
		expect(saved).toEqual(rawVad);
	});

	it("does not route custom mirror CORS or redirects through requestUrl", async () => {
		const app = new App();
		const plugin = new Plugin(app as any, { id: "liber-voice" });
		const storage = new ModelStorageService(app as any, plugin as any);
		const fetchMock = vi.fn().mockRejectedValue(new TypeError("CORS blocked or redirected"));
		vi.stubGlobal("fetch", fetchMock);
		const requestUrlSpy = vi.spyOn(obsidian, "requestUrl");

		await expect(
			storage.downloadModel("silero_vad.onnx", {
				mirror: "custom",
				customMirrorUrl: "https://mirror.example.org/models",
			})
		).rejects.toThrow(/browser CORS and must not redirect/i);
		expect(fetchMock).toHaveBeenCalledWith(
			expect.stringContaining("https://mirror.example.org/models/"),
			expect.objectContaining({ redirect: "error" })
		);
		expect(requestUrlSpy).not.toHaveBeenCalled();
	});

	it("rejects oversized model responses from Content-Length before reading the body", async () => {
		const app = new App();
		const plugin = new Plugin(app as any, { id: "liber-voice" });
		const storage = new ModelStorageService(app as any, plugin as any);
		const arrayBuffer = vi.fn().mockResolvedValue(new ArrayBuffer(0));
		const fetchMock = vi.fn().mockResolvedValue({
			ok: true,
			status: 200,
			headers: { get: () => String(160 * 1024 * 1024 + 1) },
			body: null,
			arrayBuffer,
		});
		vi.stubGlobal("fetch", fetchMock);

		await expect(storage.downloadModel("silero_vad.onnx", { mirror: "github" })).rejects.toThrow(
			/safety limit/i
		);
		expect(arrayBuffer).not.toHaveBeenCalled();
	});

	it("checks storage quota via navigator.storage.estimate and rejects downloads exceeding quota", async () => {
		const app = new App();
		const plugin = new Plugin(app as any, { id: "liber-voice" });
		const storage = new ModelStorageService(app as any, plugin as any);

		const unknownQuota = await storage.checkStorageQuota(1024);
		expect(unknownQuota.ok).toBe(true);

		const estimateSpy = vi.fn().mockResolvedValue({ quota: 1_000_000, usage: 990_000 });
		Object.defineProperty(navigator, "storage", {
			configurable: true,
			value: { estimate: estimateSpy },
		});

		const tightQuota = await storage.checkStorageQuota(500_000);
		expect(tightQuota.ok).toBe(false);
		expect(tightQuota.availableBytes).toBe(10_000);
		expect(tightQuota.quotaBytes).toBe(1_000_000);

		await expect(
			storage.downloadModel("en-ru-uk.tzf", { mirror: "github" })
		).rejects.toThrow(/storage|space|quota/i);

		estimateSpy.mockResolvedValue({ quota: 500_000_000, usage: 1000 });
		const ampleQuota = await storage.checkStorageQuota(500_000);
		expect(ampleQuota.ok).toBe(true);
	});

	it("persists SHA-256 metadata and verifies valid vs corrupted model files", async () => {
		const app = new App();
		const plugin = new Plugin(app as any, { id: "liber-voice" });
		const storage = new ModelStorageService(app as any, plugin as any);

		const validTzf = new Uint8Array(64);
		validTzf.set(new TextEncoder().encode("TZF7validmodelbytes"));
		const validPara = new Uint8Array(32);
		validPara.set(new TextEncoder().encode("TPAR4validpara"));

		await storage.saveModel("en-ru-uk.tzf.gz", gzipSync(validTzf));
		await storage.saveModel("tinypar.tpar", validPara);

		const listed = await storage.listInstalledModels();
		const enMeta = listed.find((m) => m.file === "en-ru-uk.tzf");
		expect(enMeta?.sha256).toMatch(/^[a-f0-9]{64}$/);

		const cleanReport = await storage.verifyInstalledModels();
		expect(cleanReport.corrupted).toEqual([]);
		expect(cleanReport.valid).toEqual(expect.arrayContaining(["en-ru-uk.tzf", "tinypar.tpar"]));

		// Mutate payload bytes while keeping magic header intact -> SHA-256 / size mismatch
		const tamperedTzf = new Uint8Array(64);
		tamperedTzf.set(new TextEncoder().encode("TZF7corruptedbytes!"));
		await app.vault.adapter.writeBinary(storage.getModelPath("en-ru-uk.tzf"), tamperedTzf.buffer);

		// Overwrite tinypar magic header -> magic validation failure
		const badMagicPara = new Uint8Array(32);
		badMagicPara.set(new TextEncoder().encode("BAD!invalidmagic"));
		await app.vault.adapter.writeBinary(storage.getModelPath("tinypar.tpar"), badMagicPara.buffer);

		const corruptReport = await storage.verifyInstalledModels();
		expect(corruptReport.corrupted).toEqual(expect.arrayContaining(["en-ru-uk.tzf", "tinypar.tpar"]));
		expect(corruptReport.valid).toEqual([]);

		// Custom mirror without base URL throws clearly
		await expect(
			storage.downloadModel("tinypar.tpar", { mirror: "custom", customMirrorUrl: "  " })
		).rejects.toThrow();

		// Non-HTTPS custom mirror URL is rejected before any network request
		const blockedFetch = vi.fn();
		vi.stubGlobal("fetch", blockedFetch);
		await expect(
			storage.downloadModel("tinypar.tpar", {
				mirror: "custom",
				customMirrorUrl: "http://127.0.0.1:8080/models",
			})
		).rejects.toThrow(/HTTPS/i);
		expect(blockedFetch).not.toHaveBeenCalled();

		// Path traversal, home/drive prefixes, and control characters in folder/file names are blocked
		(plugin as unknown as { settings: { modelsSubdir: string } }).settings = {
			modelsSubdir: "../../escape",
		};
		expect(() => storage.getModelsDirectory()).toThrow(/traversal/i);
		(plugin as unknown as { settings: { modelsSubdir: string } }).settings = {
			modelsSubdir: "models",
		};
		expect(() => storage.getModelPath("..")).toThrow(/Invalid model filename/);
		expect(() => sanitizePluginSubdir("/absolute")).toThrow(/relative/i);
		expect(() => sanitizeVaultFolderPath("Notes/../../secrets")).toThrow(/traversal/i);
		expect(() => sanitizeVaultFolderPath("~/home")).toThrow(/inside the Obsidian vault/i);
		expect(() => sanitizeVaultFolderPath("bad\x00path")).toThrow(/control/i);
		expect(sanitizeVaultFolderPath("/", "Voice Notes")).toBe("");

		// Bounded gzip & raw payload decompression blocks oversized/bomb payloads (both DecompressionStream & fflate fallback)
		const oversizedRaw = new Uint8Array(4096).fill(65);
		await expect(gunzipBytes(oversizedRaw, 1024)).rejects.toThrow(/safety limit/i);
		const bombGz = gzipSync(oversizedRaw);
		await expect(gunzipBytes(bombGz, 1024)).rejects.toThrow(/safety limit/i);

		const originalDS = globalThis.DecompressionStream;
		vi.stubGlobal("DecompressionStream", undefined);
		try {
			const smallGz = gzipSync(new Uint8Array(128).fill(42));
			const unpackedFallback = await gunzipBytes(smallGz, 1024);
			expect(unpackedFallback.byteLength).toBe(128);
			await expect(gunzipBytes(bombGz, 1024)).rejects.toThrow(/safety limit/i);
		} finally {
			vi.stubGlobal("DecompressionStream", originalDS);
		}

		// Deleting non-existent model is a safe no-op
		await expect(storage.deleteModel("missing-pack.tzf")).resolves.toBeUndefined();

		// Reading non-existent model throws descriptive error
		await expect(storage.readModel("missing-pack.tzf")).rejects.toThrow();

		// Aborted signal cancels download immediately
		const abortCtrl = new AbortController();
		abortCtrl.abort();
		await expect(
			storage.downloadModel("tinypar.tpar", { mirror: "github", signal: abortCtrl.signal })
		).rejects.toThrow();

		// Missing response.body falls back cleanly to response.arrayBuffer()
		const validVadNoBody = makeMockVadBytes();
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue({
				ok: true,
				headers: { get: () => null },
				body: null,
				arrayBuffer: async () => validVadNoBody.buffer.slice(0),
			})
		);
		const noBodyBytes = await storage.downloadModel("silero_vad.onnx", { mirror: "huggingface" });
		expect(noBodyBytes).toEqual(validVadNoBody);

		// HTTP error from requestUrl fallback surfaces cleanly
		vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("CORS")));
		vi.spyOn(obsidian, "requestUrl").mockResolvedValue({ status: 500, arrayBuffer: new ArrayBuffer(0), text: "" });
		await expect(
			storage.downloadModel("tinypar.tpar", { mirror: "github" })
		).rejects.toThrow(/HTTP 500/);

		// verifyInstalledModels catches byte-length mismatch against stored metadata
		const shorterPara = new Uint8Array(24);
		shorterPara.set(new TextEncoder().encode("TPAR4short"));
		await app.vault.adapter.writeBinary(storage.getModelPath("tinypar.tpar"), shorterPara.buffer);
		const sizeMismatch = await storage.verifyInstalledModels();
		expect(sizeMismatch.corrupted).toContain("tinypar.tpar");
	});
});
