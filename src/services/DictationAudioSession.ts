import type { AudioCaptureCallbacks, AudioCaptureOptions } from "@/audio";
import type { TinyAsrEngine } from "@/inference";
import type { TinyAsrEvent } from "@/types";

interface AudioCaptureLifecycle {
	start(callbacks: AudioCaptureCallbacks, options?: AudioCaptureOptions): Promise<void>;
	stop(): Promise<void>;
	pause(): Promise<void>;
	resume(): Promise<void>;
}

type StreamingEngine = Pick<TinyAsrEngine, "pushAudio">;

/**
 * Owns microphone-session audio buffers and serializes chunks through TinyASR.
 * UI state, editor synchronization, and session finalization remain in the controller.
 */
export class DictationAudioSession {
	private active = false;
	private engineReady = false;
	private recordedChunks: Float32Array[] = [];
	private recordedSampleCount = 0;
	private preSessionBuffer: Float32Array[] = [];
	private pushChain: Promise<void> = Promise.resolve();

	constructor(
		private readonly capture: AudioCaptureLifecycle,
		private readonly engine: StreamingEngine,
		private readonly applyEvents: (events: readonly TinyAsrEvent[]) => void,
		private readonly onPushError: (error: unknown) => void = (error) =>
			console.error("Audio push error:", error)
	) {}

	begin(): void {
		this.active = true;
		this.engineReady = false;
		this.recordedChunks = [];
		this.recordedSampleCount = 0;
		this.preSessionBuffer = [];
		this.pushChain = Promise.resolve();
	}

	isActive(): boolean {
		return this.active;
	}

	isEngineReady(): boolean {
		return this.engineReady;
	}

	getRecordedChunks(): readonly Float32Array[] {
		return this.recordedChunks;
	}

	getRecordedSampleCount(): number {
		return this.recordedSampleCount;
	}

	async startCapture(callbacks: AudioCaptureCallbacks, options: AudioCaptureOptions): Promise<void> {
		await this.capture.start(callbacks, options);
	}

	acceptChunk(pcm16k: Float32Array): boolean {
		if (!this.active) return false;
		this.recordedChunks.push(pcm16k.slice());
		this.recordedSampleCount += pcm16k.length;
		if (!this.engineReady) {
			this.preSessionBuffer.push(pcm16k.slice());
			return true;
		}
		this.enqueueAudioPush(pcm16k);
		return true;
	}

	markEngineReady(): void {
		this.engineReady = true;
		for (const chunk of this.preSessionBuffer.splice(0)) {
			this.enqueueAudioPush(chunk);
		}
	}

	markEngineFinished(): void {
		this.engineReady = false;
	}

	clearRecordedAudio(): void {
		this.recordedChunks = [];
		this.recordedSampleCount = 0;
	}

	deactivate(): void {
		this.active = false;
	}

	async pauseCapture(): Promise<void> {
		await this.capture.pause();
	}

	async resumeCapture(): Promise<void> {
		await this.capture.resume();
	}

	async stopCapture(): Promise<void> {
		await this.capture.stop();
	}

	async drainAudioPushes(): Promise<void> {
		await this.pushChain;
	}

	private enqueueAudioPush(pcm16k: Float32Array): void {
		this.pushChain = this.pushChain
			.then(async () => {
				if (!this.engineReady) return;
				const events = await this.engine.pushAudio(pcm16k);
				this.applyEvents(events);
			})
			.catch(this.onPushError);
	}
}
