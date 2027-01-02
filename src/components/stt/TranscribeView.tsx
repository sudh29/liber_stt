import React from "react";
import { formatLanguageDisplayName } from "@/constants";
import { formatTinyAsrWords } from "@/editor";
import type { DictationHistoryEntry, DictationSnapshot } from "@/types";
import { t } from "@/utils/i18n/i18n";
import { AudioPlayerBar } from "@/components/shared/AudioPlayerBar";
import { ManualCopyDialog } from "@/components/shared/ManualCopyDialog";
import { TimestampedTranscript } from "./TimestampedTranscript";
import "./TranscribeView.css";

export interface TranscribeViewProps {
	snapshot: DictationSnapshot;
	history: DictationHistoryEntry[];
	onPickVaultAudioFile: () => void;
	onTranscribeExternalFile: (file: File) => void;
	onInsertAtCursor: (text?: string) => void;
	onAppendDailyNote: (text?: string) => void;
	onCreateNote: (text?: string) => void;
	onEditWord?: (index: number, nextText: string, expectedStart?: number) => void;
	onUpdateTranscriptText?: (nextText: string) => void;
	onClearHistory: () => void;
}

export function TranscribeView({
	snapshot,
	history,
	onPickVaultAudioFile,
	onTranscribeExternalFile,
	onInsertAtCursor,
	onAppendDailyNote,
	onCreateNote,
	onEditWord,
	onUpdateTranscriptText,
	onClearHistory,
}: TranscribeViewProps) {
	const fileInputRef = React.useRef<HTMLInputElement>(null);
	const audioRef = React.useRef<HTMLAudioElement>(null);
	const [isDragOver, setIsDragOver] = React.useState(false);
	const [activeTimeSec, setActiveTimeSec] = React.useState<number | null>(null);
	const [manualCopyText, setManualCopyText] = React.useState<string | null>(null);
	const [isEditingResult, setIsEditingResult] = React.useState(false);
	const [resultDraft, setResultDraft] = React.useState("");
	const isBusy =
		snapshot.status === "transcribing-file" ||
		snapshot.status === "listening" ||
		snapshot.status === "paused";

	React.useEffect(() => {
		if (!snapshot.fullText && snapshot.committedWords.length === 0) {
			setIsEditingResult(false);
		}
	}, [snapshot.fullText, snapshot.committedWords.length]);

	const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
		e.preventDefault();
		setIsDragOver(false);
		const file = e.dataTransfer.files?.[0];
		if (file && !isBusy) {
			onTranscribeExternalFile(file);
		}
	};

	const handleSeekWord = (seconds: number) => {
		const el = audioRef.current;
		if (!el) return;
		el.currentTime = Math.max(0, seconds);
		setActiveTimeSec(seconds);
		void el.play().catch(() => {});
	};

	return (
		<div className="liber-voice-transcribe-page">
			<div
				className={`liber-voice-dropzone ${isDragOver ? "is-dragover" : ""}`}
				onDragOver={(e) => {
					e.preventDefault();
					setIsDragOver(true);
				}}
				onDragLeave={() => setIsDragOver(false)}
				onDrop={handleDrop}
			>
				<p className="liber-voice-dropzone-text">{t("transcribe.dropHint")}</p>
				<div className="liber-voice-dropzone-actions">
					<button
						type="button"
						className="mod-cta"
						disabled={isBusy}
						onClick={onPickVaultAudioFile}
					>
						{t("transcribe.pickFile")}
					</button>
					<button
						type="button"
						disabled={isBusy}
						onClick={() => fileInputRef.current?.click()}
					>
						Choose device file…
					</button>
					<input
						ref={fileInputRef}
						type="file"
						accept="audio/*,video/*"
						className="liber-voice-hidden-input"
						aria-label="Choose audio or video file to transcribe"
						onChange={(e) => {
							const f = e.target.files?.[0];
							if (f) onTranscribeExternalFile(f);
							e.target.value = "";
						}}
					/>
				</div>
			</div>

			{snapshot.status === "transcribing-file" ? (
				<div className="liber-voice-progress-card" role="status" aria-live="polite">
					<progress value={snapshot.fileProgress} max={1} />
					<span>{snapshot.statusDetail}</span>
				</div>
			) : null}

			{snapshot.errorMessage ? (
				<div className="liber-voice-error-banner" role="alert">
					{snapshot.errorMessage}
				</div>
			) : null}

			{snapshot.fullText ? (
				<div className="liber-voice-result-card">
					<div className="liber-voice-result-meta">
						<span>{snapshot.statusDetail}</span>
						{onUpdateTranscriptText ? (
							<span className="liber-voice-header-meta">
								{isEditingResult ? (
									<>
										<button
											type="button"
											className="liber-voice-transcript-edit-btn"
											onClick={() => setIsEditingResult(false)}
										>
											{t("common.cancel")}
										</button>
										<button
											type="button"
											className="liber-voice-transcript-edit-btn is-active"
											aria-label="Save transcript edits"
											onClick={() => {
												onUpdateTranscriptText(resultDraft);
												setIsEditingResult(false);
											}}
										>
											Done
										</button>
									</>
								) : (
									<button
										type="button"
										className="liber-voice-transcript-edit-btn"
										aria-label="Edit transcript"
										onClick={() => {
											setResultDraft(
												snapshot.committedWords.length > 0
													? formatTinyAsrWords(snapshot.committedWords)
													: snapshot.fullText
											);
											setIsEditingResult(true);
										}}
									>
										Edit
									</button>
								)}
							</span>
						) : null}
					</div>
					{snapshot.audioPreviewUrl ? (
						<AudioPlayerBar
							src={snapshot.audioPreviewUrl}
							durationHintSec={snapshot.durationSec}
							audioRef={audioRef}
							onTimeUpdate={setActiveTimeSec}
							onEnded={() => setActiveTimeSec(null)}
						/>
					) : null}
					<div className="liber-voice-result-text">
						{isEditingResult ? (
							<textarea
								className="liber-voice-transcript-editor"
								aria-label="Edit transcript text"
								value={resultDraft}
								onChange={(e) => setResultDraft(e.target.value)}
								onKeyDown={(e) => {
									if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
										e.preventDefault();
										onUpdateTranscriptText?.(resultDraft);
										setIsEditingResult(false);
									} else if (e.key === "Escape") {
										e.preventDefault();
										setIsEditingResult(false);
									}
								}}
								autoFocus
							/>
						) : (
							<TimestampedTranscript
								committedWords={snapshot.committedWords}
								partialText={snapshot.partialText}
								audioPreviewUrl={snapshot.audioPreviewUrl}
								placeholder=""
								onSeekWord={handleSeekWord}
								onEditWord={onEditWord}
								activeTimeSec={activeTimeSec}
							/>
						)}
					</div>
					<div className="liber-voice-result-actions">
						<button type="button" className="mod-cta" onClick={() => onInsertAtCursor()}>
							{t("transcribe.exportToNote")}
						</button>
						<button type="button" onClick={() => onAppendDailyNote()}>
							{t("dictate.appendDailyNote")}
						</button>
						<button type="button" onClick={() => onCreateNote()}>
							{t("transcribe.exportNewNote")}
						</button>
						<button type="button" onClick={() => setManualCopyText(snapshot.fullText)}>
							{t("common.copy")}
						</button>
					</div>
				</div>
			) : null}

			<div className="liber-voice-history-section">
				<div className="liber-voice-history-header">
					<h3>{t("transcribe.historyTitle")}</h3>
					{history.length > 0 ? (
						<button type="button" onClick={onClearHistory}>
							{t("common.clear")}
						</button>
					) : null}
				</div>
				{history.length === 0 ? (
					<p className="liber-voice-history-empty">{t("transcribe.historyEmpty")}</p>
				) : (
					<ul className="liber-voice-history-list">
						{history.slice(0, 30).map((item) => (
							<li key={item.id} className="liber-voice-history-item">
								<div className="liber-voice-history-meta">
									<span>
										{formatLanguageDisplayName(item.language)} ·{" "}
										{item.durationSec.toFixed(1)}s · {item.source}
									</span>
									<span>{new Date(item.timestamp).toLocaleTimeString()}</span>
								</div>
								<div className="liber-voice-history-text">{item.text}</div>
								<div className="liber-voice-history-actions">
									<button type="button" onClick={() => onInsertAtCursor(item.text)}>
										Insert
									</button>
									<button type="button" onClick={() => onAppendDailyNote(item.text)}>
										{t("dictate.appendDailyNote")}
									</button>
									<button type="button" onClick={() => setManualCopyText(item.text)}>
										{t("common.copy")}
									</button>
								</div>
							</li>
						))}
					</ul>
				)}
			</div>
			{manualCopyText !== null ? (
				<ManualCopyDialog text={manualCopyText} onClose={() => setManualCopyText(null)} />
			) : null}
		</div>
	);
}
