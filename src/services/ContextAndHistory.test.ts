import { describe, expect, it, vi } from "vitest";
import { App, MarkdownView, MockEditor, Plugin, TFile } from "obsidian";
import { ContextBiasService } from "@/editor/ContextBiasService";
import { DictationHistoryService } from "./DictationHistoryService";
import { WakeLockService } from "./WakeLockService";

describe("ContextBiasService, DictationHistoryService & WakeLockService", () => {
	it("extracts active note title and headings for local context biasing", () => {
		const app = new App();
		const file = new TFile("Projects/TinyASR Architecture.md");
		app.workspace.setActiveView(new MarkdownView(file, new MockEditor("") as any));
		app.metadataCache.getFileCache = () => ({
			headings: [{ heading: "Overview" }, { heading: "WebAssembly Runtime" }],
		});

		const svc = new ContextBiasService(app as any);
		expect(svc.getActiveNoteContext(false)).toBeUndefined();
		const ctx = svc.getActiveNoteContext(true);
		expect(ctx).toEqual({
			title: "TinyASR Architecture",
			description: "Overview, WebAssembly Runtime",
			score: 1.5,
		});

		app.metadataCache.getFileCache = () => ({});
		expect(svc.getActiveNoteContext(true)).toEqual({
			title: "TinyASR Architecture",
			description: "",
			score: 1.5,
		});

		const emptyFile = new TFile("   .md");
		app.workspace.setActiveView(new MarkdownView(emptyFile, new MockEditor("") as any));
		app.metadataCache.getFileCache = () => ({ headings: [] });
		expect(svc.getActiveNoteContext(true)).toBeUndefined();

		app.workspace.setActiveView(null);
		expect(svc.getActiveNoteContext(true)).toBeUndefined();
	});

	it("persists, caps, and clears offline history entries", async () => {
		const app = new App();
		const plugin = new Plugin(app as any, { id: "liber-voice" });
		const history = new DictationHistoryService(app as any, plugin as any);

		expect(await history.loadHistory()).toEqual([]);

		await history.addEntry(
			{ language: "en", modelFile: "en-ru-uk.tzf", text: "First", durationSec: 1, source: "microphone" },
			2
		);
		await history.addEntry(
			{ language: "en", modelFile: "en-ru-uk.tzf", text: "Second", durationSec: 2, source: "microphone" },
			2
		);
		const third = await history.addEntry(
			{ language: "en", modelFile: "en-ru-uk.tzf", text: "Third", durationSec: 3, source: "file" },
			2
		);

		expect(third.map((e) => e.text)).toEqual(["Third", "Second"]);

		// Update latest entry text only when it matches previous text
		const renamed = await history.updateLatestEntryText("Third", "Third (edited)");
		expect(renamed[0]?.text).toBe("Third (edited)");
		const unchanged = await history.updateLatestEntryText("Mismatch", "Ignored");
		expect(unchanged[0]?.text).toBe("Third (edited)");
		await history.updateLatestEntryText("", "Ignored");

		await history.clearHistory();
		expect(await history.loadHistory()).toEqual([]);

		// Corrupted JSON falls back cleanly to empty array
		await app.vault.adapter.write(".obsidian/plugins/liber-voice/history.json", "{bad json");
		expect(await history.loadHistory()).toEqual([]);
	});

	it("acquires and releases Screen Wake Lock safely", async () => {
		const release = vi.fn().mockResolvedValue(undefined);
		const request = vi.fn().mockResolvedValue({ release, addEventListener: vi.fn() });
		vi.stubGlobal("navigator", { wakeLock: { request } });

		const wakeLock = new WakeLockService();
		wakeLock.setEnabled(true);
		wakeLock.setActive(true);
		await Promise.resolve();
		expect(request).toHaveBeenCalledWith("screen");

		wakeLock.setActive(false);
		await Promise.resolve();
		expect(release).toHaveBeenCalled();

		wakeLock.destroy();
	});
});
