import { concatFloat32Arrays, extractSpeechFrames16k, TINYASR_SAMPLE_RATE } from "@/audio";
import {
	LANGUAGE_TO_MODEL_FILE,
	resolveModelForLanguage,
	TINYASR_LID_FILE,
	TINYASR_MODELS,
	TINYLID_CHECKPOINTS,
	TINYLID_MOVE_THRESHOLD,
} from "@/constants";
import type { TinyAsrEngine } from "@/inference";
import type {
	LanguageDetectionCandidate,
	LanguageDetectionResult,
	SttSettings,
} from "@/types";

interface LanguageDetectionCoordinatorOptions {
	engine: Pick<TinyAsrEngine, "predictLanguage">;
	getRecordedChunks: () => readonly Float32Array[];
	getInstalledModels: () => ReadonlySet<string>;
	getSessionLanguage: () => string;
	getRecentVariantByLang: () => SttSettings["recentVariantByLang"];
	saveSettings: () => Promise<void>;
	setDetection: (detection: LanguageDetectionResult) => void;
	switchSessionLanguage: (
		lang: string,
		modelFile: string,
		finishAfterReplay?: boolean
	) => Promise<void>;
}

export type LidDecision =
	| { detection: LanguageDetectionResult; action: "ignore" }
	| { detection: LanguageDetectionResult; action: "confirm"; targetLang: string }
	| {
			detection: LanguageDetectionResult;
			action: "switch";
			targetLang: string;
			targetModel: string;
	  };

/**
 * Pure decision helper for incremental tinylid checkpoints during live dictation.
 */
export function evaluateLidPrediction(
	pred: { lang: string; p: number; top: LanguageDetectionCandidate[] },
	minProbability: number,
	currentSessionLang: string,
	installedModels: ReadonlySet<string>
): LidDecision {
	const sure = pred.p >= minProbability && pred.lang !== "other";
	const detection: LanguageDetectionResult = {
		lang: pred.lang,
		p: pred.p,
		sure,
		top: pred.top,
	};

	if (!sure || !(pred.lang in LANGUAGE_TO_MODEL_FILE)) {
		return { detection, action: "ignore" };
	}
	if (pred.lang === currentSessionLang.split("-")[0]) {
		return { detection, action: "confirm", targetLang: pred.lang };
	}
	const targetModel = resolveModelForLanguage(pred.lang).file;
	if (!installedModels.has(targetModel)) {
		return { detection, action: "ignore" };
	}
	return { detection, action: "switch", targetLang: pred.lang, targetModel };
}

/**
 * Selects a supported model switch candidate for the end-of-session tinylid check.
 */
export function selectFinalLidSwitchCandidate(
	pred: { lang: string; p: number; top: LanguageDetectionCandidate[] },
	currentSessionLang: string,
	installedModels: ReadonlySet<string>
): { lang: string; modelFile: string } | null {
	const sure = pred.p >= 0.6 && pred.lang !== "other";
	const candidate = sure
		? pred
		: pred.top.find(
				(item) => item.lang in LANGUAGE_TO_MODEL_FILE && item.p >= TINYLID_MOVE_THRESHOLD
			);

	if (!candidate || !(candidate.lang in LANGUAGE_TO_MODEL_FILE)) return null;
	const targetModel = resolveModelForLanguage(candidate.lang).file;
	if (!installedModels.has(targetModel)) return null;
	if (candidate.lang === currentSessionLang.split("-")[0]) return null;
	return { lang: candidate.lang, modelFile: targetModel };
}

/**
 * Returns the last valid remembered language code, defaulting to `"en"`.
 */
export function readRememberedLanguage(recentVariantByLang: Record<string, string>): string {
	const saved = recentVariantByLang["__last"];
	if (
		saved &&
		(saved in LANGUAGE_TO_MODEL_FILE || TINYASR_MODELS.some((m) => m.langs.includes(saved)))
	) {
		return saved;
	}
	return "en";
}

/**
 * Coordinates live and final TinyLID checkpoints and persists the last recognized language.
 */
export class LanguageDetectionCoordinator {
	step = 0;
	busy = false;
	confirmed = false;

	constructor(private readonly options: LanguageDetectionCoordinatorOptions) {}

	reset(): void {
		this.step = 0;
		this.busy = false;
		this.confirmed = false;
	}

	async maybeStep(): Promise<void> {
		if (this.busy || this.confirmed || this.step >= TINYLID_CHECKPOINTS.length) return;
		const checkpoint = TINYLID_CHECKPOINTS[this.step];
		if (!checkpoint) return;
		const [sec, minProbability] = checkpoint;
		const speech = extractSpeechFrames16k(
			concatFloat32Arrays(this.options.getRecordedChunks())
		);
		if (speech.length < sec * TINYASR_SAMPLE_RATE) return;

		this.busy = true;
		try {
			const prediction = await this.options.engine.predictLanguage(
				speech.subarray(0, sec * TINYASR_SAMPLE_RATE)
			);
			this.step++;
			if (!prediction) return;

			const decision = evaluateLidPrediction(
				prediction,
				minProbability,
				this.options.getSessionLanguage(),
				this.options.getInstalledModels()
			);
			this.options.setDetection(decision.detection);

			if (decision.action === "ignore") return;
			this.confirmed = true;
			this.rememberLanguage(decision.targetLang);
			if (decision.action === "switch") {
				await this.options.switchSessionLanguage(
					decision.targetLang,
					decision.targetModel
				);
			}
		} finally {
			this.busy = false;
		}
	}

	async runFinalCheck(): Promise<void> {
		if (!this.options.getInstalledModels().has(TINYASR_LID_FILE)) return;
		const speech = extractSpeechFrames16k(
			concatFloat32Arrays(this.options.getRecordedChunks())
		);
		const seconds = speech.length / TINYASR_SAMPLE_RATE;
		if (seconds < 0.5 || seconds > 30) return;

		const prediction = await this.options.engine.predictLanguage(speech);
		if (!prediction) return;
		const candidate = selectFinalLidSwitchCandidate(
			prediction,
			this.options.getSessionLanguage(),
			this.options.getInstalledModels()
		);
		if (!candidate) return;

		this.rememberLanguage(candidate.lang);
		await this.options.switchSessionLanguage(candidate.lang, candidate.modelFile, true);
	}

	getLastRememberedLanguage(): string {
		return readRememberedLanguage(this.options.getRecentVariantByLang());
	}

	rememberLanguage(lang: string): void {
		this.options.getRecentVariantByLang()["__last"] = lang;
		void this.options.saveSettings();
	}
}
