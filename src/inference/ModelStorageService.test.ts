import { describe, expect, it, vi } from "vitest";
import { gzipSync } from "fflate";
import * as obsidian from "obsidian";
import { App, Plugin } from "obsidian";
import { ModelStorageService, validateModelMagic } from "./ModelStorageService";

describe("ModelStorageService", () => {
	it("validates TZF and TPAR magic headers and rejects corrupt files", () => {
		const validTzf = new Uint8Array(32);
		validTzf.set(new TextEncoder().encode("TZF7"));
		expect(() => validateModelMagic("en-ru-uk.tzf", validTzf)).not.toThrow();

		const invalidTzf = new Uint8Array(32);
		invalidTzf.set(new TextEncoder().encode("HTML"));
		expect(() => validateModelMagic("en-ru-uk.tzf", invalidTzf)).toThrow(/Invalid TinyASR/);

		const validTpar = new Uint8Array(32);
		validTpar.set(new TextEncoder().encode("TPAR4"));
		expect(() => validateModelMagic("tinypar.tpar", validTpar)).not.toThrow();
	});

	it("saves gzipped models unpacked to vault adapter, reads, lists, and deletes them", async () => {
		const app = new App();
		const plugin = new Plugin(app as any, { id: "liber-stt" });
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
	});

	it("falls back to Hugging Face mirror when primary GitHub download fails", async () => {
		const app = new App();
		const plugin = new Plugin(app as any, { id: "liber-stt" });
		const storage = new ModelStorageService(app as any, plugin as any);

		const rawVad = new Uint8Array(32).fill(7);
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

	it("falls back to Obsidian requestUrl when fetch throws CORS/network error", async () => {
		const app = new App();
		const plugin = new Plugin(app as any, { id: "liber-stt" });
		const storage = new ModelStorageService(app as any, plugin as any);

		const rawPara = new Uint8Array(32);
		rawPara.set(new TextEncoder().encode("TPAR4test"));
		const gzPara = gzipSync(rawPara);

		vi.stubGlobal(
			"fetch",
			vi.fn().mockRejectedValue(new TypeError("CORS blocked"))
		);
		const requestUrlSpy = vi.spyOn(obsidian, "requestUrl").mockResolvedValue({
			status: 200,
			arrayBuffer: gzPara.buffer.slice(gzPara.byteOffset, gzPara.byteOffset + gzPara.byteLength) as ArrayBuffer,
			text: "",
		});

		const saved = await storage.downloadModel("tinypar.tpar", {
			mirror: "custom",
			customMirrorUrl: "https://mirror.example.org/models",
		});
		expect(requestUrlSpy).toHaveBeenCalled();
		expect(saved).toEqual(rawPara);
	});

	it("checks storage quota via navigator.storage.estimate and rejects downloads exceeding quota", async () => {
		const app = new App();
		const plugin = new Plugin(app as any, { id: "liber-stt" });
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
		const plugin = new Plugin(app as any, { id: "liber-stt" });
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
	});
});
