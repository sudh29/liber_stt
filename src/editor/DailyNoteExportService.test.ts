import { describe, expect, it } from "vitest";
import { App, TFile } from "obsidian";
import { DailyNoteExportService, appendTranscriptUnderHeading } from "./DailyNoteExportService";

describe("DailyNoteExportService", () => {
	it("creates heading and entry when appending to an empty note", () => {
		const out = appendTranscriptUnderHeading("", "## Voice notes", "- [10:00] First thought");
		expect(out).toContain("## Voice notes");
		expect(out).toContain("- [10:00] First thought");
		expect(out.indexOf("## Voice notes")).toBeLessThan(out.indexOf("- [10:00] First thought"));
	});

	it("appends a new heading section when heading does not exist in note", () => {
		const existing = "# Daily\n\nExisting content.";
		const out = appendTranscriptUnderHeading(existing, "## Voice notes", "- New dictation");
		expect(out).toContain("# Daily\n\nExisting content.");
		expect(out).toContain("## Voice notes");
		expect(out).toContain("- New dictation");
	});

	it("inserts under an existing heading before any subsequent heading", () => {
		const existing = "# Daily\n\n## Voice notes\n\n- Old entry\n\n## Tasks\n\n- [ ] Keep me";
		const out = appendTranscriptUnderHeading(existing, "## Voice notes", "- New entry");
		const oldIdx = out.indexOf("- Old entry");
		const newIdx = out.indexOf("- New entry");
		const tasksIdx = out.indexOf("## Tasks");
		expect(oldIdx).toBeGreaterThan(-1);
		expect(newIdx).toBeGreaterThan(oldIdx);
		expect(tasksIdx).toBeGreaterThan(newIdx);
		expect(out.match(/## Voice notes/g)?.length).toBe(1);
	});

	it("appends under an existing heading located at the end of the file", () => {
		const existing = "# Daily\n\n## Voice notes\n\n- Old entry";
		const out = appendTranscriptUnderHeading(existing, "## Voice notes", "- Tail entry");
		expect(out.match(/## Voice notes/g)?.length).toBe(1);
		expect(out.indexOf("- Tail entry")).toBeGreaterThan(out.indexOf("- Old entry"));
	});

	it("computes daily note paths with and without daily-notes plugin folder config", () => {
		const app = new App();
		const service = new DailyNoteExportService(app as any);
		const date = new Date(2026, 2, 5, 14, 30, 0);
		expect(service.getDailyNotePath(date)).toBe("2026-03-05.md");

		(app as any).internalPlugins = {
			getPluginById: (id: string) =>
				id === "daily-notes" ? { instance: { options: { folder: "Journal/Daily" } } } : null,
		};
		expect(service.getDailyNotePath(date)).toBe("Journal/Daily/2026-03-05.md");
	});

	it("creates folder and daily note when absent, and preserves existing content when appending", async () => {
		const app = new App();
		(app as any).internalPlugins = {
			getPluginById: (id: string) =>
				id === "daily-notes" ? { instance: { options: { folder: "Daily" } } } : null,
		};
		const service = new DailyNoteExportService(app as any);
		const date = new Date(2026, 5, 9, 9, 5, 0);

		const created = await service.appendTranscript("Morning standup summary.", "## Voice notes", { date });
		expect(created.path).toBe("Daily/2026-06-09.md");
		const firstContent = await app.vault.read(created);
		expect(firstContent).toContain("## Voice notes");
		expect(firstContent).toContain("Morning standup summary.");

		const audioFile = new TFile("Recordings/clip.wav");
		const updated = await service.appendTranscript("Follow-up item.", "## Voice notes", {
			date,
			audioFile: audioFile as any,
		});
		const secondContent = await app.vault.read(updated);
		expect(secondContent).toContain("Morning standup summary.");
		expect(secondContent).toContain("Follow-up item.");
		expect(secondContent).toContain("Recordings/clip.wav");

		// Empty transcript throws clearly
		await expect(service.appendTranscript("   ", "## Voice notes", { date })).rejects.toThrow(/empty/i);

		// Fallback when vault.process is unavailable
		const origProcess = app.vault.process;
		(app.vault as unknown as { process?: unknown }).process = undefined;
		await service.appendTranscript("Fallback entry.", "## Voice notes", { date });
		expect(await app.vault.read(updated)).toContain("Fallback entry.");
		(app.vault as unknown as { process?: unknown }).process = origProcess;

		// Blank entry & heading without '#'
		expect(appendTranscriptUnderHeading("Existing", "Notes", "   ")).toBe("Existing");
		expect(appendTranscriptUnderHeading("Body\n\nVoice\n\n## Next", "Voice", "- Item")).toContain("- Item");
	});
});
