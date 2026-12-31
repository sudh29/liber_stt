import { Platform } from "obsidian";
import type { PlatformCapabilitiesReport } from "@/types";
import { gunzipBytes } from "@/utils/gzip";
import tinyAsrWasmGz from "@/assets/wasm/tinyasr.wasm.gz";
import tinyAsrRelaxedWasmGz from "@/assets/wasm/tinyasr-relaxed.wasm.gz";

/**
 * Probes runtime WebAssembly, WebAudio, and platform capabilities across
 * Desktop Electron (Linux/macOS/Windows), Android Chromium WebView, and iPadOS/iOS WKWebView.
 */
export async function detectPlatformCapabilities(): Promise<PlatformCapabilitiesReport> {
	const osClass: PlatformCapabilitiesReport["osClass"] = Platform?.isAndroidApp
		? "android"
		: Platform?.isIosApp
			? "ios"
			: Platform?.isDesktop
				? "desktop"
				: "unknown";

	const hasMediaDevices =
		typeof navigator !== "undefined" &&
		typeof navigator.mediaDevices?.getUserMedia === "function";

	const AudioCtx =
		typeof window !== "undefined"
			? (window.AudioContext ??
				(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
			: typeof AudioContext !== "undefined"
				? AudioContext
				: undefined;

	const hasAudioContext = typeof AudioCtx === "function";
	const hasAudioWorklet =
		typeof AudioWorkletNode !== "undefined" &&
		hasAudioContext &&
		"audioWorklet" in (AudioCtx.prototype ?? {});
	const hasScriptProcessor =
		hasAudioContext && Boolean(AudioCtx?.prototype && "createScriptProcessor" in AudioCtx.prototype);
	const hasWebWorker = typeof Worker === "function";
	const hasWebAssembly = typeof WebAssembly === "object" && typeof WebAssembly.validate === "function";
	const supportsWakeLock =
		typeof navigator !== "undefined" &&
		typeof (navigator as unknown as { wakeLock?: { request?: unknown } }).wakeLock?.request ===
			"function";
	const supportsDecompressionStream = typeof DecompressionStream === "function";
	const supportsOfflineAudioContext = typeof OfflineAudioContext === "function";

	let supportsSimd128 = false;
	let supportsRelaxedSimd = false;

	if (hasWebAssembly) {
		try {
			const relaxedBytes = await gunzipBytes(tinyAsrRelaxedWasmGz);
			supportsRelaxedSimd = WebAssembly.validate(relaxedBytes.slice());
		} catch {
			supportsRelaxedSimd = false;
		}
		try {
			const simdBytes = await gunzipBytes(tinyAsrWasmGz);
			supportsSimd128 = WebAssembly.validate(simdBytes.slice());
		} catch {
			supportsSimd128 = false;
		}
	}

	const activeWasmVariant: PlatformCapabilitiesReport["activeWasmVariant"] = supportsRelaxedSimd
		? "relaxed-simd"
		: supportsSimd128
			? "simd128"
			: "unsupported";

	const recommendedAudioBackend: PlatformCapabilitiesReport["recommendedAudioBackend"] =
		hasMediaDevices && hasAudioWorklet
			? "audio-worklet"
			: hasMediaDevices && hasScriptProcessor
				? "script-processor"
				: "file-only";

	return {
		osClass,
		hasMediaDevices,
		hasAudioContext,
		hasAudioWorklet,
		hasScriptProcessor,
		hasWebWorker,
		hasWebAssembly,
		supportsSimd128,
		supportsRelaxedSimd,
		supportsWakeLock,
		supportsDecompressionStream,
		supportsOfflineAudioContext,
		activeWasmVariant,
		recommendedAudioBackend,
	};
}

/**
 * Selects and unpacks the optimal TinyASR WebAssembly binary supported by the current runtime.
 */
export async function loadValidatedTinyAsrWasm(preferRelaxedSimd = true): Promise<{
	bytes: Uint8Array;
	variant: "relaxed-simd" | "simd128";
}> {
	if (typeof WebAssembly !== "object" || typeof WebAssembly.validate !== "function") {
		throw new Error("WebAssembly is not supported in this runtime.");
	}

	if (preferRelaxedSimd) {
		try {
			const relaxed = await gunzipBytes(tinyAsrRelaxedWasmGz);
			if (WebAssembly.validate(relaxed.slice())) {
				return { bytes: relaxed, variant: "relaxed-simd" };
			}
		} catch {
			// Fall back to baseline SIMD128 build
		}
	}

	const baseline = await gunzipBytes(tinyAsrWasmGz);
	if (WebAssembly.validate(baseline.slice())) {
		return { bytes: baseline, variant: "simd128" };
	}

	throw new Error(
		"This runtime does not support WebAssembly SIMD128 required by TinyASR (requires iOS/iPadOS 16.4+, Android WebView 91+, or modern Obsidian Desktop)."
	);
}
