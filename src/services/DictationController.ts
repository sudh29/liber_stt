import { App, Notice, Plugin, TFile } from "obsidian";
import {
	AudioCaptureAdapter,
	decodeAudioBufferTo16kPcm,
	detectPlatformCapabilities,
	encodePcmToWavBlob,
	extractSpeechFrames16k,
	loadValidatedTinyAsrWasm,
	TINYASR_SAMPLE_RATE,
} from "@/audio";
import {
	findModelByFile,
	formatLanguageDisplayName,
	LANGUAGE_TO_MODEL_FILE,
	resolveExactModelLanguageCode,
	resolveModelForLanguage,
	TINYASR_LID_FILE,
	TINYASR_PARA_FILE,
	TINYASR_VAD_FILE,
	TINYLID_MOVE_THRESHOLD,
} from "@/constants";
import {
	ContextBiasService,
	DailyNoteExportService,
	EditorIntegrationService,
	formatTinyAsrWords,
} from "@/editor";
import { ModelStorageService, TinyAsrEngine } from "@/inference";
import type {
	AudioMeterSample,
	DictationHistoryEntry,
	DictationSnapshot,
	InsertionMode,
	InstalledModelInfo,
	ModelDownloadProgress,
	ModelIntegrityReport,
	PlatformCapabilitiesReport,
	SttSettings,
	TinyAsrEvent,
} from "@/types";
import { t, tWithParams } from "@/utils/i18n/i18n";
import { AudioClipStorageService } from "./AudioClipStorageService";
import { DictationHistoryService } from "./DictationHistoryService";
import { LanguageDetectionCoordinator } from "./LanguageDetectionCoordinator";
import { applyTranscriptReplace, applyWordEdit, reduceTinyAsrEvents } from "./TranscriptEditHelper";
import { WakeLockService } from "./WakeLockService";

export interface DictationPluginHost extends Plugin {
	settings: SttSettings;
	saveSettings(): Promise<void>;
}

const INITIAL_METER: AudioMeterSample = { peak: 0, rms: 0, dbFs: -120 };

/**
 * Coordinates microphone capture, TinyASR WASM inference, tinylid auto-detection,
 * Obsidian editor streaming insertion, Daily Notes export, Wake Lock, audio preview, and history.
 */
export class DictationController {
	public readonly audioCapture = new AudioCaptureAdapter();
	public readonly modelStorage: ModelStorageService;
	public readonly engine = new TinyAsrEngine();
	public readonly editorService: EditorIntegrationService;
	public readonly contextService: ContextBiasService;
	public readonly dailyNoteService: DailyNoteExportService;
	public readonly historyService: DictationHistoryService;
	public readonly wakeLock = new WakeLockService();
	private readonly audioClipStorage: AudioClipStorageService;
	private readonly languageDetection: LanguageDetectionCoordinator;

	private snapshot: DictationSnapshot;
	private listeners = new Set<(snapshot: DictationSnapshot) => void>();
	private downloadListeners = new Set<(progress: ModelDownloadProgress | null) => void>();
	private installedModelsCache = new Set<string>();
	private historyEntries: DictationHistoryEntry[] = [];
	private capabilities: PlatformCapabilitiesReport | null = null;

	// Active dictation session buffers
	private recordedChunks: Float32Array[] = [];
	private preSessionBuffer: Float32Array[] = [];
	private sessionReady = false;
	private sessionActive = false;
	private sessionLang = "en";
	private sessionModelFile = "en-ru-uk.tzf";
	private sessionInsertionMode: InsertionMode | null = null;
	private conflictNoticeShown = false;
	private pendingModelsTab = false;
	private activeDownloadAbort: AbortController | null = null;
	private pushChain: Promise<void> = Promise.resolve();
	private pendingLidPromise: Promise<void> | null = null;
	private missingModelHandler?: (modelFile: string) => void;
	private openSidebarHandler?: () => void | Promise<void>;

	constructor(
		private readonly app: App,
		private readonly plugin: DictationPluginHost
	) {
		this.modelStorage = new ModelStorageService(app, plugin);
		this.editorService = new EditorIntegrationService(app);
		this.contextService = new ContextBiasService(app);
		this.dailyNoteService = new DailyNoteExportService(app);
		this.historyService = new DictationHistoryService(app, plugin);
		this.audioClipStorage = new AudioClipStorageService(app);
		this.languageDetection = new LanguageDetectionCoordinator({
			engine: this.engine,
			getRecordedChunks: () => this.recordedChunks,
			getInstalledModels: () => this.installedModelsCache,
			getSessionLanguage: () => this.sessionLang,
			getRecentVariantByLang: () => this.plugin.settings.recentVariantByLang,
			saveSettings: () => this.plugin.saveSettings(),
			setDetection: (detection) => this.patchSnapshot({ detectedLanguage: detection }),
			switchSessionLanguage: (lang, modelFile, finishAfterReplay) =>
				this.switchSessionLanguage(lang, modelFile, finishAfterReplay),
		});
		this.wakeLock.setEnabled(plugin.settings.keepScreenAwake);

		const initialLang =
			plugin.settings.defaultLanguage === "auto"
				? "en"
				: plugin.settings.defaultLanguage || "en";
		const initialModel =
			plugin.settings.selectedModelFile || resolveModelForLanguage(initialLang).file;

		this.snapshot = {
			status: "idle",
			statusDetail: t("dictate.status.idle"),
			activeLanguage: plugin.settings.defaultLanguage || "en",
			detectedLanguage: null,
			activeModelFile: initialModel,
			committedWords: [],
			openWords: [],
			tailWords: [],
			fullText: "",
			partialText: "",
			durationSec: 0,
			meter: { ...INITIAL_METER },
			targetNotePath: null,
			activeInsertionMode: null,
			fileProgress: 0,
			lastRtf: null,
			hasRecordedAudio: false,
			audioPreviewUrl: null,
			savedAudioVaultPath: null,
			availableMicrophones: [],
			errorMessage: null,
		};
	}

