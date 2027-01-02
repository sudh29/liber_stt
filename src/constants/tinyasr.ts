import type { ModelMirrorSource, TinyAsrModelSpec } from "@/types";

export const TINYASR_GITHUB_MIRROR_BASE =
	"https://raw.githubusercontent.com/dkaraush/tinyasr/main/models/";

export const TINYASR_HUGGINGFACE_MIRROR_BASE =
	"https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/";

export const TINYASR_VAD_FILE = "silero_vad.onnx";
export const TINYASR_PARA_FILE = "tinypar.tpar";
export const TINYASR_LID_FILE = "tinylid.bin";

export const TINYASR_HELPER_SIZES_MB = {
	[TINYASR_VAD_FILE]: 1.9,
	[TINYASR_PARA_FILE]: 0.7,
	[TINYASR_LID_FILE]: 3.9,
} as const;

export const SUPPORTED_AUDIO_EXTENSIONS = [
	"wav",
	"mp3",
	"m4a",
	"aac",
	"ogg",
	"opus",
	"flac",
	"webm",
	"mp4",
	"mov",
] as const;

export function isSupportedTranscribableExtension(ext: unknown): boolean {
	if (typeof ext !== "string") return false;
	const clean = ext.toLowerCase().replace(/^\./, "");
	return (SUPPORTED_AUDIO_EXTENSIONS as readonly string[]).includes(clean);
}

/**
 * Verified TinyASR quantized INT4 language packs from dkaraush/tinyasr & TelegramMessenger/TinyASR.
 */
