import { App, Notice, PluginSettingTab, type SettingDefinitionItem } from "obsidian";
import { getAllKnownLanguageOptions, resolveModelForLanguage, TINYASR_MODELS } from "@/constants";
import type LiberVoicePlugin from "@/main";
import { t } from "@/utils/i18n/i18n";
import { sanitizePluginSubdir, sanitizeVaultFolderPath } from "@/utils/path";

export class SttSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: LiberVoicePlugin
	) {
		super(app, plugin);
	}

	override getControlValue(key: string): unknown {
		const settings = this.plugin.settings as unknown as Record<string, unknown>;
		if (key === "beamWidth") {
			return String(this.plugin.settings.beamWidth);
		}
		return settings[key];
	}

	override async setControlValue(key: string, value: unknown): Promise<void> {
		const settings = this.plugin.settings as unknown as Record<string, unknown>;
		if (key === "beamWidth") {
			this.plugin.settings.beamWidth = value === "4" ? 4 : 1;
		} else if (key === "audioClipsFolder" && typeof value === "string") {
			try {
				this.plugin.settings.audioClipsFolder = sanitizeVaultFolderPath(value, "");
			} catch (error) {
				new Notice(error instanceof Error ? error.message : String(error), 4000);
				return;
			}
		} else if (key === "modelsSubdir" && typeof value === "string") {
			try {
				this.plugin.settings.modelsSubdir = sanitizePluginSubdir(value, "models");
			} catch (error) {
				new Notice(error instanceof Error ? error.message : String(error), 4000);
				return;
			}
		} else {
			settings[key] = value;
		}

		if (key === "defaultLanguage" && typeof value === "string" && value !== "auto") {
			this.plugin.settings.selectedModelFile = resolveModelForLanguage(value).file;
		}
		if (key === "keepScreenAwake") {
			this.plugin.controller.wakeLock.setEnabled(Boolean(value));
		}

		await this.plugin.saveSettings();
		if (key === "defaultLanguage" || key === "modelMirror") {
			this.update();
		}
	}

	override getSettingDefinitions(): SettingDefinitionItem[] {
		const langOptions = getAllKnownLanguageOptions();
		const languageDropdown: Record<string, string> = {
			auto: "Auto-detect (tinylid)",
		};
		for (const opt of langOptions) {
			languageDropdown[opt.code] = opt.label;
		}

		const modelDropdown: Record<string, string> = {};
		for (const spec of TINYASR_MODELS) {
			modelDropdown[spec.file] = `${spec.name} (${spec.mb} MB)`;
		}

		const micDropdown: Record<string, string> = {
			default: "System default",
		};
		for (const mic of this.plugin.controller?.getSnapshot().availableMicrophones ?? []) {
			micDropdown[mic.deviceId] = mic.label;
		}

		return [
			{
				name: t("settings.defaultLanguage.name"),
				desc: t("settings.defaultLanguage.desc"),
				control: {
					key: "defaultLanguage",
					type: "dropdown",
					options: languageDropdown,
				},
			},
			{
				name: t("settings.selectedModel.name"),
				desc: t("settings.selectedModel.desc"),
				control: {
					key: "selectedModelFile",
					type: "dropdown",
					options: modelDropdown,
				},
			},
			{
				name: t("settings.insertionMode.name"),
				desc: t("settings.insertionMode.desc"),
				control: {
					key: "insertionMode",
					type: "dropdown",
					options: {
						"live-cursor": "Live cursor streaming",
						"commit-only": "Finalized sentences only",
						manual: "Manual (preview in sidebar only)",
					},
				},
			},
			{
				name: t("settings.smartSpacing.name"),
				desc: t("settings.smartSpacing.desc"),
				control: {
					key: "smartSpacing",
					type: "toggle",
				},
			},
			{
				name: t("settings.trailingSpace.name"),
				desc: t("settings.trailingSpace.desc"),
				control: {
					key: "trailingSpace",
					type: "toggle",
				},
			},
			{
				name: t("settings.paragraphing.name"),
				desc: t("settings.paragraphing.desc"),
				control: {
					key: "enableParagraphing",
					type: "toggle",
				},
			},
			{
				name: t("settings.contextBiasing.name"),
				desc: t("settings.contextBiasing.desc"),
				control: {
					key: "enableContextBiasing",
					type: "toggle",
				},
			},
			{
				name: t("settings.audioProcessing.name"),
				desc: t("settings.audioProcessing.desc"),
				control: {
					key: "audioProcessingMode",
					type: "dropdown",
					options: {
						auto: "Auto (raw with silent fallback)",
						raw: "Raw (no echo cancellation or gain control)",
						processed: "Browser processed (gain control and noise suppression)",
					},
				},
			},
			{
				name: t("settings.microphoneDevice.name"),
				desc: t("settings.microphoneDevice.desc"),
				control: {
					key: "microphoneDeviceId",
					type: "dropdown",
					options: micDropdown,
				},
			},
			{
				name: t("settings.dailyNoteHeading.name"),
				desc: t("settings.dailyNoteHeading.desc"),
				control: {
					key: "dailyNoteHeading",
					type: "text",
					placeholder: "## 🎙️ Voice notes",
				},
			},
			{
				name: t("settings.keepScreenAwake.name"),
				desc: t("settings.keepScreenAwake.desc"),
				control: {
					key: "keepScreenAwake",
					type: "toggle",
				},
			},
			{
				name: t("settings.saveAudioClips.name"),
				desc: t("settings.saveAudioClips.desc"),
				control: {
					key: "saveAudioClips",
					type: "toggle",
				},
			},
			{
				name: t("settings.audioClipsFolder.name"),
				desc: t("settings.audioClipsFolder.desc"),
				control: {
					key: "audioClipsFolder",
					type: "folder",
					placeholder: "Voice notes",
				},
			},
			{
				name: t("settings.embedAudioLink.name"),
				desc: t("settings.embedAudioLink.desc"),
				control: {
					key: "embedAudioLink",
					type: "toggle",
				},
			},
			{
				name: t("settings.beamWidth.name"),
				desc: t("settings.beamWidth.desc"),
				control: {
					key: "beamWidth",
					type: "dropdown",
					options: {
						"1": "Greedy (beam 1, fastest)",
						"4": "Beam search (beam 4, highest accuracy)",
					},
				},
			},
			{
				name: t("settings.lowCpuMode.name"),
				desc: t("settings.lowCpuMode.desc"),
				control: {
					key: "lowCpuMode",
					type: "toggle",
				},
			},
			{
				name: t("settings.preferRelaxedSimd.name"),
				desc: t("settings.preferRelaxedSimd.desc"),
				control: {
					key: "preferRelaxedSimd",
					type: "toggle",
				},
			},
			{
				name: t("settings.singleModelMemory.name"),
				desc: t("settings.singleModelMemory.desc"),
				control: {
					key: "singleModelMemoryMode",
					type: "toggle",
				},
			},
			{
				name: t("settings.modelMirror.name"),
				desc: t("settings.modelMirror.desc"),
				control: {
					key: "modelMirror",
					type: "dropdown",
					options: {
						github: "GitHub mirror",
						huggingface: "Hugging Face mirror",
						custom: "Custom mirror URL",
					},
				},
			},
			{
				name: t("settings.customMirror.name"),
				desc: t("settings.customMirror.desc"),
				visible: () => this.plugin.settings.modelMirror === "custom",
				control: {
					key: "customMirrorUrl",
					type: "text",
					placeholder: "https://example.com/tinyasr/models/",
				},
			},
			{
				name: t("settings.modelsSubdir.name"),
				desc: t("settings.modelsSubdir.desc"),
				control: {
					key: "modelsSubdir",
					type: "text",
					placeholder: "models",
				},
			},
		];
	}
}
