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

/**
 * Rebuilds a `WordToken[]` list from edited plain text while preserving existing
 * timestamps for matching leading/trailing tokens.
 */
export function rebuildWordTokensFromText(
	text: string,
	previousWords: readonly WordToken[] = []
): WordToken[] {
	const rawTokens: WordToken[] = [];
	const parts = text.split(/(\n\n|\n)/);
	for (const part of parts) {
		if (!part) continue;
		if (part === "\n\n" || part === "\n") {
			rawTokens.push({ text: part, start: 0, end: 0 });
			continue;
		}
		for (const word of part.trim().split(/\s+/)) {
			if (!word) continue;
			rawTokens.push({ text: word, start: 0, end: 0 });
		}
	}

	if (previousWords.length === 0 || rawTokens.length === 0) {
		return rawTokens;
	}

	let prefix = 0;
	while (
		prefix < rawTokens.length &&
		prefix < previousWords.length &&
		rawTokens[prefix]?.text === previousWords[prefix]?.text
	) {
		const prev = previousWords[prefix]!;
		rawTokens[prefix] = { ...prev };
		prefix++;
	}

	let prevIdx = previousWords.length - 1;
	let nextIdx = rawTokens.length - 1;
	while (
		nextIdx >= prefix &&
		prevIdx >= prefix &&
		rawTokens[nextIdx]?.text === previousWords[prevIdx]?.text
	) {
		const prev = previousWords[prevIdx]!;
		rawTokens[nextIdx] = { ...prev };
		prevIdx--;
		nextIdx--;
	}

	return rawTokens;
}