export const TINYASR_MODELS: readonly TinyAsrModelSpec[] = [
	{ file: "en-ru-uk.tzf", name: "English, Russian, Ukrainian", langs: ["en", "ru", "uk"], mb: 33.4 },
	{ file: "en-es-it-pt.tzf", name: "Spanish, Italian, Portuguese", langs: ["es", "it", "pt"], mb: 32.2 },
	{ file: "fr-de.tzf", name: "French, German", langs: ["fr", "de"], mb: 32.3 },
	{ file: "zh.tzf", name: "Chinese (Simplified, Traditional)", langs: ["zh-Hans", "zh-Hant"], mb: 37.2 },
	{ file: "ja.tzf", name: "Japanese (Standard, Hiragana, Katakana)", langs: ["ja", "ja-Hira", "ja-Kana"], mb: 37.0 },
	{ file: "ko.tzf", name: "Korean", langs: ["ko"], mb: 36.0 },
	{ file: "hi-mr-ur.tzf", name: "Hindi, Marathi, Urdu", langs: ["hi", "hi-Deva", "mr", "mr-Deva", "ur"], mb: 31.8 },
	{ file: "ar.tzf", name: "Arabic (Standard + 11 dialects)", langs: ["ar", "ar-EG", "ar-Levantine", "ar-Gulf", "ar-IQ", "ar-MA", "ar-DZ", "ar-TN", "ar-LY", "ar-SD", "ar-YE", "ar-MR"], mb: 31.3 },
	{ file: "id-ms.tzf", name: "Indonesian, Malay", langs: ["id", "ms"], mb: 31.3 },
	{ file: "tr-az.tzf", name: "Turkish, Azerbaijani", langs: ["tr", "az"], mb: 31.3 },
	{ file: "vi.tzf", name: "Vietnamese", langs: ["vi"], mb: 35.1 },
	{ file: "pl-cs-sk.tzf", name: "Polish, Czech, Slovak", langs: ["pl", "cs", "sk"], mb: 31.8 },
	{ file: "nl-sv-no-da-is-af.tzf", name: "Dutch, Swedish, Norwegian, Danish, Icelandic, Afrikaans", langs: ["nl", "sv", "no-Bokmål", "no-Nynorsk", "da", "is", "af"], mb: 36.5 },
	{ file: "bg-sr-hr-bs-sl-mk.tzf", name: "Bulgarian, Serbian, Croatian, Bosnian, Slovenian, Macedonian", langs: ["bg", "sr", "sr_latn", "hr", "bs", "sl", "mk"], mb: 35.8 },
	{ file: "hu-fi-et.tzf", name: "Hungarian, Finnish, Estonian", langs: ["hu", "fi", "et"], mb: 36.2 },
	{ file: "ro-sq.tzf", name: "Romanian, Albanian", langs: ["ro", "sq"], mb: 35.1 },
	{ file: "el.tzf", name: "Greek", langs: ["el"], mb: 34.2 },
	{ file: "he.tzf", name: "Hebrew", langs: ["he"], mb: 36.1 },
	{ file: "fa.tzf", name: "Persian", langs: ["fa"], mb: 35.8 },
	{ file: "th-lo.tzf", name: "Thai, Lao", langs: ["th", "lo"], mb: 35.1 },
	{ file: "ta-te-kn-ml.tzf", name: "Tamil, Telugu, Kannada, Malayalam", langs: ["ta", "te", "kn", "ml"], mb: 37.0 },
	{ file: "gu-bn-pa-si-or-as.tzf", name: "Gujarati, Bengali, Punjabi, Sinhala, Odia, Assamese", langs: ["gu", "bn", "pa", "si", "or", "as"], mb: 36.5 },
	{ file: "bn.tzf", name: "Bengali (dedicated)", langs: ["bn"], mb: 34.2 },
	{ file: "yue.tzf", name: "Cantonese", langs: ["yue"], mb: 37.9 },
	{ file: "lt-lv.tzf", name: "Lithuanian, Latvian", langs: ["lt", "lv"], mb: 35.1 },
	{ file: "ka-hy.tzf", name: "Georgian, Armenian", langs: ["ka", "hy"], mb: 35.1 },
	{ file: "kk-ky.tzf", name: "Kazakh, Kyrgyz", langs: ["kk", "ky"], mb: 36.0 },
	{ file: "uz.tzf", name: "Uzbek", langs: ["uz-Latn", "uz-Latin-Russian", "uz-Cyrl"], mb: 34.2 },
	{ file: "ku.tzf", name: "Kurdish (Kurmanji, Sorani)", langs: ["ku-Kurmanji", "ku-Sorani"], mb: 35.1 },
	{ file: "tt-ba.tzf", name: "Tatar, Bashkir", langs: ["tt", "ba"], mb: 36.0 },
	{ file: "mn.tzf", name: "Mongolian", langs: ["mn"], mb: 35.0 },
	{ file: "tg.tzf", name: "Tajik", langs: ["tg"], mb: 35.0 },
	{ file: "tk.tzf", name: "Turkmen", langs: ["tk"], mb: 35.0 },
	{ file: "am.tzf", name: "Amharic", langs: ["am"], mb: 35.0 },
	{ file: "be.tzf", name: "Belarusian", langs: ["be"], mb: 35.1 },
	{ file: "my.tzf", name: "Burmese", langs: ["my"], mb: 34.2 },
	{ file: "en-km.tzf", name: "Khmer", langs: ["km"], mb: 30.1 },
	{ file: "en-fa.tzf", name: "English, Persian (bilingual)", langs: ["en", "fa"], mb: 30.1 },
];

