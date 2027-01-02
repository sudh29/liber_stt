import { describe, expect, it, vi } from "vitest";
import { AudioCaptureAdapter } from "./AudioCaptureAdapter";

describe("AudioCaptureAdapter", () => {
	it("falls back to ScriptProcessorNode when AudioWorklet fails on restricted WebViews and handles stop", async () => {
		const stopTrack = vi.fn();
		const mockStream = {
			getTracks: () => [{ stop: stopTrack, addEventListener: vi.fn(), removeEventListener: vi.fn() }],
			getAudioTracks: () => [{ stop: stopTrack, addEventListener: vi.fn(), removeEventListener: vi.fn(), label: "Built-in Mic", getSettings: () => ({ sampleRate: 16000 }) }],
		};

		vi.stubGlobal("navigator", {
			mediaDevices: {
				getUserMedia: vi.fn().mockResolvedValue(mockStream),
				enumerateDevices: vi.fn().mockResolvedValue([{ kind: "audioinput", deviceId: "mic1", label: "Mic 1" }]),
			},
		});

		let scriptHandler: ((ev: any) => void) | null = null;
		const mockScript = {
			connect: vi.fn(),
			disconnect: vi.fn(),
			set onaudioprocess(fn: any) {
				scriptHandler = fn;
			},
			get onaudioprocess() {
				return scriptHandler;
			},
		};

		class FakeAudioContext {
			sampleRate = 16000;
			state = "running";
			destination = {};
			audioWorklet = {
				addModule: vi.fn().mockRejectedValue(new Error("Blob/Data URL blocked")),
			};
			createMediaStreamSource = vi.fn().mockReturnValue({ connect: vi.fn(), disconnect: vi.fn() });
			createScriptProcessor = vi.fn().mockReturnValue(mockScript);
			createGain = vi.fn().mockReturnValue({ gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() });
			resume = vi.fn().mockResolvedValue(undefined);
			close = vi.fn().mockResolvedValue(undefined);
			addEventListener = vi.fn();
			removeEventListener = vi.fn();
		}

		vi.stubGlobal("AudioWorkletNode", class {});
		vi.stubGlobal("AudioContext", FakeAudioContext);
		(window as any).AudioContext = FakeAudioContext;
		vi.stubGlobal("URL", {
			createObjectURL: vi.fn(() => "blob:mock"),
			revokeObjectURL: vi.fn(),
		});

		const adapter = new AudioCaptureAdapter();
		const devices = await adapter.listInputDevices();
		expect(devices).toEqual([{ deviceId: "mic1", label: "Mic 1" }]);

		const chunks: Float32Array[] = [];
		await adapter.start(
			{ onChunk: (pcm) => chunks.push(pcm) },
			{ processingMode: "raw" }
		);
		expect(adapter.isCapturing()).toBe(true);

		// Simulate ScriptProcessorNode delivering 1024 samples at 16 kHz
		const input = new Float32Array(1024).fill(0.2);
		scriptHandler!({ inputBuffer: { getChannelData: () => input } });

		await adapter.stop();
		expect(adapter.isCapturing()).toBe(false);
		expect(stopTrack).toHaveBeenCalled();
		expect(chunks.length).toBeGreaterThanOrEqual(1);
	});

	it("surfaces clear permission error when microphone access is denied", async () => {
		vi.stubGlobal("navigator", {
			mediaDevices: {
				getUserMedia: vi.fn().mockRejectedValue(new DOMException("Denied", "NotAllowedError")),
			},
		});
		class MinimalAudioContext {
			state = "running";
			close = vi.fn().mockResolvedValue(undefined);
		}
		(window as any).AudioContext = MinimalAudioContext;

		const adapter = new AudioCaptureAdapter();
		await expect(adapter.start({ onChunk: () => {} })).rejects.toThrow(/permission was denied/i);
	});

	it("reports a clear error when no microphone device is available", async () => {
		vi.stubGlobal("navigator", {
			mediaDevices: {
				getUserMedia: vi.fn().mockRejectedValue(new DOMException("Missing device", "NotFoundError")),
			},
		});
		class MinimalAudioContext {
			state = "running";
			close = vi.fn().mockResolvedValue(undefined);
		}
		(window as any).AudioContext = MinimalAudioContext;

		const adapter = new AudioCaptureAdapter();
		await expect(adapter.start({ onChunk: () => {} })).rejects.toThrow(
			"No microphone input device was found."
		);
	});

	it("loads AudioWorklet via Data URI when Blob URL fails and handles silent-mic auto recovery", async () => {
		const stopTrack = vi.fn();
		const mockStream = {
			getTracks: () => [{ stop: stopTrack, addEventListener: vi.fn(), removeEventListener: vi.fn() }],
			getAudioTracks: () => [{ stop: stopTrack, addEventListener: vi.fn(), removeEventListener: vi.fn(), label: "Loopback", getSettings: () => ({ sampleRate: 16000 }) }],
		};

		const getUserMedia = vi.fn().mockResolvedValue(mockStream);
		vi.stubGlobal("navigator", {
			mediaDevices: { getUserMedia },
		});

		let workletOnMessage: ((ev: any) => void) | null = null;
		class FakeWorkletNode {
			port = {
				set onmessage(fn: any) { workletOnMessage = fn; },
				get onmessage() { return workletOnMessage; },
			};
			disconnect = vi.fn();
		}

		const addModule = vi
			.fn()
			.mockRejectedValueOnce(new Error("Blob blocked in WKWebView"))
			.mockResolvedValueOnce(undefined)
			.mockResolvedValueOnce(undefined);

		class WorkletCtx {
			sampleRate = 16000;
			state = "suspended";
			audioWorklet = { addModule };
			createMediaStreamSource = vi.fn().mockReturnValue({ connect: vi.fn(), disconnect: vi.fn() });
			resume = vi.fn().mockResolvedValue(undefined);
			close = vi.fn().mockResolvedValue(undefined);
			addEventListener = vi.fn();
			removeEventListener = vi.fn();
		}

		vi.stubGlobal("AudioWorkletNode", FakeWorkletNode);
		vi.stubGlobal("AudioContext", WorkletCtx);
		(window as any).AudioContext = WorkletCtx;
		vi.stubGlobal("URL", {
			createObjectURL: vi.fn(() => "blob:mock"),
			revokeObjectURL: vi.fn(),
		});

		const warnings: string[] = [];
		const adapter = new AudioCaptureAdapter();
		await adapter.start(
			{
				onChunk: () => {},
				onWarning: (msg) => warnings.push(msg),
			},
			{ processingMode: "auto" }
		);
		expect(addModule).toHaveBeenCalledTimes(2);
		expect(addModule.mock.calls[1]?.[0]).toMatch(/^data:text\/javascript;base64,/);

		// Send >2 seconds of zeros so auto-recovery triggers reopen with processed audio
		for (let i = 0; i < 52; i++) {
			workletOnMessage?.({ data: new Float32Array(640) });
		}
		await new Promise((r) => setTimeout(r, 20));
		expect(getUserMedia).toHaveBeenCalledTimes(2);
		expect(warnings.some((w) => w.includes("browser audio processing"))).toBe(true);

		await adapter.stop();
	});
});


