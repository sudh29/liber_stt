// @vitest-environment happy-dom
import { act } from "react";
import { fireEvent } from "@testing-library/react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type DictationHistoryEntry } from "@/types";
import { TINYASR_LID_FILE, TINYASR_PARA_FILE, TINYASR_VAD_FILE } from "@/constants";
import { makeCapabilities, makeSnapshot } from "./testUtils";

import { ModelsView } from "./ModelsView";
import { TranscribeView } from "./TranscribeView";

describe("TranscribeView and ModelsView", () => {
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

	it("covers ModelsView integrity, unpacking progress, cancel, and language search", async () => {
		root = createRoot(container);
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
	});

	it("covers TranscribeView errors, editor cancellation, and text fallback", async () => {
		root = createRoot(container);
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
