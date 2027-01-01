import React from "react";
import { Notice } from "obsidian";
import { resolveModelForLanguage } from "@/constants";
import type { DictationSnapshot, ModelDownloadProgress, SttTabState } from "@/types";
import type { SttSidebarView } from "@/views/SttSidebarView";
import { VaultAudioPathModal } from "@/components/modal/VaultAudioPathModal";
import { FolderSuggestModal } from "@/components/modal/FolderSuggestModal";
import { sanitizeVaultFolderPath } from "@/utils/path";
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
		if (controller.consumePendingModelsTab()) {
			setActiveTab("models");
		}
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

	const handleCycleInsertionMode = () => {
		const order = ["live-cursor", "commit-only", "manual"] as const;
		const nextIdx = (order.indexOf(settings.insertionMode) + 1) % order.length;
		const nextMode = order[nextIdx] ?? "live-cursor";
		void controller
			.updateSettings((s) => {
				s.insertionMode = nextMode;
			})
			.then(() => setSettingsVersion((v) => v + 1));
	};

	const handleToggleSaveAudioClips = () => {
		void controller
			.updateSettings((s) => {
				s.saveAudioClips = !s.saveAudioClips;
			})
			.then(() => setSettingsVersion((v) => v + 1));
	};

	const handleToggleEmbedAudioLink = () => {
		void controller
			.updateSettings((s) => {
				s.embedAudioLink = !s.embedAudioLink;
			})
			.then(() => setSettingsVersion((v) => v + 1));
	};

	const handleSetAudioClipsFolder = (folder: string) => {
		try {
			const clean = sanitizeVaultFolderPath(folder, "");
			void controller
				.updateSettings((s) => {
					s.audioClipsFolder = clean;
				})
				.then(() => setSettingsVersion((v) => v + 1));
		} catch (error) {
			new Notice(error instanceof Error ? error.message : String(error), 4000);
		}
	};

	const handlePickAudioClipsFolder = () => {
		const modal = new FolderSuggestModal(view.app, [
			settings.audioClipsFolder || "Voice Notes",
			"Recordings",
		]);
		void modal.prompt().then((picked) => {
			if (picked !== null) {
				handleSetAudioClipsFolder(picked);
			}
		});
	};

	const handlePickVaultFile = () => {
		const modal = new VaultAudioPathModal(view.app);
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
		a.download = `liber-voice-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}.wav`;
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

	const isListening = snapshot.status === "listening" || snapshot.status === "starting";

	return (
		<ErrorBoundary>
			<div className={`liber-voice-view-shell ${isListening ? "is-listening" : ""}`}>
				<div className="liber-voice-nav-header-bar">
					<NavigationBar
						activeTab={activeTab}
						missingRequiredModel={!hasRequiredModels}
						onSelectTab={setActiveTab}
						onOpenSettings={() => {
							void view.plugin.openSettings();
						}}
					/>
				</div>

				<div className="liber-voice-main-content">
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
							onStopDictation={() => {
								void controller.stopDictation();
							}}
							onPauseDictation={() => {
								void controller.pauseDictation();
							}}
							onResumeDictation={() => {
								void controller.resumeDictation();
							}}
							onSelectLanguage={handleSelectLanguage}
							onSelectMicrophone={handleSelectMicrophone}
							onRefreshMicrophones={() => {
								void controller.refreshInputDevices();
							}}
							onCycleInsertionMode={handleCycleInsertionMode}
							onToggleSaveAudioClips={handleToggleSaveAudioClips}
							onPickAudioClipsFolder={handlePickAudioClipsFolder}
							onSetAudioClipsFolder={handleSetAudioClipsFolder}
							onToggleEmbedAudioLink={handleToggleEmbedAudioLink}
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
							onEditWord={(idx, nextText, expectedStart) => {
								controller.updateCommittedWord(idx, nextText, expectedStart);
							}}
							onUpdateTranscriptText={(nextText, baseCount) => {
								controller.replaceTranscriptText(nextText, baseCount);
							}}
							onSaveToVault={() => {
								void controller.saveRecordedAudioToVault();
							}}
							onSaveWav={handleSaveWav}
							onDiscardAudio={() => controller.discardRecordedAudio()}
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
							onEditWord={(idx, nextText, expectedStart) => {
								controller.updateCommittedWord(idx, nextText, expectedStart);
							}}
							onUpdateTranscriptText={(nextText) => {
								controller.replaceTranscriptText(nextText);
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
