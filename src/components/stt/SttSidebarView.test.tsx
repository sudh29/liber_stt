// @vitest-environment happy-dom
import { act } from "react";
import { DEFAULT_SETTINGS } from "@/types";
import { fireEvent } from "@testing-library/react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TINYASR_VAD_FILE } from "@/constants";
import { attachObsidianDomHelpers, makeCapabilities, makeSnapshot } from "./testUtils";

import { App, Plugin, WorkspaceLeaf } from "obsidian";
import { ErrorBoundary } from "@/components/shared/ErrorBoundary";
import { AudioPlayerBar } from "@/components/shared/AudioPlayerBar";
import { IconButton } from "@/components/shared/IconButton";
import { NavigationBar } from "@/components/shared/NavigationBar";
import { SttSidebarView, VIEW_TYPE_STT } from "@/views/SttSidebarView";
import { t } from "@/utils/i18n/i18n";
import { DictationView } from "./DictationView";
import { FolderSuggestModal } from "@/components/modal/FolderSuggestModal";
import { VaultAudioPathModal } from "@/components/modal/VaultAudioPathModal";

class TestPlugin extends Plugin {
	settings = { ...DEFAULT_SETTINGS };
	loadSettings = vi.fn().mockResolvedValue(undefined);
	saveSettings = vi.fn().mockResolvedValue(undefined);
	openSettings = vi.fn();
	controller: Record<string, unknown> = {};
}

describe("SttSidebarView and shared components", () => {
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
		let snapshot = makeSnapshot();
		const plugin = new TestPlugin(app as any, { id: "liber-voice" });
		URL.createObjectURL = vi.fn(() => "blob:wav-url");
		URL.revokeObjectURL = vi.fn();
		let capturedMissingHandler: ((f: string) => void) | null = null;
		let capturedDlListener: ((p: unknown) => void) | null = null;
		let capturedSnapshotListener: ((next: typeof snapshot) => void) | null = null;
		let hasRequiredModels = true;
		plugin.controller = {
			editorService: {
				insertAtCurrentCursor: vi.fn(),
				createNoteFromTranscript: vi.fn().mockResolvedValue(undefined),
			},
			historyService: {
				clearHistory: vi.fn().mockResolvedValue(undefined),
			},
			getSnapshot: () => snapshot,
			subscribe: (fn: (next: typeof snapshot) => void) => {
				capturedSnapshotListener = fn;
				return () => {};
			},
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
			hasRequiredModelsLocally: () => hasRequiredModels,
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
			stopDictation: vi.fn().mockResolvedValue(undefined),
			pauseDictation: vi.fn().mockResolvedValue(undefined),
			resumeDictation: vi.fn().mockResolvedValue(undefined),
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

		// Spy folder and vault-audio path prompts for SttRoot handlers
		vi.spyOn(FolderSuggestModal.prototype, "prompt").mockResolvedValueOnce("Picked Folder");
		const { TFile: MockTFile } = await import("obsidian");
		vi.spyOn(VaultAudioPathModal.prototype, "prompt").mockResolvedValueOnce(
			new MockTFile("Audio/test.wav") as any
		);

		// Exercise Dictate tab handlers wired in SttRoot
		const micBtn = viewContent.querySelector(".liber-voice-mic-fab") as HTMLButtonElement | null;
		micBtn?.click();
		await act(async () => {
			snapshot = { ...snapshot, status: "listening" };
			capturedSnapshotListener?.(snapshot);
		});
		const pauseBtn = viewContent.querySelector('button[aria-label="Pause"]') as HTMLButtonElement | null;
		expect(pauseBtn).not.toBeNull();
		await act(async () => {
			pauseBtn?.click();
		});
		expect(plugin.controller.pauseDictation).toHaveBeenCalledTimes(1);
		await act(async () => {
			snapshot = { ...snapshot, status: "paused" };
			capturedSnapshotListener?.(snapshot);
		});
		const resumeBtn = viewContent.querySelector('button[aria-label="Resume"]') as HTMLButtonElement | null;
		expect(resumeBtn).not.toBeNull();
		await act(async () => {
			resumeBtn?.click();
		});
		expect(plugin.controller.resumeDictation).toHaveBeenCalledTimes(1);
		const stopBtn = viewContent.querySelector('button[aria-label="Stop dictation"]') as HTMLButtonElement | null;
		expect(stopBtn).not.toBeNull();
		await act(async () => {
			stopBtn?.click();
		});
		expect(plugin.controller.stopDictation).toHaveBeenCalledTimes(1);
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
		await act(async () => {
			snapshot = { ...snapshot, status: "idle" };
			capturedSnapshotListener?.(snapshot);
		});
		await act(async () => {
			(viewContent.querySelector('button[aria-label="Refresh microphones"]') as HTMLButtonElement | null)?.click();
		});
		expect(plugin.controller.refreshInputDevices).toHaveBeenCalled();
		const modeButton = Array.from(viewContent.querySelectorAll("button")).find((button) =>
			button.textContent?.trim().startsWith("Mode:") ?? false
		);
		await act(async () => {
			modeButton?.click();
			await Promise.resolve();
		});
		expect(plugin.settings.insertionMode).toBe("commit-only");
		await act(async () => {
			viewContent.querySelector('button[aria-label="Dictate"]')?.click();
			hasRequiredModels = false;
			snapshot = { ...snapshot };
			capturedSnapshotListener?.(snapshot);
			capturedDlListener?.({
				file: "en-ru-uk.tzf",
				loadedBytes: 1024,
				totalBytes: 2048,
				phase: "downloading",
			});
		});
		const cancelDownloadButton = viewContent.querySelector(
			".liber-voice-download-box button"
		) as HTMLButtonElement | null;
		expect(cancelDownloadButton).not.toBeNull();
		await act(async () => {
			cancelDownloadButton?.click();
		});
		expect(plugin.controller.cancelActiveDownload).toHaveBeenCalledTimes(1);
		const navTranscribe = viewContent.querySelector(`button[aria-label="${t("nav.transcribe")}"]`) as HTMLButtonElement;
		await act(async () => {
			navTranscribe?.click();
		});
		await act(async () => {
			Array.from(viewContent.querySelectorAll("button"))
				.find((b) => /enter vault audio path/i.test(b.textContent ?? ""))
				?.click();
			await Promise.resolve();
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

	it("covers AudioPlayerBar media events, duration, play, pause, and end callbacks", async () => {
		const onTimeUpdate = vi.fn();
		const onEnded = vi.fn();
		root = createRoot(container);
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
	});
});
