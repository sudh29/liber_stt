import { afterEach, describe, expect, it, vi } from "vitest";
import { Platform } from "obsidian";
import { detectPlatformCapabilities, loadValidatedTinyAsrWasm } from "./PlatformCapabilities";

describe("PlatformCapabilities", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
		Platform.isAndroidApp = false;
		Platform.isIosApp = false;
		Platform.isDesktop = true;
	});

	it("detects OS classes and recommended audio backends across desktop, Android, iOS, and restricted runtimes", async () => {
		Platform.isDesktop = false;
		Platform.isAndroidApp = true;

		function ScriptOnlyCtx(this: unknown) {}
		ScriptOnlyCtx.prototype = {
			createScriptProcessor: vi.fn(),
		};

		vi.stubGlobal("AudioWorkletNode", undefined);
		Object.defineProperty(window, "AudioContext", {
			configurable: true,
			writable: true,
			value: ScriptOnlyCtx,
		});
		Object.defineProperty(navigator, "mediaDevices", {
			configurable: true,
			value: { getUserMedia: vi.fn() },
		});

		const androidReport = await detectPlatformCapabilities();
		expect(androidReport.osClass).toBe("android");
		expect(androidReport.recommendedAudioBackend).toBe("script-processor");

		Platform.isAndroidApp = false;
		Platform.isIosApp = true;
		Object.defineProperty(navigator, "mediaDevices", {
			configurable: true,
			value: undefined,
		});
		const iosFileOnlyReport = await detectPlatformCapabilities();
		expect(iosFileOnlyReport.osClass).toBe("ios");
		expect(iosFileOnlyReport.recommendedAudioBackend).toBe("file-only");
	});

	it("loads baseline simd128 or relaxed-simd WASM and surfaces unsupported SIMD errors", async () => {
		const baseline = await loadValidatedTinyAsrWasm(false);
		expect(baseline.variant).toBe("simd128");
		expect(baseline.bytes.length).toBeGreaterThan(1000);

		const validateSpy = vi.spyOn(WebAssembly, "validate").mockReturnValue(false);
		const unsupportedReport = await detectPlatformCapabilities();
		expect(unsupportedReport.activeWasmVariant).toBe("unsupported");
		await expect(loadValidatedTinyAsrWasm(true)).rejects.toThrow(/SIMD128/i);
		validateSpy.mockRestore();

		vi.stubGlobal("WebAssembly", undefined);
		await expect(loadValidatedTinyAsrWasm(true)).rejects.toThrow(/not supported/i);
	});
});
