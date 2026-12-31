import { App, FuzzySuggestModal, TFile } from "obsidian";
import { isSupportedTranscribableExtension } from "@/constants";

/**
 * Fuzzy picker modal to select any transcribable audio/video file from the Obsidian vault.
 */
export class AudioFileSuggestModal extends FuzzySuggestModal<TFile> {
	private resolver: ((file: TFile | null) => void) | null = null;
	private settled = false;

	constructor(app: App) {
		super(app);
		this.setPlaceholder("Pick an audio file from your vault to transcribe…");
	}

	getItems(): TFile[] {
		return this.app.vault
			.getFiles()
			.filter((f) => isSupportedTranscribableExtension(f.extension))
			.sort((a, b) => b.stat.mtime - a.stat.mtime);
	}

	getItemText(item: TFile): string {
		return item.path;
	}

	onChooseItem(item: TFile): void {
		this.settled = true;
		this.resolver?.(item);
	}

	onClose(): void {
		if (!this.settled) {
			this.settled = true;
			this.resolver?.(null);
		}
	}

	async prompt(): Promise<TFile | null> {
		return new Promise((resolve) => {
			this.resolver = resolve;
			this.open();
		});
	}
}
