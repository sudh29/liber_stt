// @vitest-environment happy-dom
import { act } from "react";
import { fireEvent } from "@testing-library/react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App, Plugin, WorkspaceLeaf } from "obsidian";
import {
	DEFAULT_SETTINGS,
	type DictationHistoryEntry,
	type DictationSnapshot,
	type PlatformCapabilitiesReport,
} from "@/types";
import { TINYASR_LID_FILE, TINYASR_PARA_FILE, TINYASR_VAD_FILE } from "@/constants";
import { AudioFileSuggestModal } from "@/components/modal/AudioFileSuggestModal";
import { FolderSuggestModal } from "@/components/modal/FolderSuggestModal";
import { ErrorBoundary } from "@/components/shared/ErrorBoundary";
import { AudioPlayerBar } from "@/components/shared/AudioPlayerBar";
import { IconButton } from "@/components/shared/IconButton";
import { NavigationBar } from "@/components/shared/NavigationBar";
import { SttSidebarView, VIEW_TYPE_STT } from "@/views/SttSidebarView";
import { t } from "@/utils/i18n/i18n";
import { DictationView } from "./DictationView";
import { ModelsView } from "./ModelsView";
import { TimestampedTranscript } from "./TimestampedTranscript";
import { TranscribeView } from "./TranscribeView";

class TestPlugin extends Plugin {
	settings = { ...DEFAULT_SETTINGS };
	loadSettings = vi.fn().mockResolvedValue(undefined);
	saveSettings = vi.fn().mockResolvedValue(undefined);
	openSettings = vi.fn();
	controller: Record<string, unknown> = {};
}

function makeCapabilities(overrides: Partial<PlatformCapabilitiesReport> = {}): PlatformCapabilitiesReport {
	return {
		osClass: "desktop",
		hasMediaDevices: true,
		hasAudioContext: true,
		hasAudioWorklet: true,
		hasScriptProcessor: true,
		hasWebWorker: true,
		hasWebAssembly: true,
		supportsSimd128: true,
		supportsRelaxedSimd: true,
		supportsWakeLock: true,
		supportsDecompressionStream: true,
		supportsOfflineAudioContext: true,
		activeWasmVariant: "relaxed-simd",
		recommendedAudioBackend: "audio-worklet",
		...overrides,
	};
}

function makeSnapshot(overrides: Partial<DictationSnapshot> = {}): DictationSnapshot {
	return {
		status: "idle",
		statusDetail: "Ready",
		activeLanguage: "en",
		detectedLanguage: {
			lang: "en",
			p: 0.94,
			sure: true,
			top: [{ lang: "en", p: 0.94 }],
		},
		activeModelFile: "en-ru-uk.tzf",
		committedWords: [
			{ text: "Hello", start: 0.2, end: 0.6 },
			{ text: "world", start: 0.7, end: 1.2 },
		],
		openWords: [],
		tailWords: [],
		fullText: "Hello world",
		partialText: "",
		durationSec: 4,
		meter: { peak: 0.5, rms: 0.3, dbFs: -10 },
		targetNotePath: "Notes/Today.md",
		activeInsertionMode: null,
		fileProgress: 0,
		lastRtf: 0.2,
		hasRecordedAudio: true,
		audioPreviewUrl: "blob:mock-audio-preview",
		savedAudioVaultPath: null,
		availableMicrophones: [
			{ deviceId: "mic-1", label: "Studio Mic" },
			{ deviceId: "mic-2", label: "Headset Mic" },
		],
		errorMessage: null,
		...overrides,
	};
}

function attachObsidianDomHelpers(el: HTMLElement): HTMLElement {
	const target = el as HTMLElement & {
		addClass?: (cls: string) => void;
		createDiv?: (opts?: { cls?: string }) => HTMLElement;
	};
	target.addClass = (cls: string) => {
		el.classList.add(...cls.split(/\s+/).filter(Boolean));
	};
	target.createDiv = (opts?: { cls?: string }) => {
		const d = document.createElement("div");
		if (opts?.cls) {
			d.className = opts.cls;
		}
		attachObsidianDomHelpers(d);
		el.appendChild(d);
		return d;
	};
	return el;
}

