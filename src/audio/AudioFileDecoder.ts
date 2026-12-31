import { Platform } from "obsidian";
import { decodeWavBufferTo16k, downmixToMono, resampleTo16k, TINYASR_SAMPLE_RATE } from "./Resampler";

/**
 * Decodes an audio or video ArrayBuffer into 16 kHz mono Float32Array PCM ready for TinyASR.
 * Uses Web Audio decodeAudioData + OfflineAudioContext when available, with a pure-TS WAV fallback.
 */
export async function decodeAudioBufferTo16kPcm(
	buffer: ArrayBuffer,
	extension = ""
): Promise<Float32Array> {
	const ext = extension.toLowerCase().replace(/^\./, "");

	// Fast pure-TS decode for standard PCM WAV (works in headless tests and everywhere)
	if (ext === "wav") {
		try {
			return decodeWavBufferTo16k(buffer);
		} catch {
			// Fall back to Web Audio decodeAudioData for compressed WAV codecs
		}
	}

	const AudioCtx =
		typeof window !== "undefined"
			? (window.AudioContext ??
				(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
			: typeof AudioContext !== "undefined"
				? AudioContext
				: undefined;

	if (!AudioCtx) {
		return decodeWavBufferTo16k(buffer);
	}

	const ctx = new AudioCtx();
	let decoded: AudioBuffer;
	try {
		decoded = await ctx.decodeAudioData(buffer.slice(0));
	} catch (err) {
		if ((ext === "ogg" || ext === "opus") && Platform?.isIosApp) {
			throw new Error(
				`iPadOS/iOS WebKit cannot natively decode .${ext} files. Convert to .m4a or .wav to transcribe on Apple mobile devices.`,
				{ cause: err }
			);
		}
		throw new Error(
			`Could not decode audio file${ext ? ` (.${ext})` : ""}: ${err instanceof Error ? err.message : String(err)}`,
			{ cause: err }
		);
	} finally {
		if (ctx.state !== "closed") {
			try {
				await ctx.close();
			} catch {
				// Ignore close failure
			}
		}
	}

	if (typeof OfflineAudioContext !== "undefined") {
		try {
			const targetLength = Math.max(1, Math.ceil(decoded.duration * TINYASR_SAMPLE_RATE));
			const offline = new OfflineAudioContext(1, targetLength, TINYASR_SAMPLE_RATE);
			const source = offline.createBufferSource();
			source.buffer = decoded;
			source.connect(offline.destination);
			source.start(0);
			const rendered = await offline.startRendering();
			return rendered.getChannelData(0).slice();
		} catch {
			// Fall back to manual downmix + deterministic resampler below
		}
	}

	const channels: Float32Array[] = [];
	for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
		channels.push(decoded.getChannelData(ch));
	}
	const mono = downmixToMono(channels);
	return resampleTo16k(mono, decoded.sampleRate);
}