	setMissingModelHandler(handler: (modelFile: string) => void): void {
		this.missingModelHandler = handler;
	}

	setOpenSidebarHandler(handler: () => void | Promise<void>): void {
		this.openSidebarHandler = handler;
	}

	consumePendingModelsTab(): boolean {
		const pending = this.pendingModelsTab;
		this.pendingModelsTab = false;
		return pending;
	}

	getEffectiveInsertionMode(): InsertionMode {
		return this.sessionInsertionMode ?? this.plugin.settings.insertionMode;
	}

	subscribe(listener: (snapshot: DictationSnapshot) => void): () => void {
		this.listeners.add(listener);
		listener(this.getSnapshot());
		return () => {
			this.listeners.delete(listener);
		};
	}

	subscribeDownloads(listener: (progress: ModelDownloadProgress | null) => void): () => void {
		this.downloadListeners.add(listener);
		return () => {
			this.downloadListeners.delete(listener);
		};
	}

	getSnapshot(): DictationSnapshot {
		return {
			...this.snapshot,
			committedWords: [...this.snapshot.committedWords],
			openWords: [...this.snapshot.openWords],
			tailWords: [...this.snapshot.tailWords],
			availableMicrophones: [...this.snapshot.availableMicrophones],
		};
	}

	getHistory(): DictationHistoryEntry[] {
		return [...this.historyEntries];
	}

	getInstalledModelNames(): Set<string> {
		return new Set(this.installedModelsCache);
	}

	getCapabilities(): PlatformCapabilitiesReport | null {
		return this.capabilities;
	}

	/** Refreshes cached model presence, capabilities, audio input devices, and history. */
	async refreshLocalState(): Promise<void> {
		const [installed, history, caps, mics] = await Promise.all([
			this.modelStorage.listInstalledModels(),
			this.historyService.loadHistory(),
			detectPlatformCapabilities(),
			this.audioCapture.listInputDevices(),
		]);
		this.installedModelsCache = new Set(installed.map((m) => m.file));
		this.historyEntries = history;
		this.capabilities = caps;
		this.patchSnapshot({ availableMicrophones: mics });
	}

	async refreshInputDevices(): Promise<void> {
		const mics = await this.audioCapture.listInputDevices();
		this.patchSnapshot({ availableMicrophones: mics });
	}

	async verifyInstalledModels(): Promise<ModelIntegrityReport> {
		const report = await this.modelStorage.verifyInstalledModels();
		if (report.corrupted.length > 0) {
			new Notice(
				`Detected corrupted model file(s): ${report.corrupted.join(", ")}. Re-download them to repair.`,
				6000
			);
		} else {
			new Notice(`Verified ${report.valid.length} installed model file(s) successfully.`);
		}
		return report;
	}

	async listInstalledModels(): Promise<InstalledModelInfo[]> {
		const items = await this.modelStorage.listInstalledModels();
		this.installedModelsCache = new Set(items.map((i) => i.file));
		return items;
	}

	hasRequiredModelsLocally(langSetting = this.plugin.settings.defaultLanguage): boolean {
		const hasVad = this.installedModelsCache.has(TINYASR_VAD_FILE);
		const modelFile = this.resolveTargetModelFile(langSetting);
		return hasVad && this.installedModelsCache.has(modelFile);
	}

	resolveTargetModelFile(langSetting = this.plugin.settings.defaultLanguage): string {
		if (langSetting && langSetting !== "auto") {
			if (this.plugin.settings.selectedModelFile) {
				const spec = findModelByFile(this.plugin.settings.selectedModelFile);
				if (
					spec &&
					spec.langs.some(
						(l) =>
							l === langSetting ||
							l.split("-")[0]?.toLowerCase() === langSetting.split("-")[0]?.toLowerCase()
					)
				) {
					return spec.file;
				}
			}
			return resolveModelForLanguage(langSetting).file;
		}
		const fallbackLang = this.getLastRememberedLanguage();
		return resolveModelForLanguage(fallbackLang).file;
	}