describe("STT React Views, Shared Components & Sidebar", () => {
	let container: HTMLDivElement;
	let root: Root | null = null;

	beforeEach(() => {
		container = document.createElement("div");
		container.className = "liber-voice";
		document.body.appendChild(container);
		if (typeof HTMLMediaElement !== "undefined") {
			HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
		}
		Object.defineProperty(navigator, "clipboard", {
			configurable: true,
			value: { writeText: vi.fn().mockResolvedValue(undefined) },
		});
	});

	afterEach(async () => {
		if (root) {
			await act(async () => {
				root?.unmount();
			});
			root = null;
		}
		container.remove();
		vi.restoreAllMocks();
	});

	it("renders DictationView setup prompt when models are missing and supports download/cancel", async () => {
		const onDownloadRequired = vi.fn();
		const onCancelDownload = vi.fn();
		const onOpenModelsTab = vi.fn();

		root = createRoot(container);
		await act(async () => {
			root!.render(
				<DictationView
					snapshot={makeSnapshot({ fullText: "", committedWords: [], audioPreviewUrl: null })}
					settings={{ ...DEFAULT_SETTINGS }}
					installedModels={new Set()}
					downloadProgress={{
						file: "en-ru-uk.tzf",
						loadedBytes: 500,
						totalBytes: 1000,
						phase: "downloading",
					}}
					capabilities={makeCapabilities()}
					hasRequiredModels={false}
					targetModelFile="en-ru-uk.tzf"
					onToggleDictation={vi.fn()}
					onSelectLanguage={vi.fn()}
					onSelectMicrophone={vi.fn()}
					onRefreshMicrophones={vi.fn()}
					onDownloadRequired={onDownloadRequired}
					onCancelDownload={onCancelDownload}
					onInsertAtCursor={vi.fn()}
					onAppendDailyNote={vi.fn()}
					onCreateNote={vi.fn()}
					onSaveWav={vi.fn()}
					onClear={vi.fn()}
					onOpenModelsTab={onOpenModelsTab}
				/>
			);
		});

		const buttons = Array.from(container.querySelectorAll("button"));
		buttons.find((b) => /cancel/i.test(b.textContent ?? ""))?.click();
		expect(onCancelDownload).toHaveBeenCalledTimes(1);

		await act(async () => {
			root!.render(
				<DictationView
					snapshot={makeSnapshot({ fullText: "", committedWords: [], audioPreviewUrl: null })}
					settings={{ ...DEFAULT_SETTINGS }}
					installedModels={new Set()}
					downloadProgress={null}
					capabilities={makeCapabilities()}
					hasRequiredModels={false}
					targetModelFile="en-ru-uk.tzf"
					onToggleDictation={vi.fn()}
					onSelectLanguage={vi.fn()}
					onSelectMicrophone={vi.fn()}
					onRefreshMicrophones={vi.fn()}
					onDownloadRequired={onDownloadRequired}
					onCancelDownload={onCancelDownload}
					onInsertAtCursor={vi.fn()}
					onAppendDailyNote={vi.fn()}
					onCreateNote={vi.fn()}
					onSaveWav={vi.fn()}
					onClear={vi.fn()}
					onOpenModelsTab={onOpenModelsTab}
				/>
			);
		});

		const downloadBtn = Array.from(container.querySelectorAll("button")).find((b) =>
			/download/i.test(b.textContent ?? "")
		);
		downloadBtn?.click();
		expect(onDownloadRequired).toHaveBeenCalledTimes(1);
		const modelsBtn = Array.from(container.querySelectorAll("button")).find((b) =>
			/model/i.test(b.textContent ?? "") && b !== downloadBtn
		);
		modelsBtn?.click();
	});

	it("handles DictationView controls, microphone picker, word timestamp seek, and export actions", async () => {
		const callbacks = {
			onToggleDictation: vi.fn(),
			onSelectLanguage: vi.fn(),
			onSelectMicrophone: vi.fn(),
			onRefreshMicrophones: vi.fn(),
			onDownloadRequired: vi.fn(),
			onCancelDownload: vi.fn(),
			onInsertAtCursor: vi.fn(),
			onAppendDailyNote: vi.fn(),
			onCreateNote: vi.fn(),
			onSaveWav: vi.fn(),
			onClear: vi.fn(),
			onOpenModelsTab: vi.fn(),
		};

		const installedModels = new Set([TINYASR_VAD_FILE, TINYASR_PARA_FILE, TINYASR_LID_FILE, "en-ru-uk.tzf"]);

		root = createRoot(container);
		await act(async () => {
			root!.render(
				<DictationView
					snapshot={makeSnapshot({ errorMessage: "Sample warning" })}
					settings={{ ...DEFAULT_SETTINGS, defaultLanguage: "en", microphoneDeviceId: "mic-1" }}
					installedModels={installedModels}
					downloadProgress={null}
					capabilities={makeCapabilities()}
					hasRequiredModels={true}
					targetModelFile="en-ru-uk.tzf"
					{...callbacks}
				/>
			);
		});

		const selects = Array.from(container.querySelectorAll("select"));
		expect(selects.length).toBeGreaterThanOrEqual(2);
		for (const sel of selects) {
			const values = Array.from(sel.options).map((o) => o.value);
			if (values.includes("mic-2")) {
				await act(async () => {
					sel.value = "mic-2";
					sel.dispatchEvent(new Event("change", { bubbles: true }));
				});
			} else if (values.includes("ru")) {
				await act(async () => {
					sel.value = "ru";
					sel.dispatchEvent(new Event("change", { bubbles: true }));
				});
			}
		}
		expect(callbacks.onSelectMicrophone).toHaveBeenCalledWith("mic-2");
		expect(callbacks.onSelectLanguage).toHaveBeenCalledWith("ru");

		const audioEl = container.querySelector("audio") as HTMLAudioElement;
		expect(audioEl).toBeTruthy();
		const wordBtns = Array.from(container.querySelectorAll("button.liber-voice-word-btn"));
		expect(wordBtns.length).toBe(2);
		await act(async () => {
			(wordBtns[1] as HTMLButtonElement).click();
		});
		expect(audioEl.currentTime).toBeCloseTo(0.7, 2);
		expect(audioEl.play).toHaveBeenCalled();

		const findBtn = (pattern: RegExp) =>
			Array.from(container.querySelectorAll("button")).find(
				(b) =>
					!b.classList.contains("liber-voice-word-btn") &&
					pattern.test(`${b.textContent ?? ""} ${b.getAttribute("aria-label") ?? ""}`)
			);

		const micToggle =
			(container.querySelector(".liber-voice-mic-fab") as HTMLButtonElement | null) ??
			findBtn(/start dictation|stop/i);
		micToggle?.click();
		findBtn(/insert/i)?.click();
		findBtn(/daily/i)?.click();
		findBtn(/create note|new note/i)?.click();
		findBtn(/download wav/i)?.click();
		findBtn(/clear/i)?.click();
		await act(async () => {
			findBtn(/copy/i)?.click();
		});

		const refreshBtn = container.querySelector(".liber-voice-mic-select-wrap button") as HTMLButtonElement | null;
		refreshBtn?.click();

		expect(callbacks.onToggleDictation).toHaveBeenCalledTimes(1);
		expect(callbacks.onInsertAtCursor).toHaveBeenCalledTimes(1);
		expect(callbacks.onAppendDailyNote).toHaveBeenCalledTimes(1);
		expect(callbacks.onCreateNote).toHaveBeenCalledTimes(1);
		expect(callbacks.onSaveWav).toHaveBeenCalledTimes(1);
		expect(callbacks.onClear).toHaveBeenCalledTimes(1);
		expect(callbacks.onRefreshMicrophones).toHaveBeenCalledTimes(1);

		await act(async () => {
			root!.render(
				<DictationView
					snapshot={makeSnapshot({
						status: "listening",
						fullText: "",
						partialText: "streaming",
						committedWords: [],
						openWords: [{ text: "streaming", start: 0, end: 0.4 }],
						tailWords: [],
						audioPreviewUrl: null,
						savedAudioVaultPath: null,
						hasRecordedAudio: false,
						detectedLanguage: null,
						meter: { peak: 0.8, rms: 0.6, dbFs: -4 },
					})}
					settings={{ ...DEFAULT_SETTINGS, defaultLanguage: "auto" }}
					installedModels={installedModels}
					downloadProgress={null}
					capabilities={null}
					hasRequiredModels={true}
					targetModelFile="en-ru-uk.tzf"
					{...callbacks}
				/>
			);
		});
		expect(container.textContent).toContain("streaming");

		// Test inline single-word editing while dictating (no audioPreviewUrl) and header Edit textarea
		const onEditWord = vi.fn();
		const onUpdateTranscriptText = vi.fn();
		await act(async () => {
			root!.render(
				<DictationView
					snapshot={makeSnapshot({
						status: "listening",
						fullText: "Meet bare",
						partialText: "today",
						committedWords: [
							{ text: "Meet", start: 0.1, end: 0.4 },
							{ text: "bare", start: 0.5, end: 0.8 },
						],
						openWords: [{ text: "today", start: 0.9, end: 1.2 }],
						tailWords: [],
						audioPreviewUrl: null,
						savedAudioVaultPath: null,
						hasRecordedAudio: false,
					})}
					settings={DEFAULT_SETTINGS}
					installedModels={installedModels}
					downloadProgress={null}
					capabilities={makeCapabilities()}
					hasRequiredModels={true}
					targetModelFile="en-ru-uk.tzf"
					{...callbacks}
					onEditWord={onEditWord}
					onUpdateTranscriptText={onUpdateTranscriptText}
				/>
			);
		});

		const editableWords = Array.from(container.querySelectorAll("button.liber-voice-word-btn.is-editable"));
		expect(editableWords.length).toBe(2);
		await act(async () => {
			(editableWords[1] as HTMLButtonElement).click();
		});
		const wordInput = container.querySelector('input[aria-label="Edit word bare"]') as HTMLInputElement;
		expect(wordInput).toBeTruthy();
		await act(async () => {
			fireEvent.change(wordInput, { target: { value: "Bear" } });
			fireEvent.keyDown(wordInput, { key: "Enter" });
		});
		expect(onEditWord).toHaveBeenCalledWith(1, "Bear", 0.5);

		// Verify Escape cancels inline word edit, and blur commits inline word edit cleanly
		await act(async () => {
			(container.querySelectorAll("button.liber-voice-word-btn.is-editable")[0] as HTMLButtonElement).click();
		});
		const cancelInput = container.querySelector('input[aria-label="Edit word Meet"]') as HTMLInputElement;
		expect(cancelInput).toBeTruthy();
		await act(async () => {
			fireEvent.keyDown(cancelInput, { key: "Escape" });
		});
		expect(container.querySelector('input[aria-label="Edit word Meet"]')).toBeNull();

		await act(async () => {
			(container.querySelectorAll("button.liber-voice-word-btn.is-editable")[0] as HTMLButtonElement).click();
		});
		const blurInput = container.querySelector('input[aria-label="Edit word Meet"]') as HTMLInputElement;
		await act(async () => {
			fireEvent.change(blurInput, { target: { value: "See" } });
			fireEvent.blur(blurInput);
		});
		expect(onEditWord).toHaveBeenCalledWith(0, "See", 0.1);

		const editTranscriptBtn = container.querySelector('button[aria-label="Edit transcript"]') as HTMLButtonElement;
		await act(async () => {
			editTranscriptBtn.click();
		});
		const editorTextarea = container.querySelector('textarea[aria-label="Edit transcript text"]') as HTMLTextAreaElement;
		expect(editorTextarea).toBeTruthy();
		await act(async () => {
			fireEvent.change(editorTextarea, { target: { value: "Meet Bear downtown" } });
			(container.querySelector('button[aria-label="Save transcript edits"]') as HTMLButtonElement).click();
		});
		expect(onUpdateTranscriptText).toHaveBeenCalledWith("Meet Bear downtown", 2);

		// Verify Escape cancels transcript editor cleanly
		await act(async () => {
			(container.querySelector('button[aria-label="Edit transcript"]') as HTMLButtonElement).click();
		});
		const editorCancelTa = container.querySelector('textarea[aria-label="Edit transcript text"]') as HTMLTextAreaElement;
		await act(async () => {
			fireEvent.keyDown(editorCancelTa, { key: "Escape" });
		});
		expect(container.querySelector('textarea[aria-label="Edit transcript text"]')).toBeNull();
	});

	it("exercises AudioPlayerBar playback, range scrubbing, speed cycling, and vault storage controls", async () => {
		const onCycleInsertionMode = vi.fn();
		const onToggleSaveAudioClips = vi.fn();
		const onPickAudioClipsFolder = vi.fn();
		const onSetAudioClipsFolder = vi.fn();
		const onToggleEmbedAudioLink = vi.fn();
		const onSaveToVault = vi.fn();
		const onDiscardAudio = vi.fn();
		const onSaveWav = vi.fn();

		root = createRoot(container);
		await act(async () => {
			root!.render(
				<DictationView
					snapshot={makeSnapshot({ durationSec: 12 })}
					settings={{ ...DEFAULT_SETTINGS, saveAudioClips: true, audioClipsFolder: "Clips" }}
					installedModels={new Set([TINYASR_VAD_FILE, "en-ru-uk.tzf"])}
					downloadProgress={null}
					capabilities={makeCapabilities()}
					hasRequiredModels={true}
					targetModelFile="en-ru-uk.tzf"
					onToggleDictation={vi.fn()}
					onSelectLanguage={vi.fn()}
					onSelectMicrophone={vi.fn()}
					onRefreshMicrophones={vi.fn()}
					onCycleInsertionMode={onCycleInsertionMode}
					onToggleSaveAudioClips={onToggleSaveAudioClips}
					onPickAudioClipsFolder={onPickAudioClipsFolder}
					onSetAudioClipsFolder={onSetAudioClipsFolder}
					onToggleEmbedAudioLink={onToggleEmbedAudioLink}
					onDownloadRequired={vi.fn()}
					onCancelDownload={vi.fn()}
					onInsertAtCursor={vi.fn()}
					onAppendDailyNote={vi.fn()}
					onCreateNote={vi.fn()}
					onSaveToVault={onSaveToVault}
					onSaveWav={onSaveWav}
					onDiscardAudio={onDiscardAudio}
					onClear={vi.fn()}
					onOpenModelsTab={vi.fn()}
				/>
			);
		});

		const findBtn = (pattern: RegExp) =>
			Array.from(container.querySelectorAll("button")).find((b) =>
				pattern.test(`${b.textContent ?? ""} ${b.getAttribute("aria-label") ?? ""}`)
			);

		findBtn(/mode:/i)?.click();
		findBtn(/audio:/i)?.click();
		findBtn(/folder:/i)?.click();
		expect(onCycleInsertionMode).toHaveBeenCalledTimes(1);
		expect(onToggleSaveAudioClips).toHaveBeenCalledTimes(1);
		expect(onPickAudioClipsFolder).toHaveBeenCalledTimes(1);

		await act(async () => {
			findBtn(/edit audio folder path/i)?.click();
		});
		const folderInput = container.querySelector('input[aria-label="Recordings vault folder path"]') as HTMLInputElement;
		expect(folderInput).toBeTruthy();
		await act(async () => {
			fireEvent.change(folderInput, { target: { value: "Audio/Custom" } });
		});
		findBtn(/embed link/i)?.click();
		const setBtn = Array.from(
			container.querySelectorAll(".liber-voice-folder-edit-row button")
		).find((b) => b.textContent?.trim() === "Set") as HTMLButtonElement | undefined;
		await act(async () => {
			setBtn?.click();
		});
		expect(onToggleEmbedAudioLink).toHaveBeenCalledTimes(1);
		expect(onSetAudioClipsFolder).toHaveBeenCalledWith("Audio/Custom");

		const audioEl = container.querySelector("audio") as HTMLAudioElement;
		const playBtn = container.querySelector(".liber-voice-player-play-btn") as HTMLButtonElement;
		const speedBtn = container.querySelector(".liber-voice-player-speed-btn") as HTMLButtonElement;
		const rangeInput = container.querySelector('input[type="range"]') as HTMLInputElement;

		await act(async () => {
			playBtn.click();
		});
		expect(audioEl.play).toHaveBeenCalled();

		await act(async () => {
			speedBtn.click();
		});
		expect(speedBtn.textContent).toBe("1.25x");
		expect(audioEl.playbackRate).toBe(1.25);

		await act(async () => {
			fireEvent.change(rangeInput, { target: { value: "5.5" } });
		});
		expect(audioEl.currentTime).toBeCloseTo(5.5, 1);

		findBtn(/save to vault/i)?.click();
		findBtn(/discard audio/i)?.click();
		expect(onSaveToVault).toHaveBeenCalledTimes(1);
		expect(onDiscardAudio).toHaveBeenCalledTimes(1);

		// Render saved vault chip directly inside AudioPlayerBar
		await act(async () => {
			root!.render(
				<AudioPlayerBar
					src="blob:saved"
					durationHintSec={8}
					savedVaultPath="Clips/clip-1.wav"
				/>
			);
		});
		expect(container.textContent).toContain("Saved: clip-1.wav");
	});

	it("handles TranscribeView drop, file picker, timestamp seek, and history actions", async () => {
		const callbacks = {
			onPickVaultAudioFile: vi.fn(),
			onTranscribeExternalFile: vi.fn(),
			onInsertAtCursor: vi.fn(),
			onAppendDailyNote: vi.fn(),
			onCreateNote: vi.fn(),
			onClearHistory: vi.fn(),
		};

		const history: DictationHistoryEntry[] = [
			{
				id: "h-1",
				timestamp: "10:00",
				language: "en",
				modelFile: "en-ru-uk.tzf",
				text: "Past meeting notes",
				durationSec: 12,
				source: "file",
			},
		];

		root = createRoot(container);
		await act(async () => {
			root!.render(
				<TranscribeView
					snapshot={makeSnapshot({
						status: "idle",
						fullText: "Alpha beta",
						committedWords: [
							{ text: "Alpha", start: 0.1, end: 0.4 },
							{ text: "beta", start: 0.9, end: 1.4 },
						],
						audioPreviewUrl: "blob:transcribe-preview",
						durationSec: 5,
						activeLanguage: "en",
						lastRtf: 0.2,
					})}
					history={history}
					{...callbacks}
				/>
			);
		});

		const audioEl = container.querySelector("audio") as HTMLAudioElement;
		expect(audioEl).toBeTruthy();
		const wordBtns = Array.from(container.querySelectorAll("button.liber-voice-word-btn"));
		await act(async () => {
			(wordBtns[1] as HTMLButtonElement).click();
		});
		expect(audioEl.currentTime).toBeCloseTo(0.9, 2);

		const pickBtn = Array.from(container.querySelectorAll("button")).find((b) =>
			/vault|pick|choose/i.test(b.textContent ?? "")
		);
		pickBtn?.click();
		expect(callbacks.onPickVaultAudioFile).toHaveBeenCalledTimes(1);

		const dropZone = container.querySelector(".liber-voice-dropzone") as HTMLElement;
		await act(async () => {
			dropZone.dispatchEvent(new Event("dragover", { bubbles: true, cancelable: true }));
			dropZone.dispatchEvent(new Event("dragleave", { bubbles: true, cancelable: true }));
		});
		const sampleFile = new File(["audio"], "clip.wav", { type: "audio/wav" });
		await act(async () => {
			const evt = new Event("drop", { bubbles: true, cancelable: true }) as unknown as DragEvent;
			Object.defineProperty(evt, "dataTransfer", {
				value: { files: [sampleFile] },
			});
			dropZone.dispatchEvent(evt);
		});
		expect(callbacks.onTranscribeExternalFile).toHaveBeenCalledWith(sampleFile);

		const clearHistBtn = Array.from(container.querySelectorAll("button")).find((b) =>
			/clear/i.test(b.textContent ?? "")
		);
		clearHistBtn?.click();
		expect(callbacks.onClearHistory).toHaveBeenCalledTimes(1);

		const dailyButtons = Array.from(container.querySelectorAll("button")).filter((b) =>
			/daily/i.test(b.textContent ?? "")
		);
		dailyButtons.forEach((btn) => btn.click());
		expect(callbacks.onAppendDailyNote).toHaveBeenCalledTimes(2);

		const insertButtons = Array.from(container.querySelectorAll("button")).filter((b) =>
			/insert/i.test(b.textContent ?? "")
		);
		insertButtons.forEach((btn) => btn.click());
		expect(callbacks.onInsertAtCursor).toHaveBeenCalledTimes(2);

		const createButtons = Array.from(container.querySelectorAll("button")).filter((b) =>
			/create note|new note/i.test(b.textContent ?? "")
		);
		expect(createButtons.length).toBeGreaterThanOrEqual(1);
		createButtons.forEach((btn) => btn.click());
		expect(callbacks.onCreateNote).toHaveBeenCalledTimes(createButtons.length);

		const copyButtons = Array.from(container.querySelectorAll("button")).filter((b) =>
			/copy/i.test(b.textContent ?? "")
		);
		await act(async () => {
			copyButtons.forEach((btn) => btn.click());
		});

		const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
		expect(fileInput).toBeTruthy();
		await act(async () => {
			Object.defineProperty(fileInput, "files", {
				configurable: true,
				value: [sampleFile],
			});
			fileInput.dispatchEvent(new Event("change", { bubbles: true }));
		});
		expect(callbacks.onTranscribeExternalFile).toHaveBeenCalledTimes(2);

		const onTranscribeEditWord = vi.fn();
		const onTranscribeUpdateText = vi.fn();
		await act(async () => {
			root!.render(
				<TranscribeView
					snapshot={makeSnapshot({
						status: "idle",
						fullText: "Alpha beta",
						committedWords: [
							{ text: "Alpha", start: 0.1, end: 0.4 },
							{ text: "beta", start: 0.9, end: 1.4 },
						],
						audioPreviewUrl: "blob:transcribe-preview",
						durationSec: 5,
						activeLanguage: "en",
						lastRtf: 0.2,
					})}
					history={history}
					{...callbacks}
					onEditWord={onTranscribeEditWord}
					onUpdateTranscriptText={onTranscribeUpdateText}
				/>
			);
		});

		// Double-clicking a word with audioPreviewUrl opens inline word editor cleanly
		const txWordBtn = container.querySelector("button.liber-voice-word-btn") as HTMLButtonElement;
		await act(async () => {
			fireEvent.doubleClick(txWordBtn);
		});
		const txWordInput = container.querySelector('input[aria-label="Edit word Alpha"]') as HTMLInputElement;
		expect(txWordInput).toBeTruthy();
		await act(async () => {
			fireEvent.change(txWordInput, { target: { value: "Omega" } });
			fireEvent.keyDown(txWordInput, { key: "Enter" });
		});
		expect(onTranscribeEditWord).toHaveBeenCalledWith(0, "Omega", 0.1);

		await act(async () => {
			(container.querySelector('button[aria-label="Edit transcript"]') as HTMLButtonElement).click();
		});
		const txEditor = container.querySelector('textarea[aria-label="Edit transcript text"]') as HTMLTextAreaElement;
		expect(txEditor).toBeTruthy();
		await act(async () => {
			fireEvent.change(txEditor, { target: { value: "Alpha gamma" } });
			fireEvent.keyDown(txEditor, { key: "Enter", ctrlKey: true });
		});
		expect(onTranscribeUpdateText).toHaveBeenCalledWith("Alpha gamma");

		await act(async () => {
			root!.render(
				<TranscribeView
					snapshot={makeSnapshot({
						status: "transcribing-file",
						statusDetail: "Transcribing clip…",
						fileProgress: 0.45,
						fullText: "",
						committedWords: [],
						audioPreviewUrl: null,
					})}
					history={[]}
					{...callbacks}
				/>
			);
		});
		expect(container.textContent).toContain("Transcribing clip…");
		expect(container.innerHTML).toMatch(/45%|progress/i);
	});

	it("renders ModelsView catalog search, verify integrity, delete, and runtime diagnostics", async () => {
		const callbacks = {
			onDownloadModel: vi.fn(),
			onDeleteModel: vi.fn(),
			onCancelDownload: vi.fn(),
			onImportLocalModel: vi.fn(),
			onVerifyIntegrity: vi.fn().mockResolvedValue({
				valid: [TINYASR_VAD_FILE, "en-ru-uk.tzf"],
				corrupted: [],
			}),
		};

		const installedModels = new Set([TINYASR_VAD_FILE, "en-ru-uk.tzf"]);

		root = createRoot(container);
		await act(async () => {
			root!.render(
				<ModelsView
					installedModels={installedModels}
					downloadProgress={null}
					capabilities={makeCapabilities()}
					{...callbacks}
				/>
			);
		});

		const filterInstalled = Array.from(container.querySelectorAll(".liber-voice-filter-chips button")).find((b) =>
			/^installed/i.test(b.textContent ?? "")
		) as HTMLButtonElement | undefined;
		await act(async () => {
			filterInstalled?.click();
		});
		expect(container.textContent).toContain("en-ru-uk.tzf");
		expect(container.textContent).not.toContain("fr-de.tzf");

		const filterAvailable = Array.from(container.querySelectorAll(".liber-voice-filter-chips button")).find((b) =>
			/^not installed/i.test(b.textContent ?? "")
		) as HTMLButtonElement | undefined;
		await act(async () => {
			filterAvailable?.click();
		});
		expect(container.textContent).toContain("fr-de.tzf");

		const filterAll = Array.from(container.querySelectorAll(".liber-voice-filter-chips button")).find((b) =>
			/^all/i.test(b.textContent ?? "")
		) as HTMLButtonElement | undefined;
		await act(async () => {
			filterAll?.click();
		});

		const verifyBtn = Array.from(container.querySelectorAll("button")).find((b) =>
			/verify|integrity/i.test(b.textContent ?? "")
		);
		await act(async () => {
			verifyBtn?.click();
		});
		expect(callbacks.onVerifyIntegrity).toHaveBeenCalledTimes(1);

		const searchInput = container.querySelector('input[type="search"], input[type="text"]') as HTMLInputElement;
		expect(searchInput).toBeTruthy();
		await act(async () => {
			const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
			setter?.call(searchInput, "fr-de");
			searchInput.dispatchEvent(new Event("input", { bubbles: true }));
			searchInput.dispatchEvent(new Event("change", { bubbles: true }));
		});
		expect(container.textContent).toContain("fr-de.tzf");

		const downloadBtns = Array.from(container.querySelectorAll("button")).filter((b) =>
			/download/i.test(b.textContent ?? "")
		);
		expect(downloadBtns.length).toBeGreaterThan(0);
		downloadBtns[0]?.click();
		expect(callbacks.onDownloadModel).toHaveBeenCalled();

		const deleteBtns = Array.from(container.querySelectorAll("button")).filter((b) =>
			/delete|remove/i.test(`${b.textContent ?? ""} ${b.getAttribute("aria-label") ?? ""}`)
		);
		deleteBtns[0]?.click();
		expect(callbacks.onDeleteModel).toHaveBeenCalled();

		const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
		const localModelFile = new File(["TZF7local"], "en-ru-uk.tzf");
		await act(async () => {
			Object.defineProperty(fileInput, "files", {
				configurable: true,
				value: [localModelFile],
			});
			fileInput.dispatchEvent(new Event("change", { bubbles: true }));
		});
		expect(callbacks.onImportLocalModel).toHaveBeenCalledWith(localModelFile);

		callbacks.onVerifyIntegrity.mockResolvedValueOnce({ valid: [], corrupted: ["en-ru-uk.tzf"] });
		await act(async () => {
			verifyBtn?.click();
		});
		expect(container.textContent).toContain("en-ru-uk.tzf");

		await act(async () => {
			root!.render(
				<ModelsView
					installedModels={installedModels}
					downloadProgress={{
						file: "fr-de.tzf",
						loadedBytes: 100,
						totalBytes: 1000,
						phase: "downloading",
					}}
					capabilities={makeCapabilities({ activeWasmVariant: "simd128", recommendedAudioBackend: "script-processor" })}
					{...callbacks}
				/>
			);
		});
		const cancelBtn = Array.from(container.querySelectorAll("button")).find((b) =>
			/cancel/i.test(b.textContent ?? "")
		);
		cancelBtn?.click();
		expect(callbacks.onCancelDownload).toHaveBeenCalledTimes(1);

		await act(async () => {
			root!.render(
				<ModelsView
					installedModels={new Set()}
					downloadProgress={null}
					capabilities={makeCapabilities({
						osClass: "ios",
						activeWasmVariant: "unsupported",
						recommendedAudioBackend: "file-only",
						hasWebAssembly: false,
						hasMediaDevices: false,
					})}
					{...callbacks}
				/>
			);
		});
		await act(async () => {
			root!.render(
				<ModelsView
					installedModels={new Set()}
					downloadProgress={null}
					capabilities={null}
					{...callbacks}
				/>
			);
		});
		expect(container.textContent).toBeTruthy();
	});

	it("renders ErrorBoundary recovery, IconButton, and NavigationBar tab switching", async () => {
		let shouldThrow = true;
		function Bomb() {
			if (shouldThrow) throw new Error("Boom!");
			return <div>Recovered UI</div>;
		}
		const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

		const onSelectTab = vi.fn();
		const onOpenSettings = vi.fn();
		const onIconClick = vi.fn();

		root = createRoot(container);
		await act(async () => {
			root!.render(
				<div>
					<NavigationBar
						activeTab="dictate"
						missingRequiredModel={true}
						onSelectTab={onSelectTab}
						onOpenSettings={onOpenSettings}
					/>
					<IconButton icon="mic" label="Extra mic" onClick={onIconClick} />
					<ErrorBoundary>
						<Bomb />
					</ErrorBoundary>
				</div>
			);
		});

		expect(container.textContent).toContain("Boom!");
		shouldThrow = false;
		const okBtn = container.querySelector(".liber-voice-error-boundary button") as HTMLButtonElement;
		await act(async () => {
			okBtn.click();
		});
		expect(container.textContent).toContain("Recovered UI");

		const extraBtn = container.querySelector('button[aria-label="Extra mic"]') as HTMLButtonElement;
		extraBtn?.click();
		expect(onIconClick).toHaveBeenCalledTimes(1);

		const navBtns = Array.from(container.querySelectorAll("button.liber-voice-nav-button")) as HTMLButtonElement[];
		navBtns[0]?.click();
		navBtns[1]?.click();
		navBtns[2]?.click();
		navBtns[3]?.click();
		expect(onSelectTab).toHaveBeenCalledWith("dictate");
		expect(onSelectTab).toHaveBeenCalledWith("transcribe");
		expect(onSelectTab).toHaveBeenCalledWith("models");
		expect(onOpenSettings).toHaveBeenCalledTimes(1);
		errSpy.mockRestore();
	});

	it("opens and closes SttSidebarView cleanly with ViewSetupService", async () => {
		const app = new App();
		const snapshot = makeSnapshot();
		const plugin = new TestPlugin(app as any, { id: "liber-voice" });
		URL.createObjectURL = vi.fn(() => "blob:wav-url");
		URL.revokeObjectURL = vi.fn();
		let capturedMissingHandler: ((f: string) => void) | null = null;
		let capturedDlListener: ((p: unknown) => void) | null = null;
		plugin.controller = {
			editorService: {
				insertAtCurrentCursor: vi.fn(),
				createNoteFromTranscript: vi.fn().mockResolvedValue(undefined),
			},
			historyService: {
				clearHistory: vi.fn().mockResolvedValue(undefined),
			},
			getSnapshot: () => snapshot,
			subscribe: () => () => {},
			subscribeDownloads: (fn: (p: unknown) => void) => {
				capturedDlListener = fn;
				return () => {};
			},
			setMissingModelHandler: (fn: (f: string) => void) => {
				capturedMissingHandler = fn;
			},
			refreshLocalState: vi.fn().mockResolvedValue(undefined),
			consumePendingModelsTab: vi.fn().mockReturnValue(false),
			getCapabilities: () => makeCapabilities(),
			getInstalledModelNames: () => new Set<string>(["silero_vad.onnx", "en-ru-uk.tzf"]),
			getDownloadProgress: () => null,
			hasRequiredModelsLocally: () => true,
			resolveTargetModelFile: () => "en-ru-uk.tzf",
			getHistory: () => [
				{
					id: "hist-1",
					timestamp: "10:00",
					language: "en",
					modelFile: "en-ru-uk.tzf",
					text: "Root history",
					durationSec: 2,
					source: "file",
				},
			],
			toggleDictation: vi.fn().mockResolvedValue(undefined),
			selectLanguage: vi.fn(),
			selectMicrophone: vi.fn(),
			refreshInputDevices: vi.fn().mockResolvedValue(undefined),
			updateSettings: vi.fn(async (fn: (s: typeof DEFAULT_SETTINGS) => void) => {
				fn(plugin.settings);
			}),
			downloadRequiredModelsForLanguage: vi.fn().mockResolvedValue(undefined),
			cancelActiveDownload: vi.fn(),
			insertCurrentTranscriptAtCursor: vi.fn().mockResolvedValue(undefined),
			appendCurrentTranscriptToDailyNote: vi.fn().mockResolvedValue(undefined),
			createNoteFromCurrentTranscript: vi.fn().mockResolvedValue(undefined),
			updateCommittedWord: vi.fn().mockReturnValue(true),
			replaceTranscriptText: vi.fn(),
			exportRecordedWavBlob: vi.fn().mockReturnValue(new Blob(["RIFF"], { type: "audio/wav" })),
			saveRecordedAudioToVault: vi.fn().mockResolvedValue(undefined),
			discardRecordedAudio: vi.fn(),
			clearTranscript: vi.fn(),
			transcribeAudioFile: vi.fn().mockResolvedValue(undefined),
			clearHistory: vi.fn(),
			downloadModelFile: vi.fn().mockResolvedValue(undefined),
			deleteModelFile: vi.fn().mockResolvedValue(undefined),
			importLocalModelFile: vi.fn().mockResolvedValue(undefined),
			verifyInstalledModels: vi.fn().mockResolvedValue({ valid: [], corrupted: [] }),
			dispose: vi.fn(),
		};

		const leaf = new WorkspaceLeaf();
		const view = new SttSidebarView(leaf as any, plugin as any);
		expect(view.getViewType()).toBe(VIEW_TYPE_STT);
		expect(view.getDisplayText()).toBe(t("view.title"));
		expect(view.getIcon()).toBe("mic");

		const shell = document.createElement("div");
		shell.className = "workspace-leaf-content";
		attachObsidianDomHelpers(shell);
		const viewHeader = document.createElement("div");
		viewHeader.className = "view-header";
		const viewContent = document.createElement("div");
		viewContent.className = "view-content";
		attachObsidianDomHelpers(viewContent);
		shell.appendChild(viewHeader);
		shell.appendChild(viewContent);
		document.body.appendChild(shell);

		(view as unknown as { containerEl: HTMLElement }).containerEl = viewContent;
		await act(async () => {
			await view.onOpen();
		});
		const mountEl = viewContent.querySelector(".liber-voice-react-root");
		expect(mountEl).toBeTruthy();

		// Spy FolderSuggestModal & AudioFileSuggestModal prompts for SttRoot handlers
		vi.spyOn(FolderSuggestModal.prototype, "prompt").mockResolvedValueOnce("Picked Folder");
		const { TFile: MockTFile } = await import("obsidian");
		vi.spyOn(AudioFileSuggestModal.prototype, "prompt").mockResolvedValueOnce(
			new MockTFile("Audio/test.wav") as any
		);

		// Exercise Dictate tab handlers wired in SttRoot
		const micBtn = viewContent.querySelector(".liber-voice-mic-fab") as HTMLButtonElement | null;
		micBtn?.click();
		for (const sel of Array.from(viewContent.querySelectorAll("select"))) {
			const opts = Array.from(sel.options).map((o) => o.value);
			if (opts.includes("mic-2")) {
				await act(async () => {
					sel.value = "mic-2";
					sel.dispatchEvent(new Event("change", { bubbles: true }));
				});
			} else if (opts.includes("ru")) {
				await act(async () => {
					sel.value = "ru";
					sel.dispatchEvent(new Event("change", { bubbles: true }));
				});
			}
		}
		(viewContent.querySelector(".liber-voice-mic-select-wrap button") as HTMLButtonElement | null)?.click();
		for (const pat of [
			/mode:/i,
			/audio:/i,
			/folder:/i,
			/insert/i,
			/daily/i,
			/create note|new note/i,
			/save to vault/i,
			/download wav/i,
			/discard audio/i,
			/clear/i,
		]) {
			Array.from(viewContent.querySelectorAll("button"))
				.find((b) => pat.test(`${b.textContent ?? ""} ${b.getAttribute("aria-label") ?? ""}`))
				?.click();
		}

		// Inline folder edit (valid + invalid traversal) & Embed link toggle in SttRoot
		await act(async () => {
			Array.from(viewContent.querySelectorAll("button"))
				.find((b) => /edit audio folder path/i.test(b.getAttribute("aria-label") ?? ""))
				?.click();
		});
		const rootFolderInput = viewContent.querySelector('input[aria-label="Recordings vault folder path"]') as HTMLInputElement | null;
		if (rootFolderInput) {
			await act(async () => {
				fireEvent.change(rootFolderInput, { target: { value: "../invalid" } });
				fireEvent.keyDown(rootFolderInput, { key: "Enter" });
			});
			await act(async () => {
				Array.from(viewContent.querySelectorAll("button"))
					.find((b) => /edit audio folder path/i.test(b.getAttribute("aria-label") ?? ""))
					?.click();
			});
			const rootFolderInput2 = viewContent.querySelector('input[aria-label="Recordings vault folder path"]') as HTMLInputElement | null;
			if (rootFolderInput2) {
				await act(async () => {
					fireEvent.change(rootFolderInput2, { target: { value: "Voice Archive" } });
					fireEvent.click(
						Array.from(viewContent.querySelectorAll("button")).find((b) => /embed link/i.test(b.textContent ?? ""))!
					);
					fireEvent.keyDown(rootFolderInput2, { key: "Enter" });
				});
			}
		}

		// Inline transcript Edit + word double-click edit in SttRoot Dictate tab
		await act(async () => {
			(viewContent.querySelector('button[aria-label="Edit transcript"]') as HTMLButtonElement | null)?.click();
		});
		const rootTa = viewContent.querySelector('textarea[aria-label="Edit transcript text"]') as HTMLTextAreaElement | null;
		if (rootTa) {
			await act(async () => {
				fireEvent.change(rootTa, { target: { value: "Hello edited" } });
				(viewContent.querySelector('button[aria-label="Save transcript edits"]') as HTMLButtonElement | null)?.click();
			});
		}
		expect(plugin.controller.replaceTranscriptText).toHaveBeenCalled();

		const rootWordBtn = viewContent.querySelector("button.liber-voice-word-btn") as HTMLButtonElement | null;
		if (rootWordBtn) {
			await act(async () => {
				fireEvent.doubleClick(rootWordBtn);
			});
			const wi = viewContent.querySelector("input.liber-voice-word-edit-input") as HTMLInputElement | null;
			if (wi) {
				await act(async () => {
					fireEvent.change(wi, { target: { value: "Hi" } });
					fireEvent.keyDown(wi, { key: "Enter" });
				});
			}
			expect(plugin.controller.updateCommittedWord).toHaveBeenCalled();
		}

		// Exercise Transcribe tab handlers wired in SttRoot
		const navTranscribe = viewContent.querySelector(`button[aria-label="${t("nav.transcribe")}"]`) as HTMLButtonElement;
		await act(async () => {
			navTranscribe?.click();
		});
		await act(async () => {
			Array.from(viewContent.querySelectorAll("button"))
				.find((b) => /pick vault audio file/i.test(b.textContent ?? ""))
				?.click();
		});
		expect(plugin.controller.transcribeAudioFile).toHaveBeenCalled();
		for (const pat of [/insert/i, /daily/i, /create note|new note/i, /clear/i]) {
			Array.from(viewContent.querySelectorAll("button"))
				.filter((b) => pat.test(b.textContent ?? ""))
				.forEach((b) => b.click());
		}
		// Edit transcript & word in SttRoot Transcribe tab
		await act(async () => {
			(viewContent.querySelector('button[aria-label="Edit transcript"]') as HTMLButtonElement | null)?.click();
		});
		const txRootTa = viewContent.querySelector('textarea[aria-label="Edit transcript text"]') as HTMLTextAreaElement | null;
		if (txRootTa) {
			await act(async () => {
				fireEvent.change(txRootTa, { target: { value: "Transcribed fixed" } });
				(viewContent.querySelector('button[aria-label="Save transcript edits"]') as HTMLButtonElement | null)?.click();
			});
		}
		const txRootWord = viewContent.querySelector("button.liber-voice-word-btn") as HTMLButtonElement | null;
		if (txRootWord) {
			await act(async () => {
				fireEvent.doubleClick(txRootWord);
			});
			const wi = viewContent.querySelector("input.liber-voice-word-edit-input") as HTMLInputElement | null;
			if (wi) {
				await act(async () => {
					fireEvent.change(wi, { target: { value: "Fixed" } });
					fireEvent.keyDown(wi, { key: "Enter" });
				});
			}
		}
		const dropZone = viewContent.querySelector(".liber-voice-dropzone") as HTMLElement | null;
		if (dropZone) {
			const extFile = new File(["wav"], "root-drop.wav", { type: "audio/wav" });
			await act(async () => {
				const evt = new Event("drop", { bubbles: true, cancelable: true }) as unknown as DragEvent;
				Object.defineProperty(evt, "dataTransfer", { value: { files: [extFile] } });
				dropZone.dispatchEvent(evt);
			});
		}

		// Exercise Models tab handlers wired in SttRoot
		const navModels = viewContent.querySelector(`button[aria-label="${t("nav.models")}"]`) as HTMLButtonElement;
		await act(async () => {
			navModels?.click();
		});
		for (const pat of [/verify|integrity/i, /download/i, /delete/i]) {
			await act(async () => {
				Array.from(viewContent.querySelectorAll("button"))
					.find((b) => pat.test(b.textContent ?? ""))
					?.click();
			});
		}
		const modelFileInput = viewContent.querySelector('input[type="file"]') as HTMLInputElement | null;
		if (modelFileInput) {
			const modFile = new File(["TZF7data"], "en-ru-uk.tzf");
			await act(async () => {
				Object.defineProperty(modelFileInput, "files", { configurable: true, value: [modFile] });
				modelFileInput.dispatchEvent(new Event("change", { bubbles: true }));
			});
			// Trigger import failure Notice catch branch
			(plugin.controller.importLocalModelFile as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
				new Error("Corrupt header")
			);
			await act(async () => {
				modelFileInput.dispatchEvent(new Event("change", { bubbles: true }));
			});
		}

		const navSettings = viewContent.querySelector(`button[aria-label="${t("nav.settings")}"]`) as HTMLButtonElement;
		navSettings?.click();
		expect(plugin.openSettings).toHaveBeenCalledTimes(1);

		const navDictate = viewContent.querySelector(`button[aria-label="${t("nav.dictate")}"]`) as HTMLButtonElement;
		await act(async () => {
			navDictate?.click();
		});

		// Re-open exercises previous root cleanup branch; onClose cleans up mounted root
		await act(async () => {
			await view.onOpen();
		});
		await act(async () => {
			await view.onClose();
		});

		// Exercise missing-model download, cancel, and browse-models path inside SttRoot
		const ctrl = plugin.controller as Record<string, unknown>;
		ctrl.hasRequiredModelsLocally = () => false;
		ctrl.getInstalledModelNames = () => new Set<string>();
		(view as unknown as { containerEl: HTMLElement }).containerEl = viewContent;
		await act(async () => {
			await view.onOpen();
		});
		await act(async () => {
			capturedMissingHandler?.("en-ru-uk.tzf");
		});
		await act(async () => {
			capturedDlListener?.({ file: "en-ru-uk.tzf", loadedBytes: 100, totalBytes: 1000, phase: "downloading" });
		});
		await act(async () => {
			Array.from(viewContent.querySelectorAll("button"))
				.find((b) => /cancel/i.test(b.textContent ?? ""))
				?.click();
		});
		expect(plugin.controller.cancelActiveDownload).toHaveBeenCalled();
		await act(async () => {
			capturedDlListener?.(null);
			(viewContent.querySelector(`button[aria-label="${t("nav.dictate")}"]`) as HTMLButtonElement | null)?.click();
		});
		await act(async () => {
			Array.from(viewContent.querySelectorAll("button"))
				.find((b) => /browse all 75/i.test(b.textContent ?? ""))
				?.click();
		});
		await act(async () => {
			(viewContent.querySelector(`button[aria-label="${t("nav.dictate")}"]`) as HTMLButtonElement | null)?.click();
		});
		const dlRequiredBtn = Array.from(viewContent.querySelectorAll("button")).find((b) =>
			/download/i.test(b.textContent ?? "")
		);
		await act(async () => {
			dlRequiredBtn?.click();
		});
		expect(plugin.controller.downloadRequiredModelsForLanguage).toHaveBeenCalled();

		await act(async () => {
			await view.onClose();
		});

		// Pending models tab flag opens sidebar directly to Models view
		plugin.controller.consumePendingModelsTab = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);
		await act(async () => {
			await view.onOpen();
		});
		expect(viewContent.textContent).toContain("TinyASR offline models");
		await act(async () => {
			await view.onClose();
		});
		shell.remove();

		plugin.loadSettings.mockRejectedValueOnce(new Error("Settings corrupt"));
		const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		await view.onOpen();
		expect(errSpy).toHaveBeenCalled();
		await view.onClose();
		errSpy.mockRestore();
	});

	it("covers AudioPlayerBar events, TimestampedTranscript modes, ModelsView integrity/cancel, and editor cancel paths", async () => {
		const onTimeUpdate = vi.fn();
		const onEnded = vi.fn();
		root = createRoot(container);

		// 1. AudioPlayerBar full media events + pause + rejected play + Infinity duration fallback
		await act(async () => {
			root!.render(
				<AudioPlayerBar
					src="blob:events"
					durationHintSec={10}
					onTimeUpdate={onTimeUpdate}
					onEnded={onEnded}
				/>
			);
		});
		const audio = container.querySelector("audio") as HTMLAudioElement;
		Object.defineProperty(audio, "duration", { configurable: true, value: 18 });
		Object.defineProperty(audio, "currentTime", { configurable: true, writable: true, value: 4 });
		Object.defineProperty(audio, "paused", { configurable: true, writable: true, value: true });
		audio.pause = vi.fn(() => {
			Object.defineProperty(audio, "paused", { configurable: true, writable: true, value: true });
		});
		audio.play = vi.fn().mockRejectedValueOnce(new Error("autoplay blocked")).mockResolvedValue(undefined);

		await act(async () => {
			fireEvent.loadedMetadata(audio);
			fireEvent.durationChange(audio);
			fireEvent.play(audio);
			fireEvent.timeUpdate(audio);
		});
		expect(onTimeUpdate).toHaveBeenCalledWith(4);
		expect(container.textContent).toContain("0:18");

		const playBtn = container.querySelector(".liber-voice-player-play-btn") as HTMLButtonElement;
		await act(async () => {
			Object.defineProperty(audio, "paused", { configurable: true, writable: true, value: false });
			playBtn.click();
		});
		expect(audio.pause).toHaveBeenCalledTimes(1);

		await act(async () => {
			Object.defineProperty(audio, "paused", { configurable: true, writable: true, value: true });
			playBtn.click();
			fireEvent.pause(audio);
			fireEvent.ended(audio);
		});
		expect(onEnded).toHaveBeenCalledTimes(1);

		// 2. TimestampedTranscript CJK join, paragraph breaks, active highlight, read-only & seek-only
		await act(async () => {
			root!.render(
				<TimestampedTranscript
					committedWords={[
						{ text: "Hi", start: 0, end: 0.5 },
						{ text: "\n\n", start: 0.5, end: 0.5 },
						{ text: "你", start: 0.6, end: 0.8, join: true },
						{ text: "好", start: 0.8, end: 1.0, join: true },
					]}
					partialText=""
					audioPreviewUrl={null}
					placeholder="Empty"
				/>
			);
		});
		expect(container.textContent).toBe("Hi\n\n你好");

		const seekOnly = vi.fn();
		await act(async () => {
			root!.render(
				<TimestampedTranscript
					committedWords={[{ text: "Now", start: 1.0, end: 1.5 }]}
					partialText=""
					audioPreviewUrl="blob:seek"
					placeholder="Empty"
					activeTimeSec={1.2}
					onSeekWord={seekOnly}
				/>
			);
		});
		expect(container.querySelector(".liber-voice-word-btn.is-playing")).toBeTruthy();

		// 3. ModelsView corrupted integrity report + unpacking progress + cancel download + language display search
		const onCancelDl = vi.fn();
		await act(async () => {
			root!.render(
				<ModelsView
					installedModels={new Set(["en-ru-uk.tzf"])}
					downloadProgress={{ file: "fr-de.tzf", loadedBytes: 500, totalBytes: 1000, phase: "unpacking" }}
					capabilities={makeCapabilities()}
					onDownloadModel={vi.fn()}
					onDeleteModel={vi.fn()}
					onCancelDownload={onCancelDl}
					onImportLocalModel={vi.fn()}
					onVerifyIntegrity={vi.fn().mockResolvedValue({ valid: [], corrupted: ["en-ru-uk.tzf"] })}
				/>
			);
		});
		expect(container.textContent).toContain("Unpacking");
		fireEvent.click(Array.from(container.querySelectorAll("button")).find((b) => /cancel/i.test(b.textContent ?? ""))!);
		expect(onCancelDl).toHaveBeenCalledTimes(1);

		await act(async () => {
			root!.render(
				<ModelsView
					installedModels={new Set(["en-ru-uk.tzf"])}
					downloadProgress={null}
					capabilities={makeCapabilities()}
					onDownloadModel={vi.fn()}
					onDeleteModel={vi.fn()}
					onCancelDownload={onCancelDl}
					onImportLocalModel={vi.fn()}
					onVerifyIntegrity={vi.fn().mockResolvedValue({ valid: [], corrupted: ["en-ru-uk.tzf"] })}
				/>
			);
		});
		await act(async () => {
			fireEvent.click(Array.from(container.querySelectorAll("button")).find((b) => /verify integrity/i.test(b.textContent ?? ""))!);
		});
		expect(container.textContent).toContain("Corrupted: en-ru-uk.tzf");
		const searchEl = container.querySelector('input[type="search"]') as HTMLInputElement;
		await act(async () => {
			fireEvent.change(searchEl, { target: { value: "Japanese" } });
		});
		expect(container.textContent).toContain("ja.tzf");

		// 4. DictationView missing-LID setup prompt, unpacking download banner, Cancel/Ctrl+Enter edit, folder Escape
		const onDictateUpdate = vi.fn();
		await act(async () => {
			root!.render(
				<DictationView
					snapshot={makeSnapshot({
						status: "downloading",
						partialText: "trailing",
						audioPreviewUrl: null,
						hasRecordedAudio: false,
					})}
					settings={{ ...DEFAULT_SETTINGS, defaultLanguage: "auto" }}
					installedModels={new Set([TINYASR_VAD_FILE, "en-ru-uk.tzf"])}
					downloadProgress={{ file: TINYASR_LID_FILE, loadedBytes: 100, totalBytes: 200, phase: "unpacking" }}
					capabilities={makeCapabilities()}
					hasRequiredModels={false}
					targetModelFile="en-ru-uk.tzf"
					onToggleDictation={vi.fn()}
					onSelectLanguage={vi.fn()}
					onSelectMicrophone={vi.fn()}
					onRefreshMicrophones={vi.fn()}
					onDownloadRequired={vi.fn()}
					onCancelDownload={onCancelDl}
					onInsertAtCursor={vi.fn()}
					onAppendDailyNote={vi.fn()}
					onCreateNote={vi.fn()}
					onUpdateTranscriptText={onDictateUpdate}
					onSaveWav={vi.fn()}
					onClear={vi.fn()}
					onOpenModelsTab={vi.fn()}
				/>
			);
		});
		expect(container.textContent).toContain("Unpacking");
		await act(async () => {
			(container.querySelector('button[aria-label="Edit transcript"]') as HTMLButtonElement).click();
		});
		const dTa = container.querySelector('textarea[aria-label="Edit transcript text"]') as HTMLTextAreaElement;
		expect(container.textContent).toContain("trailing");
		await act(async () => {
			fireEvent.change(dTa, { target: { value: "Edited via shortcut" } });
			fireEvent.keyDown(dTa, { key: "Enter", ctrlKey: true });
		});
		expect(onDictateUpdate).toHaveBeenCalledWith("Edited via shortcut", 2);

		await act(async () => {
			(container.querySelector('button[aria-label="Edit transcript"]') as HTMLButtonElement).click();
		});
		await act(async () => {
			fireEvent.click(
				Array.from(container.querySelectorAll(".liber-voice-transcript-header button")).find((b) =>
					/cancel/i.test(b.textContent ?? "")
				)!
			);
		});
		expect(container.querySelector('textarea[aria-label="Edit transcript text"]')).toBeNull();

		// 5. TranscribeView error banner + Cancel/Escape editor + empty committedWords fallback
		await act(async () => {
			root!.render(
				<TranscribeView
					snapshot={makeSnapshot({
						status: "idle",
						errorMessage: "Decode failed",
						committedWords: [],
						fullText: "Fallback text",
						audioPreviewUrl: null,
					})}
					history={[]}
					onPickVaultAudioFile={vi.fn()}
					onTranscribeExternalFile={vi.fn()}
					onInsertAtCursor={vi.fn()}
					onAppendDailyNote={vi.fn()}
					onCreateNote={vi.fn()}
					onUpdateTranscriptText={vi.fn()}
					onClearHistory={vi.fn()}
				/>
			);
		});
		expect(container.textContent).toContain("Decode failed");
		await act(async () => {
			(container.querySelector('button[aria-label="Edit transcript"]') as HTMLButtonElement).click();
		});
		const txTa = container.querySelector('textarea[aria-label="Edit transcript text"]') as HTMLTextAreaElement;
		expect(txTa.value).toBe("Fallback text");
		await act(async () => {
			fireEvent.keyDown(txTa, { key: "Escape" });
		});
		expect(container.querySelector('textarea[aria-label="Edit transcript text"]')).toBeNull();
	});
});
