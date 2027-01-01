import type { AudioMeterSample, AudioProcessingMode } from "@/types";
import { computeAudioMeter, StreamingResampler16k, TINYASR_SAMPLE_RATE } from "./Resampler";
import { uint8ArrayToBase64 } from "@/utils/gzip";

export interface AudioCaptureCallbacks {
	onChunk: (pcm16k: Float32Array) => void;
	onMeter?: (meter: AudioMeterSample) => void;
	onWarning?: (message: string) => void;
	onInterrupted?: (reason: string) => void;
}

export interface AudioCaptureOptions {
	deviceId?: string;
	processingMode?: AudioProcessingMode;
}

export interface MicrophoneDeviceInfo {
	deviceId: string;
	label: string;
}

/**
 * Generates TinyASR's 3-tap anti-aliased 16 kHz resampler AudioWorkletProcessor code.
 */
const WORKLET_PROCESSOR_CODE = `
class TinyAsrMicProcessor extends AudioWorkletProcessor {
	constructor() {
		super();
		this.r = sampleRate / 16000;
		this.t = 0;
		this.p = 0;
		this.q = 0;
		this.o = [];
	}
	process(inputs) {
		const input = inputs[0];
		if (!input || !input.length || !input[0]) return true;
		const c = input[0];
		const r = this.r;
		const n = c.length;
		const x = new Float32Array(n);
		for (let j = 0; j < n; j++) {
			const a = j > 0 ? c[j - 1] : this.p;
			const b = c[j];
			const d = j + 1 < n ? c[j + 1] : c[j];
			x[j] = r >= 2 ? (a + b + d) / 3 : b;
		}
		let t = this.t;
		while (t < n - 1) {
			const k = Math.floor(t);
			const f = t - k;
			const a = k < 0 ? this.q : x[k];
			this.o.push(a + (x[k + 1] - a) * f);
			t += r;
		}
		this.t = t - n;
		this.p = c[n - 1];
		this.q = x[n - 1];
		if (this.o.length >= 640) {
			const out = Float32Array.from(this.o.splice(0, 640));
			this.port.postMessage(out, [out.buffer]);
		}
		return true;
	}
}
registerProcessor("liber-voice-mic-processor", TinyAsrMicProcessor);
`;

/**
 * Cross-platform microphone audio capture adapter supporting:
 * - Linux/macOS/Windows Electron Desktop
 * - Android Chromium WebView
 * - iPadOS/iOS WKWebView (Blob URL -> Base64 Data URI AudioWorklet -> ScriptProcessorNode fallback)
 */
export class AudioCaptureAdapter {
	private stream: MediaStream | null = null;
	private audioContext: AudioContext | null = null;
	private sourceNode: MediaStreamAudioSourceNode | null = null;
	private workletNode: AudioWorkletNode | null = null;
	private scriptNode: AudioNode | null = null;
	private silentGainNode: GainNode | null = null;
	private resampler: StreamingResampler16k | null = null;
	private callbacks: AudioCaptureCallbacks | null = null;
	private active = false;
	private paused = false;
	private trackEndedListeners: Array<() => void> = [];

	// Silent-input auto-recovery tracking
	private heardSamples = 0;
	private maxPeakSeen = 0;
	private usingRawConstraints = true;
	private warnedSilent = false;
	private currentOptions: AudioCaptureOptions = {};

