import type { AudioMeterSample } from "@/types";

export const TINYASR_SAMPLE_RATE = 16000;
export const TINYASR_CHUNK_SAMPLES = 640; // 40 ms at 16 kHz

/**
 * Pure TypeScript 3-tap anti-aliased linear resampler matching TinyASR's browser worklet.
 * Stateful across sequential audio callbacks so boundaries remain sample-continuous.
 */
export class StreamingResampler16k {
	private readonly ratio: number;
	private phase: number = 0;
	private prevRaw: number = 0;
	private prevFiltered: number = 0;
	private pending: number[] = [];

	constructor(inputSampleRate: number) {
		if (!Number.isFinite(inputSampleRate) || inputSampleRate <= 0) {
			throw new RangeError(`Invalid input sample rate: ${inputSampleRate}`);
		}
		this.ratio = inputSampleRate / TINYASR_SAMPLE_RATE;
	}

	/**
	 * Pushes a block of mono float samples at `inputSampleRate` and returns
	 * zero or more fixed 640-sample (40 ms) 16 kHz Float32Array chunks.
	 */
	push(input: Float32Array): Float32Array[] {
		const n = input.length;
		if (n === 0) return [];

		const filtered = new Float32Array(n);
		for (let j = 0; j < n; j++) {
			const prev = j > 0 ? (input[j - 1] ?? 0) : this.prevRaw;
			const curr = input[j] ?? 0;
			const next = j + 1 < n ? (input[j + 1] ?? curr) : curr;
			filtered[j] = this.ratio >= 2 ? (prev + curr + next) / 3 : curr;
		}

		let t = this.phase;
		while (t < n - 1) {
			const k = Math.floor(t);
			const frac = t - k;
			const a = k < 0 ? this.prevFiltered : (filtered[k] ?? 0);
			const b = filtered[k + 1] ?? a;
			this.pending.push(a + (b - a) * frac);
			t += this.ratio;
		}

		this.phase = t - n;
		this.prevRaw = input[n - 1] ?? 0;
		this.prevFiltered = filtered[n - 1] ?? 0;

		const chunks: Float32Array[] = [];
		while (this.pending.length >= TINYASR_CHUNK_SAMPLES) {
			const slice = this.pending.splice(0, TINYASR_CHUNK_SAMPLES);
			chunks.push(Float32Array.from(slice));
		}
		return chunks;
	}

	/** Flushes remaining buffered samples (fewer than 640 samples) at end of recording. */
	flush(): Float32Array | null {
		if (this.pending.length === 0) return null;
		const out = Float32Array.from(this.pending);
		this.pending = [];
		return out;
	}
}

/**
 * Downmixes multi-channel planar audio buffers into a single mono Float32Array.
 */
export function downmixToMono(channels: readonly Float32Array[]): Float32Array {
	if (channels.length === 0) return new Float32Array(0);
	const first = channels[0];
	if (!first) return new Float32Array(0);
	if (channels.length === 1) return first;

	const len = first.length;
	const mono = new Float32Array(len);
	const scale = 1 / channels.length;
	for (let ch = 0; ch < channels.length; ch++) {
		const buf = channels[ch];
		if (!buf) continue;
		for (let i = 0; i < len; i++) {
			mono[i] = (mono[i] ?? 0) + (buf[i] ?? 0) * scale;
		}
	}
	return mono;
}

/**
 * One-shot resample of arbitrary-rate mono PCM to 16 kHz mono Float32Array.
 */
export function resampleTo16k(input: Float32Array, inputSampleRate: number): Float32Array {
	if (input.length === 0) return new Float32Array(0);
	if (inputSampleRate === TINYASR_SAMPLE_RATE) return input.slice();
	const resampler = new StreamingResampler16k(inputSampleRate);
	const chunks = resampler.push(input);
	const tail = resampler.flush();
	if (tail) chunks.push(tail);
	return concatFloat32Arrays(chunks);
}

/**
 * Concatenates Float32Array segments cleanly.
 */
