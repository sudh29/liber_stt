import {
	LANGUAGE_TO_MODEL_FILE,
	resolveModelForLanguage,
	TINYASR_MODELS,
	TINYLID_MOVE_THRESHOLD,
} from "@/constants";
import type { LanguageDetectionCandidate, LanguageDetectionResult } from "@/types";

export interface LidDecision {
	detection: LanguageDetectionResult;
	action: "ignore" | "confirm" | "switch";
	targetLang?: string;
	targetModel?: string;
}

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
