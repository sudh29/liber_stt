import { App } from "obsidian";
import { t } from "@/utils/i18n/i18n";
import { BaseModal } from "./BaseModal";

export class ConfirmModal extends BaseModal<boolean> {
	constructor(
		app: App,
		title: string,
		private readonly message: string,
		private readonly confirmLabel = t("common.ok"),
		private readonly cancelLabel = t("common.cancel")
	) {
		super(app, title);
	}

	protected override getCancelValue(): boolean {
		return false;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("p", { text: this.message });
		this.createButtonContainer(
			this.confirmLabel,
			this.cancelLabel,
			() => this.submit(true),
			() => this.cancel(false)
		);
		this.setupKeyboardHandlers(
			() => this.submit(true),
			() => this.cancel(false)
		);
	}
}