	async downloadModelFile(file: string): Promise<void> {
		const controller = new AbortController();
		this.activeDownloadAbort = controller;
		try {
			await this.modelStorage.downloadModel(file, {
				mirror: this.plugin.settings.modelMirror,
				customMirrorUrl: this.plugin.settings.customMirrorUrl,
				signal: controller.signal,
				onProgress: (p) => this.emitDownload(p),
			});
			this.installedModelsCache.add(file.replace(/\.gz$/i, ""));
			this.emitDownload(null);
			this.emitSnapshot();
			new Notice(tWithParams("notice.modelDownloaded", { file: file.replace(/\.gz$/i, "") }));
		} catch (error) {
			this.emitDownload(null);
			if (error instanceof DOMException && error.name === "AbortError") {
				return;
			}
			const detail = error instanceof Error ? error.message : String(error);
			new Notice(tWithParams("notice.modelDownloadFailed", { detail }), 6000);
			throw error;
		} finally {
			if (this.activeDownloadAbort === controller) {
				this.activeDownloadAbort = null;
			}
		}
	}

	cancelActiveDownload(): void {
		this.activeDownloadAbort?.abort();
		this.activeDownloadAbort = null;
		this.emitDownload(null);
	}

	async downloadRequiredModelsForLanguage(
		langSetting = this.plugin.settings.defaultLanguage,
		includeOptionalHelpers = true
	): Promise<void> {
		const prevStatus = this.snapshot.status;
		this.patchSnapshot({
			status: "downloading",
			statusDetail: t("dictate.status.downloading"),
			errorMessage: null,
		});
		try {
			if (!this.installedModelsCache.has(TINYASR_VAD_FILE)) {
				await this.downloadModelFile(TINYASR_VAD_FILE);
			}
			const modelFile = this.resolveTargetModelFile(langSetting);
			if (!this.installedModelsCache.has(modelFile)) {
				await this.downloadModelFile(modelFile);
			}
			if (includeOptionalHelpers) {
				if (this.plugin.settings.enableParagraphing && !this.installedModelsCache.has(TINYASR_PARA_FILE)) {
					await this.downloadModelFile(TINYASR_PARA_FILE);
				}
				if (langSetting === "auto" && !this.installedModelsCache.has(TINYASR_LID_FILE)) {
					await this.downloadModelFile(TINYASR_LID_FILE);
				}
			}
			this.patchSnapshot({
				status: prevStatus === "downloading" ? "idle" : prevStatus,
				statusDetail: t("dictate.status.idle"),
			});
		} catch (error) {
			this.patchSnapshot({
				status: "error",
				statusDetail: error instanceof Error ? error.message : String(error),
				errorMessage: error instanceof Error ? error.message : String(error),
			});
			throw error;
		}
	}

	async importLocalModelFile(file: string, bytes: ArrayBuffer | Uint8Array): Promise<void> {
		await this.modelStorage.saveModel(file, bytes);
		const clean = file.replace(/\.gz$/i, "");
		this.installedModelsCache.add(clean);
		this.emitSnapshot();
	}

	async deleteModelFile(file: string): Promise<void> {
		if (this.engine.isModelLoaded(file)) {
			await this.engine.unloadModel(file);
		}
		await this.modelStorage.deleteModel(file);
		this.installedModelsCache.delete(file);
		this.emitSnapshot();
	}

	async toggleDictation(options?: { insertionModeOverride?: InsertionMode }): Promise<void> {
		if (this.sessionActive && this.snapshot.status === "paused") {
			await this.resumeDictation();
			return;
		}
		if (this.sessionActive || this.snapshot.status === "starting" || this.snapshot.status === "listening") {
			await this.stopDictation();
		} else {
			await this.startDictation(options);
		}
	}

	async pauseDictation(): Promise<void> {
		if (!this.sessionActive || this.snapshot.status !== "listening") return;
		try {
			await this.audioCapture.pause();
		} catch (error) {
			new Notice(error instanceof Error ? error.message : String(error), 4000);
			return;
		}
		if (!this.sessionActive) return;
		this.wakeLock.setActive(false);
		this.patchSnapshot({
			status: "paused",
			statusDetail: t("dictate.status.paused"),
			meter: { ...INITIAL_METER },
		});
	}

	async resumeDictation(): Promise<void> {
		if (!this.sessionActive || this.snapshot.status !== "paused") return;
		try {
			await this.audioCapture.resume();
		} catch (error) {
			new Notice(error instanceof Error ? error.message : String(error), 4000);
			return;
		}
		if (!this.sessionActive) return;
		this.wakeLock.setActive(true);
		const langDisplay = formatLanguageDisplayName(this.sessionLang);
		this.patchSnapshot({
			status: "listening",
			statusDetail:
				this.plugin.settings.defaultLanguage === "auto"
					? `Listening (${langDisplay}, detecting language)…`
					: `Listening locally (${langDisplay})…`,
			meter: { ...INITIAL_METER },
		});
	}