	/** Lists available audio input devices (labels may require prior mic permission on mobile). */
	async listInputDevices(): Promise<MicrophoneDeviceInfo[]> {
		if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) {
			return [];
		}
		try {
			const devices = await navigator.mediaDevices.enumerateDevices();
			return devices
				.filter((d) => d.kind === "audioinput")
				.map((d, idx) => ({
					deviceId: d.deviceId || "default",
					label: d.label || `Microphone ${idx + 1}`,
				}));
		} catch {
			return [];
		}
	}

	isCapturing(): boolean {
		return this.active;
	}

	isPaused(): boolean {
		return this.active && this.paused;
	}

	/** Suspends audio processing without ending the stream or flushing the current session. */
	async pause(): Promise<void> {
		if (!this.active || this.paused) return;
		this.paused = true;
		try {
			if (this.audioContext?.state === "running") {
				await this.audioContext.suspend();
			}
		} catch (error) {
			this.paused = false;
			throw error;
		}
	}

	/** Resumes the existing audio graph so dictation continues in the same engine session. */
	async resume(): Promise<void> {
		if (!this.active || !this.paused) return;
		if (this.audioContext?.state === "suspended") {
			await this.audioContext.resume();
		}
		this.paused = false;
	}

	/**
	 * Starts microphone capture immediately from a user gesture.
	 * Preserves synchronous AudioContext creation & getUserMedia invocation for iPadOS/iOS WKWebView.
	 */
	async start(callbacks: AudioCaptureCallbacks, options: AudioCaptureOptions = {}): Promise<void> {
		if (this.active) {
			await this.stop();
		}

		if (typeof navigator === "undefined" || typeof navigator.mediaDevices?.getUserMedia !== "function") {
			throw new Error(
				"Microphone capture (navigator.mediaDevices.getUserMedia) is unavailable in this environment."
			);
		}

		const AudioCtx =
			window.AudioContext ??
			(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!AudioCtx) {
			throw new Error("Web Audio API (AudioContext) is unavailable.");
		}

		this.callbacks = callbacks;
		this.paused = false;
		this.currentOptions = options;
		this.heardSamples = 0;
		this.maxPeakSeen = 0;
		this.warnedSilent = false;

		const processingMode = options.processingMode ?? "auto";
		this.usingRawConstraints = processingMode === "raw" || processingMode === "auto";

		// Create AudioContext synchronously during user gesture for iPadOS/iOS WebKit compatibility
		const ctx = new AudioCtx();
		this.audioContext = ctx;

		try {
			const stream = await this.openMediaStream(this.usingRawConstraints, options.deviceId);
			this.stream = stream;
			if (ctx.state === "suspended") {
				await ctx.resume();
			}
			await this.attachAudioGraph(ctx, stream);
			this.attachStreamLifecycleListeners(ctx, stream);
			this.active = true;
		} catch (error) {
			await this.teardownAudioResources();
			throw this.formatMicrophoneError(error);
		}
	}

	/** Stops capture, flushes any trailing resampler samples, and releases hardware resources. */
	async stop(): Promise<void> {
		const wasActive = this.active;
		this.active = false;
		this.paused = false;

		if (wasActive && this.resampler && this.callbacks) {
			const tail = this.resampler.flush();
			if (tail && tail.length > 0) {
				this.callbacks.onChunk(tail);
			}
		}

		await this.teardownAudioResources();
		this.callbacks = null;
	}

	private async openMediaStream(raw: boolean, deviceId?: string): Promise<MediaStream> {
		const baseAudio: MediaTrackConstraints = raw
			? {
					echoCancellation: false,
					noiseSuppression: false,
					autoGainControl: false,
					channelCount: 1,
				}
			: {
					echoCancellation: true,
					noiseSuppression: true,
					autoGainControl: true,
					channelCount: 1,
				};

		if (deviceId && deviceId !== "default") {
			baseAudio.deviceId = { exact: deviceId };
		}

		try {
			return await navigator.mediaDevices.getUserMedia({ audio: baseAudio });
		} catch (err) {
			// If exact deviceId or raw constraints are rejected on mobile WebView, retry with basic { audio: true }
			if (
				err instanceof DOMException &&
				(err.name === "OverconstrainedError" || err.name === "ConstraintNotSatisfiedError")
			) {
				return await navigator.mediaDevices.getUserMedia({ audio: true });
			}
			throw err;
		}
	}

	private async attachAudioGraph(ctx: AudioContext, stream: MediaStream): Promise<void> {
		const src = ctx.createMediaStreamSource(stream);
		this.sourceNode = src;

		if (typeof AudioWorkletNode !== "undefined" && ctx.audioWorklet) {
			const workletLoaded = await this.loadWorkletWithFallback(ctx);
			if (workletLoaded) {
				const node = new AudioWorkletNode(ctx, "liber-voice-mic-processor");
				node.port.onmessage = (ev: MessageEvent<Float32Array>) => {
					if (this.active && ev.data instanceof Float32Array) {
						this.handlePcm16kChunk(ev.data);
					}
				};
				src.connect(node);
				this.workletNode = node;
				return;
			}
		}

		// Universal ScriptProcessorNode fallback (older WKWebView / strict CSP schemes)
		interface LegacyScriptNode extends AudioNode {
			onaudioprocess: ((ev: { inputBuffer: AudioBuffer }) => void) | null;
		}
		interface LegacyScriptCtx {
			createScriptProcessor?: (bufSize: number, inCh: number, outCh: number) => LegacyScriptNode;
		}
		const legacyCtx = ctx as unknown as LegacyScriptCtx;
		if (typeof legacyCtx.createScriptProcessor === "function") {
			const resampler = new StreamingResampler16k(ctx.sampleRate);
			this.resampler = resampler;
			const bufferSize = 2048;
			const script = legacyCtx.createScriptProcessor(bufferSize, 1, 1);
			// Connect through zero-gain node so WebKit keeps firing onaudioprocess without feedback
			const zeroGain = ctx.createGain();
			zeroGain.gain.value = 0;

			script.onaudioprocess = (ev) => {
				if (!this.active) return;
				const input = ev.inputBuffer.getChannelData(0);
				if (!input || input.length === 0) return;
				const chunks = resampler.push(input);
				for (const chunk of chunks) {
					this.handlePcm16kChunk(chunk);
				}
			};

			src.connect(script);
			script.connect(zeroGain);
			zeroGain.connect(ctx.destination);
			this.scriptNode = script;
			this.silentGainNode = zeroGain;
			return;
		}

		throw new Error("Neither AudioWorklet nor ScriptProcessorNode is supported for microphone capture.");
	}

	/**
	 * Loads AudioWorkletProcessor via Blob URL first, falling back to Base64 Data URI
	 * for WKWebView / Capacitor environments that restrict blob: worklet URLs.
	 */
	private async loadWorkletWithFallback(ctx: AudioContext): Promise<boolean> {
		const blobUrl = URL.createObjectURL(
			new Blob([WORKLET_PROCESSOR_CODE], { type: "text/javascript" })
		);
		try {
			await ctx.audioWorklet.addModule(blobUrl);
			return true;
		} catch {
			// Fall back to Data URI for iOS/iPadOS WKWebView
			try {
				const bytes = new TextEncoder().encode(WORKLET_PROCESSOR_CODE);
				const dataUri = `data:text/javascript;base64,${uint8ArrayToBase64(bytes)}`;
				await ctx.audioWorklet.addModule(dataUri);
				return true;
			} catch {
				return false;
			}
		} finally {
			URL.revokeObjectURL(blobUrl);
		}
	}

	private handlePcm16kChunk(chunk: Float32Array): void {
		if (!this.active || this.paused) return;
		const meter = computeAudioMeter(chunk);
		this.maxPeakSeen = Math.max(this.maxPeakSeen, meter.peak);
		this.heardSamples += chunk.length;

		this.callbacks?.onMeter?.(meter);
		this.callbacks?.onChunk(chunk);

		// Auto-recover if raw mode returns near-zero silence for 2 seconds (common on some Linux/Android mixers)
		const processingMode = this.currentOptions.processingMode ?? "auto";
		if (this.heardSamples >= 2 * TINYASR_SAMPLE_RATE && this.maxPeakSeen < 0.001) {
			if (processingMode === "auto" && this.usingRawConstraints) {
				this.usingRawConstraints = false;
				this.heardSamples = 0;
				void this.reopenWithProcessedAudio();
			} else if (!this.warnedSilent) {
				this.warnedSilent = true;
				const track = this.stream?.getAudioTracks()[0];
				const label = track?.label || "default";
				const rate = track?.getSettings?.().sampleRate ?? this.audioContext?.sampleRate ?? 0;
				const peakInfo = this.maxPeakSeen > 0 ? `${meter.dbFs.toFixed(0)} dBFS` : "0 (muted)";
				this.callbacks?.onWarning?.(
					`No audio signal detected from microphone "${label}" (${rate} Hz, peak ${peakInfo}). Check input selection or OS mute.`
				);
			}
		}
	}

	private async reopenWithProcessedAudio(): Promise<void> {
		if (!this.active || !this.callbacks) return;
		const savedCallbacks = this.callbacks;
		const savedOptions = this.currentOptions;
		try {
			await this.teardownAudioResources();
			const AudioCtx =
				window.AudioContext ??
				(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
			if (!AudioCtx) return;
			const ctx = new AudioCtx();
			this.audioContext = ctx;
			const stream = await this.openMediaStream(false, savedOptions.deviceId);
			this.stream = stream;
			if (ctx.state === "suspended") {
				await ctx.resume();
			}
			await this.attachAudioGraph(ctx, stream);
			this.attachStreamLifecycleListeners(ctx, stream);
			savedCallbacks.onWarning?.("Switched microphone to browser audio processing mode to recover signal.");
		} catch (error) {
			savedCallbacks.onInterrupted?.(
				`Failed to reopen microphone: ${error instanceof Error ? error.message : String(error)}`
			);
		}
	}

	private attachStreamLifecycleListeners(ctx: AudioContext, stream: MediaStream): void {
		for (const track of stream.getAudioTracks()) {
			const onEnded = () => {
				if (this.active) {
					this.callbacks?.onInterrupted?.("Microphone stream ended by operating system.");
				}
			};
			track.addEventListener("ended", onEnded);
			this.trackEndedListeners.push(() => track.removeEventListener("ended", onEnded));
		}

		const onStateChange = () => {
			if (this.active && (ctx.state as string) === "interrupted") {
				this.callbacks?.onInterrupted?.("Audio session interrupted by operating system.");
			}
		};
		ctx.addEventListener("statechange", onStateChange);
		this.trackEndedListeners.push(() => ctx.removeEventListener("statechange", onStateChange));
	}

	private async teardownAudioResources(): Promise<void> {
		for (const remove of this.trackEndedListeners) {
			remove();
		}
		this.trackEndedListeners = [];

		if (this.workletNode) {
			try {
				this.workletNode.port.onmessage = null;
				this.workletNode.disconnect();
			} catch {
				// Ignore disconnect error
			}
			this.workletNode = null;
		}
		if (this.scriptNode) {
			try {
				(this.scriptNode as AudioNode & { onaudioprocess?: unknown }).onaudioprocess = null;
				this.scriptNode.disconnect();
			} catch {
				// Ignore disconnect error
			}
			this.scriptNode = null;
		}
		if (this.silentGainNode) {
			try {
				this.silentGainNode.disconnect();
			} catch {
				// Ignore disconnect error
			}
			this.silentGainNode = null;
		}
		if (this.sourceNode) {
			try {
				this.sourceNode.disconnect();
			} catch {
				// Ignore disconnect error
			}
			this.sourceNode = null;
		}
		if (this.stream) {
			for (const track of this.stream.getTracks()) {
				try {
					track.stop();
				} catch {
					// Ignore track stop error
				}
			}
			this.stream = null;
		}
		if (this.audioContext) {
			const ctx = this.audioContext;
			this.audioContext = null;
			try {
				if (ctx.state !== "closed") {
					await ctx.close();
				}
			} catch {
				// Ignore close error
			}
		}
		this.resampler = null;
	}

	private formatMicrophoneError(error: unknown): Error {
		if (error instanceof DOMException) {
			if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
				return new Error(
					"Microphone permission was denied. Enable Microphone permission for Obsidian in your system Settings."
				);
			}
			if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
				return new Error("No microphone input device was found.");
			}
			if (error.name === "NotReadableError" || error.name === "TrackStartError") {
				return new Error("Microphone is busy or could not be opened by the operating system.");
			}
		}
		return error instanceof Error ? error : new Error(String(error));
	}
}
