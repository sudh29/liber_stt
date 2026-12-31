import { Gunzip } from "fflate";

/** Default ceiling (160 MiB) guarding against gzip decompression bombs. */
export const DEFAULT_MAX_GUNZIP_BYTES = 160 * 1024 * 1024;

class GzipSizeLimitError extends Error {
	constructor(maxBytes: number) {
		super(
			`Decompressed payload exceeds safety limit (${(maxBytes / (1024 * 1024)).toFixed(0)} MB).`
		);
		this.name = "GzipSizeLimitError";
	}
}

/**
 * Checks whether a byte buffer starts with the standard gzip magic header (0x1f 0x8b).
 */
export function isGzipBuffer(buf: Uint8Array): boolean {
	return buf.byteLength >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
}

function concatUint8Chunks(chunks: readonly Uint8Array[], totalBytes: number): Uint8Array {
	const merged = new Uint8Array(totalBytes);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return merged;
}

function gunzipSyncBounded(bytes: Uint8Array, maxOutputBytes: number): Uint8Array {
	const chunks: Uint8Array[] = [];
	let totalBytes = 0;

	const inflater = new Gunzip((chunk) => {
		totalBytes += chunk.byteLength;
		if (totalBytes > maxOutputBytes) {
			throw new GzipSizeLimitError(maxOutputBytes);
		}
		chunks.push(chunk);
	});

	const sliceSize = 65536;
	for (let offset = 0; offset < bytes.byteLength; offset += sliceSize) {
		const end = Math.min(offset + sliceSize, bytes.byteLength);
		inflater.push(bytes.subarray(offset, end), end >= bytes.byteLength);
	}

	return concatUint8Chunks(chunks, totalBytes);
}

/**
 * Unpacks gzip-compressed binary data cross-platform with an uncompressed byte cap.
 * Uses native DecompressionStream when available, falling back cleanly to streaming fflate
 * for older WebViews and Node/test runtimes without DecompressionStream.
 */
export async function gunzipBytes(
	input: ArrayBuffer | Uint8Array,
	maxOutputBytes = DEFAULT_MAX_GUNZIP_BYTES
): Promise<Uint8Array> {
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	if (!isGzipBuffer(bytes)) {
		if (bytes.byteLength > maxOutputBytes) {
			throw new GzipSizeLimitError(maxOutputBytes);
		}
		return bytes;
	}

	if (
		typeof DecompressionStream !== "undefined" &&
		typeof Blob !== "undefined"
	) {
		const reader = new Blob([bytes.slice()])
			.stream()
			.pipeThrough(new DecompressionStream("gzip"))
			.getReader();
		try {
			const chunks: Uint8Array[] = [];
			let totalBytes = 0;
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				if (value) {
					totalBytes += value.byteLength;
					if (totalBytes > maxOutputBytes) {
						await reader.cancel().catch(() => {});
						throw new GzipSizeLimitError(maxOutputBytes);
					}
					chunks.push(value);
				}
			}
			return concatUint8Chunks(chunks, totalBytes);
		} catch (err) {
			await reader.cancel().catch(() => {});
			if (err instanceof GzipSizeLimitError) {
				throw err;
			}
			// Fall back to synchronous streaming fflate inflate below
		}
	}

	return gunzipSyncBounded(bytes, maxOutputBytes);
}

/**
 * Encodes a byte buffer into a standard Base64 string without using Node Buffer,
 * ensuring compatibility across Desktop Electron, Android WebView, and iPadOS WKWebView.
 */
export function uint8ArrayToBase64(bytes: Uint8Array): string {
	const chunkSize = 8192;
	let binary = "";
	for (let i = 0; i < bytes.length; i += chunkSize) {
		const end = Math.min(i + chunkSize, bytes.length);
		const chunk = bytes.subarray(i, end);
		binary += String.fromCharCode(...chunk);
	}
	return btoa(binary);
}
