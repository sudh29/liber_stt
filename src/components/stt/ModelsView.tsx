import React from "react";
import {
	formatLanguageDisplayName,
	TINYASR_HELPER_SIZES_MB,
	TINYASR_LID_FILE,
	TINYASR_MODELS,
	TINYASR_PARA_FILE,
	TINYASR_VAD_FILE,
} from "@/constants";
import type {
	ModelDownloadProgress,
	ModelIntegrityReport,
	PlatformCapabilitiesReport,
} from "@/types";
import { t } from "@/utils/i18n/i18n";
import "./ModelsView.css";

export interface ModelsViewProps {
	installedModels: Set<string>;
	downloadProgress: ModelDownloadProgress | null;
	capabilities: PlatformCapabilitiesReport | null;
	onDownloadModel: (file: string) => void;
	onDeleteModel: (file: string) => void;
	onCancelDownload: () => void;
	onImportLocalModel: (file: File) => void;
	onVerifyIntegrity: () => Promise<ModelIntegrityReport>;
}

const CORE_HELPERS = [
	{
		file: TINYASR_VAD_FILE,
		name: "Silero VAD (required)",
		desc: "Voice activity detection for streaming & file transcription",
		mb: TINYASR_HELPER_SIZES_MB[TINYASR_VAD_FILE],
	},
	{
		file: TINYASR_PARA_FILE,
		name: "tinypar paragraph formatter",
		desc: "Inserts line and paragraph breaks on long transcripts",
		mb: TINYASR_HELPER_SIZES_MB[TINYASR_PARA_FILE],
	},
	{
		file: TINYASR_LID_FILE,
		name: "tinylid spoken language ID",
		desc: "Auto-detects 78 spoken languages offline",
		mb: TINYASR_HELPER_SIZES_MB[TINYASR_LID_FILE],
	},
] as const;

