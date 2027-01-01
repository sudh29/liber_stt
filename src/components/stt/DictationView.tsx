import React from "react";
import { setIcon } from "obsidian";
import {
	findModelByFile,
	formatLanguageDisplayName,
	getAllKnownLanguageOptions,
	TINYASR_LID_FILE,
	TINYASR_VAD_FILE,
} from "@/constants";
import { formatTinyAsrWords } from "@/editor";
import type {
	DictationSnapshot,
	ModelDownloadProgress,
	PlatformCapabilitiesReport,
	SttSettings,
} from "@/types";
import { t } from "@/utils/i18n/i18n";
import { copyTextToClipboard } from "@/utils/ui/clipboard";
import { AudioPlayerBar } from "@/components/shared/AudioPlayerBar";
import { TimestampedTranscript } from "./TimestampedTranscript";
import "./DictationView.css";

export interface DictationViewProps {
	snapshot: DictationSnapshot;
	settings: SttSettings;
	installedModels: Set<string>;
	downloadProgress: ModelDownloadProgress | null;
	capabilities: PlatformCapabilitiesReport | null;
	hasRequiredModels: boolean;
	targetModelFile: string;
	onToggleDictation: () => void;
	onStopDictation?: () => void;
	onPauseDictation?: () => void;
	onResumeDictation?: () => void;
	onSelectLanguage: (langCode: string) => void;
	onSelectMicrophone: (deviceId: string) => void;
	onRefreshMicrophones: () => void;
	onCycleInsertionMode?: () => void;
	onToggleSaveAudioClips?: () => void;
	onPickAudioClipsFolder?: () => void;
	onSetAudioClipsFolder?: (folder: string) => void;
	onToggleEmbedAudioLink?: () => void;
	onDownloadRequired: () => void;
	onCancelDownload: () => void;
	onInsertAtCursor: () => void;
	onAppendDailyNote: () => void;
	onCreateNote: () => void;
	onEditWord?: (index: number, nextText: string, expectedStart?: number) => void;
	onUpdateTranscriptText?: (nextText: string, baseCommittedCount?: number) => void;
	onSaveToVault?: () => void;
	onSaveWav: () => void;
	onDiscardAudio?: () => void;
	onClear: () => void;
	onOpenModelsTab: () => void;
}

function formatDuration(sec: number): string {
	const total = Math.max(0, Math.floor(sec));
	const m = Math.floor(total / 60);
	const s = total % 60;
	return `${m}:${String(s).padStart(2, "0")}`;
}

