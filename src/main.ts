import { Platform, Plugin } from "obsidian";
import { VaultAudioPathModal } from "@/components/modal/VaultAudioPathModal";
import { DictationController } from "@/services/DictationController";
import { SttSettingTab } from "@/settings/SettingTab";
import { DEFAULT_SETTINGS, type SttSettings } from "@/types";
import { t } from "@/utils/i18n/i18n";
import { SttSidebarView, VIEW_TYPE_STT } from "@/views/SttSidebarView";

/**
 * Liber Voice main plugin class.
 * Minimal lifecycle orchestrator delegating audio capture, TinyASR WASM inference,
 * and editor integration to DictationController.
 */
export default class LiberVoicePlugin extends Plugin {
	declare settings: SttSettings;
	public controller!: DictationController;
	private statusBarEl: HTMLElement | null = null;
	private unsubscribeStatus: (() => void) | null = null;

	async onload(): Promise<void> {
		await this.loadSettings();
		this.controller = new DictationController(this.app, this);
		this.controller.setOpenSidebarHandler(() => this.activateView());

		this.registerView(VIEW_TYPE_STT, (leaf) => new SttSidebarView(leaf, this));

		this.addRibbonIcon("mic", t("ribbon.dictate"), () => {
			void this.activateView();
		});

		this.addCommand({
			id: "toggle-dictation",
			name: t("commands.toggleDictation"),
			callback: () => {
				void this.controller.toggleDictation();
			},
		});

		this.addCommand({
			id: "dictate-to-cursor",
			name: t("commands.dictateToCursor"),
			editorCallback: () => {
				void this.controller.toggleDictation({ insertionModeOverride: "live-cursor" });
			},
		});

		this.addCommand({
			id: "dictate-in-sidebar",
			name: t("commands.dictateInSidebar"),
			callback: () => {
				const status = this.controller.getSnapshot().status;
				const hasActiveSession =
					status === "starting" || status === "listening" || status === "paused";
				if (!hasActiveSession) {
					void this.activateView();
				}
				void this.controller.toggleDictation({ insertionModeOverride: "manual" });
			},
		});

		this.addCommand({
			id: "open-view",
			name: t("commands.openView"),
			callback: () => {
				void this.activateView();
			},
		});

		this.addCommand({
			id: "transcribe-file",
			name: t("commands.transcribeFile"),
			callback: () => {
				void this.openFileTranscriberPicker();
			},
		});

		this.addCommand({
			id: "insert-last",
			name: t("commands.insertLast"),
			callback: () => {
				this.controller.insertCurrentTranscriptAtCursor();
			},
		});

		this.addCommand({
			id: "append-daily-note",
			name: t("commands.appendDailyNote"),
			callback: () => {
				void this.controller.appendCurrentTranscriptToDailyNote();
			},
		});

		this.addCommand({
			id: "open-settings",
			name: t("commands.openSettings"),
			callback: () => {
				void this.openSettings();
			},
		});

		this.addSettingTab(new SttSettingTab(this.app, this));

		// Track active Markdown view focus so sidebar clicks preserve target editor cursor
		this.registerEvent(
			this.app.workspace.on("active-leaf-change", () => {
				this.controller.editorService.rememberActiveMarkdownView();
			})
		);

		if (Platform.isDesktop && typeof this.addStatusBarItem === "function") {
			this.statusBarEl = this.addStatusBarItem();
			this.statusBarEl.addClass("liber-voice-status-bar");
			this.statusBarEl.setAttribute("role", "button");
			this.statusBarEl.setAttribute("tabindex", "0");
			this.statusBarEl.setAttribute("aria-label", t("commands.toggleDictation"));
			this.registerDomEvent(this.statusBarEl, "click", () => {
				void this.controller.toggleDictation();
			});
			this.registerDomEvent(this.statusBarEl, "keydown", (e: KeyboardEvent) => {
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					void this.controller.toggleDictation();
				}
			});
			this.unsubscribeStatus = this.controller.subscribe((snap) => {
				if (!this.statusBarEl) return;
				const listening = snap.status === "listening" || snap.status === "starting";
				let label = "Voice";
				if (snap.status === "paused") {
					label = "⏸ Dictation paused";
				} else if (listening) {
					if (snap.activeInsertionMode === "live-cursor" && snap.targetNotePath) {
						label = "● Dictating → Note";
					} else if (snap.activeInsertionMode === "manual") {
						label = "● Dictating (Panel)";
					} else {
						label = "● Dictating…";
					}
				}
				this.statusBarEl.setText(label);
				this.statusBarEl.toggleClass("is-listening", listening);
			});
		}
	}

	onunload(): void {
		this.unsubscribeStatus?.();
		this.unsubscribeStatus = null;
		if (this.controller) {
			void this.controller.dispose();
		}
	}

	async loadSettings(): Promise<void> {
		const loaded = (await this.loadData()) as Partial<SttSettings> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, loaded);
		if (!this.settings.recentVariantByLang) {
			this.settings.recentVariantByLang = {};
		}
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	async activateView(): Promise<void> {
		const { workspace } = this.app;
		let leaf = workspace.getLeavesOfType(VIEW_TYPE_STT)[0];
		if (!leaf) {
			const rightLeaf = workspace.getRightLeaf(false);
			if (!rightLeaf) return;
			leaf = rightLeaf;
			await leaf.setViewState({
				type: VIEW_TYPE_STT,
				active: true,
			});
		}
		if (leaf) {
			void workspace.revealLeaf(leaf);
		}
	}

	async openFileTranscriberPicker(): Promise<void> {
		await this.activateView();
		const modal = new VaultAudioPathModal(this.app);
		const file = await modal.prompt();
		if (file) {
			await this.controller.transcribeAudioFile(file);
		}
	}

	async openSettings(): Promise<void> {
		const appWithSetting = this.app as unknown as {
			setting?: {
				open: () => void | Promise<void>;
				openTabById?: (id: string) => void | Promise<void>;
			};
		};
		const setting = appWithSetting.setting;
		if (!setting) return;
		await setting.open();
		if (typeof setting.openTabById === "function") {
			await setting.openTabById(this.manifest.id);
		}
	}
}