export function concatFloat32Arrays(chunks: readonly Float32Array[]): Float32Array {
	let total = 0;
	for (const c of chunks) total += c.length;
	const out = new Float32Array(total);
	let offset = 0;
	for (const c of chunks) {
		out.set(c, offset);
		offset += c.length;
	}
	return out;
}

/**
 * Computes peak, RMS, and dBFS audio meter statistics for a PCM buffer.
 */
export function computeAudioMeter(samples: Float32Array): AudioMeterSample {
	if (samples.length === 0) {
		return { peak: 0, rms: 0, dbFs: -120 };
	}
	let peak = 0;
	let sumSq = 0;
	for (let i = 0; i < samples.length; i++) {
		const v = samples[i] ?? 0;
		const abs = v < 0 ? -v : v;
		if (abs > peak) peak = abs;
		sumSq += v * v;
	}
	const rms = Math.sqrt(sumSq / samples.length);
	const dbFs = peak > 1e-6 ? 20 * Math.log10(peak) : -120;
	return { peak, rms, dbFs };
}

/**
 * Extracts active speech frames above adaptive noise floor (+12 dB above 10th percentile, min -55 dBFS)
 * with 200 ms padding around speech, matching TinyASR's tinylid speech filter.
 */
export function extractSpeechFrames16k(audio: Float32Array): Float32Array {
	const hop = 480; // 30 ms at 16 kHz
	const numFrames = Math.floor(audio.length / hop);
	if (numFrames === 0) return new Float32Array(0);

	const db = new Float32Array(numFrames);
	for (let f = 0; f < numFrames; f++) {
		let energy = 0;
		const start = f * hop;
		for (let i = start; i < start + hop; i++) {
			const s = audio[i] ?? 0;
			energy += s * s;
		}
		db[f] = 10 * Math.log10(energy / hop + 1e-12);
	}

	const sorted = Float32Array.from(db).sort();
	const floorDb = sorted[Math.floor(numFrames * 0.1)] ?? -60;
	const threshold = Math.max(Math.min(floorDb, -35) + 12, -55);
	const padFrames = Math.round(0.2 / 0.03);
	const keep = new Uint8Array(numFrames);

	for (let f = 0; f < numFrames; f++) {
		if ((db[f] ?? -120) > threshold) {
			const lo = Math.max(0, f - padFrames);
			const hi = Math.min(numFrames - 1, f + padFrames);
			for (let g = lo; g <= hi; g++) keep[g] = 1;
		}
	}

	let keptCount = 0;
	for (let f = 0; f < numFrames; f++) {
		if (keep[f]) keptCount++;
	}
	const out = new Float32Array(keptCount * hop);
	let offset = 0;
	for (let f = 0; f < numFrames; f++) {
		if (keep[f]) {
			out.set(audio.subarray(f * hop, (f + 1) * hop), offset);
			offset += hop;
		}
	}
	return out;
}

/**
 * Encodes 16 kHz mono Float32Array chunks into a standard 16-bit PCM RIFF WAV ArrayBuffer.
 */