export const LANGUAGE_DISPLAY_NAMES: Record<string, string> = {
	en: "English",
	ru: "Русский",
	uk: "Українська",
	es: "Español",
	it: "Italiano",
	pt: "Português",
	uz: "Oʻzbekcha",
	fa: "فارسی",
	km: "ខ្មែរ",
	ar: "العربية",
	id: "Bahasa Indonesia",
	ms: "Bahasa Melayu",
	fr: "Français",
	de: "Deutsch",
	zh: "中文",
	tr: "Türkçe",
	az: "Azərbaycan dili",
	hi: "हिन्दी",
	mr: "मराठी",
	ur: "اردو",
	pl: "Polski",
	cs: "Čeština",
	sk: "Slovenčina",
	bg: "Български",
	sr: "Српски",
	sr_latn: "Srpski (Latinica)",
	hr: "Hrvatski",
	bs: "Bosanski",
	sl: "Slovenščina",
	mk: "Македонски",
	nl: "Nederlands",
	sv: "Svenska",
	no: "Norsk",
	nn: "Norsk nynorsk",
	da: "Dansk",
	is: "Íslenska",
	af: "Afrikaans",
	ja: "日本語",
	ko: "한국어",
	vi: "Tiếng Việt",
	he: "עברית",
	th: "ไทย",
	lo: "ລາວ",
	my: "မြန်မာ",
	gu: "ગુજરાતી",
	bn: "বাংলা",
	pa: "ਪੰਜਾਬੀ",
	si: "සිංහල",
	or: "ଓଡ଼ିଆ",
	as: "অসমীয়া",
	ta: "தமிழ்",
	te: "తెలుగు",
	kn: "ಕನ್ನಡ",
	ml: "മലയാളം",
	hu: "Magyar",
	fi: "Suomi",
	et: "Eesti",
	ro: "Română",
	sq: "Shqip",
	el: "Ελληνικά",
	ka: "ქართული",
	hy: "Հայերեն",
	yue: "廣東話",
	lt: "Lietuvių",
	lv: "Latviešu",
	ku: "Kurdî",
	kmr: "Kurmancî",
	ckb: "کوردیی ناوەندی",
	tt: "Татарча",
	ba: "Башҡортса",
	mn: "Монгол",
	tg: "Тоҷикӣ",
	tk: "Türkmençe",
	am: "አማርኛ",
	be: "Беларуская",
};

/** Maps tinylid base codes to TinyASR model codes. */
export const TINYLID_CODE_ALIASES: Record<string, string> = {
	nn: "no-Nynorsk",
	kmr: "ku-Kurmanji",
	ckb: "ku-Sorani",
};

/** Mapping of tinylid / ISO language codes to primary model pack filename. */
export const LANGUAGE_TO_MODEL_FILE: Record<string, string> = {
	en: "en-ru-uk.tzf",
	ru: "en-ru-uk.tzf",
	uk: "en-ru-uk.tzf",
	es: "en-es-it-pt.tzf",
	it: "en-es-it-pt.tzf",
	pt: "en-es-it-pt.tzf",
	uz: "uz.tzf",
	fa: "fa.tzf",
	km: "en-km.tzf",
	ar: "ar.tzf",
	id: "id-ms.tzf",
	ms: "id-ms.tzf",
	fr: "fr-de.tzf",
	de: "fr-de.tzf",
	zh: "zh.tzf",
	tr: "tr-az.tzf",
	az: "tr-az.tzf",
	hi: "hi-mr-ur.tzf",
	mr: "hi-mr-ur.tzf",
	ur: "hi-mr-ur.tzf",
	pl: "pl-cs-sk.tzf",
	cs: "pl-cs-sk.tzf",
	sk: "pl-cs-sk.tzf",
	bg: "bg-sr-hr-bs-sl-mk.tzf",
	sr: "bg-sr-hr-bs-sl-mk.tzf",
	hr: "bg-sr-hr-bs-sl-mk.tzf",
	bs: "bg-sr-hr-bs-sl-mk.tzf",
	sl: "bg-sr-hr-bs-sl-mk.tzf",
	mk: "bg-sr-hr-bs-sl-mk.tzf",
	ko: "ko.tzf",
	vi: "vi.tzf",
	nl: "nl-sv-no-da-is-af.tzf",
	sv: "nl-sv-no-da-is-af.tzf",
	no: "nl-sv-no-da-is-af.tzf",
	nn: "nl-sv-no-da-is-af.tzf",
	da: "nl-sv-no-da-is-af.tzf",
	is: "nl-sv-no-da-is-af.tzf",
	af: "nl-sv-no-da-is-af.tzf",
	ja: "ja.tzf",
	he: "he.tzf",
	kk: "kk-ky.tzf",
	ky: "kk-ky.tzf",
	th: "th-lo.tzf",
	lo: "th-lo.tzf",
	my: "my.tzf",
	gu: "gu-bn-pa-si-or-as.tzf",
	bn: "bn.tzf",
	pa: "gu-bn-pa-si-or-as.tzf",
	si: "gu-bn-pa-si-or-as.tzf",
	or: "gu-bn-pa-si-or-as.tzf",
	as: "gu-bn-pa-si-or-as.tzf",
	ta: "ta-te-kn-ml.tzf",
	te: "ta-te-kn-ml.tzf",
	kn: "ta-te-kn-ml.tzf",
	ml: "ta-te-kn-ml.tzf",
	hu: "hu-fi-et.tzf",
	fi: "hu-fi-et.tzf",
	et: "hu-fi-et.tzf",
	ro: "ro-sq.tzf",
	sq: "ro-sq.tzf",
	el: "el.tzf",
	ka: "ka-hy.tzf",
	hy: "ka-hy.tzf",
	yue: "yue.tzf",
	lt: "lt-lv.tzf",
	lv: "lt-lv.tzf",
	kmr: "ku.tzf",
	ckb: "ku.tzf",
	ku: "ku.tzf",
	tt: "tt-ba.tzf",
	ba: "tt-ba.tzf",
	mn: "mn.tzf",
	tg: "tg.tzf",
	tk: "tk.tzf",
	am: "am.tzf",
	be: "be.tzf",
};

