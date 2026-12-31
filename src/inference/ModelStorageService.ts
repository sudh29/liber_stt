import { App, normalizePath, Plugin, requestUrl } from "obsidian";
import {
	findModelByFile,
	getMirrorBaseUrl,
	TINYASR_GITHUB_MIRROR_BASE,
	TINYASR_HUGGINGFACE_MIRROR_BASE,
	TINYASR_LID_FILE,
	TINYASR_PARA_FILE,
	TINYASR_VAD_FILE,
} from "@/constants";
import type {
	InstalledModelInfo,
	ModelDownloadProgress,
	ModelIntegrityReport,
	ModelMirrorSource,
	StorageQuotaCheck,
} from "@/types";
import { gunzipBytes } from "@/utils/gzip";

const METADATA_FILENAME = "models-meta.json";

interface StoredModelMeta {
	sizeBytes: number;
	sha256?: string;
	installedAt: number;
}

/**
 * Computes lowercase SHA-256 hex digest using Web Crypto when available.
 */
async function computeSha256Hex(bytes: Uint8Array): Promise<string | undefined> {
	const subtle =
		typeof window !== "undefined" ? window.crypto?.subtle : undefined;
	if (!subtle || typeof subtle.digest !== "function") {
		return undefined;
	}
	try {
		const copy = bytes.buffer.slice(
			bytes.byteOffset,
			bytes.byteOffset + bytes.byteLength
		) as ArrayBuffer;
		const digest = await subtle.digest("SHA-256", copy);
		return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
	} catch {
		return undefined;
	}
}

/**
 * Validates unpacked TinyASR / helper model magic headers before writing to disk.
 */
export function validateModelMagic(file: string, bytes: Uint8Array): void {
	if (bytes.byteLength < 16) {
		throw new Error(`Model file "${file}" is unexpectedly small (${bytes.byteLength} bytes).`);
	}

	if (file.endsWith(".tzf")) {
		const magic = String.fromCharCode(
			bytes[0] ?? 0,
			bytes[1] ?? 0,
			bytes[2] ?? 0,
			bytes[3] ?? 0
		);
		if (!magic.startsWith("TZF")) {
			throw new Error(`Invalid TinyASR model header for "${file}" (got "${magic}").`);
		}
	} else if (file.endsWith(".tpar")) {
		const magic = String.fromCharCode(
			bytes[0] ?? 0,
			bytes[1] ?? 0,
			bytes[2] ?? 0,
			bytes[3] ?? 0
		);
		if (!magic.startsWith("TPAR")) {
			throw new Error(`Invalid tinypar header for "${file}" (got "${magic}").`);
		}
	}
}

/**
 * Cross-platform binary model storage manager using Obsidian's vault.adapter
 * (works on Desktop Electron, Android, and iPadOS without Node fs).
 */
export class ModelStorageService {
	constructor(
		private readonly app: App,
		private readonly plugin: Plugin
	) {}

	getModelsDirectory(): string {
		const pluginDir =
			this.plugin.manifest.dir ??
			`${this.app.vault.configDir}/plugins/${this.plugin.manifest.id}`;
		const settings = (this.plugin as unknown as { settings?: { modelsSubdir?: string } }).settings;
		const subdir = settings?.modelsSubdir?.trim() || "models";
		return normalizePath(`${pluginDir}/${subdir}`);
	}

	getModelPath(file: string): string {
		const cleanName = file.replace(/^.*[\\/]/, "").replace(/\.gz$/i, "");
		return normalizePath(`${this.getModelsDirectory()}/${cleanName}`);
	}

	private getMetadataPath(): string {
		return normalizePath(`${this.getModelsDirectory()}/${METADATA_FILENAME}`);
	}

	async ensureModelsDirectory(): Promise<void> {
		const dir = this.getModelsDirectory();
		const exists = await this.app.vault.adapter.exists(dir);
		if (!exists) {
			await this.app.vault.adapter.mkdir(dir);
		}
	}

	async checkStorageQuota(requiredCompressedBytes: number): Promise<StorageQuotaCheck> {
		if (
			typeof navigator === "undefined" ||
			typeof navigator.storage?.estimate !== "function"
		) {
			return { ok: true, availableBytes: null, quotaBytes: null };
		}
		try {
			const est = await navigator.storage.estimate();
			const quotaBytes = typeof est.quota === "number" ? est.quota : null;
			const usageBytes = typeof est.usage === "number" ? est.usage : 0;
			if (quotaBytes === null) {
				return { ok: true, availableBytes: null, quotaBytes: null };
			}
			const availableBytes = Math.max(0, quotaBytes - usageBytes);
			// Require ~2.2x compressed bytes to cover download + unpacked storage safely
			const ok = availableBytes >= requiredCompressedBytes * 2.2;
			return { ok, availableBytes, quotaBytes };
		} catch {
			return { ok: true, availableBytes: null, quotaBytes: null };
		}
	}

