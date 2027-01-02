// @vitest-environment happy-dom
import { act } from "react";
import { fireEvent } from "@testing-library/react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "@/types";
import { TINYASR_LID_FILE, TINYASR_PARA_FILE, TINYASR_VAD_FILE } from "@/constants";
import { makeCapabilities, makeSnapshot } from "./testUtils";

import { DictationView } from "./DictationView";
import { TimestampedTranscript } from "./TimestampedTranscript";

describe("DictationView", () => {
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

	it("offers pause and resume actions while keeping the paused recording visible", async () => {
		const onPauseDictation = vi.fn();
		const onResumeDictation = vi.fn();
		const onStopDictation = vi.fn();
		const sameRecordingWords = [
			{ text: "Same", start: 0, end: 0.2 },
			{ text: "recording", start: 0.2, end: 0.6 },
		];
		const viewProps = {
			settings: { ...DEFAULT_SETTINGS },
			installedModels: new Set([TINYASR_VAD_FILE, TINYASR_PARA_FILE, TINYASR_LID_FILE, "en-ru-uk.tzf"]),
			downloadProgress: null,
			capabilities: makeCapabilities(),
			hasRequiredModels: true,
			targetModelFile: "en-ru-uk.tzf",
			onToggleDictation: vi.fn(),
			onStopDictation,
			onPauseDictation,
			onResumeDictation,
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

		root = createRoot(container);
		await act(async () => {
			root!.render(
				<DictationView
					{...viewProps}
					snapshot={makeSnapshot({
						status: "listening",
						fullText: "Same recording",
						committedWords: sameRecordingWords,
					})}
				/>
			);
		});

		const pauseButton = container.querySelector('button[aria-label="Pause"]');
		expect(pauseButton).not.toBeNull();
		await act(async () => {
			fireEvent.click(pauseButton!);
		});
		expect(onPauseDictation).toHaveBeenCalledTimes(1);

		await act(async () => {
			root!.render(
				<DictationView
					{...viewProps}
					snapshot={makeSnapshot({
						status: "paused",
						fullText: "Same recording",
						committedWords: sameRecordingWords,
					})}
				/>
			);
		});
		expect(container.textContent).toContain("Same recording");
		const resumeButton = container.querySelector('button[aria-label="Resume"]');
		expect(resumeButton).not.toBeNull();
		await act(async () => {
			fireEvent.click(resumeButton!);
		});
		expect(onResumeDictation).toHaveBeenCalledTimes(1);

		const stopButton = container.querySelector('button[aria-label="Stop dictation"]');
		expect(stopButton).not.toBeNull();
		await act(async () => {
			fireEvent.click(stopButton!);
		});
		expect(onStopDictation).toHaveBeenCalledTimes(1);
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

	it("renders TimestampedTranscript formatting and seek-only playback state", async () => {
		root = createRoot(container);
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
	});

	it("covers DictationView transcript edit shortcuts and cancellation", async () => {
		root = createRoot(container);
const onCancelDl = vi.fn();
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
	});
});
