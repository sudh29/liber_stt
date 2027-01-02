import { describe, expect, it, vi } from "vitest";
import {
	LANGUAGE_TO_MODEL_FILE,
	resolveModelForLanguage,
	TINYASR_LID_FILE,
	TINYLID_MOVE_THRESHOLD,
} from "@/constants";
import { TINYASR_SAMPLE_RATE } from "@/audio";
import type { LanguageDetectionCandidate } from "@/types";
import {
	evaluateLidPrediction,
	LanguageDetectionCoordinator,
	readRememberedLanguage,
	selectFinalLidSwitchCandidate,
} from "./LanguageDetectionCoordinator";

type Prediction = { lang: string; p: number; top: LanguageDetectionCandidate[] };

function makeAudio(seconds: number): Float32Array {
	return new Float32Array(Math.floor(seconds * TINYASR_SAMPLE_RATE)).fill(0.2);
}

function makeFixture(options: {
	prediction?: Prediction | null;
	chunks?: Float32Array[];
	installedModels?: Set<string>;
	sessionLanguage?: string;
} = {}) {
	const prediction = options.prediction ?? null;
	const recentVariantByLang: Record<string, string> = {};
	const engine = { predictLanguage: vi.fn().mockResolvedValue(prediction) };
	const fixture = {
		engine,
		recentVariantByLang,
		setDetection: vi.fn(),
		switchSessionLanguage: vi.fn().mockResolvedValue(undefined),
		saveSettings: vi.fn().mockResolvedValue(undefined),
		getRecordedChunks: () => options.chunks ?? [makeAudio(1.2)],
		getInstalledModels: () => options.installedModels ?? new Set<string>(),
		getSessionLanguage: () => options.sessionLanguage ?? "en",
		getRecentVariantByLang: () => recentVariantByLang,
	};
	return { ...fixture, coordinator: new LanguageDetectionCoordinator(fixture) };
}