	async startDictation(options?: { insertionModeOverride?: InsertionMode }): Promise<void> {
		if (this.sessionActive) return;

		if (this.installedModelsCache.size === 0) {
			const installed = await this.modelStorage.listInstalledModels();
			this.installedModelsCache = new Set(installed.map((m) => m.file));
		}

		const langSetting = this.plugin.settings.defaultLanguage || "en";
		const isAuto = langSetting === "auto";
		const startLang = isAuto ? this.getLastRememberedLanguage() : langSetting;
		const modelFile = this.resolveTargetModelFile(langSetting);

		if (!this.installedModelsCache.has(TINYASR_VAD_FILE) || !this.installedModelsCache.has(modelFile)) {
			const missing = !this.installedModelsCache.has(modelFile) ? modelFile : TINYASR_VAD_FILE;
			const spec = findModelByFile(modelFile);
			const msg = tWithParams("dictate.noModelPrompt", {
				model: spec?.name ?? modelFile,
				mb: spec?.mb ?? 33,
			});
			new Notice(msg, 6000);
			this.patchSnapshot({
				status: "error",
				statusDetail: msg,
				errorMessage: msg,
				activeModelFile: modelFile,
			});
			this.pendingModelsTab = true;
			void this.openSidebarHandler?.();
			this.missingModelHandler?.(missing);
			return;
		}

		this.revokeAudioPreviewUrl();
		const effectiveMode: InsertionMode =
			options?.insertionModeOverride ?? this.plugin.settings.insertionMode;
		this.sessionInsertionMode = effectiveMode;
		this.conflictNoticeShown = false;

		const targetNotePath =
			effectiveMode === "manual" ? null : this.editorService.captureSessionAnchor();
		const noteContext = this.contextService.getActiveNoteContext(
			this.plugin.settings.enableContextBiasing
		);

		this.recordedChunks = [];
		this.preSessionBuffer = [];
		this.sessionReady = false;
		this.sessionActive = true;
		this.sessionLang = resolveExactModelLanguageCode(
			modelFile,
			startLang,
			this.plugin.settings.recentVariantByLang
		);
		this.sessionModelFile = modelFile;
		this.languageDetection.reset();
		this.pushChain = Promise.resolve();
		this.pendingLidPromise = null;

		this.wakeLock.setEnabled(this.plugin.settings.keepScreenAwake);
		this.wakeLock.setActive(true);

		this.patchSnapshot({
			status: "starting",
			statusDetail: t("dictate.status.starting"),
			activeLanguage: isAuto ? "auto" : this.sessionLang,
			detectedLanguage: null,
			activeModelFile: modelFile,
			committedWords: [],
			openWords: [],
			tailWords: [],
			fullText: "",
			partialText: "",
			durationSec: 0,
			meter: { ...INITIAL_METER },
			targetNotePath,
			activeInsertionMode: effectiveMode,
			hasRecordedAudio: false,
			audioPreviewUrl: null,
			savedAudioVaultPath: null,
			errorMessage: null,
		});

		try {
			await this.audioCapture.start(
				{
					onChunk: (pcm16k) => this.handleMicrophoneChunk(pcm16k, isAuto),
					onMeter: (meter) => {
						const totalSamples = this.recordedChunks.reduce((acc, c) => acc + c.length, 0);
						this.patchSnapshot({
							meter,
							durationSec: totalSamples / TINYASR_SAMPLE_RATE,
						});
					},
					onWarning: (warning) => new Notice(warning, 5000),
					onInterrupted: (reason) => {
						new Notice(reason, 5000);
						void this.stopDictation();
					},
				},
				{
					deviceId: this.plugin.settings.microphoneDeviceId,
					processingMode: this.plugin.settings.audioProcessingMode,
				}
			);

			// Refresh device labels now that mic permission has been granted
			void this.refreshInputDevices();

			await this.ensureEngineInitialized();
			await this.ensureModelLoaded(modelFile);

			if (!this.sessionActive) {
				return;
			}

			const resolved = await this.engine.startSession({
				modelFile,
				lang: this.sessionLang,
				beam: this.plugin.settings.beamWidth,
				lowCpu: this.plugin.settings.lowCpuMode,
				context: noteContext,
			});

			const buffered = this.preSessionBuffer.splice(0);
			this.sessionReady = true;
			for (const chunk of buffered) {
				this.enqueueAudioPush(chunk);
			}

			const langDisplay = formatLanguageDisplayName(resolved);
			const targetName = targetNotePath?.split("/").pop() ?? targetNotePath;
			this.patchSnapshot({
				status: "listening",
				statusDetail: isAuto
					? `Listening (${langDisplay}, detecting language)…`
					: `Listening locally (${langDisplay})…`,
				hasRecordedAudio: this.recordedChunks.length > 0,
			});
			if (effectiveMode === "live-cursor" && targetName) {
				new Notice(tWithParams("notice.dictationStartedNote", { note: targetName }), 2200);
			} else if (effectiveMode === "manual") {
				new Notice(t("notice.dictationStartedPanel"), 2200);
			} else {
				new Notice(t("notice.dictationStarted"), 2000);
			}
		} catch (error) {
			this.sessionActive = false;
			this.sessionReady = false;
			this.sessionInsertionMode = null;
			this.conflictNoticeShown = false;
			this.wakeLock.setActive(false);
			await this.audioCapture.stop();
			const message = error instanceof Error ? error.message : String(error);
			new Notice(message, 6000);
			this.patchSnapshot({
				status: "error",
				statusDetail: message,
				activeInsertionMode: null,
				errorMessage: message,
			});
		}
	}

