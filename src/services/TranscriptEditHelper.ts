import { formatTinyAsrWords, rebuildWordTokensFromText } from "@/editor";
import type { TinyAsrEvent, WordToken } from "@/types";

export interface TranscriptBuffers {
	committedWords: WordToken[];
	openWords: WordToken[];
	tailWords: WordToken[];
}

export interface ReducedTranscriptState extends TranscriptBuffers {
	committedText: string;
	partialText: string;
	fullText: string;
	committedChanged: boolean;
}

/**
 * Pure reducer applying streaming TinyASR commit/replace/partial events to transcript buffers.
 */
export function reduceTinyAsrEvents(
	current: TranscriptBuffers,
	events: readonly TinyAsrEvent[]
): ReducedTranscriptState {
	let committed = [...current.committedWords];
	let open = [...current.openWords];
	let tail = [...current.tailWords];
	let committedChanged = false;

	for (const ev of events) {
		if (ev.type === "commit") {
			committed.push(...ev.words);
			open = [];
			tail = [];
			committedChanged = true;
		} else if (ev.type === "replace") {
			committed = [...ev.words];
			open = [];
			tail = [];
			committedChanged = true;
		} else if (ev.type === "partial") {
			open = ev.open;
			tail = ev.tail;
		}
	}

	return {
		committedWords: committed,
		openWords: open,
		tailWords: tail,
		committedText: formatTinyAsrWords(committed),
		partialText: formatTinyAsrWords([...open, ...tail]),
		fullText: formatTinyAsrWords([...committed, ...open, ...tail]),
		committedChanged,
	};
}

/**
 * Edits (or deletes when empty) a single committed word token by index or timestamp.
 * Returns null if the target word cannot be located.
 */
export function applyWordEdit(
	buffers: TranscriptBuffers,
	index: number,
	nextText: string,
	expectedStart?: number
): { committedWords: WordToken[]; committedText: string; fullText: string } | null {
	const current = [...buffers.committedWords];
	if (current.length === 0) return null;

	let targetIndex = index;
	const atIndex = current[index];
	if (
		expectedStart !== undefined &&
		(!atIndex || Math.abs(atIndex.start - expectedStart) > 0.001)
	) {
		const matched = current.findIndex((w) => Math.abs(w.start - expectedStart) <= 0.001);
		if (matched === -1) return null;
		targetIndex = matched;
	}
	if (targetIndex < 0 || targetIndex >= current.length) return null;

	const target = current[targetIndex]!;
	const trimmed = nextText.trim();
	if (!trimmed) {
		current.splice(targetIndex, 1);
	} else {
		const split = trimmed.split(/\s+/).filter(Boolean);
		const replacements: WordToken[] = split.map((word, offset) => ({
			text: word,
			start: target.start,
			end: target.end,
			...(offset === 0 && target.join ? { join: true } : {}),
		}));
		current.splice(targetIndex, 1, ...replacements);
	}

	return {
		committedWords: current,
		committedText: formatTinyAsrWords(current),
		fullText: formatTinyAsrWords([...current, ...buffers.openWords, ...buffers.tailWords]),
	};
}

/**
 * Replaces committed transcript text while preserving any trailing words appended after
 * `baseCommittedCount` during active dictation.
 */
export function applyTranscriptReplace(
	buffers: TranscriptBuffers,
	nextText: string,
	baseCommittedCount?: number
): { committedWords: WordToken[]; committedText: string; fullText: string } {
	const current = buffers.committedWords;
	const hasNewTail =
		typeof baseCommittedCount === "number" &&
		baseCommittedCount >= 0 &&
		current.length > baseCommittedCount;

	const editedHead = rebuildWordTokensFromText(
		nextText,
		hasNewTail ? current.slice(0, baseCommittedCount) : current
	);
	const nextCommitted = hasNewTail
		? [...editedHead, ...current.slice(baseCommittedCount)]
		: editedHead;

	return {
		committedWords: nextCommitted,
		committedText: formatTinyAsrWords(nextCommitted),
		fullText: formatTinyAsrWords([...nextCommitted, ...buffers.openWords, ...buffers.tailWords]),
	};
}