/** Spoken seconds and minimum tinylid probability checkpoints during live recording. */
export const TINYLID_CHECKPOINTS: ReadonlyArray<readonly [number, number]> = [
	[1, 0.85],
	[2, 0.75],
	[5, 0.6],
	[10, 0.6],
	[20, 0.6],
];

/** Minimum probability threshold to replace an unsure initial guess when recording stops. */
export const TINYLID_MOVE_THRESHOLD = 0.4;

export function baseLangCode(tag: string): string {
	const first = tag.split(/[-_]/)[0] ?? tag;
	return first.toLowerCase();
}

export function formatLanguageDisplayName(code: string): string {
	if (code === "auto") return "Auto-detect";
	if (code === "sr_latn") return "Srpski (Latinica)";

	const base = baseLangCode(code);
	const parts = code.split("-").slice(1);
	const baseLabel =
		LANGUAGE_DISPLAY_NAMES[code] ??
		LANGUAGE_DISPLAY_NAMES[base] ??
		(() => {
			try {
				return new Intl.DisplayNames(["en"], { type: "language" }).of(base) ?? code;
			} catch {
				return code;
			}
		})();

	if (parts.length === 0 || LANGUAGE_DISPLAY_NAMES[code]) {
		return baseLabel;
	}

	const variant = parts.join(", ");
	return `${baseLabel} (${variant})`;
}

export function findModelByFile(file: string): TinyAsrModelSpec | undefined {
	return TINYASR_MODELS.find((m) => m.file === file);
}

export function resolveModelForLanguage(langCode: string): TinyAsrModelSpec {
	const normalized = TINYLID_CODE_ALIASES[langCode] ?? langCode;
	const exactMatch = TINYASR_MODELS.find((m) => m.langs.includes(normalized));
	if (exactMatch) return exactMatch;

	const base = baseLangCode(normalized);
	const mappedFile = LANGUAGE_TO_MODEL_FILE[normalized] ?? LANGUAGE_TO_MODEL_FILE[base];
	if (mappedFile) {
		const spec = findModelByFile(mappedFile);
		if (spec) return spec;
	}

	return TINYASR_MODELS[0]!;
}

export function resolveExactModelLanguageCode(
	modelFile: string,
	requestedLang: string,
	variantPrefs: Record<string, string> = {}
): string {
	const model = findModelByFile(modelFile);
	if (!model) return requestedLang;

	const aliased = TINYLID_CODE_ALIASES[requestedLang] ?? requestedLang;
	if (model.langs.includes(aliased)) return aliased;

	const base = baseLangCode(aliased);
	const variants = model.langs.filter((l) => baseLangCode(l) === base);
	if (variants.length > 0) {
		const preferred = variantPrefs[base];
		if (preferred && variants.includes(preferred)) {
			return preferred;
		}
		return variants[0]!;
	}

	return model.langs[0] ?? "en";
}

