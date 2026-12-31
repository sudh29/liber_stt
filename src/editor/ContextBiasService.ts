import { App, MarkdownView } from "obsidian";
import type { ContextBiasPayload } from "@/inference/TinyAsrTypes";

/**
 * Extracts lightweight contextual hints (active note title & headings)
 * to pass to `tinyasr_session_set_context` / `tinyasr_file_set_context`,
 * improving proper-noun & domain-term recognition completely locally.
 */
export class ContextBiasService {
	constructor(private readonly app: App) {}

	getActiveNoteContext(enabled: boolean): ContextBiasPayload | undefined {
		if (!enabled) return undefined;
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view?.file) return undefined;

		const title = view.file.basename.trim();
		const cache = this.app.metadataCache?.getFileCache(view.file);
		const headings =
			cache?.headings
				?.slice(0, 12)
				.map((h) => h.heading.trim())
				.filter(Boolean)
				.join(", ") ?? "";

		if (!title && !headings) return undefined;
		return {
			title,
			description: headings,
			score: 1.5,
		};
	}
}
