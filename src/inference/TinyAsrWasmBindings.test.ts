import { describe, expect, it } from "vitest";
import { detectPlatformCapabilities, loadValidatedTinyAsrWasm } from "@/audio/PlatformCapabilities";
import { gunzipBytes } from "@/utils/gzip";
import tinyAsrWasmGz from "@/assets/wasm/tinyasr.wasm.gz";
import { EXPECTED_TINYASR_ABI_VERSION, TinyAsrWasmBindings } from "./TinyAsrWasmBindings";
import { TinyAsrEngine } from "./TinyAsrEngine";

describe("TinyASR Real WebAssembly Integration", () => {
	it("unpacks, validates, and instantiates real tinyasr.wasm binary (ABI v10)", async () => {
		const unpacked = await gunzipBytes(tinyAsrWasmGz);
		expect(unpacked.byteLength).toBeGreaterThan(500_000);
		expect(WebAssembly.validate(unpacked)).toBe(true);

		const { bytes, variant } = await loadValidatedTinyAsrWasm(true);
		expect(["relaxed-simd", "simd128"]).toContain(variant);

		const bindings = await TinyAsrWasmBindings.fromBytes(bytes);
		expect(bindings.getAbiVersion()).toBe(EXPECTED_TINYASR_ABI_VERSION);
		expect(bindings.getMemoryByteLength()).toBeGreaterThanOrEqual(65536);

		// Verify tinyasr_load rejects invalid model bytes gracefully with a clear error string
		bindings.setHelperModels(new Uint8Array([1, 2, 3, 4]));
		expect(() => bindings.loadModel("broken.tzf", new Uint8Array([0, 0, 0, 0]))).toThrow();

		// Verify tinylid_load rejects invalid model bytes cleanly
		expect(() => bindings.loadLid(new Uint8Array([0, 1, 2, 3]))).toThrow(/tinylid/i);

		bindings.dispose();
	});

	it("initializes and disposes TinyAsrEngine in direct WASM fallback mode when Worker is absent", async () => {
		const { bytes } = await loadValidatedTinyAsrWasm(false);
		const engine = new TinyAsrEngine();
		await engine.initialize(bytes, new Uint8Array([1, 2, 3, 4]));
		expect(engine.isInitialized()).toBe(true);
		await expect(engine.loadModel("bad.tzf", new Uint8Array([1, 2, 3, 4]))).rejects.toThrow();
		await engine.dispose();
		expect(engine.isInitialized()).toBe(false);
	});

	it("detects runtime platform capabilities cleanly", async () => {
		const report = await detectPlatformCapabilities();
		expect(report.hasWebAssembly).toBe(true);
		expect(report.supportsSimd128).toBe(true);
		expect(["relaxed-simd", "simd128"]).toContain(report.activeWasmVariant);
	});
});