function isDisallowedIpv4MirrorHost(host: string): boolean {
	const octets = host.split(".").map(Number);
	if (
		octets.length !== 4 ||
		octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)
	) {
		return false;
	}

	const [first, second, third] = octets as [number, number, number, number];
	return (
		first === 0 || // current network / unspecified
		first === 10 || // RFC 1918
		(first === 100 && second >= 64 && second <= 127) || // shared address space
		first === 127 || // loopback
		(first === 169 && second === 254) || // link-local / metadata
		(first === 172 && second >= 16 && second <= 31) || // RFC 1918
		(first === 192 && second === 0 && third === 0) || // IETF protocol assignments
		(first === 192 && second === 0 && third === 2) || // documentation
		(first === 192 && second === 88 && third === 99) || // deprecated 6to4 relay anycast
		(first === 192 && second === 168) || // RFC 1918
		(first === 198 && (second === 18 || second === 19)) || // benchmarking
		(first === 198 && second === 51 && third === 100) || // documentation
		(first === 203 && second === 0 && third === 113) || // documentation
		first >= 224 // multicast and reserved
	);
}

function isDisallowedMirrorHost(hostname: string): boolean {
	const host = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
	if (
		host === "localhost" ||
		host.endsWith(".localhost") ||
		host === "local" ||
		host.endsWith(".local") ||
		host.endsWith(".internal") ||
		host.endsWith(".home.arpa")
	) {
		return true;
	}

	// Block all IPv6 literals: this covers loopback, ULA, link-local, mapped IPv4,
	// and zone/format variants without relying on incomplete textual prefix checks.
	if (host.includes(":")) return true;
	return isDisallowedIpv4MirrorHost(host);
}

/**
 * Validates that a user-configured custom mirror URL uses HTTPS without embedded
 * credentials, local/private/reserved address literals, and local-only names.
 */
export function validateCustomMirrorUrl(rawUrl: string): string {
	const trimmed = rawUrl.trim();
	if (!trimmed) {
		throw new Error("Custom mirror URL cannot be empty when custom mirror is selected.");
	}

	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		throw new Error("Custom mirror URL must be a valid HTTPS URL (for example, https://example.com/tinyasr/models/).");
	}

	if (parsed.protocol !== "https:") {
		throw new Error("Custom mirror URL must use HTTPS.");
	}
	if (parsed.username || parsed.password) {
		throw new Error("Custom mirror URL must not contain embedded credentials.");
	}
	if (isDisallowedMirrorHost(parsed.hostname)) {
		throw new Error("Custom mirror URL cannot target local, private, link-local, or reserved hosts.");
	}

	parsed.search = "";
	parsed.hash = "";
	const normalized = parsed.toString();
	return normalized.endsWith("/") ? normalized : `${normalized}/`;
}

export function getMirrorBaseUrl(mirror: ModelMirrorSource, customUrl?: string): string {
	if (mirror === "huggingface") return TINYASR_HUGGINGFACE_MIRROR_BASE;
	if (mirror === "custom") return validateCustomMirrorUrl(customUrl ?? "");
	return TINYASR_GITHUB_MIRROR_BASE;
}

export function getAllKnownLanguageOptions(): Array<{ code: string; label: string; modelFile: string }> {
	const seen = new Set<string>();
	const options: Array<{ code: string; label: string; modelFile: string }> = [];
	for (const model of TINYASR_MODELS) {
		for (const code of model.langs) {
			if (seen.has(code)) continue;
			seen.add(code);
			options.push({
				code,
				label: formatLanguageDisplayName(code),
				modelFile: model.file,
			});
		}
	}
	return options;
}
