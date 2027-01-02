import { describe, expect, it } from "vitest";
import {
	formatLanguageDisplayName,
	getAllKnownLanguageOptions,
	getMirrorBaseUrl,
	isSupportedTranscribableExtension,
	resolveExactModelLanguageCode,
	resolveModelForLanguage,
	TINYASR_GITHUB_MIRROR_BASE,
	TINYASR_HUGGINGFACE_MIRROR_BASE,
	TINYASR_MODELS,
} from "./tinyasr";
import { getTrustedTinyAsrRuntimeSha256, TINYASR_RUNTIME_SHA256 } from "./tinyasr-integrity";

describe("TinyASR Model Catalog", () => {
	it("contains all 38 verified TinyASR model packs", () => {
		expect(TINYASR_MODELS.length).toBe(38);
		const options = getAllKnownLanguageOptions();
		expect(options.length).toBeGreaterThanOrEqual(70);
		expect(TINYASR_MODELS.every((model) => getTrustedTinyAsrRuntimeSha256(model.file))).toBe(true);
		expect(getTrustedTinyAsrRuntimeSha256("tinylid.bin.gz")).toMatch(/^[a-f0-9]{64}$/);
		expect(getTrustedTinyAsrRuntimeSha256("tinypar.tpar")).toMatch(/^[a-f0-9]{64}$/);
		expect(Object.keys(TINYASR_RUNTIME_SHA256)).toHaveLength(TINYASR_MODELS.length + 2);
		expect(Object.values(TINYASR_RUNTIME_SHA256).every((hash) => /^[a-f0-9]{64}$/.test(hash))).toBe(true);
	});

	it("resolves languages, script variants, and tinylid aliases accurately", () => {
		expect(resolveModelForLanguage("en").file).toBe("en-ru-uk.tzf");
		expect(resolveModelForLanguage("ja-Kana").file).toBe("ja.tzf");
		expect(resolveModelForLanguage("nn").file).toBe("nl-sv-no-da-is-af.tzf");
		expect(resolveModelForLanguage("fr-CA").file).toBe("fr-de.tzf");
		expect(resolveModelForLanguage("xx-unknown").file).toBe("en-ru-uk.tzf");
		expect(resolveExactModelLanguageCode("missing.tzf", "en")).toBe("en");
		expect(resolveExactModelLanguageCode("nl-sv-no-da-is-af.tzf", "nn")).toBe("no-Nynorsk");
		expect(resolveExactModelLanguageCode("ku.tzf", "ckb")).toBe("ku-Sorani");
		expect(resolveExactModelLanguageCode("uz.tzf", "uz")).toBe("uz-Latn");
		expect(resolveExactModelLanguageCode("en-ru-uk.tzf", "ja")).toBe("en");
		expect(
			resolveExactModelLanguageCode("uz.tzf", "uz", { uz: "uz-Cyrl" })
		).toBe("uz-Cyrl");
	});

	it("formats display names and mirror URLs properly", () => {
		expect(formatLanguageDisplayName("auto")).toBe("Auto-detect");
		expect(formatLanguageDisplayName("sr_latn")).toBe("Srpski (Latinica)");
		expect(formatLanguageDisplayName("en")).toBe("English");
		expect(formatLanguageDisplayName("zh-Hans")).toContain("中文");
		expect(formatLanguageDisplayName("xx-Script")).toContain("xx");
		expect(getMirrorBaseUrl("github")).toBe(TINYASR_GITHUB_MIRROR_BASE);
		expect(getMirrorBaseUrl("huggingface")).toBe(TINYASR_HUGGINGFACE_MIRROR_BASE);
		expect(getMirrorBaseUrl("custom", "https://models.example.com/asr")).toBe(
			"https://models.example.com/asr/"
		);
		expect(getMirrorBaseUrl("custom", "https://models.example.com/asr/")).toBe(
			"https://models.example.com/asr/"
		);
		expect(() => getMirrorBaseUrl("custom", "")).toThrow(/empty/i);
		expect(() => getMirrorBaseUrl("custom", "http://models.example.com/asr/")).toThrow(/HTTPS/i);
		expect(() => getMirrorBaseUrl("custom", "file:///etc/passwd")).toThrow(/HTTPS/i);
		expect(() => getMirrorBaseUrl("custom", "https://user:pass@models.example.com/")).toThrow(/credentials/i);
		expect(() => getMirrorBaseUrl("custom", "https://127.0.0.1:8080/asr/")).toThrow(/private|reserved/i);
		expect(() => getMirrorBaseUrl("custom", "https://127.1:8080/asr/")).toThrow(/private|reserved/i);
		expect(() => getMirrorBaseUrl("custom", "https://10.2.3.4/asr/")).toThrow(/private|reserved/i);
		expect(() => getMirrorBaseUrl("custom", "https://172.31.0.1/asr/")).toThrow(/private|reserved/i);
		expect(() => getMirrorBaseUrl("custom", "https://169.254.169.254/latest/")).toThrow(/private|reserved/i);
		expect(() => getMirrorBaseUrl("custom", "https://[fd00::1]/asr/")).toThrow(/private|reserved/i);
		expect(() => getMirrorBaseUrl("custom", "https://models.local/asr/")).toThrow(/private|reserved/i);
		expect(() => getMirrorBaseUrl("custom", "https://models.internal/asr/")).toThrow(/private|reserved/i);
	});

	it("validates transcribable audio and video extensions", () => {
		expect(isSupportedTranscribableExtension("m4a")).toBe(true);
		expect(isSupportedTranscribableExtension(".WAV")).toBe(true);
		expect(isSupportedTranscribableExtension("ogg")).toBe(true);
		expect(isSupportedTranscribableExtension("md")).toBe(false);
		expect(isSupportedTranscribableExtension(null)).toBe(false);
	});
});