describe("LanguageDetectionCoordinator", () => {
	it("ignores uncertain, unsupported, and unavailable live predictions", () => {
		const installed = new Set([resolveModelForLanguage("ru").file]);
		expect(evaluateLidPrediction({ lang: "ru", p: 0.5, top: [] }, 0.85, "en", installed).action).toBe("ignore");
		expect(evaluateLidPrediction({ lang: "other", p: 0.99, top: [] }, 0.85, "en", installed).action).toBe("ignore");
		expect(evaluateLidPrediction({ lang: "xx-unknown", p: 0.99, top: [] }, 0.85, "en", installed).action).toBe("ignore");
		expect(evaluateLidPrediction({ lang: "ru", p: 0.99, top: [] }, 0.85, "en", new Set()).action).toBe("ignore");
	});

	it("confirms the current base language or switches to an installed model", () => {
		const current = evaluateLidPrediction(
			{ lang: "en", p: 0.9, top: [{ lang: "en", p: 0.9 }] },
			0.85,
			"en-US",
			new Set()
		);
		expect(current).toMatchObject({ action: "confirm", targetLang: "en" });

		const targetModel = resolveModelForLanguage("ru").file;
		const switched = evaluateLidPrediction(
			{ lang: "ru", p: 0.9, top: [{ lang: "ru", p: 0.9 }] },
			0.85,
			"en",
			new Set([targetModel])
		);
		expect(switched).toMatchObject({ action: "switch", targetLang: "ru", targetModel });
	});

	it("selects only supported, installed final candidates that differ from the session language", () => {
		const modelFile = resolveModelForLanguage("ru").file;
		const installed = new Set([modelFile]);
		const likely = { lang: "ru", p: 0.8, top: [{ lang: "ru", p: 0.8 }] };
		expect(selectFinalLidSwitchCandidate(likely, "en", installed)).toEqual({ lang: "ru", modelFile });

		const unsure = {
			lang: "other",
			p: 0.3,
			top: [{ lang: "ru", p: TINYLID_MOVE_THRESHOLD }],
		};
		expect(selectFinalLidSwitchCandidate(unsure, "en", installed)).toEqual({ lang: "ru", modelFile });
		expect(selectFinalLidSwitchCandidate(likely, "ru-RU", installed)).toBeNull();
		expect(selectFinalLidSwitchCandidate(likely, "en", new Set())).toBeNull();
		expect(selectFinalLidSwitchCandidate({ lang: "other", p: 0.99, top: [] }, "en", installed)).toBeNull();
		expect(selectFinalLidSwitchCandidate({ lang: "xx-unknown", p: 0.99, top: [] }, "en", installed)).toBeNull();
	});

	it("uses a remembered supported language and falls back to English for invalid state", () => {
		expect(readRememberedLanguage({ __last: "ru" })).toBe("ru");
		expect(readRememberedLanguage({ __last: "not-a-language" })).toBe("en");
		expect(readRememberedLanguage({})).toBe("en");
		expect(Object.keys(LANGUAGE_TO_MODEL_FILE)).toContain("ru");
	});

	it("waits for the first checkpoint, clears busy on no prediction, and ignores later checkpoints after confirmation", async () => {
		const short = makeFixture({ chunks: [makeAudio(0.5)] });
		await short.coordinator.maybeStep();
		expect(short.engine.predictLanguage).not.toHaveBeenCalled();
		expect(short.coordinator.step).toBe(0);

		const emptyPrediction = makeFixture();
		await emptyPrediction.coordinator.maybeStep();
		expect(emptyPrediction.coordinator.step).toBe(1);
		expect(emptyPrediction.coordinator.busy).toBe(false);

		const modelFile = resolveModelForLanguage("ru").file;
		const confident = makeFixture({
			prediction: { lang: "ru", p: 0.99, top: [{ lang: "ru", p: 0.99 }] },
			installedModels: new Set([modelFile]),
		});
		await confident.coordinator.maybeStep();
		expect(confident.coordinator.confirmed).toBe(true);
		expect(confident.recentVariantByLang.__last).toBe("ru");
		expect(confident.switchSessionLanguage).toHaveBeenCalledWith("ru", modelFile);
		expect(confident.saveSettings).toHaveBeenCalledTimes(1);
		await confident.coordinator.maybeStep();
		expect(confident.engine.predictLanguage).toHaveBeenCalledTimes(1);
	});

	it("releases its busy guard after prediction errors and honors busy/checkpoint guards", async () => {
		const fixture = makeFixture();
		fixture.coordinator.busy = true;
		await fixture.coordinator.maybeStep();
		expect(fixture.engine.predictLanguage).not.toHaveBeenCalled();

		fixture.coordinator.busy = false;
		fixture.engine.predictLanguage.mockRejectedValueOnce(new Error("worker failed"));
		await expect(fixture.coordinator.maybeStep()).rejects.toThrow("worker failed");
		expect(fixture.coordinator.busy).toBe(false);

		fixture.coordinator.step = 99;
		await fixture.coordinator.maybeStep();
		expect(fixture.engine.predictLanguage).toHaveBeenCalledTimes(1);
	});

	it("skips final detection without the LID model or outside the supported audio length", async () => {
		const noModel = makeFixture();
		await noModel.coordinator.runFinalCheck();
		expect(noModel.engine.predictLanguage).not.toHaveBeenCalled();

		const tooShort = makeFixture({ installedModels: new Set([TINYASR_LID_FILE]), chunks: [makeAudio(0.2)] });
		await tooShort.coordinator.runFinalCheck();
		expect(tooShort.engine.predictLanguage).not.toHaveBeenCalled();

		const tooLong = makeFixture({ installedModels: new Set([TINYASR_LID_FILE]), chunks: [makeAudio(31)] });
		await tooLong.coordinator.runFinalCheck();
		expect(tooLong.engine.predictLanguage).not.toHaveBeenCalled();
	});

	it("switches after a supported final prediction and does nothing when no candidate is available", async () => {
		const modelFile = resolveModelForLanguage("ru").file;
		const final = makeFixture({
			prediction: { lang: "ru", p: 0.9, top: [{ lang: "ru", p: 0.9 }] },
			installedModels: new Set([TINYASR_LID_FILE, modelFile]),
		});
		await final.coordinator.runFinalCheck();
		expect(final.switchSessionLanguage).toHaveBeenCalledWith("ru", modelFile, true);
		expect(final.recentVariantByLang.__last).toBe("ru");

		const noPrediction = makeFixture({ installedModels: new Set([TINYASR_LID_FILE]) });
		await noPrediction.coordinator.runFinalCheck();
		expect(noPrediction.switchSessionLanguage).not.toHaveBeenCalled();
	});
});