	async stopDictation(): Promise<void> {
		if (!this.sessionActive) return;
		this.sessionActive = false;
		this.wakeLock.setActive(false);

		this.patchSnapshot({
			status: "finalizing",
			statusDetail: t("dictate.status.finalizing"),
			meter: { ...INITIAL_METER },
		});

		await this.audioCapture.stop();
		if (this.pendingLidPromise) {
			await this.pendingLidPromise;
		}
		await this.pushChain;

		try {
			if (
				this.plugin.settings.defaultLanguage === "auto" &&
				!this.lidConfirmed &&
				this.recordedChunks.length > 0
			) {
				await this.runFinalLanguageCheck();
			}

			if (this.sessionReady) {
				const finishEvents = await this.engine.finishSession();
				this.applyTinyAsrEvents(finishEvents);
			}
			this.sessionReady = false;

			const finalText = this.snapshot.fullText.trim();
			let savedClip: TFile | null = null;
			if (this.plugin.settings.saveAudioClips && this.recordedChunks.length > 0) {
				savedClip = await this.audioClipStorage.saveClipToVault(
					this.recordedChunks,
					this.plugin.settings.audioClipsFolder ?? "Voice Notes"
				);
			}

			const effectiveMode = this.getEffectiveInsertionMode();
			const targetPath = this.snapshot.targetNotePath;
			const { inserted, conflict } = await this.editorService.finalizeSessionAnchor(
				finalText,
				{
					mode: effectiveMode,
					smartSpacing: this.plugin.settings.smartSpacing,
					trailingSpace: this.plugin.settings.trailingSpace,
				},
				savedClip,
				this.plugin.settings.embedAudioLink
			);

			if (conflict && finalText && !this.conflictNoticeShown) {
				new Notice(
					t("notice.dictationConflictLive"),
					5000
				);
			} else if (!inserted && finalText && effectiveMode !== "manual") {
				new Notice(t("notice.noActiveEditor"), 3500);
			} else if (inserted && effectiveMode === "live-cursor" && targetPath) {
				const targetName = targetPath.split("/").pop() ?? targetPath;
				new Notice(tWithParams("notice.dictationStoppedNote", { note: targetName }), 2500);
			}

			if (finalText) {
				this.historyEntries = await this.historyService.addEntry(
					{
						language: this.sessionLang,
						modelFile: this.sessionModelFile,
						text: finalText,
						durationSec: this.snapshot.durationSec,
						targetNotePath: this.snapshot.targetNotePath ?? undefined,
						source: "microphone",
					},
					this.plugin.settings.maxHistoryEntries
				);
			}

			let previewUrl: string | null = null;
			if (this.recordedChunks.length > 0) {
				const previewBlob = this.audioClipStorage.exportWavBlob(this.recordedChunks);
				if (previewBlob) previewUrl = this.audioClipStorage.createPreviewUrl(previewBlob);
			}

			this.sessionInsertionMode = null;
			this.conflictNoticeShown = false;
			this.patchSnapshot({
				status: "idle",
				statusDetail: finalText ? t("notice.dictationStopped") : t("dictate.status.idle"),
				activeInsertionMode: null,
				hasRecordedAudio: this.recordedChunks.length > 0,
				audioPreviewUrl: previewUrl,
				savedAudioVaultPath: savedClip ? savedClip.path : null,
			});
		} catch (error) {
			this.sessionInsertionMode = null;
			this.conflictNoticeShown = false;
			const msg = error instanceof Error ? error.message : String(error);
			this.patchSnapshot({
				status: "error",
				statusDetail: msg,
				activeInsertionMode: null,
				errorMessage: msg,
			});
		}
	}

