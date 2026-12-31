import React from "react";
import { Notice } from "obsidian";
import { resolveModelForLanguage } from "@/constants";
import type { DictationSnapshot, ModelDownloadProgress, SttTabState } from "@/types";
import type { SttSidebarView } from "@/views/SttSidebarView";
import { AudioFileSuggestModal } from "@/components/modal/AudioFileSuggestModal";
import { ErrorBoundary } from "@/components/shared/ErrorBoundary";
import { NavigationBar } from "@/components/shared/NavigationBar";
import { DictationView } from "@/components/stt/DictationView";
import { ModelsView } from "@/components/stt/ModelsView";
import { TranscribeView } from "@/components/stt/TranscribeView";
import "./SttRoot.css";

export interface SttRootProps {
	view: SttSidebarView;
}

export function SttRoot({ view }: SttRootProps) {
	const controller = view.plugin.controller;
	const [activeTab, setActiveTab] = React.useState<SttTabState["activeTab"]>("dictate");
	const [snapshot, setSnapshot] = React.useState<DictationSnapshot>(() =>
		controller.getSnapshot()
	);
	const [downloadProgress, setDownloadProgress] = React.useState<ModelDownloadProgress | null>(
		null
	);
	const [settingsVersion, setSettingsVersion] = React.useState(0);

	React.useEffect(() => {
		const unsubSnap = controller.subscribe((next) => setSnapshot(next));
		const unsubDl = controller.subscribeDownloads((p) => setDownloadProgress(p));
		controller.setMissingModelHandler(() => setActiveTab("models"));
		void controller.refreshLocalState();
		return () => {
			unsubSnap();
			unsubDl();
		};
	}, [controller]);

	const settings = view.plugin.settings;
	const installedModels = controller.getInstalledModelNames();
	const hasRequiredModels = controller.hasRequiredModelsLocally(settings.defaultLanguage);
	const targetModelFile = controller.resolveTargetModelFile(settings.defaultLanguage);
	const history = controller.getHistory();
	const capabilities = controller.getCapabilities();

	void settingsVersion;

	const handleSelectLanguage = (langCode: string) => {
		void controller
			.updateSettings((s) => {
				s.defaultLanguage = langCode;
				if (langCode !== "auto") {
					s.selectedModelFile = resolveModelForLanguage(langCode).file;
				}
			})
			.then(() => setSettingsVersion((v) => v + 1));
	};

	const handleSelectMicrophone = (deviceId: string) => {
		void controller
			.updateSettings((s) => {
				s.microphoneDeviceId = deviceId;
			})
			.then(() => setSettingsVersion((v) => v + 1));
	};

	const handlePickVaultFile = () => {
		const modal = new AudioFileSuggestModal(view.app);
		void modal.prompt().then((file) => {
			if (file) {
				void controller.transcribeAudioFile(file);
			}
		});
	};

	const handleExternalFile = (file: File) => {
		const ext = file.name.split(".").pop() ?? "";
		void file.arrayBuffer().then((data) =>
			controller.transcribeAudioFile({ name: file.name, extension: ext, data })
		);
	};

	const handleSaveWav = () => {
		const blob = controller.exportRecordedWavBlob();
		if (!blob) return;
		const url = URL.createObjectURL(blob);
		const a = createEl("a");
		a.href = url;
		a.download = `liber-stt-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}.wav`;
		a.click();
		window.setTimeout(() => URL.revokeObjectURL(url), 1000);
	};

	const handleImportModelFile = (file: File) => {
		void file
			.arrayBuffer()
			.then((buf) => controller.importLocalModelFile(file.name, buf))
			.then(() => {
				new Notice(`Imported ${file.name}`);
			})
			.catch((err) => {
				new Notice(
					`Import failed: ${err instanceof Error ? err.message : String(err)}`,
					5000
				);
			});
	};

	return (
		<ErrorBoundary>
			<div className="liber-stt-view-shell">
				<div className="liber-stt-nav-header-bar">
					<NavigationBar
						activeTab={activeTab}
						missingRequiredModel={!hasRequiredModels}
						onSelectTab={setActiveTab}
						onOpenSettings={() => {
							void view.plugin.openSettings();
						}}
					/>
				</div>

				<div className="liber-stt-main-content">
					{activeTab === "dictate" ? (
						<DictationView
							snapshot={snapshot}
							settings={settings}
							installedModels={installedModels}
							downloadProgress={downloadProgress}
							capabilities={capabilities}
							hasRequiredModels={hasRequiredModels}
							targetModelFile={targetModelFile}
							onToggleDictation={() => {
								void controller.toggleDictation();
							}}
							onSelectLanguage={handleSelectLanguage}
							onSelectMicrophone={handleSelectMicrophone}
							onRefreshMicrophones={() => {
								void controller.refreshInputDevices();
							}}
							onDownloadRequired={() => {
								void controller.downloadRequiredModelsForLanguage(
									settings.defaultLanguage,
									true
								);
							}}
							onCancelDownload={() => controller.cancelActiveDownload()}
							onInsertAtCursor={() => {
								controller.insertCurrentTranscriptAtCursor();
							}}
							onAppendDailyNote={() => {
								void controller.appendCurrentTranscriptToDailyNote();
							}}
							onCreateNote={() => {
								void controller.createNoteFromCurrentTranscript();
							}}
							onSaveWav={handleSaveWav}
							onClear={() => controller.clearTranscript()}
							onOpenModelsTab={() => setActiveTab("models")}
						/>
					) : null}

					{activeTab === "transcribe" ? (
						<TranscribeView
							snapshot={snapshot}
							history={history}
							onPickVaultAudioFile={handlePickVaultFile}
							onTranscribeExternalFile={handleExternalFile}
							onInsertAtCursor={(text) => {
								if (text) {
									controller.editorService.insertAtCurrentCursor(text, {
										smartSpacing: settings.smartSpacing,
										trailingSpace: settings.trailingSpace,
									});
								} else {
									controller.insertCurrentTranscriptAtCursor();
								}
							}}
							onAppendDailyNote={(text) => {
								void controller.appendCurrentTranscriptToDailyNote(text);
							}}
							onCreateNote={(text) => {
								if (text) {
									void controller.editorService.createNoteFromTranscript(text);
								} else {
									void controller.createNoteFromCurrentTranscript();
								}
							}}
							onClearHistory={() => {
								void controller.historyService
									.clearHistory()
									.then(() => controller.refreshLocalState());
							}}
						/>
					) : null}

					{activeTab === "models" ? (
						<ModelsView
							installedModels={installedModels}
							downloadProgress={downloadProgress}
							capabilities={capabilities}
							onDownloadModel={(file) => {
								void controller.downloadModelFile(file);
							}}
							onDeleteModel={(file) => {
								void controller.deleteModelFile(file);
							}}
							onCancelDownload={() => controller.cancelActiveDownload()}
							onImportLocalModel={handleImportModelFile}
							onVerifyIntegrity={() => controller.verifyInstalledModels()}
						/>
					) : null}
				</div>
			</div>
		</ErrorBoundary>
	);
}
