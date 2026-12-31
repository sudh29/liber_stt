import React from "react";
import { setIcon } from "obsidian";
import {
	findModelByFile,
	formatLanguageDisplayName,
	getAllKnownLanguageOptions,
	TINYASR_LID_FILE,
	TINYASR_VAD_FILE,
} from "@/constants";
import type {
	DictationSnapshot,
	ModelDownloadProgress,
	PlatformCapabilitiesReport,
	SttSettings,
} from "@/types";
import { t } from "@/utils/i18n/i18n";
import { copyTextToClipboard } from "@/utils/ui/clipboard";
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
	onSelectLanguage: (langCode: string) => void;
	onSelectMicrophone: (deviceId: string) => void;
	onRefreshMicrophones: () => void;
	onDownloadRequired: () => void;
	onCancelDownload: () => void;
	onInsertAtCursor: () => void;
	onAppendDailyNote: () => void;
	onCreateNote: () => void;
	onSaveWav: () => void;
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
	onSelectLanguage,
	onSelectMicrophone,
	onRefreshMicrophones,
	onDownloadRequired,
	onCancelDownload,
	onInsertAtCursor,
	onAppendDailyNote,
	onCreateNote,
	onSaveWav,
	onClear,
	onOpenModelsTab,
}: DictationViewProps) {
	const micBtnRef = React.useRef<HTMLButtonElement>(null);
	const ringRef = React.useRef<HTMLDivElement>(null);
	const scrollRef = React.useRef<HTMLDivElement>(null);
	const audioRef = React.useRef<HTMLAudioElement>(null);
	const [copiedNotice, setCopiedNotice] = React.useState(false);
	const [activeTimeSec, setActiveTimeSec] = React.useState<number | null>(null);

	const languageOptions = React.useMemo(() => getAllKnownLanguageOptions(), []);
	const isListening = snapshot.status === "listening" || snapshot.status === "starting";
	const isBusy = snapshot.status === "finalizing" || snapshot.status === "downloading";

	React.useEffect(() => {
		if (micBtnRef.current) {
			setIcon(micBtnRef.current, isListening ? "square" : "mic");
		}
	}, [isListening]);

	React.useEffect(() => {
		if (!ringRef.current) return;
		const level = isListening ? Math.min(1, Math.max(0.05, snapshot.meter.rms * 5)) : 0;
		ringRef.current.style.setProperty("--mic-level", String(level));
	}, [isListening, snapshot.meter.rms]);

	React.useEffect(() => {
		const el = scrollRef.current;
		if (el && isListening) {
			el.scrollTop = el.scrollHeight;
		}
	}, [snapshot.fullText, isListening]);

	React.useEffect(() => {
		if (!snapshot.audioPreviewUrl) {
			setActiveTimeSec(null);
		}
	}, [snapshot.audioPreviewUrl]);

	const modelSpec = findModelByFile(targetModelFile);
	const missingVad = !installedModels.has(TINYASR_VAD_FILE);
	const missingLid =
		settings.defaultLanguage === "auto" && !installedModels.has(TINYASR_LID_FILE);
	const showMicPicker =
		capabilities?.osClass === "desktop" || snapshot.availableMicrophones.length > 1;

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

	return (
		<div className="liber-stt-dictation-page">
			<div className="liber-stt-controls-row">
				<div className="liber-stt-field-group">
					<label htmlFor="liber-stt-lang-select" className="liber-stt-field-label">
						Language
					</label>
					<select
						id="liber-stt-lang-select"
						className="dropdown liber-stt-select"
						value={settings.defaultLanguage}
						disabled={isListening || isBusy}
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
				<span className="liber-stt-mode-chip" title="Editor insertion mode">
					{settings.insertionMode === "live-cursor"
						? "Live cursor"
						: settings.insertionMode === "commit-only"
							? "Sentences"
							: "Manual"}
				</span>
			</div>

			{showMicPicker ? (
				<div className="liber-stt-mic-row">
					<label htmlFor="liber-stt-mic-select" className="liber-stt-field-label">
						Microphone
					</label>
					<div className="liber-stt-mic-select-wrap">
						<select
							id="liber-stt-mic-select"
							className="dropdown liber-stt-select"
							value={settings.microphoneDeviceId}
							disabled={isListening || isBusy}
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
							type="button"
							aria-label="Refresh microphones"
							disabled={isListening || isBusy}
							onClick={onRefreshMicrophones}
						>
							↻
						</button>
					</div>
				</div>
			) : null}

			{!hasRequiredModels ? (
				<div className="liber-stt-setup-card" role="region" aria-label="Model setup">
					<div className="liber-stt-setup-title">Offline model setup needed</div>
					<p className="liber-stt-setup-desc">
						{modelSpec ? modelSpec.name : targetModelFile} ({modelSpec?.mb ?? 33} MB)
						{missingVad ? " + Silero VAD (1.9 MB)" : ""}
						{missingLid ? " + tinylid (3.9 MB)" : ""}
					</p>
					{downloadProgress ? (
						<div className="liber-stt-download-box">
							<progress
								value={downloadProgress.loadedBytes}
								max={Math.max(1, downloadProgress.totalBytes)}
							/>
							<span className="liber-stt-download-meta">
								{downloadProgress.phase === "unpacking"
									? `Unpacking ${downloadProgress.file}…`
									: `${(downloadProgress.loadedBytes / 1e6).toFixed(1)} / ${(downloadProgress.totalBytes / 1e6).toFixed(1)} MB`}
							</span>
							<button type="button" onClick={onCancelDownload}>
								{t("common.cancel")}
							</button>
						</div>
					) : (
						<div className="liber-stt-setup-actions">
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

			<div className="liber-stt-transcript-card">
				<div className="liber-stt-transcript-header">
					<span className="liber-stt-target-pill">
						{snapshot.targetNotePath
							? `Note: ${snapshot.targetNotePath}`
							: "Sidebar preview"}
					</span>
					<span className="liber-stt-timer">{formatDuration(snapshot.durationSec)}</span>
				</div>

				<div ref={scrollRef} className="liber-stt-transcript-body">
					<TimestampedTranscript
						committedWords={snapshot.committedWords}
						partialText={snapshot.partialText}
						audioPreviewUrl={snapshot.audioPreviewUrl}
						placeholder={t("dictate.placeholder")}
						onSeekWord={handleSeekWord}
						activeTimeSec={activeTimeSec}
					/>
				</div>

				{snapshot.detectedLanguage ? (
					<div className="liber-stt-lid-pill">
						Detected: {formatLanguageDisplayName(snapshot.detectedLanguage.lang)} (
						{Math.round(snapshot.detectedLanguage.p * 100)}%)
					</div>
				) : null}
			</div>

			{snapshot.audioPreviewUrl ? (
				<audio
					ref={audioRef}
					controls
					playsInline
					className="liber-stt-audio-preview"
					src={snapshot.audioPreviewUrl}
					onTimeUpdate={(e) => setActiveTimeSec(e.currentTarget.currentTime)}
					onEnded={() => setActiveTimeSec(null)}
				/>
			) : null}

			<div className="liber-stt-status-line" role="status" aria-live="polite">
				{snapshot.errorMessage ? (
					<span className="liber-stt-status-error">{snapshot.errorMessage}</span>
				) : (
					<span>{snapshot.statusDetail}</span>
				)}
			</div>

			<div className="liber-stt-hero-controls">
				<div
					ref={ringRef}
					className={`liber-stt-mic-ring ${isListening ? "is-listening" : ""}`}
				>
					<button
						ref={micBtnRef}
						type="button"
						className={`liber-stt-mic-fab ${isListening ? "is-active" : ""}`}
						aria-label={isListening ? t("dictate.stop") : t("dictate.start")}
						aria-pressed={isListening}
						disabled={isBusy}
						onClick={onToggleDictation}
					/>
				</div>
				<span className="liber-stt-hero-caption">
					{isListening ? "Tap to stop and finalize" : "Tap to speak"}
				</span>
			</div>

			<div className="liber-stt-action-bar">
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
					onClick={() => {
						void handleCopy();
					}}
				>
					{copiedNotice ? t("common.copied") : t("common.copy")}
				</button>
				<button
					type="button"
					disabled={!snapshot.fullText.trim()}
					onClick={onCreateNote}
				>
					{t("dictate.createNote")}
				</button>
				{snapshot.hasRecordedAudio ? (
					<button type="button" onClick={onSaveWav}>
						{t("dictate.saveAudio")}
					</button>
				) : null}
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
