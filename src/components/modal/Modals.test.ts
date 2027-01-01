// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { App } from "obsidian";
import { VaultAudioPathModal } from "./VaultAudioPathModal";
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

	it("VaultAudioPathModal resolves a specifically entered supported path without enumerating files", async () => {
		const app = new App();
		const audioFile = await app.vault.createBinary("Audio/clip.wav", new Uint8Array([1, 2]).buffer);
		const getFiles = vi.spyOn(app.vault, "getFiles");

		const modal = new VaultAudioPathModal(app as any);
		const pickPromise = modal.prompt();
		const pathInput = modal.contentEl.querySelector("input");
		expect(pathInput).toBeTruthy();
		pathInput!.value = "Audio/clip.wav";
		modal.contentEl.querySelector("button")?.dispatchEvent(new Event("click"));
		await expect(pickPromise).resolves.toBe(audioFile);
		expect(getFiles).not.toHaveBeenCalled();

		const cancelModal = new VaultAudioPathModal(app as any);
		const cancelPromise = cancelModal.prompt();
		cancelModal.close();
		await expect(cancelPromise).resolves.toBeNull();
	});

	it("FolderSuggestModal uses explicit folder suggestions and resolves choice or null", async () => {
		const app = new App();

		const modal = new FolderSuggestModal(app as any, ["Voice Notes", "Projects/Audio"]);
		const items = modal.getItems();
		expect(items).toContain("");
		expect(items).toContain("Projects/Audio");
		expect(items).toContain("Voice Notes");
		expect(modal.getItemText("")).toBe("Vault root (/)");
		expect(modal.getItemText("Projects/Audio")).toBe("Projects/Audio/");

		const pickPromise = modal.prompt();
		modal.onChooseItem("Projects/Audio");
		await expect(pickPromise).resolves.toBe("Projects/Audio");

		const cancelModal = new FolderSuggestModal(app as any);
		const cancelPromise = cancelModal.prompt();
		cancelModal.close();
		await expect(cancelPromise).resolves.toBeNull();
	});
});