export function encodePcmToWavBuffer(
	chunks: readonly Float32Array[],
	sampleRate = TINYASR_SAMPLE_RATE
): ArrayBuffer {
	let totalSamples = 0;
	for (const c of chunks) totalSamples += c.length;

	const dataSize = totalSamples * 2;
	const buffer = new ArrayBuffer(44 + dataSize);
	const view = new DataView(buffer);

	const writeAscii = (offset: number, text: string) => {
		for (let i = 0; i < text.length; i++) {
			view.setUint8(offset + i, text.charCodeAt(i));
		}
	};

	writeAscii(0, "RIFF");
	view.setUint32(4, 36 + dataSize, true);
	writeAscii(8, "WAVE");
	writeAscii(12, "fmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true); // PCM
	view.setUint16(22, 1, true); // Mono
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	writeAscii(36, "data");
	view.setUint32(40, dataSize, true);

	let offset = 44;
	for (const chunk of chunks) {
		for (let i = 0; i < chunk.length; i++) {
			const clamped = Math.max(-1, Math.min(1, chunk[i] ?? 0));
			const sample = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
			view.setInt16(offset, Math.round(sample), true);
			offset += 2;
		}
	}

	return buffer;
}

/**
 * Encodes 16 kHz mono Float32Array chunks into an audio/wav Blob.
 */
export function encodePcmToWavBlob(
	chunks: readonly Float32Array[],
	sampleRate = TINYASR_SAMPLE_RATE
): Blob {
	return new Blob([encodePcmToWavBuffer(chunks, sampleRate)], { type: "audio/wav" });
}

/**
 * Decodes standard 16-bit/24-bit/32-bit PCM or IEEE-float RIFF WAV bytes into 16 kHz mono Float32Array.
 * Useful as a zero-WebAudio fallback for WAV files and deterministic tests.
 */
export function decodeWavBufferTo16k(buffer: ArrayBuffer): Float32Array {
	if (buffer.byteLength < 44) {
		throw new Error("WAV buffer is too short");
	}
	const view = new DataView(buffer);
	const readTag = (offset: number): string =>
		String.fromCharCode(
			view.getUint8(offset),
			view.getUint8(offset + 1),
			view.getUint8(offset + 2),
			view.getUint8(offset + 3)
		);

	if (readTag(0) !== "RIFF" || readTag(8) !== "WAVE") {
		throw new Error("Invalid RIFF/WAVE header");
	}

	let pos = 12;
	let audioFormat = 1;
	let numChannels = 1;
	let sampleRate = TINYASR_SAMPLE_RATE;
	let bitsPerSample = 16;
	let dataOffset = -1;
	let dataSize = 0;

	while (pos + 8 <= buffer.byteLength) {
		const chunkId = readTag(pos);
		const chunkSize = view.getUint32(pos + 4, true);
		const payloadStart = pos + 8;

		if (chunkId === "fmt " && chunkSize >= 16 && payloadStart + 16 <= buffer.byteLength) {
			audioFormat = view.getUint16(payloadStart, true);
			numChannels = view.getUint16(payloadStart + 2, true);
			sampleRate = view.getUint32(payloadStart + 4, true);
			bitsPerSample = view.getUint16(payloadStart + 14, true);
		} else if (chunkId === "data") {
			dataOffset = payloadStart;
			dataSize = Math.min(chunkSize, buffer.byteLength - payloadStart);
			break;
		}
		pos = payloadStart + chunkSize + (chunkSize % 2);
	}

	if (dataOffset < 0 || dataSize <= 0) {
		throw new Error("WAV buffer does not contain audio data");
	}
	if (numChannels < 1) {
		throw new Error(`Invalid WAV channel count: ${numChannels}`);
	}

	const bytesPerSample = bitsPerSample / 8;
	const frameBytes = bytesPerSample * numChannels;
	const frameCount = Math.floor(dataSize / frameBytes);
	const mono = new Float32Array(frameCount);

	for (let i = 0; i < frameCount; i++) {
		let sum = 0;
		for (let ch = 0; ch < numChannels; ch++) {
			const off = dataOffset + i * frameBytes + ch * bytesPerSample;
			let sample = 0;
			if (audioFormat === 3 && bitsPerSample === 32) {
				sample = view.getFloat32(off, true);
			} else if (audioFormat === 1 && bitsPerSample === 16) {
				sample = view.getInt16(off, true) / 32768;
			} else if (audioFormat === 1 && bitsPerSample === 8) {
				sample = (view.getUint8(off) - 128) / 128;
			} else if (audioFormat === 1 && bitsPerSample === 24) {
				const b0 = view.getUint8(off);
				const b1 = view.getUint8(off + 1);
				const b2 = view.getUint8(off + 2);
				let val = b0 | (b1 << 8) | (b2 << 16);
				if (val & 0x800000) val |= ~0xffffff;
				sample = val / 8388608;
			} else if (audioFormat === 1 && bitsPerSample === 32) {
				sample = view.getInt32(off, true) / 2147483648;
			} else {
				throw new Error(`Unsupported WAV format (${audioFormat}, ${bitsPerSample}-bit)`);
			}
			sum += sample;
		}
		mono[i] = sum / numChannels;
	}

	return resampleTo16k(mono, sampleRate);
}
