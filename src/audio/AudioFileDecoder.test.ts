import { describe, expect, it, vi } from "vitest";
import { Platform } from "obsidian";
import { encodePcmToWavBuffer } from "./Resampler";
import { decodeAudioBufferTo16kPcm } from "./AudioFileDecoder";

describe("AudioFileDecoder", () => {
	it("decodes standard WAV files directly without Web Audio", async () => {
		const wav = encodePcmToWavBuffer([new Float32Array([0.1, -0.2, 0.3, -0.4])], 16000);
		const pcm = await decodeAudioBufferTo16kPcm(wav, "wav");
		expect(pcm.length).toBe(4);
		expect(pcm[0]).toBeCloseTo(0.1, 3);
	});

	it("provides actionable error on iPadOS/iOS when OGG/OPUS decode fails", async () => {
		const prevIos = Platform.isIosApp;
		Platform.isIosApp = true;
		class FailDecodeCtx {
			state = "running";
			decodeAudioData = vi.fn().mockRejectedValue(new Error("EncodingError"));
			close = vi.fn().mockResolvedValue(undefined);
		}
		(window as any).AudioContext = FailDecodeCtx;

		try {
			await expect(decodeAudioBufferTo16kPcm(new ArrayBuffer(16), "ogg")).rejects.toThrow(
				/iPadOS\/iOS WebKit cannot natively decode \.ogg/
			);
		} finally {
			Platform.isIosApp = prevIos;
		}
	});

	it("decodes via AudioContext and falls back to manual downmix + resample when OfflineAudioContext is absent", async () => {
		const left = Float32Array.from([0.5, 0.5, -0.5, -0.5]);
		const right = Float32Array.from([0.5, 0.5, -0.5, -0.5]);
		class OkDecodeCtx {
			state = "running";
			decodeAudioData = vi.fn().mockResolvedValue({
				numberOfChannels: 2,
				sampleRate: 16000,
				duration: 4 / 16000,
				getChannelData: (ch: number) => (ch === 0 ? left : right),
			});
			close = vi.fn().mockResolvedValue(undefined);
		}
		(window as any).AudioContext = OkDecodeCtx;
		vi.stubGlobal("OfflineAudioContext", undefined);

		const pcm = await decodeAudioBufferTo16kPcm(new ArrayBuffer(8), "m4a");
		expect(pcm.length).toBe(4);
		expect(pcm[0]).toBeCloseTo(0.5, 4);
	});

	it("uses OfflineAudioContext resampling when available", async () => {
		const renderedChannel = Float32Array.from([0.25, -0.25]);
		class OkCtx {
			state = "running";
			decodeAudioData = vi.fn().mockResolvedValue({
				numberOfChannels: 1,
				sampleRate: 48000,
				duration: 2 / 16000,
			});
			close = vi.fn().mockResolvedValue(undefined);
		}
		class FakeOfflineCtx {
			destination = {};
			createBufferSource = vi.fn(() => ({ buffer: null, connect: vi.fn(), start: vi.fn() }));
			startRendering = vi.fn().mockResolvedValue({
				getChannelData: () => renderedChannel,
			});
		}
		(window as any).AudioContext = OkCtx;
		vi.stubGlobal("OfflineAudioContext", FakeOfflineCtx);

		const pcm = await decodeAudioBufferTo16kPcm(new ArrayBuffer(8), "mp3");
		expect(pcm).toEqual(renderedChannel);
	});

	it("falls back to Web Audio for compressed WAV and tolerates context-close failures", async () => {
		const channel = Float32Array.from([0.25, -0.25]);
		class FallbackDecodeCtx {
			state = "running";
			decodeAudioData = vi.fn().mockResolvedValue({
				numberOfChannels: 1,
				sampleRate: 16000,
				duration: 2 / 16000,
				getChannelData: () => channel,
			});
			close = vi.fn().mockRejectedValue(new Error("already closed"));
		}
		(window as any).AudioContext = FallbackDecodeCtx;
		vi.stubGlobal("OfflineAudioContext", undefined);

		const pcm = await decodeAudioBufferTo16kPcm(new ArrayBuffer(8), "wav");
		expect(pcm).toEqual(channel);
	});

	it("reports non-iOS decode errors without closing an already-closed context", async () => {
		const previousIos = Platform.isIosApp;
		const closeSpy = vi.fn();
		Platform.isIosApp = false;
		class ClosedDecodeCtx {
			state = "closed";
			decodeAudioData = vi.fn().mockRejectedValue(new Error("codec failure"));
			close = closeSpy;
		}
		(window as any).AudioContext = ClosedDecodeCtx;

		try {
			await expect(decodeAudioBufferTo16kPcm(new ArrayBuffer(8), "mp3")).rejects.toThrow(
				"Could not decode audio file (.mp3): codec failure"
			);
			expect(closeSpy).not.toHaveBeenCalled();
		} finally {
			Platform.isIosApp = previousIos;
			vi.unstubAllGlobals();
		}
	});

	it("falls back to manual resampling if OfflineAudioContext rendering fails", async () => {
		const channel = Float32Array.from([0.5, 0.5, -0.5, -0.5]);
		class OkDecodeCtx {
			state = "running";
			decodeAudioData = vi.fn().mockResolvedValue({
				numberOfChannels: 1,
				sampleRate: 16000,
				duration: 4 / 16000,
				getChannelData: () => channel,
			});
			close = vi.fn().mockResolvedValue(undefined);
		}
		class FailedOfflineCtx {
			destination = {};
			createBufferSource = vi.fn(() => ({ buffer: null, connect: vi.fn(), start: vi.fn() }));
			startRendering = vi.fn().mockRejectedValue(new Error("render failed"));
		}
		(window as any).AudioContext = OkDecodeCtx;
		vi.stubGlobal("OfflineAudioContext", FailedOfflineCtx);

		const pcm = await decodeAudioBufferTo16kPcm(new ArrayBuffer(8), "m4a");
		expect(pcm).toEqual(channel);
	});
});


