import { App, normalizePath, Plugin } from "obsidian";
import type { DictationHistoryEntry } from "@/types";

/**
 * Persists a capped offline history log of recent dictations and file transcriptions
 * at `<configDir>/plugins/<pluginId>/history.json` via Obsidian's vault adapter.
 */
export class DictationHistoryService {
	constructor(
		private readonly app: App,
		private readonly plugin: Plugin
	) {}

	private getHistoryPath(): string {
		const baseDir =
			this.plugin.manifest.dir ??
			`${this.app.vault.configDir}/plugins/${this.plugin.manifest.id}`;
		return normalizePath(`${baseDir}/history.json`);
	}

	async loadHistory(): Promise<DictationHistoryEntry[]> {
		const path = this.getHistoryPath();
		try {
			if (!(await this.app.vault.adapter.exists(path))) {
				return [];
			}
			const raw = await this.app.vault.adapter.read(path);
			const parsed: unknown = JSON.parse(raw);
			return Array.isArray(parsed) ? (parsed as DictationHistoryEntry[]) : [];
		} catch {
			return [];
		}
	}

	async addEntry(
		entry: Omit<DictationHistoryEntry, "id" | "timestamp">,
		maxEntries = 200
	): Promise<DictationHistoryEntry[]> {
		const next: DictationHistoryEntry = {
			...entry,
			id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
			timestamp: new Date().toISOString(),
		};
		const existing = await this.loadHistory();
		const updated = [next, ...existing].slice(0, Math.max(1, maxEntries));
		const path = this.getHistoryPath();
		const dir = path.slice(0, path.lastIndexOf("/"));
		if (dir && !(await this.app.vault.adapter.exists(dir))) {
			await this.app.vault.adapter.mkdir(dir);
		}
		await this.app.vault.adapter.write(path, JSON.stringify(updated, null, 2));
		return updated;
	}

	async updateLatestEntryText(
		previousText: string,
		nextText: string
	): Promise<DictationHistoryEntry[]> {
		const prevClean = previousText.trim();
		const nextClean = nextText.trim();
		if (!prevClean || !nextClean || prevClean === nextClean) {
			return await this.loadHistory();
		}
		const existing = await this.loadHistory();
		const head = existing[0];
		if (!head || head.text !== prevClean) {
			return existing;
		}
		const updated = [{ ...head, text: nextClean }, ...existing.slice(1)];
		await this.app.vault.adapter.write(this.getHistoryPath(), JSON.stringify(updated, null, 2));
		return updated;
	}

	async clearHistory(): Promise<void> {
		const path = this.getHistoryPath();
		if (await this.app.vault.adapter.exists(path)) {
			await this.app.vault.adapter.write(path, "[]");
		}
	}
}
