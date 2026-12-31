import React from "react";
import type { WordToken } from "@/types";

export interface TimestampedTranscriptProps {
	committedWords: readonly WordToken[];
	partialText: string;
	audioPreviewUrl: string | null;
	placeholder: string;
	onSeekWord?: (seconds: number) => void;
	activeTimeSec?: number | null;
}

/**
 * Renders TinyASR committed word tokens (clickable to jump audio playback when a preview URL
 * is present) followed by live muted partial hypotheses, respecting `join` and paragraph breaks.
 */
export function TimestampedTranscript({
	committedWords,
	partialText,
	audioPreviewUrl,
	placeholder,
	onSeekWord,
	activeTimeSec = null,
}: TimestampedTranscriptProps) {
	if (committedWords.length === 0 && !partialText) {
		return <p className="liber-voice-placeholder">{placeholder}</p>;
	}

	const interactive = Boolean(audioPreviewUrl && onSeekWord);

	return (
		<>
			<span className="liber-voice-committed-text">
				{committedWords.map((w, idx) => {
					if (w.text === "\n" || w.text === "\n\n") {
						return <React.Fragment key={idx}>{w.text}</React.Fragment>;
					}
					const prev = committedWords[idx - 1];
					const needsSpace =
						idx > 0 && !w.join && prev && prev.text !== "\n" && prev.text !== "\n\n";
					const isActive =
						activeTimeSec !== null &&
						activeTimeSec >= w.start &&
						activeTimeSec <= Math.max(w.end, w.start + 0.08);

					return (
						<React.Fragment key={idx}>
							{needsSpace ? " " : ""}
							{interactive ? (
								<button
									type="button"
									className={`liber-voice-word-btn ${isActive ? "is-playing" : ""}`}
									onClick={() => onSeekWord?.(w.start)}
									title={`Play from ${w.start.toFixed(1)}s`}
								>
									{w.text}
								</button>
							) : (
								w.text
							)}
						</React.Fragment>
					);
				})}
			</span>
			{partialText ? (
				<span className="liber-voice-partial-text">
					{committedWords.length > 0 ? " " : ""}
					{partialText}
				</span>
			) : null}
		</>
	);
}
