import { describe, expect, it } from "vitest";
import {
	computeAudioMeter,
	decodeWavBufferTo16k,
	downmixToMono,
	encodePcmToWavBuffer,
	extractSpeechFrames16k,
	resampleTo16k,
	StreamingResampler16k,
	TINYASR_CHUNK_SAMPLES,
	TINYASR_SAMPLE_RATE,
} from "./Resampler";

describe("Resampler & Audio Utilities", () => {
	it("resamples 48 kHz mono sine wave to 16 kHz in 640-sample chunks", () => {
		const resampler = new StreamingResampler16k(48000);
		// 100 ms at 48 kHz = 4800 samples -> ~1600 samples at 16 kHz -> two 640-sample chunks + tail
		const input = new Float32Array(4800);
		for (let i = 0; i < input.length; i++) {
			input[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.5;
		}
		const chunks = resampler.push(input);
		expect(chunks.length).toBe(2);
		for (const c of chunks) {
			expect(c.length).toBe(TINYASR_CHUNK_SAMPLES);
		}
		const tail = resampler.flush();
		expect(tail).not.toBeNull();
		expect(tail!.length).toBeGreaterThan(200);
	});

	it("handles 16 kHz one-shot resample and downmixes stereo", () => {
		const left = Float32Array.from([0.4, 0.8, -0.4]);
		const right = Float32Array.from([0.2, 0.4, 0.0]);
		const mono = downmixToMono([left, right]);
		expect(mono[0]).toBeCloseTo(0.3, 5);
		expect(mono[1]).toBeCloseTo(0.6, 5);
		expect(mono[2]).toBeCloseTo(-0.2, 5);

		const same = resampleTo16k(mono, TINYASR_SAMPLE_RATE);
		expect(same.length).toBe(3);
		expect(same[1]).toBeCloseTo(0.6, 5);
	});

	it("computes accurate peak, RMS, and dBFS meter stats", () => {
		expect(computeAudioMeter(new Float32Array(0)).dbFs).toBe(-120);
		const tone = Float32Array.from([0.5, -0.5, 0.5, -0.5]);
		const meter = computeAudioMeter(tone);
		expect(meter.peak).toBeCloseTo(0.5, 5);
		expect(meter.rms).toBeCloseTo(0.5, 5);
		expect(meter.dbFs).toBeCloseTo(20 * Math.log10(0.5), 3);
	});

	it("extracts speech frames above noise floor while dropping silence", () => {
		const audio = new Float32Array(16000 * 2); // 2 seconds: 0.5s silence, 1s speech, 0.5s silence
		for (let i = 8000; i < 24000; i++) {
			audio[i] = 0.25 * Math.sin((2 * Math.PI * 300 * i) / 16000);
		}
		const speech = extractSpeechFrames16k(audio);
		expect(speech.length).toBeGreaterThan(14000);
		expect(speech.length).toBeLessThan(audio.length);
	});

	it("encodes 16-bit PCM WAV and round-trips through decodeWavBufferTo16k", () => {
		const source = new Float32Array(1600);
		for (let i = 0; i < source.length; i++) {
			source[i] = Math.sin((2 * Math.PI * 220 * i) / 16000) * 0.4;
		}
		const wavBuf = encodePcmToWavBuffer([source.subarray(0, 800), source.subarray(800)], 16000);
		const decoded = decodeWavBufferTo16k(wavBuf);
		expect(decoded.length).toBe(1600);
		for (let i = 0; i < decoded.length; i++) {
			expect(decoded[i]).toBeCloseTo(source[i]!, 3);
		}
	});

	it("decodes 8-bit, 24-bit, 32-bit PCM and IEEE float WAV buffers and rejects invalid headers", () => {
		const makeWav = (audioFormat: number, bits: number, writeSamples: (v: DataView, off: number) => void, dataBytes: number) => {
			const buf = new ArrayBuffer(44 + dataBytes);
			const v = new DataView(buf);
			[..."RIFF"].forEach((c, i) => v.setUint8(i, c.charCodeAt(0)));
			v.setUint32(4, 36 + dataBytes, true);
			[..."WAVEfmt "].forEach((c, i) => v.setUint8(8 + i, c.charCodeAt(0)));
			v.setUint32(16, 16, true);
			v.setUint16(20, audioFormat, true);
			v.setUint16(22, 1, true);
			v.setUint32(24, 16000, true);
			v.setUint32(28, (16000 * bits) / 8, true);
			v.setUint16(32, bits / 8, true);
			v.setUint16(34, bits, true);
			[..."data"].forEach((c, i) => v.setUint8(36 + i, c.charCodeAt(0)));
			v.setUint32(40, dataBytes, true);
			writeSamples(v, 44);
			return buf;
		};

		// 8-bit PCM
		const w8 = makeWav(1, 8, (v, o) => { v.setUint8(o, 192); v.setUint8(o + 1, 64); }, 2);
		expect(decodeWavBufferTo16k(w8)[0]).toBeCloseTo(0.5, 2);

		// 24-bit PCM
		const w24 = makeWav(1, 24, (v, o) => {
			v.setUint8(o, 0); v.setUint8(o + 1, 0); v.setUint8(o + 2, 0x40);
		}, 3);
		expect(decodeWavBufferTo16k(w24)[0]).toBeCloseTo(0.5, 2);

		// 32-bit IEEE float
		const w32f = makeWav(3, 32, (v, o) => v.setFloat32(o, -0.25, true), 4);
		expect(decodeWavBufferTo16k(w32f)[0]).toBeCloseTo(-0.25, 4);

		// 32-bit PCM int
		const w32i = makeWav(1, 32, (v, o) => v.setInt32(o, 1073741824, true), 4);
		expect(decodeWavBufferTo16k(w32i)[0]).toBeCloseTo(0.5, 3);

		expect(() => decodeWavBufferTo16k(new ArrayBuffer(10))).toThrow(/too short/);
		expect(() => decodeWavBufferTo16k(new ArrayBuffer(44))).toThrow(/Invalid RIFF/);
	});
});
