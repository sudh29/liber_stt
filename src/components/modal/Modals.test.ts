// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { App, TFile, TFolder } from "obsidian";
import { AudioFileSuggestModal } from "./AudioFileSuggestModal";
import { ConfirmModal } from "./ConfirmModal";
import { FolderSuggestModal } from "./FolderSuggestModal";

describe("Modals", () => {
	it("ConfirmModal resolves true on confirm click and false on cancel click", async () => {
		const app = new App();

		const confirmModal = new ConfirmModal(app as any, "Confirm title", "Proceed?", "Yes", "No");
		const confirmPromise = confirmModal.prompt();
		expect(confirmModal.contentEl.children.some((el) => el.textContent.includes("Proceed?"))).toBe(true);
		const confirmContainer = confirmModal.contentEl.children[1];
		const confirmBtn = confirmContainer?.children[0];
		expect(confirmBtn).toBeTruthy();
		expect(confirmBtn?.textContent).toBe("Yes");
		confirmBtn?.dispatchEvent(new Event("click"));
		await expect(confirmPromise).resolves.toBe(true);

		const cancelModal = new ConfirmModal(app as any, "Cancel title", "Abort?", "Yes", "No");
		const cancelPromise = cancelModal.prompt();
		const btnContainer = cancelModal.contentEl.children[1];
		const cancelBtn = btnContainer?.children[1];
		expect(cancelBtn?.textContent).toBe("No");
		cancelBtn?.dispatchEvent(new Event("click"));
		await expect(cancelPromise).resolves.toBe(false);
	});

	it("ConfirmModal supports Enter, Escape, and onClose default cancel value", async () => {
		const app = new App();

		const enterModal = new ConfirmModal(app as any, "Key title", "Press Enter");
		const enterPromise = enterModal.prompt();
		enterModal.contentEl.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
		await expect(enterPromise).resolves.toBe(true);

		const escModal = new ConfirmModal(app as any, "Esc title", "Press Escape");
		const escPromise = escModal.prompt();
		escModal.contentEl.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
		await expect(escPromise).resolves.toBe(false);

		const closeModal = new ConfirmModal(app as any, "Close title", "Close directly");
		const closePromise = closeModal.prompt();
		closeModal.close();
		await expect(closePromise).resolves.toBe(false);
	});

	it("AudioFileSuggestModal filters supported media files sorted by mtime and resolves choice or null", async () => {
		const app = new App();
		const noteFile = await app.vault.create("Notes/meeting.md", "# Note");
		const imgFile = await app.vault.createBinary("Assets/pic.png", new Uint8Array([1, 2]).buffer);
		const olderAudio = await app.vault.createBinary("Audio/older.wav", new Uint8Array([1, 2]).buffer);
		const newerAudio = await app.vault.createBinary("Audio/newer.m4a", new Uint8Array([1, 2]).buffer);
		(noteFile as TFile).stat.mtime = 5000;
		(imgFile as TFile).stat.mtime = 6000;
		(olderAudio as TFile).stat.mtime = 1000;
		(newerAudio as TFile).stat.mtime = 4000;

		const modal = new AudioFileSuggestModal(app as any);
		const items = modal.getItems();
		expect(items.map((f) => f.path)).toEqual(["Audio/newer.m4a", "Audio/older.wav"]);
		expect(modal.getItemText(items[0]!)).toBe("Audio/newer.m4a");

		const pickPromise = modal.prompt();
		modal.onChooseItem(items[0]!);
		await expect(pickPromise).resolves.toBe(items[0]);

		const cancelModal = new AudioFileSuggestModal(app as any);
		const cancelPromise = cancelModal.prompt();
		cancelModal.close();
		await expect(cancelPromise).resolves.toBeNull();
	});

	it("FolderSuggestModal enumerates vault folders with root fallback and resolves choice or null", async () => {
		const app = new App();
		(app.vault as unknown as { getAllLoadedFiles: () => TFolder[] }).getAllLoadedFiles = () => [
			new TFolder("Daily"),
			new TFolder("Projects/Audio"),
		];

		const modal = new FolderSuggestModal(app as any, ["Voice Notes"]);
		const items = modal.getItems();
		expect(items).toContain("");
		expect(items).toContain("Daily");
		expect(items).toContain("Projects/Audio");
		expect(items).toContain("Voice Notes");
		expect(modal.getItemText("")).toBe("Vault root (/)");
		expect(modal.getItemText("Daily")).toBe("Daily/");

		const pickPromise = modal.prompt();
		modal.onChooseItem("Projects/Audio");
		await expect(pickPromise).resolves.toBe("Projects/Audio");

		const cancelModal = new FolderSuggestModal(app as any);
		const cancelPromise = cancelModal.prompt();
		cancelModal.close();
		await expect(cancelPromise).resolves.toBeNull();
	});
});
