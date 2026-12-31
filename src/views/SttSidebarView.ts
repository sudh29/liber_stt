import { ItemView, WorkspaceLeaf } from "obsidian";
import { Root } from "react-dom/client";
import type LiberVoicePlugin from "@/main";
import { ViewSetupService } from "@/services/ViewSetupService";
import { t } from "@/utils/i18n/i18n";

export const VIEW_TYPE_STT = "liber-voice-view";

export class SttSidebarView extends ItemView {
	public readonly plugin: LiberVoicePlugin;
	private readonly viewSetupService = new ViewSetupService();
	private reactRoot: Root | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: LiberVoicePlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_STT;
	}

	getDisplayText(): string {
		return t("view.title");
	}

	getIcon(): string {
		return "mic";
	}

	async onOpen(): Promise<void> {
		try {
			await this.plugin.loadSettings();
			if (this.reactRoot) {
				this.reactRoot.unmount();
				this.reactRoot = null;
			}
			const { reactRoot } = this.viewSetupService.setupView(this.containerEl, this);
			this.reactRoot = reactRoot;
		} catch (error) {
			console.error("Failed to open Liber Voice view:", error);
			if (this.containerEl) {
				const errEl = this.containerEl.createDiv({ cls: "liber-voice-error-boundary" });
				errEl.textContent = `Liber Voice failed to initialize: ${error instanceof Error ? error.message : String(error)}`;
			}
		}
	}

	async onClose(): Promise<void> {
		if (this.reactRoot) {
			this.reactRoot.unmount();
			this.reactRoot = null;
		}
	}
}
