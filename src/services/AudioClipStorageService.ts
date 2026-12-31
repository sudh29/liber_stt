import { App, normalizePath, TFile } from "obsidian";
import { encodePcmToWavBlob, encodePcmToWavBuffer, TINYASR_SAMPLE_RATE } from "@/audio";
import { sanitizeVaultFolderPath } from "@/utils/path";

/**
 * Manages recorded WAV encoding, vault clip archiving, and object-URL preview lifecycles.
 */
export class AudioClipStorageService {
	private activePreviewObjectUrl: string | null = null;

	constructor(private readonly app: App) {}

	exportWavBlob(chunks: readonly Float32Array[]): Blob | null {
		if (chunks.length === 0) return null;
		return encodePcmToWavBlob(chunks as Float32Array[], TINYASR_SAMPLE_RATE);
	}

	createPreviewUrl(blob: Blob): string | null {
		this.revokePreviewUrl();
		if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
			this.activePreviewObjectUrl = URL.createObjectURL(blob);
			return this.activePreviewObjectUrl;
		}
		return null;
	}

	revokePreviewUrl(): void {
		if (
			this.activePreviewObjectUrl &&
			typeof URL !== "undefined" &&
			typeof URL.revokeObjectURL === "function"
		) {
			try {
				URL.revokeObjectURL(this.activePreviewObjectUrl);
			} catch {
				// Ignore revoke errors
			}
		}
		this.activePreviewObjectUrl = null;
	}

	async saveClipToVault(
		chunks: readonly Float32Array[],
		rawFolder: string
	): Promise<TFile | null> {
		try {
			const cleanFolder = sanitizeVaultFolderPath(rawFolder ?? "Voice Notes", "");
			if (cleanFolder && !this.app.vault.getAbstractFileByPath(cleanFolder)) {
				await this.app.vault.createFolder(cleanFolder);
			}
			const now = new Date();
			const pad = (n: number) => String(n).padStart(2, "0");
			const filename = `dictation-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}.wav`;
			const filePath = normalizePath(cleanFolder ? `${cleanFolder}/${filename}` : filename);
			const wavBuffer = encodePcmToWavBuffer(chunks as Float32Array[], TINYASR_SAMPLE_RATE);
			return await this.app.vault.createBinary(filePath, wavBuffer);
		} catch (error) {
			console.warn("Failed to save WAV recording to vault:", error);
			return null;
		}
	}
}
