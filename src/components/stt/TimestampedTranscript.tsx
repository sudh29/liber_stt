import React from "react";
import type { WordToken } from "@/types";

export interface TimestampedTranscriptProps {
	committedWords: readonly WordToken[];
	partialText: string;
	audioPreviewUrl: string | null;
	placeholder: string;
	onSeekWord?: (seconds: number) => void;
	onEditWord?: (index: number, nextText: string, expectedStart?: number) => void;
	activeTimeSec?: number | null;
}

/**
 * Renders TinyASR committed word tokens—clickable to edit inline while dictating (or
 * double-clicked / switched via Edit after capture) and clickable to seek audio when an
 * audio preview is loaded—followed by live muted partial hypotheses.
 */
export function TimestampedTranscript({
	committedWords,
	partialText,
	audioPreviewUrl,
	placeholder,
	onSeekWord,
	onEditWord,
	activeTimeSec = null,
}: TimestampedTranscriptProps) {
	const [editingIdx, setEditingIdx] = React.useState<number | null>(null);
	const [draftText, setDraftText] = React.useState("");
	const inputRef = React.useRef<HTMLInputElement>(null);
	const skipBlurCommitRef = React.useRef(false);

	React.useEffect(() => {
		if (editingIdx !== null && inputRef.current) {
			inputRef.current.focus();
			inputRef.current.select();
		}
	}, [editingIdx]);

	React.useEffect(() => {
		if (committedWords.length === 0) {
			setEditingIdx(null);
		}
	}, [committedWords.length]);

	if (committedWords.length === 0 && !partialText) {
		return <p className="liber-voice-placeholder">{placeholder}</p>;
	}

	const canSeek = Boolean(audioPreviewUrl && onSeekWord);
	const canEdit = Boolean(onEditWord);

	const beginWordEdit = (idx: number, token: WordToken) => {
		if (!canEdit) return;
		skipBlurCommitRef.current = false;
		setEditingIdx(idx);
		setDraftText(token.text);
	};

	const commitWordEdit = (idx: number, expectedStart: number) => {
		setEditingIdx(null);
		onEditWord?.(idx, draftText, expectedStart);
	};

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
					const isEditingThis = editingIdx === idx;

					return (
						<React.Fragment key={idx}>
							{needsSpace ? " " : ""}
							{isEditingThis ? (
								<input
									ref={inputRef}
									type="text"
									className="liber-voice-word-edit-input"
									size={Math.max(2, draftText.length + 1)}
									aria-label={`Edit word ${w.text}`}
									value={draftText}
									onChange={(e) => setDraftText(e.target.value)}
									onKeyDown={(e) => {
										if (e.key === "Enter") {
											e.preventDefault();
											skipBlurCommitRef.current = true;
											commitWordEdit(idx, w.start);
										} else if (e.key === "Escape") {
											e.preventDefault();
											skipBlurCommitRef.current = true;
											setEditingIdx(null);
										}
									}}
									onBlur={() => {
										if (skipBlurCommitRef.current) {
											skipBlurCommitRef.current = false;
											return;
										}
										commitWordEdit(idx, w.start);
									}}
								/>
							) : canSeek ? (
								<button
									type="button"
									className={`liber-voice-word-btn ${isActive ? "is-playing" : ""}`}
									onClick={() => onSeekWord?.(w.start)}
									onDoubleClick={
										canEdit
											? (e) => {
													e.preventDefault();
													beginWordEdit(idx, w);
												}
											: undefined
									}
									title={
										canEdit
											? `Play from ${w.start.toFixed(1)}s (double-click to edit)`
											: `Play from ${w.start.toFixed(1)}s`
									}
								>
									{w.text}
								</button>
							) : canEdit ? (
								<button
									type="button"
									className="liber-voice-word-btn is-editable"
									onClick={() => beginWordEdit(idx, w)}
									title="Click to edit word"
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
