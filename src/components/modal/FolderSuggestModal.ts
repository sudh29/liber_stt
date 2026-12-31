import { App, FuzzySuggestModal, TFolder } from "obsidian";

/**
 * Fuzzy picker modal to choose a destination vault folder for saved WAV recordings.
 */
export class FolderSuggestModal extends FuzzySuggestModal<string> {
	private resolver: ((folderPath: string | null) => void) | null = null;
	private settled = false;

	constructor(
		app: App,
		private readonly extraOptions: readonly string[] = ["Voice Notes", "Recordings"]
	) {
		super(app);
		this.setPlaceholder("Choose a vault folder for saved audio clips…");
	}

	getItems(): string[] {
		const seen = new Set<string>([""]);
		for (const candidate of this.extraOptions) {
			const clean = candidate.trim().replace(/^\/+|\/+$/g, "");
			if (clean) seen.add(clean);
		}
		for (const f of this.app.vault.getAllLoadedFiles?.() ?? []) {
			if (f instanceof TFolder && f.path && f.path !== "/") {
				seen.add(f.path);
			}
		}
		const folders = Array.from(seen).filter((p) => p !== "").sort((a, b) => a.localeCompare(b));
		return ["", ...folders];
	}

	getItemText(item: string): string {
		return item === "" ? "Vault root (/)" : `${item}/`;
	}

	onChooseItem(item: string): void {
		this.settled = true;
		this.resolver?.(item);
	}

	onClose(): void {
		if (!this.settled) {
			this.settled = true;
			this.resolver?.(null);
		}
	}

	async prompt(): Promise<string | null> {
		return new Promise((resolve) => {
			this.resolver = resolve;
			this.open();
		});
	}
}
