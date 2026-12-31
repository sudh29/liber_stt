import { gunzipSync } from "fflate";

/**
 * Checks whether a byte buffer starts with the standard gzip magic header (0x1f 0x8b).
 */
export function isGzipBuffer(buf: Uint8Array): boolean {
	return buf.byteLength >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
}

/**
 * Unpacks gzip-compressed binary data cross-platform.
 * Uses native DecompressionStream when available, falling back cleanly to fflate
 * for older WebViews and Node/test runtimes without DecompressionStream.
 */
export async function gunzipBytes(input: ArrayBuffer | Uint8Array): Promise<Uint8Array> {
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	if (!isGzipBuffer(bytes)) {
		return bytes;
	}

	if (typeof DecompressionStream !== "undefined" && typeof Response !== "undefined" && typeof Blob !== "undefined") {
		try {
			const stream = new Blob([bytes.slice()]).stream().pipeThrough(new DecompressionStream("gzip"));
			const buffer = await new Response(stream).arrayBuffer();
			return new Uint8Array(buffer);
		} catch {
			// Fall back to synchronous pure-JS fflate inflate below
		}
	}

	return gunzipSync(bytes);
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
