import React from "react";
import { setIcon } from "obsidian";
import { t } from "@/utils/i18n/i18n";
import "./AudioPlayerBar.css";

export interface AudioPlayerBarProps {
	src: string;
	durationHintSec?: number;
	audioRef?: React.RefObject<HTMLAudioElement>;
	onTimeUpdate?: (seconds: number) => void;
	onEnded?: () => void;
	savedVaultPath?: string | null;
	onSaveToVault?: () => void;
	onDownloadWav?: () => void;
	onDiscardAudio?: () => void;
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 2] as const;

function formatTime(sec: number): string {
	if (!Number.isFinite(sec) || sec < 0) return "0:00";
	const total = Math.floor(sec);
	const m = Math.floor(total / 60);
	const s = total % 60;
	return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Compact Material 3 audio player bar backed by a hidden `<audio playsInline>` element,
 * providing smooth accent scrubbing, playback speed cycling, and explicit vault/WAV clip actions.
 */
export function AudioPlayerBar({
	src,
	durationHintSec = 0,
	audioRef,
	onTimeUpdate,
	onEnded,
	savedVaultPath,
	onSaveToVault,
	onDownloadWav,
	onDiscardAudio,
}: AudioPlayerBarProps) {
	const fallbackRef = React.useRef<HTMLAudioElement>(null);
	const resolvedRef = audioRef ?? fallbackRef;
	const playIconRef = React.useRef<HTMLButtonElement>(null);
	const rangeRef = React.useRef<HTMLInputElement>(null);

	const [isPlaying, setIsPlaying] = React.useState(false);
	const [currentTime, setCurrentTime] = React.useState(0);
	const [mediaDuration, setMediaDuration] = React.useState(durationHintSec);
	const [speedIdx, setSpeedIdx] = React.useState(0);

	const effectiveDuration =
		Number.isFinite(mediaDuration) && mediaDuration > 0
			? mediaDuration
			: Math.max(0, durationHintSec);
	const speed = SPEED_OPTIONS[speedIdx] ?? 1;

	React.useEffect(() => {
		setCurrentTime(0);
		setIsPlaying(false);
		setMediaDuration(durationHintSec);
	}, [src, durationHintSec]);

	React.useEffect(() => {
		if (playIconRef.current) {
			setIcon(playIconRef.current, isPlaying ? "pause" : "play");
		}
	}, [isPlaying]);

	React.useEffect(() => {
		const slider = rangeRef.current;
		if (!slider) return;
		const pct =
			effectiveDuration > 0
				? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100))
				: 0;
		slider.style.setProperty("--slider-progress", `${pct}%`);
	}, [currentTime, effectiveDuration]);

	const togglePlay = () => {
		const el = resolvedRef.current;
		if (!el) return;
		if (!el.paused) {
			el.pause();
		} else {
			el.playbackRate = speed;
			void el.play().catch(() => {});
		}
	};

	const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
		const nextTime = Number(e.currentTarget.value);
		const el = resolvedRef.current;
		if (el && Number.isFinite(nextTime)) {
			el.currentTime = nextTime;
		}
		setCurrentTime(nextTime);
		onTimeUpdate?.(nextTime);
	};

	const cycleSpeed = () => {
		const nextIdx = (speedIdx + 1) % SPEED_OPTIONS.length;
		const nextSpeed = SPEED_OPTIONS[nextIdx] ?? 1;
		setSpeedIdx(nextIdx);
		if (resolvedRef.current) {
			resolvedRef.current.playbackRate = nextSpeed;
		}
	};

	const hasClipActions = Boolean(savedVaultPath || onSaveToVault || onDownloadWav || onDiscardAudio);
	const savedName = savedVaultPath ? savedVaultPath.split("/").pop() ?? savedVaultPath : null;

	return (
		<div className="liber-voice-player-card" role="region" aria-label="Audio recording preview">
			<audio
				ref={resolvedRef}
				playsInline
				preload="metadata"
				className="liber-voice-hidden-audio"
				src={src}
				onLoadedMetadata={(e) => {
					const d = e.currentTarget.duration;
					if (Number.isFinite(d) && d > 0) setMediaDuration(d);
				}}
				onDurationChange={(e) => {
					const d = e.currentTarget.duration;
					if (Number.isFinite(d) && d > 0) setMediaDuration(d);
				}}
				onPlay={() => setIsPlaying(true)}
				onPause={() => setIsPlaying(false)}
				onTimeUpdate={(e) => {
					const cur = e.currentTarget.currentTime;
					setCurrentTime(cur);
					onTimeUpdate?.(cur);
				}}
				onEnded={() => {
					setIsPlaying(false);
					setCurrentTime(0);
					onEnded?.();
				}}
			/>

			<div className="liber-voice-player-main">
				<button
					ref={playIconRef}
					type="button"
					className={`liber-voice-player-play-btn ${isPlaying ? "is-playing" : ""}`}
					aria-label={isPlaying ? "Pause audio preview" : "Play audio preview"}
					onClick={togglePlay}
				/>

				<div className="liber-voice-player-scrubber">
					<input
						ref={rangeRef}
						type="range"
						className="liber-voice-range-slider"
						min={0}
						max={Math.max(effectiveDuration, 0.1)}
						step={0.05}
						value={Math.min(currentTime, Math.max(effectiveDuration, 0.1))}
						aria-label="Audio playback position"
						aria-valuetext={`${formatTime(currentTime)} of ${formatTime(effectiveDuration)}`}
						onChange={handleSeek}
					/>
				</div>

				<span className="liber-voice-player-time">
					{formatTime(currentTime)} / {formatTime(effectiveDuration)}
				</span>

				<button
					type="button"
					className="liber-voice-player-speed-btn"
					aria-label={`Playback speed ${speed}x`}
					title="Cycle playback speed"
					onClick={cycleSpeed}
				>
					{speed}x
				</button>
			</div>

			{hasClipActions ? (
				<div className="liber-voice-player-footer">
					{savedVaultPath ? (
						<span className="liber-voice-saved-chip" title={`Saved to vault: ${savedVaultPath}`}>
							Saved: {savedName}
						</span>
					) : onSaveToVault ? (
						<button
							type="button"
							className="liber-voice-chip-btn is-accent"
							onClick={onSaveToVault}
						>
							{t("dictate.saveToVault")}
						</button>
					) : null}

					{onDownloadWav ? (
						<button type="button" className="liber-voice-chip-btn" onClick={onDownloadWav}>
							{t("dictate.saveAudio")}
						</button>
					) : null}

					{onDiscardAudio ? (
						<button
							type="button"
							className="liber-voice-chip-btn is-muted"
							aria-label={t("dictate.discardAudio")}
							onClick={onDiscardAudio}
						>
							{t("dictate.discardAudio")}
						</button>
					) : null}
				</div>
			) : null}
		</div>
	);
}
