import { describe, expect, it, vi } from "vitest";
import { App, MarkdownView, MockEditor, Plugin, TFile } from "obsidian";
import { DEFAULT_SETTINGS, type SttSettings } from "@/types";
import { encodePcmToWavBuffer } from "@/audio/Resampler";
import { DictationController } from "./DictationController";

class MockHostPlugin extends Plugin {
	settings: SttSettings = structuredClone(DEFAULT_SETTINGS);
	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}

function createMockVadBytes(fill = 1): Uint8Array {
	const buf = new Uint8Array(32).fill(fill);
	buf[0] = 0x08;
	buf[1] = 0x08;
	return buf;
}

function createMockLidBytes(): Uint8Array {
	const buf = new Uint8Array(32).fill(2);
	buf.set(new TextEncoder().encode("TLID\x01\x00\x00\x00"));
	return buf;
}

describe("DictationController", () => {
	it("pauses and resumes the same recording without restarting the TinyASR session", async () => {
		const app = new App();
		const plugin = new MockHostPlugin(app as any, { id: "liber-voice" });
		const controller = new DictationController(app as any, plugin as any);

		const validTzf = new Uint8Array(32);
		validTzf.set(new TextEncoder().encode("TZF7"));
		await controller.modelStorage.saveModel("silero_vad.onnx", createMockVadBytes());
		await controller.modelStorage.saveModel("en-ru-uk.tzf", validTzf);
		await controller.refreshLocalState();

		const captureStart = vi.spyOn(controller.audioCapture, "start").mockResolvedValue();
		const capturePause = vi.spyOn(controller.audioCapture, "pause").mockResolvedValue();
		const captureResume = vi.spyOn(controller.audioCapture, "resume").mockResolvedValue();
		const captureStop = vi.spyOn(controller.audioCapture, "stop").mockResolvedValue();
		vi.spyOn(controller.engine, "isInitialized").mockReturnValue(true);
		vi.spyOn(controller.engine, "isModelLoaded").mockReturnValue(true);
		const startSession = vi.spyOn(controller.engine, "startSession").mockResolvedValue("en");
		const finishSession = vi.spyOn(controller.engine, "finishSession").mockResolvedValue([]);

		await controller.startDictation();
		expect(controller.getSnapshot().status).toBe("listening");
		expect(captureStart).toHaveBeenCalledTimes(1);
		expect(startSession).toHaveBeenCalledTimes(1);

		await controller.pauseDictation();
		expect(controller.getSnapshot().status).toBe("paused");
		expect(capturePause).toHaveBeenCalledTimes(1);
		expect(finishSession).not.toHaveBeenCalled();

		// The main recording control's paused path is Resume, not a new start.
		await controller.toggleDictation();
		expect(controller.getSnapshot().status).toBe("listening");
		expect(captureResume).toHaveBeenCalledTimes(1);
		expect(captureStart).toHaveBeenCalledTimes(1);
		expect(startSession).toHaveBeenCalledTimes(1);
		expect(finishSession).not.toHaveBeenCalled();

		await controller.stopDictation();
		expect(controller.getSnapshot().status).toBe("idle");
		expect(captureStop).toHaveBeenCalledTimes(1);
		expect(finishSession).toHaveBeenCalledTimes(1);

		await controller.dispose();
	});

	it("buffers audio during engine warmup, streams transcripts into active note, and records history", async () => {
		const app = new App();
		const note = new TFile("Journal.md");
		const editor = new MockEditor("Morning thoughts:", 17);
		app.workspace.setActiveView(new MarkdownView(note, editor as any));

		const plugin = new MockHostPlugin(app as any, { id: "liber-voice" });
		const controller = new DictationController(app as any, plugin as any);

		// Seed local models
		const validVad = createMockVadBytes();
		const validTzf = new Uint8Array(32);
		validTzf.set(new TextEncoder().encode("TZF7"));
		await controller.modelStorage.saveModel("silero_vad.onnx", validVad);
		await controller.modelStorage.saveModel("en-ru-uk.tzf", validTzf);
		await controller.refreshLocalState();

		let capturedOnChunk: ((pcm: Float32Array) => void) | null = null;
		vi.spyOn(controller.audioCapture, "start").mockImplementation(async (cbs) => {
			capturedOnChunk = cbs.onChunk;
		});
		vi.spyOn(controller.audioCapture, "stop").mockResolvedValue();

		// Delay engine init slightly so pre-session buffering is exercised
		vi.spyOn(controller.engine, "isInitialized").mockReturnValue(true);
		vi.spyOn(controller.engine, "isModelLoaded").mockReturnValue(true);
		vi.spyOn(controller.engine, "startSession").mockImplementation(async () => {
			capturedOnChunk?.(new Float32Array(640).fill(0.05));
			return "en";
		});
		vi.spyOn(controller.engine, "pushAudio").mockResolvedValue([
			{ type: "partial", open: [{ text: "hello", start: 0, end: 0.3 }], tail: [] },
		]);
		vi.spyOn(controller.engine, "finishSession").mockResolvedValue([
			{
				type: "replace",
				words: [
					{ text: "Hello", start: 0, end: 0.3 },
					{ text: "Obsidian.", start: 0.3, end: 0.7 },
				],
			},
		]);

		await controller.startDictation();
		expect(controller.getSnapshot().status).toBe("listening");

		capturedOnChunk?.(new Float32Array(640).fill(0.08));

		// Simulate live committed words arriving during active dictation and editing a misrecognized word inline
		vi.spyOn(controller.engine, "pushAudio").mockResolvedValueOnce([
			{
				type: "commit",
				words: [
					{ text: "Meet", start: 0.1, end: 0.3 },
					{ text: "bare", start: 0.3, end: 0.6 },
					{ text: "now", start: 0.6, end: 0.9 },
				],
			},
		]);
		capturedOnChunk?.(new Float32Array(640).fill(0.09));
		await new Promise((r) => setTimeout(r, 15));
		expect(controller.updateCommittedWord(1, "Bear", 0.3)).toBe(true);
		expect(controller.getSnapshot().fullText).toContain("Bear");
		expect(editor.getValue()).toContain("Bear");

		// Replace transcript via Edit mode while preserving newly appended words after baseCommittedCount
		controller.replaceTranscriptText("Meet Bear at home", 2);
		expect(controller.getSnapshot().committedWords.map((w) => w.text)).toEqual([
			"Meet",
			"Bear",
			"at",
			"home",
			"now",
		]);
		expect(controller.getSnapshot().committedWords[0]?.start).toBeCloseTo(0.1, 3);
		expect(controller.getSnapshot().committedWords[4]?.start).toBeCloseTo(0.6, 3);

		// Clearing a single word via empty input removes only that token
		expect(controller.updateCommittedWord(2, "   ")).toBe(true);
		expect(controller.getSnapshot().committedWords.map((w) => w.text)).toEqual([
			"Meet",
			"Bear",
			"home",
			"now",
		]);

		// Shifted-index timestamp lookup + multi-word + newline replacement edge cases
		expect(controller.updateCommittedWord(0, "right now", 0.6)).toBe(true);
		controller.replaceTranscriptText("Line one\n\nLine two");
		expect(
			controller.getSnapshot().committedWords.map((w) => w.text)
		).toEqual(["Line", "one", "\n\n", "Line", "two"]);
		expect(controller.getSnapshot().fullText).toContain("Line one\n\nLine two");
		expect(controller.updateCommittedWord(99, "nope")).toBe(false);

		// Now finishSession replaces stream in mock, testing stop & finalization
		await controller.stopDictation();

		expect(controller.getSnapshot().status).toBe("idle");
		expect(controller.getSnapshot().fullText).toBe("Hello Obsidian.");
		expect(editor.getValue()).toBe("Morning thoughts: Hello Obsidian. ");
		expect(controller.getHistory().length).toBe(1);

		const wavBlob = controller.exportRecordedWavBlob();
		expect(wavBlob).not.toBeNull();
		expect(wavBlob!.size).toBeGreaterThan(44);

		await controller.dispose();
	});

	it("transcribes vault WAV file offline via TinyASR file API", async () => {
		const app = new App();
		const plugin = new MockHostPlugin(app as any, { id: "liber-voice" });
		const controller = new DictationController(app as any, plugin as any);

		const validVad = createMockVadBytes();
		const validTzf = new Uint8Array(32);
		validTzf.set(new TextEncoder().encode("TZF7"));
		await controller.modelStorage.saveModel("silero_vad.onnx", validVad);
		await controller.modelStorage.saveModel("en-ru-uk.tzf", validTzf);
		await controller.refreshLocalState();

		const wavBuf = encodePcmToWavBuffer([new Float32Array(1600).fill(0.1)], 16000);
		const wavFile = await app.vault.createBinary("Recordings/clip.wav", wavBuf);

		vi.spyOn(controller.engine, "isInitialized").mockReturnValue(true);
		vi.spyOn(controller.engine, "isModelLoaded").mockReturnValue(true);
		vi.spyOn(controller.engine, "transcribeFile").mockResolvedValue({
			words: [{ text: "Test clip.", start: 0, end: 0.1 }],
			lang: "en",
			rtf: 0.02,
			durationSec: 0.1,
		});

		const text = await controller.transcribeAudioFile(wavFile);
		expect(text).toBe("Test clip.");
		expect(controller.getSnapshot().lastRtf).toBeCloseTo(0.02, 5);
		expect(controller.getHistory()[0]?.source).toBe("file");
	});

	it("handles missing models, auto language switching + replay, manual insertion, and WAV clip saving", async () => {
		const app = new App();
		const note = new TFile("Notes/Draft.md");
		const editor = new MockEditor("Intro", 5);
		app.workspace.setActiveView(new MarkdownView(note, editor as any));

		const plugin = new MockHostPlugin(app as any, { id: "liber-voice" });
		plugin.settings.defaultLanguage = "auto";
		plugin.settings.saveAudioClips = true;
		plugin.settings.audioClipsFolder = "Voice Clips";

		const controller = new DictationController(app as any, plugin as any);
		const missingCalls: string[] = [];
		controller.setMissingModelHandler((file) => missingCalls.push(file));

		await controller.startDictation();
		expect(missingCalls.length).toBe(1);

		// Install VAD, tinylid, en-ru-uk, and fr-de packs
		const validVad = createMockVadBytes();
		const validLid = createMockLidBytes();
		const validTzf = new Uint8Array(32);
		validTzf.set(new TextEncoder().encode("TZF7"));
		await controller.modelStorage.saveModel("silero_vad.onnx", validVad);
		await controller.modelStorage.saveModel("tinylid.bin", validLid);
		await controller.modelStorage.saveModel("en-ru-uk.tzf", validTzf);
		await controller.modelStorage.saveModel("fr-de.tzf", validTzf);
		await controller.refreshLocalState();

		let capturedOnChunk: ((pcm: Float32Array) => void) | null = null;
		vi.spyOn(controller.audioCapture, "start").mockImplementation(async (cbs) => {
			capturedOnChunk = cbs.onChunk;
		});
		vi.spyOn(controller.audioCapture, "stop").mockResolvedValue();
		vi.spyOn(controller.engine, "isInitialized").mockReturnValue(true);
		vi.spyOn(controller.engine, "isModelLoaded").mockReturnValue(true);
		vi.spyOn(controller.engine, "startSession").mockResolvedValue("en");
		vi.spyOn(controller.engine, "pushAudio").mockResolvedValue([]);
		vi.spyOn(controller.engine, "predictLanguage").mockResolvedValue({
			lang: "fr",
			p: 0.92,
			top: [{ lang: "fr", p: 0.92 }],
		});
		vi.spyOn(controller.engine, "replaySession").mockResolvedValue([
			{ type: "commit", words: [{ text: "Bonjour.", start: 0, end: 0.5 }] },
		]);
		vi.spyOn(controller.engine, "finishSession").mockResolvedValue([]);

		await controller.startDictation();
		// Feed 0.3s silence + >1s speech amplitude so tinylid checkpoint triggers switch to French
		for (let i = 0; i < 8; i++) {
			capturedOnChunk?.(new Float32Array(640));
		}
		for (let i = 0; i < 30; i++) {
			capturedOnChunk?.(new Float32Array(640).fill(0.25));
		}
		await controller.stopDictation();

		expect(editor.getValue()).toContain("Bonjour.");
		expect(editor.getValue()).toContain("![[Voice Clips/dictation-");
		expect(controller.insertCurrentTranscriptAtCursor()).toBe(true);
		const created = await controller.createNoteFromCurrentTranscript();
		expect(created).not.toBeNull();

		controller.clearTranscript();
		expect(controller.getSnapshot().fullText).toBe("");
		await controller.dispose();
	});

	it("exercises downloadRequiredModelsForLanguage, import/delete, commit-only mode, and short finalCheck", async () => {
		const app = new App();
		const note = new TFile("Log.md");
		const editor = new MockEditor("", 0);
		app.workspace.setActiveView(new MarkdownView(note, editor as any));

		const plugin = new MockHostPlugin(app as any, { id: "liber-voice" });
		plugin.settings.defaultLanguage = "auto";
		plugin.settings.insertionMode = "commit-only";
		const controller = new DictationController(app as any, plugin as any);

		const validVad = createMockVadBytes();
		const validLid = createMockLidBytes();
		const validPara = new Uint8Array(32);
		validPara.set(new TextEncoder().encode("TPAR4"));
		const validTzf = new Uint8Array(32);
		validTzf.set(new TextEncoder().encode("TZF7"));

		vi.spyOn(controller.modelStorage, "downloadModel").mockImplementation(async (file) => {
			if (file === "silero_vad.onnx") return controller.modelStorage.saveModel(file, validVad);
			if (file === "tinylid.bin") return controller.modelStorage.saveModel(file, validLid);
			if (file === "tinypar.tpar") return controller.modelStorage.saveModel(file, validPara);
			return controller.modelStorage.saveModel(file, validTzf);
		});

		await controller.downloadRequiredModelsForLanguage("auto", true);
		expect(controller.hasRequiredModelsLocally("en")).toBe(true);

		await controller.importLocalModelFile("fr-de.tzf", validTzf);
		expect(controller.getInstalledModelNames().has("fr-de.tzf")).toBe(true);
		await controller.deleteModelFile("fr-de.tzf");
		expect(controller.getInstalledModelNames().has("fr-de.tzf")).toBe(false);

		// Test commit-only + toggleDictation + short finalCheck (<1s speech)
		let onChunk: ((pcm: Float32Array) => void) | null = null;
		vi.spyOn(controller.audioCapture, "start").mockImplementation(async (cbs) => {
			onChunk = cbs.onChunk;
		});
		vi.spyOn(controller.audioCapture, "stop").mockResolvedValue();
		vi.spyOn(controller.engine, "isInitialized").mockReturnValue(true);
		vi.spyOn(controller.engine, "isModelLoaded").mockReturnValue(true);
		vi.spyOn(controller.engine, "startSession").mockResolvedValue("en");
		vi.spyOn(controller.engine, "pushAudio").mockResolvedValue([
			{ type: "partial", open: [{ text: "draft", start: 0, end: 0.2 }], tail: [] },
		]);
		vi.spyOn(controller.engine, "finishSession").mockResolvedValue([
			{ type: "commit", words: [{ text: "Finalized.", start: 0, end: 0.4 }] },
		]);
		vi.spyOn(controller.engine, "predictLanguage").mockResolvedValue({
			lang: "en",
			p: 0.9,
			top: [{ lang: "en", p: 0.9 }],
		});

		await controller.toggleDictation();
		for (let i = 0; i < 4; i++) onChunk?.(new Float32Array(640));
		for (let i = 0; i < 15; i++) onChunk?.(new Float32Array(640).fill(0.2));
		// In commit-only mode, partial should NOT yet be inserted before commit
		await new Promise((r) => setTimeout(r, 15));
		expect(editor.getValue()).toBe("");

		await controller.toggleDictation();
		expect(editor.getValue()).toBe("Finalized. ");

		await controller.updateSettings((s) => {
			s.beamWidth = 4;
		});
		expect(plugin.settings.beamWidth).toBe(4);
		controller.cancelActiveDownload();
		await controller.dispose();
	});

	it("handles real WASM init/load error propagation and audioCapture error recovery", async () => {
		const app = new App();
		const plugin = new MockHostPlugin(app as any, { id: "liber-voice" });
		const controller = new DictationController(app as any, plugin as any);

		await controller.modelStorage.saveModel("silero_vad.onnx", createMockVadBytes(9));
		const invalidTzf = new Uint8Array(32);
		invalidTzf.set(new TextEncoder().encode("TZF7bad"));
		await controller.modelStorage.saveModel("en-ru-uk.tzf", invalidTzf);
		await controller.refreshLocalState();

		vi.spyOn(controller.audioCapture, "start").mockResolvedValue(undefined);
		vi.spyOn(controller.audioCapture, "stop").mockResolvedValue(undefined);

		await controller.startDictation();
		expect(controller.getSnapshot().status).toBe("error");
		expect(controller.getSnapshot().errorMessage).toBeTruthy();

		await controller.updateSettings((s) => {
			s.modelMirror = "huggingface";
			s.saveAudioClips = true;
			s.audioClipsFolder = "Recordings";
		});
		expect(plugin.settings.modelMirror).toBe("huggingface");
		await controller.dispose();
	});
});