export function DictationView({
	snapshot,
	settings,
	installedModels,
	downloadProgress,
	capabilities,
	hasRequiredModels,
	targetModelFile,
	onToggleDictation,
	onStopDictation,
	onPauseDictation,
	onResumeDictation,
	onSelectLanguage,
	onSelectMicrophone,
	onRefreshMicrophones,
	onCycleInsertionMode,
	onToggleSaveAudioClips,
	onPickAudioClipsFolder,
	onSetAudioClipsFolder,
	onToggleEmbedAudioLink,
	onDownloadRequired,
	onCancelDownload,
	onInsertAtCursor,
	onAppendDailyNote,
	onCreateNote,
	onEditWord,
	onUpdateTranscriptText,
	onSaveToVault,
	onSaveWav,
	onDiscardAudio,
	onClear,
	onOpenModelsTab,
}: DictationViewProps) {
	const micBtnRef = React.useRef<HTMLButtonElement>(null);
	const pauseBtnRef = React.useRef<HTMLButtonElement>(null);
	const refreshBtnRef = React.useRef<HTMLButtonElement>(null);
	const ringRef = React.useRef<HTMLDivElement>(null);
	const scrollRef = React.useRef<HTMLDivElement>(null);
	const audioRef = React.useRef<HTMLAudioElement>(null);
	const [copiedNotice, setCopiedNotice] = React.useState(false);
	const [activeTimeSec, setActiveTimeSec] = React.useState<number | null>(null);
	const [editingFolder, setEditingFolder] = React.useState(false);
	const [folderDraft, setFolderDraft] = React.useState(settings.audioClipsFolder);
	const [isEditingTranscript, setIsEditingTranscript] = React.useState(false);
	const [transcriptDraft, setTranscriptDraft] = React.useState("");
	const [editBaseCount, setEditBaseCount] = React.useState<number | undefined>(undefined);

	const languageOptions = React.useMemo(() => getAllKnownLanguageOptions(), []);
	const isListening = snapshot.status === "listening" || snapshot.status === "starting";
	const isSessionActive = isListening || snapshot.status === "paused";
	const isBusy = snapshot.status === "finalizing" || snapshot.status === "downloading";

	const showMicPicker =
		capabilities?.osClass === "desktop" || snapshot.availableMicrophones.length > 1;

	React.useEffect(() => {
		if (micBtnRef.current) {
			setIcon(micBtnRef.current, isSessionActive ? "square" : "mic");
		}
	}, [isSessionActive]);

	React.useEffect(() => {
		if (pauseBtnRef.current) {
			setIcon(pauseBtnRef.current, snapshot.status === "paused" ? "play" : "pause");
		}
	}, [snapshot.status]);

	React.useEffect(() => {
		if (refreshBtnRef.current && showMicPicker) {
			setIcon(refreshBtnRef.current, "refresh-cw");
		}
	}, [showMicPicker]);

	React.useEffect(() => {
		if (!ringRef.current) return;
		const level = isListening ? Math.min(1, Math.max(0.05, snapshot.meter.rms * 5)) : 0;
		ringRef.current.style.setProperty("--mic-level", String(level));
	}, [isListening, snapshot.meter.rms]);

	React.useEffect(() => {
		const el = scrollRef.current;
		if (el && isListening && !isEditingTranscript) {
			el.scrollTop = el.scrollHeight;
		}
	}, [snapshot.fullText, isListening, isEditingTranscript]);

	React.useEffect(() => {
		if (!snapshot.fullText && snapshot.committedWords.length === 0) {
			setIsEditingTranscript(false);
		}
	}, [snapshot.fullText, snapshot.committedWords.length]);

	React.useEffect(() => {
		if (!snapshot.audioPreviewUrl) {
			setActiveTimeSec(null);
		}
	}, [snapshot.audioPreviewUrl]);

	React.useEffect(() => {
		setFolderDraft(settings.audioClipsFolder);
	}, [settings.audioClipsFolder]);

	const modelSpec = findModelByFile(targetModelFile);
	const missingVad = !installedModels.has(TINYASR_VAD_FILE);
	const missingLid =
		settings.defaultLanguage === "auto" && !installedModels.has(TINYASR_LID_FILE);

	const folderLabel = settings.audioClipsFolder?.trim()
		? `${settings.audioClipsFolder.trim()}/`
		: "Vault root (/)";

	const insertionLabel =
		settings.insertionMode === "live-cursor"
			? "Live cursor"
			: settings.insertionMode === "commit-only"
				? "Sentences"
				: "Manual";

	const handleCopy = async () => {
		if (!snapshot.fullText.trim()) return;
		const ok = await copyTextToClipboard(snapshot.fullText.trim());
		if (ok) {
			setCopiedNotice(true);
			window.setTimeout(() => setCopiedNotice(false), 1600);
		}
	};

	const handleSeekWord = (seconds: number) => {
		const el = audioRef.current;
		if (!el) return;
		el.currentTime = Math.max(0, seconds);
		setActiveTimeSec(seconds);
		void el.play().catch(() => {});
	};

	const commitFolderDraft = () => {
		onSetAudioClipsFolder?.(folderDraft);
		setEditingFolder(false);
	};

	const canEditTranscript =
		Boolean(onUpdateTranscriptText) &&
		(snapshot.committedWords.length > 0 || snapshot.fullText.trim().length > 0);

	const startTranscriptEdit = () => {
		const baseText =
			snapshot.committedWords.length > 0
				? formatTinyAsrWords(snapshot.committedWords)
				: snapshot.fullText;
		setEditBaseCount(snapshot.committedWords.length);
		setTranscriptDraft(baseText);
		setIsEditingTranscript(true);
	};

	const commitTranscriptEdit = () => {
		onUpdateTranscriptText?.(transcriptDraft, editBaseCount);
		setIsEditingTranscript(false);
	};

	return (
		<div className="liber-voice-dictation-page">
			<div className="liber-voice-top-card">
				<div className={`liber-voice-top-grid ${showMicPicker ? "" : "is-single"}`}>
					<div className="liber-voice-field-group">
						<label htmlFor="liber-voice-lang-select" className="liber-voice-field-label">
							Language
						</label>
						<select
							id="liber-voice-lang-select"
							className="dropdown liber-voice-select"
							value={settings.defaultLanguage}
							disabled={isSessionActive || isBusy}
							onChange={(e) => onSelectLanguage(e.target.value)}
						>
							<option value="auto">Auto-detect (tinylid)</option>
							{languageOptions.map((opt) => (
								<option key={opt.code} value={opt.code}>
									{opt.label}
									{installedModels.has(opt.modelFile) ? " ✓" : ""}
								</option>
							))}
						</select>
					</div>

					{showMicPicker ? (
						<div className="liber-voice-field-group">
							<label htmlFor="liber-voice-mic-select" className="liber-voice-field-label">
								Microphone
							</label>
							<div className="liber-voice-mic-select-wrap">
								<select
									id="liber-voice-mic-select"
									className="dropdown liber-voice-select"
									value={settings.microphoneDeviceId}
									disabled={isSessionActive || isBusy}
									onChange={(e) => onSelectMicrophone(e.target.value)}
								>
									<option value="default">System default</option>
									{snapshot.availableMicrophones.map((mic) => (
										<option key={mic.deviceId} value={mic.deviceId}>
											{mic.label}
										</option>
									))}
								</select>
								<button
									ref={refreshBtnRef}
									type="button"
									className="liber-voice-icon-mini-btn"
									aria-label="Refresh microphones"
									title="Refresh microphones"
									disabled={isSessionActive || isBusy}
									onClick={onRefreshMicrophones}
								/>
							</div>
						</div>
					) : null}
				</div>

				<div className="liber-voice-storage-strip">
					<div className="liber-voice-strip-group">
						<button
							type="button"
							className="liber-voice-pill-btn"
							title="Click to cycle editor insertion mode"
							disabled={isSessionActive || isBusy}
							onClick={onCycleInsertionMode}
						>
							Mode: {insertionLabel}
						</button>
					</div>

					<div className="liber-voice-strip-group">
						<button
							type="button"
							className={`liber-voice-pill-btn ${settings.saveAudioClips ? "is-active" : ""}`}
							aria-pressed={settings.saveAudioClips}
							title={
								settings.saveAudioClips
									? `Recordings auto-save to ${folderLabel}`
									: "Recordings stay temporary unless you click Save to vault"
							}
							onClick={onToggleSaveAudioClips}
						>
							Audio:{" "}
							{settings.saveAudioClips
								? t("dictate.audioStorage.auto")
								: t("dictate.audioStorage.manual")}
						</button>

						<button
							type="button"
							className="liber-voice-pill-btn"
							title={`Recordings folder: ${folderLabel} (click to choose folder)`}
							onClick={onPickAudioClipsFolder}
						>
							Folder: {folderLabel}
						</button>

						<button
							type="button"
							className="liber-voice-pill-btn"
							aria-label="Edit audio folder path"
							aria-expanded={editingFolder}
							title="Type custom folder or toggle embed link"
							onClick={() => setEditingFolder((v) => !v)}
						>
							{editingFolder ? "Done" : "Edit"}
						</button>
					</div>
				</div>

				{editingFolder ? (
					<div className="liber-voice-folder-edit-row">
						<input
							type="text"
							value={folderDraft}
							placeholder="Voice Notes"
							aria-label="Recordings vault folder path"
							onChange={(e) => setFolderDraft(e.target.value)}
							onKeyDown={(e) => {
								if (e.key === "Enter") {
									e.preventDefault();
									commitFolderDraft();
								}
							}}
						/>
						<button type="button" className="liber-voice-pill-btn is-active" onClick={commitFolderDraft}>
							Set
						</button>
						<button
							type="button"
							className={`liber-voice-pill-btn ${settings.embedAudioLink ? "is-active" : ""}`}
							aria-pressed={settings.embedAudioLink}
							onClick={onToggleEmbedAudioLink}
						>
							Embed link
						</button>
					</div>
				) : null}
			</div>

			{!hasRequiredModels ? (
				<div className="liber-voice-setup-card" role="region" aria-label="Model setup">
					<div className="liber-voice-setup-title">Offline model setup needed</div>
					<p className="liber-voice-setup-desc">
						{modelSpec ? modelSpec.name : targetModelFile} ({modelSpec?.mb ?? 33} MB)
						{missingVad ? " + Silero VAD (1.9 MB)" : ""}
						{missingLid ? " + tinylid (3.9 MB)" : ""}
					</p>
					{downloadProgress ? (
						<div className="liber-voice-download-box">
							<progress
								value={downloadProgress.loadedBytes}
								max={Math.max(1, downloadProgress.totalBytes)}
							/>
							<span className="liber-voice-download-meta">
								{downloadProgress.phase === "unpacking"
									? `Unpacking ${downloadProgress.file}…`
									: `${(downloadProgress.loadedBytes / 1e6).toFixed(1)} / ${(downloadProgress.totalBytes / 1e6).toFixed(1)} MB`}
							</span>
							<button type="button" onClick={onCancelDownload}>
								{t("common.cancel")}
							</button>
						</div>
					) : (
						<div className="liber-voice-setup-actions">
							<button type="button" className="mod-cta" onClick={onDownloadRequired}>
								{t("dictate.downloadRequired")}
							</button>
							<button type="button" onClick={onOpenModelsTab}>
								Browse all 75 languages
							</button>
						</div>
					)}
				</div>
			) : null}

			<div className="liber-voice-transcript-card">
				<div className="liber-voice-transcript-header">
					<span className="liber-voice-target-pill">
						{snapshot.activeInsertionMode === "manual"
							? "Side panel only"
							: snapshot.targetNotePath
								? `Writing to: ${snapshot.targetNotePath}`
								: "Sidebar preview"}
					</span>
					<span className="liber-voice-header-meta">
						{snapshot.detectedLanguage ? (
							<span className="liber-voice-lid-chip">
								{formatLanguageDisplayName(snapshot.detectedLanguage.lang)}{" "}
								{Math.round(snapshot.detectedLanguage.p * 100)}%
							</span>
						) : null}
						{canEditTranscript ? (
							isEditingTranscript ? (
								<>
									<button
										type="button"
										className="liber-voice-transcript-edit-btn"
										onClick={() => setIsEditingTranscript(false)}
									>
										{t("common.cancel")}
									</button>
									<button
										type="button"
										className="liber-voice-transcript-edit-btn is-active"
										aria-label="Save transcript edits"
										onClick={commitTranscriptEdit}
									>
										Done
									</button>
								</>
							) : (
								<button
									type="button"
									className="liber-voice-transcript-edit-btn"
									aria-label="Edit transcript"
									onClick={startTranscriptEdit}
								>
									Edit
								</button>
							)
						) : null}
						<span className="liber-voice-timer">{formatDuration(snapshot.durationSec)}</span>
					</span>
				</div>

				<div ref={scrollRef} className="liber-voice-transcript-body">
					{isEditingTranscript ? (
						<div className="liber-voice-transcript-editor-wrap">
							<textarea
								className="liber-voice-transcript-editor"
								aria-label="Edit transcript text"
								value={transcriptDraft}
								onChange={(e) => setTranscriptDraft(e.target.value)}
								onKeyDown={(e) => {
									if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
										e.preventDefault();
										commitTranscriptEdit();
									} else if (e.key === "Escape") {
										e.preventDefault();
										setIsEditingTranscript(false);
									}
								}}
								autoFocus
							/>
							{snapshot.partialText ? (
								<div className="liber-voice-partial-text">{snapshot.partialText}</div>
							) : null}
						</div>
					) : (
						<TimestampedTranscript
							committedWords={snapshot.committedWords}
							partialText={snapshot.partialText}
							audioPreviewUrl={snapshot.audioPreviewUrl}
							placeholder={t("dictate.placeholder")}
							onSeekWord={handleSeekWord}
							onEditWord={onEditWord}
							activeTimeSec={activeTimeSec}
						/>
					)}
				</div>
			</div>

			{snapshot.audioPreviewUrl ? (
				<AudioPlayerBar
					src={snapshot.audioPreviewUrl}
					durationHintSec={snapshot.durationSec}
					audioRef={audioRef}
					onTimeUpdate={setActiveTimeSec}
					onEnded={() => setActiveTimeSec(null)}
					savedVaultPath={snapshot.savedAudioVaultPath}
					onSaveToVault={snapshot.hasRecordedAudio ? onSaveToVault : undefined}
					onDownloadWav={snapshot.hasRecordedAudio ? onSaveWav : undefined}
					onDiscardAudio={snapshot.hasRecordedAudio ? onDiscardAudio : undefined}
				/>
			) : null}

			<div className="liber-voice-status-line" role="status" aria-live="polite">
				{snapshot.errorMessage ? (
					<span className="liber-voice-status-error">{snapshot.errorMessage}</span>
				) : (
					<span>{snapshot.statusDetail}</span>
				)}
			</div>

			<div className="liber-voice-hero-controls">
				<div
					ref={ringRef}
					className={`liber-voice-mic-ring ${isListening ? "is-listening" : ""}`}
				>
					<button
						ref={micBtnRef}
						type="button"
						className={`liber-voice-mic-fab ${isSessionActive ? "is-active" : ""}`}
						aria-label={isSessionActive ? t("dictate.stop") : t("dictate.start")}
						aria-pressed={isSessionActive}
						disabled={isBusy}
						onClick={() => {
							if (isSessionActive) {
								(onStopDictation ?? onToggleDictation)();
							} else {
								onToggleDictation();
							}
						}}
					/>
				</div>
				<span className="liber-voice-hero-caption">
					{snapshot.status === "paused"
						? t("dictate.status.paused")
						: isListening
							? "Tap to stop and finalize"
							: "Tap to speak"}
				</span>
				{snapshot.status === "listening" && onPauseDictation ? (
					<button
						ref={pauseBtnRef}
						type="button"
						className="liber-voice-pause-btn"
						aria-label={t("dictate.pause")}
						disabled={isBusy}
						onClick={onPauseDictation}
					>
						{t("dictate.pause")}
					</button>
				) : null}
				{snapshot.status === "paused" && onResumeDictation ? (
					<button
						ref={pauseBtnRef}
						type="button"
						className="liber-voice-pause-btn"
						aria-label={t("dictate.resume")}
						disabled={isBusy}
						onClick={onResumeDictation}
					>
						{t("dictate.resume")}
					</button>
				) : null}
			</div>

			<div className="liber-voice-action-bar">
				<button
					type="button"
					className="mod-cta"
					disabled={!snapshot.fullText.trim()}
					onClick={onInsertAtCursor}
				>
					{t("dictate.insertAtCursor")}
				</button>
				<button
					type="button"
					disabled={!snapshot.fullText.trim()}
					onClick={onAppendDailyNote}
				>
					{t("dictate.appendDailyNote")}
				</button>
				<button
					type="button"
					disabled={!snapshot.fullText.trim()}
					onClick={onCreateNote}
				>
					{t("dictate.createNote")}
				</button>
				<button
					type="button"
					disabled={!snapshot.fullText.trim()}
					onClick={() => {
						void handleCopy();
					}}
				>
					{copiedNotice ? t("common.copied") : t("common.copy")}
				</button>
				<button
					type="button"
					disabled={!snapshot.fullText.trim() && !snapshot.hasRecordedAudio}
					onClick={onClear}
				>
					{t("common.clear")}
				</button>
			</div>
		</div>
	);
}
