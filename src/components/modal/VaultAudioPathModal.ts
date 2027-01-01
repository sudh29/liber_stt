import { App, normalizePath, Notice, TFile } from "obsidian";
import { isSupportedTranscribableExtension } from "@/constants";
import { t } from "@/utils/i18n/i18n";
import { BaseModal } from "./BaseModal";

/** Resolves a user-entered vault path without enumerating vault files. */
export class VaultAudioPathModal extends BaseModal<TFile | null> {
	private pathInput: HTMLInputElement | null = null;

	constructor(app: App) {
		super(app, t("transcribe.pickFile"));
	}

	protected override getCancelValue(): TFile | null {
		return null;
	}

	onOpen(): void {
		this.contentEl.empty();
		this.contentEl.createEl("p", { text: t("transcribe.pathHelp") });
		this.contentEl.createEl("label", {
			text: t("transcribe.pathLabel"),
			attr: { for: "liber-voice-vault-audio-path" },
		});
		const pathInput = this.contentEl.createEl<"input">("input", {
			cls: "liber-voice-vault-audio-path",
			attr: {
				id: "liber-voice-vault-audio-path",
				type: "text",
				"aria-label": t("transcribe.pathLabel"),
				placeholder: "Audio/recording.wav",
			},
		});
		this.pathInput = pathInput;

		const activeFile = this.app.workspace.getActiveFile();
		if (activeFile && isSupportedTranscribableExtension(activeFile.extension)) {
			pathInput.value = activeFile.path;
		}

		this.createButtonContainer(
			t("transcribe.openPath"),
			t("common.cancel"),
			() => this.submitPath(),
			() => this.cancel(null)
		);
		this.setupKeyboardHandlers(
			() => this.submitPath(),
			() => this.cancel(null)
		);
		pathInput.focus?.();
	}

	private submitPath(): void {
		const enteredPath = this.pathInput?.value.trim();
		if (!enteredPath) {
			new Notice(t("transcribe.pathRequired"));
			this.pathInput?.focus?.();
			return;
		}

		const path = normalizePath(enteredPath.replace(/\\/g, "/"));
		const file = this.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile) || !isSupportedTranscribableExtension(file.extension)) {
			new Notice(t("transcribe.pathInvalid"));
			this.pathInput?.focus?.();
			return;
		}
		this.submit(file);
	}
}