export function ModelsView({
	installedModels,
	downloadProgress,
	capabilities,
	onDownloadModel,
	onDeleteModel,
	onCancelDownload,
	onImportLocalModel,
	onVerifyIntegrity,
}: ModelsViewProps) {
	const [query, setQuery] = React.useState("");
	const [filterMode, setFilterMode] = React.useState<"all" | "installed" | "available">("all");
	const [integrityReport, setIntegrityReport] = React.useState<ModelIntegrityReport | null>(null);
	const importInputRef = React.useRef<HTMLInputElement>(null);

	const installedPackCount = React.useMemo(
		() => TINYASR_MODELS.filter((m) => installedModels.has(m.file)).length,
		[installedModels]
	);

	const filteredModels = React.useMemo(() => {
		const q = query.trim().toLowerCase();
		return TINYASR_MODELS.filter((m) => {
			const installed = installedModels.has(m.file);
			if (filterMode === "installed" && !installed) return false;
			if (filterMode === "available" && installed) return false;
			if (!q) return true;
			if (m.name.toLowerCase().includes(q) || m.file.toLowerCase().includes(q)) return true;
			return m.langs.some(
				(code) =>
					code.toLowerCase().includes(q) ||
					formatLanguageDisplayName(code).toLowerCase().includes(q)
			);
		});
	}, [query, filterMode, installedModels]);

	const isDownloadingAny = Boolean(downloadProgress);

	return (
		<div className="liber-voice-models-page">
			<div className="liber-voice-models-header">
				<h2>{t("models.title")}</h2>
				<p>{t("models.subtitle")}</p>
			</div>

			{downloadProgress ? (
				<div className="liber-voice-download-banner" role="status" aria-live="polite">
					<div className="liber-voice-download-top">
						<strong>{downloadProgress.file}</strong>
						<span>
							{downloadProgress.phase === "unpacking"
								? "Unpacking…"
								: `${(downloadProgress.loadedBytes / 1e6).toFixed(1)} / ${(downloadProgress.totalBytes / 1e6).toFixed(1)} MB`}
						</span>
					</div>
					<progress
						value={downloadProgress.loadedBytes}
						max={Math.max(1, downloadProgress.totalBytes)}
					/>
					<button type="button" onClick={onCancelDownload}>
						{t("common.cancel")}
					</button>
				</div>
			) : null}

			<div className="liber-voice-import-row">
				<button
					type="button"
					disabled={isDownloadingAny}
					onClick={() => importInputRef.current?.click()}
				>
					{t("common.import")} (.tzf / .onnx / .tpar / .bin / .gz)
				</button>
				<button
					type="button"
					disabled={isDownloadingAny || installedModels.size === 0}
					onClick={() => {
						void onVerifyIntegrity().then((r) => setIntegrityReport(r));
					}}
				>
					Verify integrity
				</button>
				<input
					ref={importInputRef}
					type="file"
					accept=".tzf,.onnx,.tpar,.bin,.gz"
					className="liber-voice-hidden-input"
					aria-label="Import local TinyASR model file"
					onChange={(e) => {
						const file = e.target.files?.[0];
						if (file) onImportLocalModel(file);
						e.target.value = "";
					}}
				/>
			</div>

			{integrityReport ? (
				<div className="liber-voice-integrity-banner" role="status">
					{integrityReport.corrupted.length > 0
						? `Corrupted: ${integrityReport.corrupted.join(", ")}`
						: `All ${integrityReport.valid.length} installed model(s) verified intact.`}
				</div>
			) : null}

			<section className="liber-voice-models-section">
				<h3>{t("models.coreTitle")}</h3>
				<ul className="liber-voice-model-list">
					{CORE_HELPERS.map((helper) => {
						const installed = installedModels.has(helper.file);
						return (
							<li key={helper.file} className="liber-voice-model-item">
								<div className="liber-voice-model-info">
									<div className="liber-voice-model-name">
										{helper.name}
										<span
											className={`liber-voice-badge ${installed ? "is-installed" : ""}`}
										>
											{installed ? t("models.installed") : `${helper.mb} MB`}
										</span>
									</div>
									<div className="liber-voice-model-desc">{helper.desc}</div>
								</div>
								<div className="liber-voice-model-actions">
									{installed ? (
										<button
											type="button"
											disabled={isDownloadingAny}
											onClick={() => onDeleteModel(helper.file)}
										>
											{t("common.delete")}
										</button>
									) : (
										<button
											type="button"
											className="mod-cta"
											disabled={isDownloadingAny}
											onClick={() => onDownloadModel(helper.file)}
										>
											{t("common.download")}
										</button>
									)}
								</div>
							</li>
						);
					})}
				</ul>
			</section>

			<section className="liber-voice-models-section">
				<div className="liber-voice-search-row">
					<label htmlFor="liber-voice-model-search" className="liber-voice-sr-only">
						{t("models.searchPlaceholder")}
					</label>
					<input
						id="liber-voice-model-search"
						type="search"
						placeholder={t("models.searchPlaceholder")}
						value={query}
						onChange={(e) => setQuery(e.target.value)}
					/>
				</div>

				<div className="liber-voice-filter-chips" role="group" aria-label="Filter language packs">
					<button
						type="button"
						className={filterMode === "all" ? "is-active" : ""}
						aria-pressed={filterMode === "all"}
						onClick={() => setFilterMode("all")}
					>
						All ({TINYASR_MODELS.length})
					</button>
					<button
						type="button"
						className={filterMode === "installed" ? "is-active" : ""}
						aria-pressed={filterMode === "installed"}
						onClick={() => setFilterMode("installed")}
					>
						Installed ({installedPackCount})
					</button>
					<button
						type="button"
						className={filterMode === "available" ? "is-active" : ""}
						aria-pressed={filterMode === "available"}
						onClick={() => setFilterMode("available")}
					>
						Not installed
					</button>
				</div>

				<ul className="liber-voice-model-list">
					{filteredModels.map((spec) => {
						const installed = installedModels.has(spec.file);
						return (
							<li key={spec.file} className="liber-voice-model-item">
								<div className="liber-voice-model-info">
									<div className="liber-voice-model-name">
										{spec.name}
										<span
											className={`liber-voice-badge ${installed ? "is-installed" : ""}`}
										>
											{installed ? t("models.installed") : `${spec.mb} MB`}
										</span>
									</div>
									<div className="liber-voice-model-desc">
										{spec.file} · {spec.langs.join(", ")}
									</div>
								</div>
								<div className="liber-voice-model-actions">
									{installed ? (
										<button
											type="button"
											disabled={isDownloadingAny}
											onClick={() => onDeleteModel(spec.file)}
										>
											{t("common.delete")}
										</button>
									) : (
										<button
											type="button"
											className="mod-cta"
											disabled={isDownloadingAny}
											onClick={() => onDownloadModel(spec.file)}
										>
											{t("common.download")}
										</button>
									)}
								</div>
							</li>
						);
					})}
				</ul>
			</section>

			{capabilities ? (
				<details className="liber-voice-diagnostics">
					<summary>{t("models.diagnosticsTitle")}</summary>
					<dl className="liber-voice-diag-grid">
						<dt>Platform</dt>
						<dd>{capabilities.osClass}</dd>
						<dt>WASM backend</dt>
						<dd>{capabilities.activeWasmVariant}</dd>
						<dt>Audio pipeline</dt>
						<dd>{capabilities.recommendedAudioBackend}</dd>
						<dt>Web Worker</dt>
						<dd>{capabilities.hasWebWorker ? "Supported" : "In-process fallback"}</dd>
						<dt>Screen Wake Lock</dt>
						<dd>{capabilities.supportsWakeLock ? "Supported" : "Unavailable"}</dd>
					</dl>
				</details>
			) : null}
		</div>
	);
}
