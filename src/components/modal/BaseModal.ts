import { App, Modal } from "obsidian";
import "./BaseModal.css";

export abstract class BaseModal<TResult> extends Modal {
	private static handlerMap = new WeakMap<BaseModal<unknown>, (e: KeyboardEvent) => void>();
	protected resolve!: (value: TResult) => void;
	protected settled = false;

	constructor(app: App, title: string) {
		super(app);
		this.modalEl.addClass("liber-voice-modal");
		this.setTitle(title);
	}

	protected createButtonContainer(
		confirmText: string,
		cancelText: string,
		onConfirm: () => void,
		onCancel: () => void
	): HTMLElement {
		const container = this.contentEl.createDiv({ cls: "prompt-button-container" });
		const confirmBtn = container.createEl("button", {
			text: confirmText,
			cls: "mod-cta",
			attr: { type: "button" },
		});
		const cancelBtn = container.createEl("button", {
			text: cancelText,
			attr: { type: "button" },
		});
		confirmBtn.addEventListener("click", () => onConfirm());
		cancelBtn.addEventListener("click", () => onCancel());
		return container;
	}

	protected setupKeyboardHandlers(onEnter: () => void, onEscape: () => void): void {
		const handleKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Enter") {
				e.preventDefault();
				onEnter();
			} else if (e.key === "Escape") {
				e.preventDefault();
				onEscape();
			}
		};
		this.contentEl.addEventListener("keydown", handleKeyDown);
		BaseModal.handlerMap.set(this, handleKeyDown);
	}

	protected getCancelValue(): TResult {
		return null as unknown as TResult;
	}

	onClose(): void {
		const handler = BaseModal.handlerMap.get(this);
		if (handler) {
			this.contentEl.removeEventListener("keydown", handler);
			BaseModal.handlerMap.delete(this);
		}
		if (!this.settled && this.resolve) {
			this.settled = true;
			this.resolve(this.getCancelValue());
		}
	}

	protected submit(result: TResult): void {
		this.settled = true;
		this.resolve(result);
		this.close();
	}

	protected cancel(result: TResult): void {
		this.settled = true;
		this.resolve(result);
		this.close();
	}

	async prompt(): Promise<TResult> {
		return new Promise((resolve) => {
			this.resolve = resolve;
			this.open();
		});
	}
}
