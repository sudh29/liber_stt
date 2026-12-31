import { describe, expect, it } from "vitest";
import { App, MarkdownView, MockEditor, TFile } from "obsidian";
import { EditorIntegrationService } from "./EditorIntegrationService";
import { formatInsertionSpan, formatTinyAsrWords, rebuildWordTokensFromText } from "./TranscriptFormatter";

describe("TranscriptFormatter & EditorIntegrationService", () => {
	it("formats TinyASR words respecting join flags and tinypar paragraph tokens", () => {
		const formatted = formatTinyAsrWords([
			{ text: "Hello", start: 0, end: 0.4 },
			{ text: "world.", start: 0.4, end: 0.8 },
			{ text: "\n\n", start: 0.8, end: 0.8, join: true },
			{ text: "你", start: 1.0, end: 1.1, join: true },
			{ text: "好", start: 1.1, end: 1.2, join: true },
		]);
		expect(formatted).toBe("Hello world.\n\n你好");
		expect(formatTinyAsrWords([{ text: "", start: 0, end: 0 }])).toBe("");
		expect(formatInsertionSpan("   ", "a", "b", { smartSpacing: true, trailingSpace: true })).toBe("");
		expect(rebuildWordTokensFromText("alpha beta\n\ngamma")).toEqual([
			{ text: "alpha", start: 0, end: 0 },
			{ text: "beta", start: 0, end: 0 },
			{ text: "\n\n", start: 0, end: 0 },
			{ text: "gamma", start: 0, end: 0 },
		]);
		const preserved = rebuildWordTokensFromText("Hello brave world.", [
			{ text: "Hello", start: 0.1, end: 0.4 },
			{ text: "old", start: 0.4, end: 0.7 },
			{ text: "world.", start: 0.8, end: 1.2 },
		]);
		expect(preserved[0]?.start).toBeCloseTo(0.1, 3);
		expect(preserved[2]?.start).toBeCloseTo(0.8, 3);
		expect(
			rebuildWordTokensFromText("Hello\n\n", [
				{ text: "Hello", start: 0.1, end: 0.4 },
			])[0]?.start
		).toBeCloseTo(0.1, 3);
		expect(rebuildWordTokensFromText("")).toEqual([]);
	});

	it("applies smart spacing without breaking punctuation", () => {
		expect(
			formatInsertionSpan("hello world", "Prefix", "", {
				smartSpacing: true,
				trailingSpace: true,
			})
		).toBe(" hello world ");
		expect(
			formatInsertionSpan(", right?", "Word", " next", {
				smartSpacing: true,
				trailingSpace: true,
			})
		).toBe(", right?");
	});

	it("streams live drafts into an active note while preserving existing surrounding text", async () => {
		const app = new App();
		const file = new TFile("Daily/2026-12-31.md");
		const editor = new MockEditor("# Notes\n\nBefore cursor. After cursor.", 23); // right after "Before cursor."
		const mdView = new MarkdownView(file, editor as any);
		app.workspace.setActiveView(mdView);

		const service = new EditorIntegrationService(app as any);
		expect(service.captureSessionAnchor()).toBe("Daily/2026-12-31.md");

		expect(
			service.updateLiveDraft("testing speech", {
				mode: "live-cursor",
				smartSpacing: true,
				trailingSpace: true,
			})
		).toBe(true);
		expect(editor.getValue()).toBe("# Notes\n\nBefore cursor. testing speech After cursor.");

		// Update partial -> committed span replacement cleanly
		expect(
			service.updateLiveDraft("testing speech recognition.", {
				mode: "live-cursor",
				smartSpacing: true,
				trailingSpace: true,
			})
		).toBe(true);
		expect(editor.getValue()).toBe(
			"# Notes\n\nBefore cursor. testing speech recognition. After cursor."
		);

		const result = await service.finalizeSessionAnchor("Testing speech recognition.", {
			mode: "live-cursor",
			smartSpacing: true,
			trailingSpace: true,
		});
		expect(result).toEqual({ inserted: true, conflict: false });
		expect(editor.getValue()).toBe(
			"# Notes\n\nBefore cursor. Testing speech recognition. After cursor."
		);
	});

	it("detects external user edits inside or before dictation span and aborts overwriting", async () => {
		const app = new App();
		const file = new TFile("Note.md");
		const editor = new MockEditor("Start here.", 11);
		app.workspace.setActiveView(new MarkdownView(file, editor as any));

		const service = new EditorIntegrationService(app as any);
		service.captureSessionAnchor();
		service.updateLiveDraft("hello", {
			mode: "live-cursor",
			smartSpacing: true,
			trailingSpace: false,
		});
		expect(editor.getValue()).toBe("Start here. hello");

		// User manually edits inside the dictated span
		editor.setValue("Start here. hi (manual edit)");

		const updated = service.updateLiveDraft("hello world", {
			mode: "live-cursor",
			smartSpacing: true,
			trailingSpace: false,
		});
		expect(updated).toBe(false);

		const finalRes = await service.finalizeSessionAnchor("hello world", {
			mode: "live-cursor",
			smartSpacing: true,
			trailingSpace: false,
		});
		expect(finalRes).toEqual({ inserted: false, conflict: true });
		expect(editor.getValue()).toBe("Start here. hi (manual edit)");
	});

	it("creates new notes and safely appends to closed vault notes", async () => {
		const app = new App();
		const service = new EditorIntegrationService(app as any);

		const created = await service.createNoteFromTranscript("Line one", "Voice");
		expect(created.path).toContain("Voice");
		expect(await app.vault.read(created)).toBe("Line one\n");

		await service.appendToFile(created, "Line two");
		expect(await app.vault.read(created)).toBe("Line one\n\nLine two\n");
		await service.appendToFile(created, "   ");

		// Duplicate timestamp note path adds numeric suffix; appendToFile falls back when vault.process absent
		const second = await service.createNoteFromTranscript("Second", "Voice");
		expect(second.path).not.toBe(created.path);
		const origProcess = app.vault.process;
		(app.vault as unknown as { process?: unknown }).process = undefined;
		await service.appendToFile(second, "Line three");
		expect(await app.vault.read(second)).toBe("Second\n\nLine three\n");
		(app.vault as unknown as { process?: unknown }).process = origProcess;

		// Finalize with saved audio embed & filePath-changed conflict protection
		const note = new TFile("AudioNote.md");
		const editor = new MockEditor("Log:", 4);
		const mdView = new MarkdownView(note, editor as any);
		app.workspace.setActiveView(mdView);
		service.captureSessionAnchor();
		const clip = new TFile("Voice Notes/dict.wav");
		const embedded = await service.finalizeSessionAnchor(
			"Recorded note",
			{ mode: "live-cursor", smartSpacing: true, trailingSpace: false },
			clip as any,
			true
		);
		expect(embedded).toEqual({ inserted: true, conflict: false });
		expect(editor.getValue()).toContain("![[Voice Notes/dict.wav]]");

		// Manual mode / no-anchor finalize safely no-ops
		expect(
			await service.finalizeSessionAnchor("ignored", {
				mode: "manual",
				smartSpacing: true,
				trailingSpace: false,
			})
		).toEqual({ inserted: false, conflict: false });
		expect(
			await service.finalizeSessionAnchor("no anchor", {
				mode: "live-cursor",
				smartSpacing: true,
				trailingSpace: false,
			})
		).toEqual({ inserted: false, conflict: false });

		// File swap during active dictation triggers conflict guard
		service.captureSessionAnchor();
		mdView.file = new TFile("Other.md") as any;
		expect(
			service.updateLiveDraft("should abort", {
				mode: "live-cursor",
				smartSpacing: true,
				trailingSpace: false,
			})
		).toBe(false);
		expect(
			await service.finalizeSessionAnchor("should abort", {
				mode: "live-cursor",
				smartSpacing: true,
				trailingSpace: false,
			})
		).toEqual({ inserted: false, conflict: true });

		// Empty insert returns false
		expect(
			service.insertAtCurrentCursor("   ", {
				smartSpacing: true,
				trailingSpace: false,
			})
		).toBe(false);
	});

	it("handles manual mode, rememberActiveMarkdownView, and cursor insertion when no active view", () => {
		const app = new App();
		const file = new TFile("Memo.md");
		const editor = new MockEditor("Top", 3);
		const view = new MarkdownView(file, editor as any);
		app.workspace.setActiveView(view);

		const service = new EditorIntegrationService(app as any);
		expect(service.rememberActiveMarkdownView()).toBe(view);
		expect(service.getTargetNotePath()).toBe("Memo.md");
		expect(service.hasActiveAnchor()).toBe(false);

		service.captureSessionAnchor();
		expect(service.hasActiveAnchor()).toBe(true);
		expect(
			service.updateLiveDraft("ignored in manual", {
				mode: "manual",
				smartSpacing: true,
				trailingSpace: true,
			})
		).toBe(false);

		// Even after active view clears, remembered view supports manual cursor insertion
		app.workspace.setActiveView(null);
		expect(
			service.insertAtCurrentCursor("appended", {
				smartSpacing: true,
				trailingSpace: false,
			})
		).toBe(true);
		expect(editor.getValue()).toBe("Top appended");
	});
});