	async hasModel(file: string): Promise<boolean> {
		const targetPath = this.getModelPath(file);
		return await this.app.vault.adapter.exists(targetPath);
	}

	async readModel(file: string): Promise<Uint8Array> {
		const targetPath = this.getModelPath(file);
		const exists = await this.app.vault.adapter.exists(targetPath);
		if (!exists) {
			throw new Error(`Model file "${file}" is not installed in ${targetPath}.`);
		}
		const buf = await this.app.vault.adapter.readBinary(targetPath);
		return new Uint8Array(buf);
	}

	async saveModel(file: string, rawOrGzippedBytes: ArrayBuffer | Uint8Array): Promise<Uint8Array> {
		await this.ensureModelsDirectory();
		const unpacked = await gunzipBytes(rawOrGzippedBytes);
		const cleanFile = file.replace(/\.gz$/i, "");
		validateModelMagic(cleanFile, unpacked);
		const targetPath = this.getModelPath(cleanFile);
		const exactBuffer = unpacked.buffer.slice(
			unpacked.byteOffset,
			unpacked.byteOffset + unpacked.byteLength
		) as ArrayBuffer;
		await this.app.vault.adapter.writeBinary(targetPath, exactBuffer);

		const sha256 = await computeSha256Hex(unpacked);
		const metaMap = await this.readMetadataMap();
		metaMap[cleanFile] = {
			sizeBytes: unpacked.byteLength,
			sha256,
			installedAt: Date.now(),
		};
		await this.writeMetadataMap(metaMap);
		return unpacked;
	}

	async deleteModel(file: string): Promise<void> {
		const cleanFile = file.replace(/\.gz$/i, "");
		const targetPath = this.getModelPath(cleanFile);
		if (await this.app.vault.adapter.exists(targetPath)) {
			await this.app.vault.adapter.remove(targetPath);
		}
		const metaMap = await this.readMetadataMap();
		if (cleanFile in metaMap) {
			delete metaMap[cleanFile];
			await this.writeMetadataMap(metaMap);
		}
	}

	async listInstalledModels(): Promise<InstalledModelInfo[]> {
		const dir = this.getModelsDirectory();
		if (!(await this.app.vault.adapter.exists(dir))) {
			return [];
		}
		try {
			const [listing, metaMap] = await Promise.all([
				this.app.vault.adapter.list(dir),
				this.readMetadataMap(),
			]);
			const results: InstalledModelInfo[] = [];
			for (const filePath of listing.files) {
				const name = filePath.split("/").pop() ?? filePath;
				if (name === METADATA_FILENAME) continue;
				const stat = await this.app.vault.adapter.stat(filePath);
				const meta = metaMap[name];
				results.push({
					file: name,
					sizeBytes: stat?.size ?? meta?.sizeBytes ?? 0,
					installedAt: meta?.installedAt ?? stat?.mtime ?? 0,
					sha256: meta?.sha256,
				});
			}
			return results.sort((a, b) => a.file.localeCompare(b.file));
		} catch {
			return [];
		}
	}

	/**
	 * Verifies installed model headers, byte counts, and recorded SHA-256 digests.
	 */
	async verifyInstalledModels(): Promise<ModelIntegrityReport> {
		const installed = await this.listInstalledModels();
		const metaMap = await this.readMetadataMap();
		const valid: string[] = [];
		const corrupted: string[] = [];

		for (const item of installed) {
			try {
				const bytes = await this.readModel(item.file);
				validateModelMagic(item.file, bytes);
				const meta = metaMap[item.file];
				if (meta && meta.sizeBytes > 0 && bytes.byteLength !== meta.sizeBytes) {
					corrupted.push(item.file);
					continue;
				}
				if (meta?.sha256) {
					const actual = await computeSha256Hex(bytes);
					if (actual && actual !== meta.sha256) {
						corrupted.push(item.file);
						continue;
					}
				}
				valid.push(item.file);
			} catch {
				corrupted.push(item.file);
			}
		}

		return { valid, corrupted };
	}

