import en from "@/locales/en.json";

const locales: Record<string, Record<string, string>> = {
	en,
};

/**
 * Looks up a localized UI string by key, falling back to the key itself.
 */
export function t(key: string): string {
	return locales["en"]?.[key] ?? key;
}

/**
 * Formats a localized UI string replacing `{param}` placeholders.
 */
export function tWithParams(key: string, params: Record<string, string | number>): string {
	let text = t(key);
	for (const [paramKey, paramValue] of Object.entries(params)) {
		text = text.replace(new RegExp(`\\{${paramKey}\\}`, "g"), String(paramValue));
	}
	return text;
}
