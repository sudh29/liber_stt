import type { WordToken } from "@/types";

/**
 * Formats TinyASR word tokens into natural text, respecting `join` flags
 * (CJK characters, Khmer syllables) and `tinypar` paragraph newline tokens.
 */
export function formatTinyAsrWords(words: readonly WordToken[]): string {
	let out = "";
	for (let i = 0; i < words.length; i++) {
		const w = words[i];
		if (!w || !w.text) continue;

		if (w.text === "\n" || w.text === "\n\n") {
			out += w.text;
			continue;
		}

		const prev = out.length > 0 ? out[out.length - 1] : "";
		const needsSpace =
			out.length > 0 &&
			!w.join &&
			prev !== "\n" &&
			prev !== " " &&
			prev !== "\t";

		if (needsSpace) {
			out += " ";
		}
		out += w.text;
	}
	return out;
}

/**
 * Applies smart leading/trailing whitespace around dictated text based on surrounding note characters.
 */
export function formatInsertionSpan(
	rawText: string,
	charBeforeCursor: string,
	charAfterCursor: string,
	options: { smartSpacing: boolean; trailingSpace: boolean }
): string {
	const trimmed = rawText.replace(/^\s+/, "");
	if (!trimmed) return "";

	const needsLeading =
		options.smartSpacing &&
		charBeforeCursor.length > 0 &&
		!/\s/.test(charBeforeCursor) &&
		!/^[,.;:!?)\]}]/.test(trimmed);

	const needsTrailing =
		options.trailingSpace &&
		!/\s$/.test(trimmed) &&
		(charAfterCursor.length === 0 || !/^\s/.test(charAfterCursor));

	return `${needsLeading ? " " : ""}${trimmed}${needsTrailing ? " " : ""}`;
}