	/**
	 * Downloads and unpacks a model file (only called on explicit user action).
	 * Checks device storage quota and falls back cleanly between GitHub & Hugging Face mirrors.
	 */
	async downloadModel(
		file: string,
		options: {
			mirror: ModelMirrorSource;
			customMirrorUrl?: string;
			signal?: AbortSignal;
			onProgress?: (progress: ModelDownloadProgress) => void;
		}
	): Promise<Uint8Array> {
		const cleanFile = file.replace(/\.gz$/i, "");
		const estBytes = (findModelByFile(cleanFile)?.mb ?? 34) * 1e6;
		const quota = await this.checkStorageQuota(estBytes);
		if (!quota.ok && quota.availableBytes !== null) {
			const availMb = (quota.availableBytes / 1e6).toFixed(1);
			throw new Error(
				`Insufficient storage quota (${availMb} MB available) to download and unpack ${cleanFile}.`
			);
		}

		const primaryBase = getMirrorBaseUrl(options.mirror, options.customMirrorUrl);
		const bases = [primaryBase];
		if (options.mirror !== "custom") {
			const secondary =
				primaryBase === TINYASR_GITHUB_MIRROR_BASE
					? TINYASR_HUGGINGFACE_MIRROR_BASE
					: TINYASR_GITHUB_MIRROR_BASE;
			bases.push(secondary);
		}

		let lastError: Error | null = null;
		for (const base of bases) {
			for (const candidateName of [`${cleanFile}.gz`, cleanFile]) {
				const url = `${base}${candidateName}`;
				try {
					const bytes = await this.fetchWithProgress(
						url,
						cleanFile,
						options.signal,
						options.onProgress
					);
					options.onProgress?.({
						file: cleanFile,
						loadedBytes: bytes.byteLength,
						totalBytes: bytes.byteLength,
						phase: "unpacking",
					});
					const unpacked = await this.saveModel(cleanFile, bytes);
					return unpacked;
				} catch (err) {
					if (err instanceof DOMException && err.name === "AbortError") {
						throw err;
					}
					lastError = err instanceof Error ? err : new Error(String(err));
				}
			}
		}

		throw lastError ?? new Error(`Could not download model "${cleanFile}".`);
	}

	private async readMetadataMap(): Promise<Record<string, StoredModelMeta>> {
		const metaPath = this.getMetadataPath();
		try {
			if (!(await this.app.vault.adapter.exists(metaPath))) {
				return {};
			}
			const raw = await this.app.vault.adapter.read(metaPath);
			const parsed: unknown = JSON.parse(raw);
			return parsed && typeof parsed === "object"
				? (parsed as Record<string, StoredModelMeta>)
				: {};
		} catch {
			return {};
		}
	}

	private async writeMetadataMap(map: Record<string, StoredModelMeta>): Promise<void> {
		try {
			await this.ensureModelsDirectory();
			await this.app.vault.adapter.write(this.getMetadataPath(), JSON.stringify(map, null, 2));
		} catch {
			// Metadata persistence is non-fatal
		}
	}

	private async fetchWithProgress(
		url: string,
		file: string,
		signal?: AbortSignal,
		onProgress?: (progress: ModelDownloadProgress) => void
	): Promise<Uint8Array> {
		const specMb = findModelByFile(file)?.mb;
		const fallbackTotal =
			file === TINYASR_VAD_FILE
				? 1.9 * 1e6
				: file === TINYASR_LID_FILE
					? 3.9 * 1e6
					: file === TINYASR_PARA_FILE
						? 0.7 * 1e6
						: (specMb ?? 34) * 1e6;

		// Prefer streaming window.fetch when CORS permits for real-time byte progress;
		// fall back to Obsidian's CORS-free requestUrl for mirrors/redirects (e.g. Hugging Face).
		const streamFetch =
			typeof window !== "undefined" && typeof window.fetch === "function"
				? window.fetch.bind(window)
				: null;
		if (streamFetch) {
			try {
				const response = await streamFetch(url, { signal });
				if (!response.ok) {
					throw new Error(`HTTP ${response.status} from ${url}`);
				}
				const contentLength = Number(response.headers.get("content-length") ?? 0);
				const totalBytes = contentLength > 0 ? contentLength : fallbackTotal;

				if (!response.body) {
					const buf = new Uint8Array(await response.arrayBuffer());
					onProgress?.({
						file,
						loadedBytes: buf.byteLength,
						totalBytes: buf.byteLength,
						phase: "downloading",
					});
					return buf;
				}

				const reader = response.body.getReader();
				const chunks: Uint8Array[] = [];
				let loadedBytes = 0;

				onProgress?.({ file, loadedBytes: 0, totalBytes, phase: "downloading" });
				for (;;) {
					const { done, value } = await reader.read();
					if (done) break;
					if (value) {
						chunks.push(value);
						loadedBytes += value.byteLength;
						onProgress?.({ file, loadedBytes, totalBytes, phase: "downloading" });
					}
				}

				const merged = new Uint8Array(loadedBytes);
				let offset = 0;
				for (const chunk of chunks) {
					merged.set(chunk, offset);
					offset += chunk.byteLength;
				}
				return merged;
			} catch (err) {
				if (err instanceof DOMException && err.name === "AbortError") {
					throw err;
				}
				if (err instanceof Error && err.message.startsWith("HTTP ")) {
					throw err;
				}
			}
		}

		if (signal?.aborted) {
			throw new DOMException("Aborted", "AbortError");
		}
		onProgress?.({ file, loadedBytes: 0, totalBytes: fallbackTotal, phase: "downloading" });
		const res = await requestUrl({ url, method: "GET" });
		if (res.status >= 400) {
			throw new Error(`HTTP ${res.status} from ${url}`);
		}
		const bytes = new Uint8Array(res.arrayBuffer);
		onProgress?.({
			file,
			loadedBytes: bytes.byteLength,
			totalBytes: bytes.byteLength,
			phase: "downloading",
		});
		return bytes;
	}
}