describe("DictationController extended workflows", () => {
	function makeFullPluginSettings() {
		return {
			defaultLanguage: "en",
			selectedModelFile: "en-ru-uk.tzf",
			insertionMode: "manual" as const,
			smartSpacing: true,
			trailingSpace: true,
			enableParagraphing: true,
			beamWidth: 1 as const,
			lowCpuMode: false,
			preferRelaxedSimd: true,
			singleModelMemoryMode: false,
			microphoneDeviceId: "",
			audioProcessingMode: "raw" as const,
			keepScreenAwake: false,
			enableContextBiasing: true,
			saveAudioClips: false,
			audioClipsFolder: "Recordings",
			embedAudioLink: false,
			dailyNoteHeading: "## Voice notes",
			modelMirror: "github" as const,
			customMirrorUrl: "",
			modelsSubdir: "models",
			maxHistoryEntries: 20,
			recentVariantByLang: {},
		};
	}

	it("refreshes input devices into snapshot", async () => {
		const app = new App();
		const plugin = {
			manifest: { id: "liber-voice", dir: ".obsidian/plugins/liber-voice" },
			settings: makeFullPluginSettings(),
			saveSettings: vi.fn().mockResolvedValue(undefined),
		};
		const controller = new DictationController(app as any, plugin as any);

		Object.defineProperty(navigator, "mediaDevices", {
			configurable: true,
			value: {
				enumerateDevices: vi.fn().mockResolvedValue([
					{ kind: "audioinput", deviceId: "mic-a", label: "USB Podcast Mic" },
					{ kind: "audiooutput", deviceId: "spk-1", label: "Speakers" },
				]),
			},
		});

		await controller.refreshInputDevices();
		expect(controller.getSnapshot().availableMicrophones).toEqual([
			{ deviceId: "mic-a", label: "USB Podcast Mic" },
		]);
		await controller.dispose();
	});

	it("appends current or explicit transcript to daily note", async () => {
		const app = new App();
		const plugin = {
			manifest: { id: "liber-voice", dir: ".obsidian/plugins/liber-voice" },
			settings: makeFullPluginSettings(),
			saveSettings: vi.fn().mockResolvedValue(undefined),
		};
		const controller = new DictationController(app as any, plugin as any);

		const created = await controller.appendCurrentTranscriptToDailyNote("Spoken action item.");
		expect(created).toBeTruthy();
		if (created) {
			const body = await app.vault.read(created);
			expect(body).toContain("## Voice notes");
			expect(body).toContain("Spoken action item.");
		}
		await controller.dispose();
	});

	it("verifies installed models and surfaces download failures safely", async () => {
		const app = new App();
		const plugin = {
			manifest: { id: "liber-voice", dir: ".obsidian/plugins/liber-voice" },
			settings: makeFullPluginSettings(),
			saveSettings: vi.fn().mockResolvedValue(undefined),
		};
		const controller = new DictationController(app as any, plugin as any);

		const report = await controller.verifyInstalledModels();
		expect(report).toEqual({ valid: [], corrupted: [] });

		let latestProgress: unknown = "unset";
		const unsub = controller.subscribeDownloads((p) => {
			latestProgress = p;
		});
		vi.stubGlobal(
			"fetch",
			vi.fn().mockRejectedValue(new TypeError("Network offline"))
		);
		await expect(controller.downloadModelFile("en-ru-uk.tzf")).rejects.toThrow();
		unsub();
		expect(latestProgress).toBeNull();
		const snapAfterFail = controller.getSnapshot();
		expect(snapAfterFail.errorMessage || snapAfterFail.statusDetail).toBeTruthy();

		// Exercise settings update, transcript note creation, clear, and cancel download no-op
		await controller.updateSettings((s) => {
			s.microphoneDeviceId = "usb-mic";
			s.defaultLanguage = "fr";
		});
		expect(plugin.settings.microphoneDeviceId).toBe("usb-mic");
		expect(plugin.settings.defaultLanguage).toBe("fr");
		expect(controller.hasRequiredModelsLocally("en")).toBe(false);
		expect(controller.resolveTargetModelFile("auto")).toBe("en-ru-uk.tzf");
		expect(controller.exportRecordedWavBlob()).toBeNull();
		await controller.saveRecordedClipToVault();
		await controller.insertCurrentTranscriptAtCursor("");
		await controller.appendCurrentTranscriptToDailyNote("");
		await controller.createNoteFromCurrentTranscript("");

		await controller.createNoteFromCurrentTranscript("Standalone dictated note.");
		controller.clearTranscript();
		expect(controller.getSnapshot().fullText).toBe("");
		controller.cancelActiveDownload();

		await expect(
			controller.transcribeAudioFile({
				name: "bad.mp3",
				extension: "mp3",
				data: new ArrayBuffer(4),
			})
		).rejects.toThrow();

		await expect(controller.importLocalModelFile("bad.txt", new Uint8Array(8))).rejects.toThrow();
		await controller.deleteModelFile("nonexistent.tzf");

		const missingCb = vi.fn();
		controller.setMissingModelHandler(missingCb);
		await controller.toggleDictation();
		expect(missingCb).toHaveBeenCalled();

		// Test explicit saveRecordedAudioToVault (deduplicated) + Daily Note embed + discardRecordedAudio
		expect(await controller.saveRecordedAudioToVault()).toBeNull();
		const internals = controller as unknown as {
			audioSession: {
				begin: () => void;
				acceptChunk: (chunk: Float32Array) => boolean;
				deactivate: () => void;
			};
		};
		internals.audioSession.begin();
		internals.audioSession.acceptChunk(new Float32Array(1600).fill(0.1));
		plugin.settings.audioClipsFolder = "Saved Clips";
		plugin.settings.embedAudioLink = true;
		(controller as unknown as { patchSnapshot: (p: Record<string, unknown>) => void }).patchSnapshot({
			hasRecordedAudio: true,
			audioPreviewUrl: "blob:test-audio",
			fullText: "Important voice memo.",
		});

		const saved = await controller.saveRecordedAudioToVault();
		expect(saved?.path).toMatch(/^Saved Clips\/dictation-.*\.wav$/);
		expect(controller.getSnapshot().savedAudioVaultPath).toBe(saved?.path);

		// Calling saveRecordedAudioToVault again returns existing file without duplicating
		const savedAgain = await controller.saveRecordedAudioToVault();
		expect(savedAgain?.path).toBe(saved?.path);

		// Daily note append embeds the saved audio link automatically
		const dailyNote = await controller.appendCurrentTranscriptToDailyNote();
		expect(dailyNote).toBeTruthy();
		if (dailyNote && saved) {
			const body = await app.vault.read(dailyNote);
			expect(body).toContain(saved.path);
		}

		// Discarding audio releases preview + buffer while preserving text
		controller.discardRecordedAudio();
		expect(controller.getSnapshot().hasRecordedAudio).toBe(false);
		expect(controller.getSnapshot().audioPreviewUrl).toBeNull();
		expect(controller.getSnapshot().savedAudioVaultPath).toBeNull();
		expect(controller.getSnapshot().fullText).toBe("Important voice memo.");

		// Unsafe traversal folder path prevents writing WAV outside vault
		internals.audioSession.acceptChunk(new Float32Array(1600).fill(0.1));
		plugin.settings.audioClipsFolder = "../outside-vault";
		expect(await controller.saveRecordedAudioToVault()).toBeNull();

		// Valid vault-root save + history update on post-dictation edit
		plugin.settings.audioClipsFolder = "/";
		const rootSaved = await controller.saveRecordedAudioToVault();
		expect(rootSaved?.path).toMatch(/^dictation-.*\.wav$/);

		await controller.historyService.clearHistory();
		const added = await controller.historyService.addEntry(
			{
				language: "en",
				modelFile: "en-ru-uk.tzf",
				text: "Meet bare now",
				durationSec: 1.5,
				source: "microphone",
			},
			10
		);
		(controller as unknown as { historyEntries: typeof added }).historyEntries = added;
		internals.audioSession.deactivate();
		(controller as unknown as { patchSnapshot: (p: Record<string, unknown>) => void }).patchSnapshot({
			committedWords: [
				{ text: "Meet", start: 0, end: 0.3 },
				{ text: "bare", start: 0.3, end: 0.6 },
				{ text: "now", start: 0.6, end: 0.9 },
			],
			openWords: [],
			tailWords: [],
			fullText: "Meet bare now",
		});
		expect(controller.updateCommittedWord(1, "Bear", 0.3)).toBe(true);
		expect(controller.getHistory()[0]?.text).toBe("Meet Bear now");

		// verifyInstalledModels valid & corrupted branches
		const verifySpy = vi
			.spyOn(controller.modelStorage, "verifyInstalledModels")
			.mockResolvedValueOnce({ valid: ["en-ru-uk.tzf"], corrupted: [] })
			.mockResolvedValueOnce({ valid: [], corrupted: ["en-ru-uk.tzf"] });
		expect((await controller.verifyInstalledModels()).valid).toEqual(["en-ru-uk.tzf"]);
		expect((await controller.verifyInstalledModels()).corrupted).toEqual(["en-ru-uk.tzf"]);
		verifySpy.mockRestore();

		// Exercise auto-LID live switch, replaySession, runFinalLanguageCheck & transcribeAudioFile auto-LID
		const lidPlugin = new MockHostPlugin(app as any, { id: "liber-voice" });
		lidPlugin.settings.defaultLanguage = "auto";
		const lidCtrl = new DictationController(app as any, lidPlugin as any);
		const validTzf = new Uint8Array(32);
		validTzf.set(new TextEncoder().encode("TZF7"));
		await lidCtrl.modelStorage.saveModel("silero_vad.onnx", createMockVadBytes());
		await lidCtrl.modelStorage.saveModel("tinylid.bin", createMockLidBytes());
		await lidCtrl.modelStorage.saveModel("en-ru-uk.tzf", validTzf);
		await lidCtrl.modelStorage.saveModel("fr-de.tzf", validTzf);
		await lidCtrl.refreshLocalState();

		let micCbs: {
			onChunk: (pcm: Float32Array) => void;
			onMeter?: (m: { peak: number; rms: number; dbFs: number }) => void;
			onWarning?: (msg: string) => void;
			onInterrupted?: (msg: string) => void;
		} | null = null;
		vi.spyOn(lidCtrl.audioCapture, "start").mockImplementation(async (cbs) => {
			micCbs = cbs;
		});
		vi.spyOn(lidCtrl.audioCapture, "stop").mockResolvedValue();
		vi.spyOn(lidCtrl.engine, "isInitialized").mockReturnValue(true);
		vi.spyOn(lidCtrl.engine, "isModelLoaded").mockReturnValue(true);
		vi.spyOn(lidCtrl.engine, "startSession").mockResolvedValue("en");
		vi.spyOn(lidCtrl.engine, "pushAudio").mockResolvedValue([]);
		vi.spyOn(lidCtrl.engine, "finishSession").mockResolvedValue([]);
		const replaySpy = vi.spyOn(lidCtrl.engine, "replaySession").mockResolvedValue([
			{ type: "commit", words: [{ text: "Bonjour", start: 0, end: 0.6 }] },
		]);
		vi.spyOn(lidCtrl.engine, "predictLanguage").mockResolvedValue({
			lang: "fr",
			p: 0.92,
			top: [{ lang: "fr", p: 0.92 }],
		});

		await lidCtrl.startDictation();
		micCbs?.onMeter?.({ peak: 0.5, rms: 0.3, dbFs: -10 });
		micCbs?.onWarning?.("Quiet mic");
		// Push > 1.2s of audible 16kHz speech to cross TINYLID_CHECKPOINTS[0], then flush a chunk after microtask
		for (let i = 0; i < 32; i++) {
			micCbs?.onChunk(new Float32Array(640).fill(0.25));
		}
		await Promise.resolve();
		await Promise.resolve();
		micCbs?.onChunk(new Float32Array(640).fill(0.25));
		await new Promise((r) => setTimeout(r, 30));
		expect(replaySpy).toHaveBeenCalled();

		// Now test runFinalLanguageCheck with unsure top[] candidate
		const lidInternals = lidCtrl as unknown as { lidConfirmed: boolean; sessionLang: string };
		lidInternals.lidConfirmed = false;
		lidInternals.sessionLang = "en";
		vi.spyOn(lidCtrl.engine, "predictLanguage").mockResolvedValueOnce({
			lang: "other",
			p: 0.3,
			top: [{ lang: "fr", p: 0.55 }],
		});
		await lidCtrl.stopDictation();

		// Test transcribeAudioFile with auto-LID detecting French from WAV
		const wavSpeech = encodePcmToWavBuffer([new Float32Array(16000).fill(0.2)], 16000);
		vi.spyOn(lidCtrl.engine, "predictLanguage").mockResolvedValueOnce({
			lang: "fr",
			p: 0.85,
			top: [{ lang: "fr", p: 0.85 }],
		});
		const txSpy = vi.spyOn(lidCtrl.engine, "transcribeFile").mockImplementation(async (opts) => {
			opts.onProgress?.(0.5, "fr");
			return {
				words: [{ text: "Salut", start: 0, end: 0.4 }],
				lang: "fr",
				rtf: 0.1,
				durationSec: 1.0,
			};
		});
		expect(await lidCtrl.transcribeAudioFile({ name: "fr.wav", extension: "wav", data: wavSpeech })).toBe("Salut");
		expect(txSpy).toHaveBeenCalled();

		// Exercise listInstalledModels, onInterrupted, missing-model transcribe throw, empty word edit & download AbortError/error branches
		expect((await lidCtrl.listInstalledModels()).length).toBeGreaterThanOrEqual(4);
		lidCtrl.clearTranscript();
		expect(lidCtrl.updateCommittedWord(0, "x")).toBe(false);
		const lidPriv = lidCtrl as unknown as {
			lidConfirmed: boolean;
			lidStep: number;
			sessionLang: string;
			maybeStepLanguageDetection: () => Promise<void>;
		};
		// Same-language detection confirms immediately
		lidPriv.lidConfirmed = false;
		lidPriv.lidStep = 0;
		lidPriv.sessionLang = "en";
		vi.spyOn(lidCtrl.engine, "predictLanguage").mockResolvedValueOnce({
			lang: "en",
			p: 0.95,
			top: [{ lang: "en", p: 0.95 }],
		});
		await lidPriv.maybeStepLanguageDetection();
		// Unsure prediction returns cleanly
		lidPriv.lidConfirmed = false;
		lidPriv.lidStep = 0;
		vi.spyOn(lidCtrl.engine, "predictLanguage").mockResolvedValueOnce({
			lang: "other",
			p: 0.2,
			top: [{ lang: "other", p: 0.2 }],
		});
		await lidPriv.maybeStepLanguageDetection();
		// Missing target model returns cleanly without switching
		lidPriv.lidConfirmed = false;
		lidPriv.lidStep = 0;
		vi.spyOn(lidCtrl.engine, "predictLanguage").mockResolvedValueOnce({
			lang: "ja",
			p: 0.95,
			top: [{ lang: "ja", p: 0.95 }],
		});
		await lidPriv.maybeStepLanguageDetection();

		// onInterrupted callback stops dictation cleanly
		await lidCtrl.startDictation();
		micCbs?.onInterrupted?.("OS audio interrupted");
		await new Promise((r) => setTimeout(r, 10));

		// Missing target model throws in transcribeAudioFile
		await lidCtrl.deleteModelFile("en-ru-uk.tzf");
		await lidCtrl.deleteModelFile("fr-de.tzf");
		lidPlugin.settings.defaultLanguage = "en";
		await expect(
			lidCtrl.transcribeAudioFile({ name: "miss.wav", extension: "wav", data: wavSpeech })
		).rejects.toThrow(/not installed/i);

		// downloadRequiredModelsForLanguage failure surfaces error status cleanly
		vi.spyOn(lidCtrl.modelStorage, "downloadModel").mockRejectedValueOnce(new Error("Mirror offline"));
		await expect(lidCtrl.downloadRequiredModelsForLanguage("en", false)).rejects.toThrow(/Mirror offline/);
		expect(lidCtrl.getSnapshot().status).toBe("error");

		// downloadModelFile AbortError exits cleanly
		vi.spyOn(lidCtrl.modelStorage, "downloadModel").mockRejectedValueOnce(new DOMException("Aborted", "AbortError"));
		await expect(lidCtrl.downloadModelFile("tinypar.tpar")).resolves.toBeUndefined();

		await lidCtrl.dispose();

		await controller.dispose();
		vi.restoreAllMocks();
	});

	it("supports per-session insertionModeOverride without mutating saved settings", async () => {
		const app = new App();
		const plugin = new MockHostPlugin(app as any, { id: "liber-stt" });
		plugin.settings.insertionMode = "manual";
		const controller = new DictationController(app as any, plugin as any);

		const openSidebarSpy = vi.fn();
		controller.setOpenSidebarHandler(openSidebarSpy);

		// Missing models trigger sidebar opener + pending models tab flag
		await controller.startDictation({ insertionModeOverride: "live-cursor" });
		expect(openSidebarSpy).toHaveBeenCalledTimes(1);
		expect(controller.consumePendingModelsTab()).toBe(true);
		expect(controller.consumePendingModelsTab()).toBe(false);

		// Install minimal valid model files
		const validTzf = new Uint8Array(32);
		validTzf.set(new TextEncoder().encode("TZF7"));
		await controller.modelStorage.saveModel("silero_vad.onnx", createMockVadBytes());
		await controller.modelStorage.saveModel("en-ru-uk.tzf", validTzf);
		await controller.refreshLocalState();

		const file = new TFile("Notes/Target.md");
		const editor = new MockEditor("Existing text", 13);
		const view = new MarkdownView(file, editor as any);
		app.workspace.setActiveView(view);

		vi.spyOn(controller.audioCapture, "start").mockResolvedValue();
		vi.spyOn(controller.audioCapture, "stop").mockResolvedValue();
		vi.spyOn(controller.engine, "isInitialized").mockReturnValue(true);
		vi.spyOn(controller.engine, "isModelLoaded").mockReturnValue(true);
		vi.spyOn(controller.engine, "startSession").mockResolvedValue("en");
		vi.spyOn(controller.engine, "finishSession").mockResolvedValue([
			{ type: "commit", words: [{ text: "hello", start: 0, end: 0.4 }] },
		]);

		// Override to live-cursor while saved setting is "manual"
		await controller.startDictation({ insertionModeOverride: "live-cursor" });
		expect(controller.getSnapshot().activeInsertionMode).toBe("live-cursor");
		expect(controller.getSnapshot().targetNotePath).toBe("Notes/Target.md");
		expect(plugin.settings.insertionMode).toBe("manual");
		await controller.stopDictation();
		expect(editor.getValue()).toBe("Existing text hello ");
		expect(controller.getSnapshot().activeInsertionMode).toBeNull();
		expect(plugin.settings.insertionMode).toBe("manual");

		// Override to manual while saved setting is "live-cursor"
		plugin.settings.insertionMode = "live-cursor";
		const before = editor.getValue();
		await controller.startDictation({ insertionModeOverride: "manual" });
		expect(controller.getSnapshot().activeInsertionMode).toBe("manual");
		expect(controller.getSnapshot().targetNotePath).toBeNull();
		expect(plugin.settings.insertionMode).toBe("live-cursor");
		await controller.stopDictation();
		expect(editor.getValue()).toBe(before);
		expect(plugin.settings.insertionMode).toBe("live-cursor");

		// Mid-session editor conflict triggers one-time notice and keeps transcript safe
		vi.spyOn(controller.engine, "pushAudio").mockResolvedValue([
			{ type: "commit", words: [{ text: "first", start: 0, end: 0.3 }] },
		]);
		await controller.startDictation({ insertionModeOverride: "live-cursor" });
		const internals = controller as unknown as {
			syncEditedTranscriptToEditor: (c: string, f: string, u?: boolean) => void;
		};
		internals.syncEditedTranscriptToEditor("first", "first", true);
		editor.setValue("Externally modified content");
		internals.syncEditedTranscriptToEditor("first second", "first second", true);
		expect(controller.editorService.hasActiveAnchor()).toBe(false);
		await controller.stopDictation();

		await controller.dispose();
		vi.restoreAllMocks();
	});
});