describe("AudioFileDecoder branch coverage", () => {
	function makeWavBytes(options: {
		channels?: number;
		sampleRate?: number;
		audioFormat?: number;
		bitsPerSample?: number;
		samplesPerChannel?: number;
	}): ArrayBuffer {
		const channels = options.channels ?? 1;
		const sampleRate = options.sampleRate ?? 16000;
		const audioFormat = options.audioFormat ?? 1;
		const bitsPerSample = options.bitsPerSample ?? 16;
		const samplesPerChannel = options.samplesPerChannel ?? 160;
		const dataSize = samplesPerChannel * channels * (bitsPerSample / 8);
		const buf = new ArrayBuffer(44 + dataSize);
		const view = new DataView(buf);
		const writeTag = (off: number, tag: string) => {
			for (let i = 0; i < 4; i++) view.setUint8(off + i, tag.charCodeAt(i));
		};
		writeTag(0, "RIFF");
		view.setUint32(4, 36 + dataSize, true);
		writeTag(8, "WAVE");
		writeTag(12, "fmt ");
		view.setUint32(16, 16, true);
		view.setUint16(20, audioFormat, true);
		view.setUint16(22, channels, true);
		view.setUint32(24, sampleRate, true);
		view.setUint32(28, (sampleRate * channels * bitsPerSample) / 8, true);
		view.setUint16(32, (channels * bitsPerSample) / 8, true);
		view.setUint16(34, bitsPerSample, true);
		writeTag(36, "data");
		view.setUint32(40, dataSize, true);
		for (let i = 0; i < samplesPerChannel * channels; i++) {
			if (bitsPerSample === 16) {
				view.setInt16(44 + i * 2, i % 2 === 0 ? 16384 : -8192, true);
			} else if (bitsPerSample === 24) {
				const off = 44 + i * 3;
				view.setUint8(off, 0);
				view.setUint8(off + 1, 0);
				view.setUint8(off + 2, i % 2 === 0 ? 0x40 : 0xc0);
			} else if (bitsPerSample === 32 && audioFormat === 3) {
				view.setFloat32(44 + i * 4, i % 2 === 0 ? 0.5 : -0.25, true);
			}
		}
		return buf;
	}

	it("decodes stereo WAV (16-bit, 24-bit, and float32) to mono 16kHz PCM and rejects corrupt WAV", async () => {
		const stereoBuf = makeWavBytes({ channels: 2, sampleRate: 48000, samplesPerChannel: 480 });
		const pcm = await decodeAudioBufferTo16kPcm(stereoBuf, "wav");
		expect(pcm.length).toBeGreaterThan(100);
		expect(pcm.length).toBeLessThan(200);

		const wav24 = makeWavBytes({
			channels: 1,
			sampleRate: 16000,
			audioFormat: 1,
			bitsPerSample: 24,
			samplesPerChannel: 80,
		});
		const pcm24 = await decodeAudioBufferTo16kPcm(wav24, "wav");
		expect(pcm24.length).toBe(80);

		const floatWav = makeWavBytes({
			channels: 2,
			sampleRate: 16000,
			audioFormat: 3,
			bitsPerSample: 32,
			samplesPerChannel: 160,
		});
		const floatPcm = await decodeAudioBufferTo16kPcm(floatWav, "wav");
		expect(floatPcm.length).toBe(160);

		vi.stubGlobal("AudioContext", undefined);
		Object.defineProperty(window, "AudioContext", {
			configurable: true,
			writable: true,
			value: undefined,
		});

		const badRiff = new TextEncoder().encode("NOTARIFFHEADERATALL").buffer;
		await expect(decodeAudioBufferTo16kPcm(badRiff, "wav")).rejects.toThrow();

		const nonPcmWav = makeWavBytes({ audioFormat: 6, bitsPerSample: 8, samplesPerChannel: 40 });
		await expect(decodeAudioBufferTo16kPcm(nonPcmWav, "wav")).rejects.toThrow();

		const mp3WithoutCtx = new Uint8Array([0xff, 0xfb, 0x90, 0x00]).buffer;
		await expect(decodeAudioBufferTo16kPcm(mp3WithoutCtx, "mp3")).rejects.toThrow();
		vi.unstubAllGlobals();
	});
});
