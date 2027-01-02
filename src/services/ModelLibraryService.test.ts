import { describe, expect, it, vi } from "vitest";
import type { ModelStorageService } from "@/inference";
import type { InstalledModelInfo } from "@/types";
import { ModelLibraryService } from "./ModelLibraryService";

function createStorage() {
	return {
		listInstalledModels: vi.fn().mockResolvedValue([]),
		downloadModel: vi.fn().mockResolvedValue(new Uint8Array([1])),
		saveModel: vi.fn().mockResolvedValue(undefined),
		deleteModel: vi.fn().mockResolvedValue(undefined),
	} as unknown as ModelStorageService;
}

describe("ModelLibraryService", () => {
	it("refreshes the installed cache and returns defensive model-name snapshots", async () => {
		const storage = createStorage();
		const installedModel: InstalledModelInfo = {
			file: "en-ru-uk.tzf",
			sizeBytes: 10,
			installedAt: 1,
		};
		vi.mocked(storage.listInstalledModels).mockResolvedValue([installedModel]);
		const service = new ModelLibraryService(storage, () => ({ mirror: "github" }), vi.fn(), vi.fn());

		await service.refresh();
		const names = service.getInstalledNames();
		names.clear();

		expect(service.hasInstalled("en-ru-uk.tzf")).toBe(true);
		expect(service.hasAnyInstalled()).toBe(true);
	});

	it("forwards mirror settings and progress, then caches the unpacked file name", async () => {
		const storage = createStorage();
		const onProgress = vi.fn();
		const onChanged = vi.fn();
		const service = new ModelLibraryService(
			storage,
			() => ({ mirror: "custom", customMirrorUrl: "https://models.example.test" }),
			onProgress,
			onChanged
		);
		const progress = {
			file: "en-ru-uk.tzf.gz",
			loadedBytes: 10,
			totalBytes: 10,
			phase: "saving" as const,
		};
		vi.mocked(storage.downloadModel).mockImplementation(async (_file, options) => {
			options.onProgress?.(progress);
			return new Uint8Array([1]);
		});

		await expect(service.download("en-ru-uk.tzf.gz")).resolves.toBe(true);

		const options = vi.mocked(storage.downloadModel).mock.calls[0]?.[1];
		expect(options).toMatchObject({
			mirror: "custom",
			customMirrorUrl: "https://models.example.test",
		});
		expect(options?.signal).toBeInstanceOf(AbortSignal);
		expect(service.hasInstalled("en-ru-uk.tzf")).toBe(true);
		expect(onProgress).toHaveBeenNthCalledWith(1, progress);
		expect(onProgress).toHaveBeenLastCalledWith(null);
		expect(onChanged).toHaveBeenCalledTimes(1);
	});

	it("treats a cancelled download as a non-error and does not cache it", async () => {
		const storage = createStorage();
		const onProgress = vi.fn();
		const onChanged = vi.fn();
		vi.mocked(storage.downloadModel).mockImplementation(
			(_file, options) =>
				new Promise((_resolve, reject) => {
					options.signal?.addEventListener(
						"abort",
						() => reject(new DOMException("Aborted", "AbortError")),
						{ once: true }
					);
				})
		);
		const service = new ModelLibraryService(storage, () => ({ mirror: "github" }), onProgress, onChanged);

		const download = service.download("tinypar.tpar");
		service.cancelDownload();

		await expect(download).resolves.toBe(false);
		expect(service.hasInstalled("tinypar.tpar")).toBe(false);
		expect(onChanged).not.toHaveBeenCalled();
		expect(onProgress).toHaveBeenLastCalledWith(null);
	});

	it("does not cache failed downloads and keeps import/delete cache state in sync", async () => {
		const storage = createStorage();
		const onChanged = vi.fn();
		const service = new ModelLibraryService(storage, () => ({ mirror: "github" }), vi.fn(), onChanged);
		vi.mocked(storage.downloadModel).mockRejectedValueOnce(new Error("Mirror offline"));

		await expect(service.download("fr-de.tzf")).rejects.toThrow("Mirror offline");
		expect(service.hasInstalled("fr-de.tzf")).toBe(false);

		await service.importLocalFile("fr-de.tzf.gz", new Uint8Array([1]));
		expect(service.hasInstalled("fr-de.tzf")).toBe(true);
		await service.deleteFile("fr-de.tzf");
		expect(service.hasInstalled("fr-de.tzf")).toBe(false);
		expect(storage.saveModel).toHaveBeenCalledWith("fr-de.tzf.gz", expect.any(Uint8Array));
		expect(storage.deleteModel).toHaveBeenCalledWith("fr-de.tzf");
		expect(onChanged).toHaveBeenCalledTimes(2);
	});
});