	async transcribeAudioFile(
		source: TFile | { name: string; extension: string; data: ArrayBuffer }
	): Promise<string> {
		if (this.sessionActive) {
			await this.stopDictation();
		}

		const ext = source instanceof TFile ? source.extension : source.extension;
		const displayName = source instanceof TFile ? source.name : source.name;

		this.revokeAudioPreviewUrl();
		this.patchSnapshot({
			status: "transcribing-file",
			statusDetail: `Decoding ${displayName}…`,
			fileProgress: 0,
			errorMessage: null,
			committedWords: [],
			openWords: [],
			tailWords: [],
			fullText: "",
			partialText: "",
			hasRecordedAudio: false,
			audioPreviewUrl: null,
			savedAudioVaultPath: null,
		});

		try {
			const rawBytes =
				source instanceof TFile ? await this.app.vault.readBinary(source) : source.data;
			const pcm16k = await decodeAudioBufferTo16kPcm(rawBytes, ext);
			const wavPreviewUrl = this.createAudioPreviewUrl(
				encodePcmToWavBlob([pcm16k], TINYASR_SAMPLE_RATE)
			);

			await this.ensureEngineInitialized();

			const langSetting = this.plugin.settings.defaultLanguage || "en";
			let targetLang = langSetting === "auto" ? this.getLastRememberedLanguage() : langSetting;
			let targetModelFile = this.resolveTargetModelFile(langSetting);

			if (langSetting === "auto" && this.installedModelsCache.has(TINYASR_LID_FILE)) {
				const speech = extractSpeechFrames16k(pcm16k);
				const clipSec = Math.min(30, speech.length / TINYASR_SAMPLE_RATE);
				if (clipSec >= 0.5) {
					const pred = await this.engine.predictLanguage(
						speech.subarray(0, Math.floor(clipSec * TINYASR_SAMPLE_RATE))
					);
					if (pred && pred.p >= TINYLID_MOVE_THRESHOLD && pred.lang in LANGUAGE_TO_MODEL_FILE) {
						targetLang = pred.lang;
						targetModelFile = resolveModelForLanguage(pred.lang).file;
						this.patchSnapshot({
							detectedLanguage: {
								lang: pred.lang,
								p: pred.p,
								sure: pred.p >= 0.6,
								top: pred.top,
							},
						});
					}
				}
			}

			if (!this.installedModelsCache.has(targetModelFile)) {
				throw new Error(
					`Model "${targetModelFile}" is not installed. Download it in the Models tab first.`
				);
			}

			await this.ensureModelLoaded(targetModelFile);
			const exactLang = resolveExactModelLanguageCode(
				targetModelFile,
				targetLang,
				this.plugin.settings.recentVariantByLang
			);

			this.patchSnapshot({
				statusDetail: `Transcribing ${displayName} (${formatLanguageDisplayName(exactLang)})…`,
				activeModelFile: targetModelFile,
			});

			const result = await this.engine.transcribeFile({
				modelFile: targetModelFile,
				lang: exactLang,
				beam: this.plugin.settings.beamWidth,
				pcm16k,
				context: this.contextService.getActiveNoteContext(
					this.plugin.settings.enableContextBiasing
				),
				onProgress: (progress) => {
					this.patchSnapshot({
						fileProgress: progress,
						statusDetail: `Transcribing ${displayName}… ${Math.round(progress * 100)}%`,
					});
				},
			});

			const text = formatTinyAsrWords(result.words).trim();
			const speed = result.rtf > 0 ? Number((1 / result.rtf).toFixed(1)) : null;

			this.patchSnapshot({
				status: "idle",
				statusDetail: speed
					? `Transcribed ${displayName} at ${speed}× realtime.`
					: `Transcribed ${displayName}.`,
				committedWords: result.words,
				openWords: [],
				tailWords: [],
				fullText: text,
				partialText: "",
				durationSec: result.durationSec,
				fileProgress: 1,
				lastRtf: result.rtf,
				audioPreviewUrl: wavPreviewUrl,
			});

			if (text) {
				this.historyEntries = await this.historyService.addEntry(
					{
						language: result.lang,
						modelFile: targetModelFile,
						text,
						durationSec: result.durationSec,
						source: "file",
					},
					this.plugin.settings.maxHistoryEntries
				);
			}

			return text;
		} catch (error) {
			const msg = error instanceof Error ? error.message : String(error);
			this.patchSnapshot({
				status: "error",
				statusDetail: msg,
				errorMessage: msg,
			});
			throw error;
		}
	}

	insertCurrentTranscriptAtCursor(): boolean {
		const text = this.snapshot.fullText.trim();
		if (!text) return false;
		const ok = this.editorService.insertAtCurrentCursor(text, {
			smartSpacing: this.plugin.settings.smartSpacing,
			trailingSpace: this.plugin.settings.trailingSpace,
		});
		if (ok) {
			new Notice(t("notice.insertedText"));
		} else {
			new Notice(t("notice.noActiveEditor"), 4000);
		}
		return ok;
	}

	async appendCurrentTranscriptToDailyNote(overrideText?: string): Promise<TFile | null> {
		const text = (overrideText ?? this.snapshot.fullText).trim();
		if (!text) return null;
		let audioFile: TFile | null = null;
		if (!overrideText && this.snapshot.savedAudioVaultPath && this.plugin.settings.embedAudioLink) {
			const abs = this.app.vault.getAbstractFileByPath(this.snapshot.savedAudioVaultPath);
			if (abs instanceof TFile) {
				audioFile = abs;
			}
		}
		const file = await this.dailyNoteService.appendTranscript(
			text,
			this.plugin.settings.dailyNoteHeading || "## 🎙️ Voice notes",
			{ audioFile }
		);
		new Notice(tWithParams("notice.appendedDailyNote", { path: file.path }));
		return file;
	}

	async createNoteFromCurrentTranscript(): Promise<TFile | null> {
		const text = this.snapshot.fullText.trim();
		if (!text) return null;
		return await this.editorService.createNoteFromTranscript(text);
	}

	exportRecordedWavBlob(): Blob | null {
		return this.audioClipStorage.exportWavBlob(this.recordedChunks);
	}

	async saveRecordedAudioToVault(): Promise<TFile | null> {
		if (this.recordedChunks.length === 0) return null;
		if (this.snapshot.savedAudioVaultPath) {
			const existing = this.app.vault.getAbstractFileByPath(this.snapshot.savedAudioVaultPath);
			if (existing instanceof TFile) {
				new Notice(tWithParams("notice.audioSavedToVault", { path: existing.path }));
				return existing;
			}
		}
		const file = await this.audioClipStorage.saveClipToVault(
			this.recordedChunks,
			this.plugin.settings.audioClipsFolder ?? "Voice Notes"
		);
		if (file) {
			this.patchSnapshot({ savedAudioVaultPath: file.path });
			new Notice(tWithParams("notice.audioSavedToVault", { path: file.path }));
		}
		return file;
	}