describe("AudioCaptureAdapter branch coverage", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	function createMockCaptureEnvironment() {
		const trackListeners = new Map<string, Array<() => void>>();
		const ctxListeners = new Map<string, Array<() => void>>();
		const mockTrack = {
			stop: vi.fn(),
			addEventListener: vi.fn((type: string, fn: () => void) => {
				const arr = trackListeners.get(type) ?? [];
				arr.push(fn);
				trackListeners.set(type, arr);
			}),
			removeEventListener: vi.fn((type: string, fn: () => void) => {
				trackListeners.set(
					type,
					(trackListeners.get(type) ?? []).filter((f) => f !== fn)
				);
			}),
		};
		const mockStream = {
			getAudioTracks: () => [mockTrack],
			getTracks: () => [mockTrack],
		};

		let scriptProcessor: {
			connect: ReturnType<typeof vi.fn>;
			disconnect: ReturnType<typeof vi.fn>;
			onaudioprocess: ((ev: { inputBuffer: { getChannelData: (c: number) => Float32Array } }) => void) | null;
		} | null = null;

		const ctxInstance = {
			state: "running" as AudioContextState | "interrupted",
			sampleRate: 48000,
			resume: vi.fn().mockResolvedValue(undefined),
			suspend: vi.fn().mockResolvedValue(undefined),
			close: vi.fn().mockResolvedValue(undefined),
			addEventListener: vi.fn((type: string, fn: () => void) => {
				const arr = ctxListeners.get(type) ?? [];
				arr.push(fn);
				ctxListeners.set(type, arr);
			}),
			removeEventListener: vi.fn((type: string, fn: () => void) => {
				ctxListeners.set(
					type,
					(ctxListeners.get(type) ?? []).filter((f) => f !== fn)
				);
			}),
			createMediaStreamSource: vi.fn(() => ({
				connect: vi.fn(),
				disconnect: vi.fn(),
			})),
			createGain: vi.fn(() => ({
				gain: { value: 1 },
				connect: vi.fn(),
				disconnect: vi.fn(),
			})),
			createScriptProcessor: vi.fn(() => {
				scriptProcessor = {
					connect: vi.fn(),
					disconnect: vi.fn(),
					onaudioprocess: null,
				};
				return scriptProcessor;
			}),
		};

		const MockAudioContext = vi.fn(function (this: unknown) {
			return ctxInstance;
		});
		Object.defineProperty(window, "AudioContext", {
			configurable: true,
			writable: true,
			value: MockAudioContext,
		});
		vi.stubGlobal("AudioContext", MockAudioContext);

		return {
			mockStream,
			ctxInstance,
			getScriptProcessor: () => scriptProcessor,
			emitTrackEvent: (type: string) => {
				(trackListeners.get(type) ?? []).forEach((fn) => fn());
			},
			emitCtxEvent: (type: string) => {
				(ctxListeners.get(type) ?? []).forEach((fn) => fn());
			},
		};
	}

	it("creates AudioContext and invokes getUserMedia synchronously for a WebKit user gesture", async () => {
		const callOrder: string[] = [];
		let resolveStream!: (stream: MediaStream) => void;
		const track = {
			stop: vi.fn(),
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
		};
		const stream = {
			getAudioTracks: () => [track],
			getTracks: () => [track],
		};
		const getUserMedia = vi.fn(
			() =>
				new Promise<MediaStream>((resolve) => {
					resolveStream = resolve;
				})
		);
		Object.defineProperty(navigator, "mediaDevices", {
			configurable: true,
			value: { getUserMedia },
		});

		const node = { connect: vi.fn(), disconnect: vi.fn() };
		class GestureAudioContext {
			state = "running";
			sampleRate = 16000;
			destination = {};
			close = vi.fn().mockResolvedValue(undefined);
			addEventListener = vi.fn();
			removeEventListener = vi.fn();
			constructor() {
				callOrder.push("AudioContext");
			}
			createMediaStreamSource = vi.fn(() => node);
			createScriptProcessor = vi.fn(() => ({ ...node, onaudioprocess: null }));
			createGain = vi.fn(() => ({ ...node, gain: { value: 1 } }));
		}
		Object.defineProperty(window, "AudioContext", {
			configurable: true,
			writable: true,
			value: GestureAudioContext as unknown as typeof AudioContext,
		});
		vi.stubGlobal("AudioContext", GestureAudioContext);
		getUserMedia.mockImplementation(() => {
			callOrder.push("getUserMedia");
			return new Promise<MediaStream>((resolve) => {
				resolveStream = resolve;
			});
		});

		const adapter = new AudioCaptureAdapter();
		const start = adapter.start({ onChunk: () => {} }, { processingMode: "processed" });

		expect(callOrder).toEqual(["AudioContext", "getUserMedia"]);
		resolveStream(stream as unknown as MediaStream);
		await start;
		await adapter.stop();
		expect(track.stop).toHaveBeenCalledOnce();
	});

	it("pauses and resumes the current capture graph without forwarding chunks while paused", async () => {
		const env = createMockCaptureEnvironment();
		Object.defineProperty(navigator, "mediaDevices", {
			configurable: true,
			value: {
				getUserMedia: vi.fn().mockResolvedValue(env.mockStream),
				enumerateDevices: vi.fn().mockResolvedValue([]),
			},
		});

		const adapter = new AudioCaptureAdapter();
		const onChunk = vi.fn();
		await adapter.pause();
		await adapter.resume();
		await adapter.start({ onChunk }, { processingMode: "processed" });
		expect(adapter.isPaused()).toBe(false);

		const frame = { inputBuffer: { getChannelData: () => new Float32Array(2048).fill(0.2) } };
		env.getScriptProcessor()?.onaudioprocess?.(frame);
		const chunksBeforePause = onChunk.mock.calls.length;
		expect(chunksBeforePause).toBeGreaterThan(0);

		env.ctxInstance.suspend.mockRejectedValueOnce(new Error("Suspend failed"));
		await expect(adapter.pause()).rejects.toThrow("Suspend failed");
		expect(adapter.isPaused()).toBe(false);

		await adapter.pause();
		expect(adapter.isPaused()).toBe(true);
		await adapter.pause();
		expect(env.ctxInstance.suspend).toHaveBeenCalledTimes(2);
		env.getScriptProcessor()?.onaudioprocess?.(frame);
		expect(onChunk).toHaveBeenCalledTimes(chunksBeforePause);

		env.ctxInstance.state = "suspended";
		await adapter.resume();
		expect(adapter.isPaused()).toBe(false);
		expect(env.ctxInstance.resume).toHaveBeenCalledTimes(1);
		await adapter.resume();
		expect(env.ctxInstance.resume).toHaveBeenCalledTimes(1);
		env.getScriptProcessor()?.onaudioprocess?.(frame);
		expect(onChunk.mock.calls.length).toBeGreaterThan(chunksBeforePause);

		await adapter.stop();
		expect(adapter.isPaused()).toBe(false);
	});

	it("retries without deviceId when getUserMedia throws OverconstrainedError", async () => {
		const env = createMockCaptureEnvironment();
		const overconstrainedErr =
			typeof DOMException !== "undefined"
				? new DOMException("Missing device", "OverconstrainedError")
				: Object.assign(new Error("Missing device"), { name: "OverconstrainedError" });
		const getUserMedia = vi
			.fn()
			.mockRejectedValueOnce(overconstrainedErr)
			.mockResolvedValueOnce(env.mockStream);
		Object.defineProperty(navigator, "mediaDevices", {
			configurable: true,
			value: {
				getUserMedia,
				enumerateDevices: vi.fn().mockResolvedValue([]),
			},
		});

		const adapter = new AudioCaptureAdapter();
		await adapter.start({ onChunk: () => {} }, { deviceId: "stale-id", processingMode: "processed" });
		expect(adapter.isCapturing()).toBe(true);
		expect(getUserMedia).toHaveBeenCalledTimes(2);
		await adapter.stop();
		expect(adapter.isCapturing()).toBe(false);
	});

	it("notifies onInterrupted on track ended and AudioContext interrupted statechange", async () => {
		const env = createMockCaptureEnvironment();
		Object.defineProperty(navigator, "mediaDevices", {
			configurable: true,
			value: {
				getUserMedia: vi.fn().mockResolvedValue(env.mockStream),
				enumerateDevices: vi.fn().mockResolvedValue([]),
			},
		});

		const adapter = new AudioCaptureAdapter();
		const onInterrupted = vi.fn();
		await adapter.start({ onChunk: () => {}, onInterrupted }, { processingMode: "processed" });
		env.emitTrackEvent("ended");
		await Promise.resolve();
		expect(onInterrupted).toHaveBeenCalledTimes(1);

		await adapter.start({ onChunk: () => {}, onInterrupted }, { processingMode: "processed" });
		env.ctxInstance.state = "interrupted";
		env.emitCtxEvent("statechange");
		await Promise.resolve();
		expect(onInterrupted).toHaveBeenCalledTimes(2);
		await adapter.stop();
	});

	it("warns after double silent intervals across raw-to-processed fallback", async () => {
		const env = createMockCaptureEnvironment();
		const getUserMedia = vi.fn().mockResolvedValue(env.mockStream);
		Object.defineProperty(navigator, "mediaDevices", {
			configurable: true,
			value: {
				getUserMedia,
				enumerateDevices: vi.fn().mockResolvedValue([]),
			},
		});

		const adapter = new AudioCaptureAdapter();
		const onWarning = vi.fn();
		await adapter.start({ onChunk: () => {}, onWarning }, { processingMode: "raw" });

		const silentFrame = new Float32Array(2048);
		// Feed > 2 seconds of silence to trigger raw->processed reopen, then feed again
		for (let i = 0; i < 65; i++) {
			env.getScriptProcessor()?.onaudioprocess?.({
				inputBuffer: { getChannelData: () => silentFrame },
			});
		}
		// Allow reopenWithProcessedAudio async promise chain to settle
		await new Promise((r) => setTimeout(r, 15));

		for (let i = 0; i < 65; i++) {
			env.getScriptProcessor()?.onaudioprocess?.({
				inputBuffer: { getChannelData: () => silentFrame },
			});
		}
		await new Promise((r) => setTimeout(r, 15));

		expect(onWarning).toHaveBeenCalled();
		await adapter.stop();
	});

	it("lists audio input devices with fallback labels and handles enumeration errors", async () => {
		const adapter = new AudioCaptureAdapter();
		Object.defineProperty(navigator, "mediaDevices", {
			configurable: true,
			value: {
				enumerateDevices: vi.fn().mockResolvedValue([
					{ kind: "audioinput", deviceId: "m1", label: "" },
					{ kind: "audioinput", deviceId: "m2", label: "Built-in Mic" },
					{ kind: "videoinput", deviceId: "v1", label: "Camera" },
				]),
			},
		});
		const list = await adapter.listInputDevices();
		expect(list.length).toBe(2);
		expect(list[1]?.label).toBe("Built-in Mic");

		Object.defineProperty(navigator, "mediaDevices", {
			configurable: true,
			value: {
				enumerateDevices: vi.fn().mockRejectedValue(new Error("Permission blocked")),
			},
		});
		expect(await adapter.listInputDevices()).toEqual([]);

		Object.defineProperty(navigator, "mediaDevices", {
			configurable: true,
			value: undefined,
		});
		expect(await adapter.listInputDevices()).toEqual([]);
	});
});
