import type { ModelStorageService } from "@/inference";
import type { InstalledModelInfo, ModelDownloadProgress, ModelMirrorSource } from "@/types";

export interface ModelLibraryDownloadSettings {
	mirror: ModelMirrorSource;
	customMirrorUrl?: string;
}

/**
 * Owns the installed-model cache and the cancellable download lifecycle.
 * DictationController remains the UI-facing facade for model operations.
 */
export class ModelLibraryService {
	private installedModels = new Set<string>();
	private activeDownloadAbort: AbortController | null = null;

	constructor(
		private readonly storage: ModelStorageService,
		private readonly getDownloadSettings: () => ModelLibraryDownloadSettings,
		private readonly onProgress: (progress: ModelDownloadProgress | null) => void,
		private readonly onChanged: () => void
	) {}

	async refresh(): Promise<InstalledModelInfo[]> {
		const installed = await this.storage.listInstalledModels();
		this.installedModels = new Set(installed.map((model) => model.file));
		return installed;
	}

	getInstalledNames(): Set<string> {
		return new Set(this.installedModels);
	}

	hasInstalled(file: string): boolean {
		return this.installedModels.has(file);
	}

	hasAnyInstalled(): boolean {
		return this.installedModels.size > 0;
	}

	async download(file: string): Promise<boolean> {
		const abortController = new AbortController();
		this.activeDownloadAbort = abortController;
		try {
			await this.storage.downloadModel(file, {
				...this.getDownloadSettings(),
				signal: abortController.signal,
				onProgress: (progress) => this.onProgress(progress),
			});
			this.installedModels.add(file.replace(/\.gz$/i, ""));
			this.onChanged();
			return true;
		} catch (error) {
			if (error instanceof DOMException && error.name === "AbortError") {
				return false;
			}
			throw error;
		} finally {
			this.onProgress(null);
			if (this.activeDownloadAbort === abortController) {
				this.activeDownloadAbort = null;
			}
		}
	}

	cancelDownload(): void {
		this.activeDownloadAbort?.abort();
		this.activeDownloadAbort = null;
		this.onProgress(null);
	}

	async importLocalFile(file: string, bytes: ArrayBuffer | Uint8Array): Promise<void> {
		await this.storage.saveModel(file, bytes);
		this.installedModels.add(file.replace(/\.gz$/i, ""));
		this.onChanged();
	}

	async deleteFile(file: string): Promise<void> {
		await this.storage.deleteModel(file);
		this.installedModels.delete(file);
		this.onChanged();
	}
}