	discardRecordedAudio(): void {
		this.recordedChunks = [];
		this.revokeAudioPreviewUrl();
		this.patchSnapshot({
			hasRecordedAudio: false,
			audioPreviewUrl: null,
			savedAudioVaultPath: null,
		});
	}

	/**
	 * Edits a single committed word token in place (or deletes it when cleared) and syncs
	 * any active live editor anchor immediately.
	 */
	updateCommittedWord(index: number, nextText: string, expectedStart?: number): boolean {
		const previousFullText = this.snapshot.fullText;
		const edited = applyWordEdit(
			this.snapshot,
			index,
			nextText,
			expectedStart
		);
		if (!edited) return false;

		this.patchSnapshot({
			committedWords: edited.committedWords,
			fullText: edited.fullText,
		});
		this.syncEditedTranscriptToEditor(edited.committedText, edited.fullText);
		this.syncHistoryAfterEdit(previousFullText, edited.fullText);
		return true;
	}

	/**
	 * Replaces the committed transcript from inline full-text editing while preserving any
	 * trailing words appended after `baseCommittedCount` during active dictation.
	 */
	replaceTranscriptText(nextText: string, baseCommittedCount?: number): void {
		const previousFullText = this.snapshot.fullText;
		const edited = applyTranscriptReplace(this.snapshot, nextText, baseCommittedCount);

		this.patchSnapshot({
			committedWords: edited.committedWords,
			fullText: edited.fullText,
		});
		this.syncEditedTranscriptToEditor(edited.committedText, edited.fullText);
		this.syncHistoryAfterEdit(previousFullText, edited.fullText);
	}

	private syncHistoryAfterEdit(previousText: string, nextText: string): void {
		if (this.sessionActive) return;
		const prevClean = previousText.trim();
		const nextClean = nextText.trim();
		if (!prevClean || !nextClean || prevClean === nextClean) return;
		const head = this.historyEntries[0];
		if (head && head.text === prevClean) {
			this.historyEntries = [{ ...head, text: nextClean }, ...this.historyEntries.slice(1)];
			void this.historyService.updateLatestEntryText(prevClean, nextClean);
		}
	}

	clearTranscript(): void {
		this.recordedChunks = [];
		this.revokeAudioPreviewUrl();
		this.patchSnapshot({
			committedWords: [],
			openWords: [],
			tailWords: [],
			fullText: "",
			partialText: "",
			durationSec: 0,
			hasRecordedAudio: false,
			audioPreviewUrl: null,
			savedAudioVaultPath: null,
			errorMessage: null,
			statusDetail: t("dictate.status.idle"),
			status: this.sessionActive ? this.snapshot.status : "idle",
		});
	}

	async updateSettings(updater: (settings: SttSettings) => void): Promise<void> {
		updater(this.plugin.settings);
		this.wakeLock.setEnabled(this.plugin.settings.keepScreenAwake);
		await this.plugin.saveSettings();
		this.emitSnapshot();
	}

	async dispose(): Promise<void> {
		this.sessionActive = false;
		this.sessionInsertionMode = null;
		this.conflictNoticeShown = false;
		this.cancelActiveDownload();
		this.revokeAudioPreviewUrl();
		this.wakeLock.destroy();
		await this.audioCapture.stop();
		await this.engine.dispose();
		this.listeners.clear();
		this.downloadListeners.clear();
	}

	private createAudioPreviewUrl(blob: Blob): string | null {
		return this.audioClipStorage.createPreviewUrl(blob);
	}

	private revokeAudioPreviewUrl(): void {
		this.audioClipStorage.revokePreviewUrl();
	}

	private handleMicrophoneChunk(pcm16k: Float32Array, isAutoDetect: boolean): void {
		if (!this.sessionActive) return;
		this.recordedChunks.push(pcm16k.slice());

		if (!this.sessionReady) {
			this.preSessionBuffer.push(pcm16k);
			return;
		}

		this.enqueueAudioPush(pcm16k);

		if (isAutoDetect && this.installedModelsCache.has(TINYASR_LID_FILE)) {
			if (!this.pendingLidPromise) {
				this.pendingLidPromise = this.maybeStepLanguageDetection().finally(() => {
					this.pendingLidPromise = null;
				});
			}
		}
	}

	private enqueueAudioPush(pcm16k: Float32Array): void {
		this.pushChain = this.pushChain
			.then(async () => {
				if (!this.sessionReady) return;
				const events = await this.engine.pushAudio(pcm16k);
				this.applyTinyAsrEvents(events);
			})
			.catch((err) => {
				console.error("Audio push error:", err);
			});
	}

	private applyTinyAsrEvents(events: readonly TinyAsrEvent[]): void {
		if (!events || events.length === 0) return;
		const reduced = reduceTinyAsrEvents(this.snapshot, events);

		this.patchSnapshot({
			committedWords: reduced.committedWords,
			openWords: reduced.openWords,
			tailWords: reduced.tailWords,
			fullText: reduced.fullText,
			partialText: reduced.partialText,
		});

		this.syncEditedTranscriptToEditor(
			reduced.committedText,
			reduced.fullText,
			reduced.committedChanged
		);
	}

	private syncEditedTranscriptToEditor(
		committedText: string,
		fullText: string,
		committedUpdated = true
	): void {
		const mode = this.getEffectiveInsertionMode();
		if (mode === "manual") return;

		const hadAnchor = this.editorService.hasActiveAnchor();
		let applied = true;
		if (mode === "live-cursor") {
			applied = this.editorService.updateLiveDraft(fullText, {
				mode,
				smartSpacing: this.plugin.settings.smartSpacing,
				trailingSpace: this.plugin.settings.trailingSpace,
			});
		} else if (mode === "commit-only" && committedUpdated) {
			applied = this.editorService.updateLiveDraft(committedText, {
				mode,
				smartSpacing: this.plugin.settings.smartSpacing,
				trailingSpace: this.plugin.settings.trailingSpace,
			});
		}

		if (
			hadAnchor &&
			!applied &&
			!this.editorService.hasActiveAnchor() &&
			!this.conflictNoticeShown
		) {
			this.conflictNoticeShown = true;
			new Notice(t("notice.dictationConflictLive"), 5000);
		}
	}

	private async maybeStepLanguageDetection(): Promise<void> {
		await this.languageDetection.maybeStep();
	}

	private async runFinalLanguageCheck(): Promise<void> {
		await this.languageDetection.runFinalCheck();
	}

	private async switchSessionLanguage(
		langCode: string,
		modelFile: string,
		finishAfterReplay = false
	): Promise<void> {
		await this.ensureModelLoaded(modelFile);
		const exactLang = resolveExactModelLanguageCode(
			modelFile,
			langCode,
			this.plugin.settings.recentVariantByLang
		);
		this.sessionLang = exactLang;
		this.sessionModelFile = modelFile;

		await this.pushChain;

		const events = await this.engine.replaySession({
			modelFile,
			lang: exactLang,
			beam: this.plugin.settings.beamWidth,
			lowCpu: this.plugin.settings.lowCpuMode,
			chunks: this.recordedChunks,
			finish: finishAfterReplay,
			context: this.contextService.getActiveNoteContext(
				this.plugin.settings.enableContextBiasing
			),
		});

		this.patchSnapshot({
			committedWords: [],
			openWords: [],
			tailWords: [],
			fullText: "",
			partialText: "",
			activeModelFile: modelFile,
			statusDetail: `Switched to ${formatLanguageDisplayName(exactLang)}…`,
		});
		this.applyTinyAsrEvents(events);
	}

	private async ensureEngineInitialized(): Promise<void> {
		if (this.engine.isInitialized()) return;

		if (!this.installedModelsCache.has(TINYASR_VAD_FILE)) {
			throw new Error(`Required Silero VAD file (${TINYASR_VAD_FILE}) is not installed.`);
		}

		const { bytes: wasmBytes } = await loadValidatedTinyAsrWasm(
			this.plugin.settings.preferRelaxedSimd
		);
		const vadBytes = await this.modelStorage.readModel(TINYASR_VAD_FILE);
		const paraBytes =
			this.plugin.settings.enableParagraphing &&
			this.installedModelsCache.has(TINYASR_PARA_FILE)
				? await this.modelStorage.readModel(TINYASR_PARA_FILE).catch(() => null)
				: null;
		const lidBytes = this.installedModelsCache.has(TINYASR_LID_FILE)
			? await this.modelStorage.readModel(TINYASR_LID_FILE).catch(() => null)
			: null;

		await this.engine.initialize(wasmBytes, vadBytes, paraBytes, lidBytes);
	}

	private async ensureModelLoaded(modelFile: string): Promise<void> {
		if (this.engine.isModelLoaded(modelFile)) return;
		const bytes = await this.modelStorage.readModel(modelFile);
		await this.engine.loadModel(
			modelFile,
			bytes,
			this.plugin.settings.singleModelMemoryMode
		);
	}

	private async saveRecordedClipToVault(): Promise<TFile | null> {
		return await this.audioClipStorage.saveClipToVault(
			this.recordedChunks,
			this.plugin.settings.audioClipsFolder ?? "Voice Notes"
		);
	}

	private getLastRememberedLanguage(): string {
		return this.languageDetection.getLastRememberedLanguage();
	}

	private get lidStep(): number {
		return this.languageDetection.step;
	}

	private set lidStep(value: number) {
		this.languageDetection.step = value;
	}

	private get lidConfirmed(): boolean {
		return this.languageDetection.confirmed;
	}

	private set lidConfirmed(value: boolean) {
		this.languageDetection.confirmed = value;
	}

	private patchSnapshot(patch: Partial<DictationSnapshot>): void {
		this.snapshot = { ...this.snapshot, ...patch };
		this.emitSnapshot();
	}

	private emitSnapshot(): void {
		const snap = this.getSnapshot();
		for (const listener of this.listeners) {
			listener(snap);
		}
	}

	private emitDownload(progress: ModelDownloadProgress | null): void {
		for (const listener of this.downloadListeners) {
			listener(progress);
		}
	}
}
