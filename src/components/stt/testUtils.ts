import type {
	DictationSnapshot,
	PlatformCapabilitiesReport,
} from "@/types";

export function makeCapabilities(
	overrides: Partial<PlatformCapabilitiesReport> = {}
): PlatformCapabilitiesReport {
	return {
		osClass: "desktop",
		hasMediaDevices: true,
		hasAudioContext: true,
		hasAudioWorklet: true,
		hasScriptProcessor: true,
		hasWebWorker: true,
		hasWebAssembly: true,
		supportsSimd128: true,
		supportsRelaxedSimd: true,
		supportsWakeLock: true,
		supportsDecompressionStream: true,
		supportsOfflineAudioContext: true,
		activeWasmVariant: "relaxed-simd",
		recommendedAudioBackend: "audio-worklet",
		...overrides,
	};
}

export function makeSnapshot(overrides: Partial<DictationSnapshot> = {}): DictationSnapshot {
	return {
		status: "idle",
		statusDetail: "Ready",
		activeLanguage: "en",
		detectedLanguage: {
			lang: "en",
			p: 0.94,
			sure: true,
			top: [{ lang: "en", p: 0.94 }],
		},
		activeModelFile: "en-ru-uk.tzf",
		committedWords: [
			{ text: "Hello", start: 0.2, end: 0.6 },
			{ text: "world", start: 0.7, end: 1.2 },
		],
		openWords: [],
		tailWords: [],
		fullText: "Hello world",
		partialText: "",
		durationSec: 4,
		meter: { peak: 0.5, rms: 0.3, dbFs: -10 },
		targetNotePath: "Notes/Today.md",
		activeInsertionMode: null,
		fileProgress: 0,
		lastRtf: 0.2,
		hasRecordedAudio: true,
		audioPreviewUrl: "blob:mock-audio-preview",
		savedAudioVaultPath: null,
		availableMicrophones: [
			{ deviceId: "mic-1", label: "Studio Mic" },
			{ deviceId: "mic-2", label: "Headset Mic" },
		],
		errorMessage: null,
		...overrides,
	};
}

export function attachObsidianDomHelpers(el: HTMLElement): HTMLElement {
	const target = el as unknown as {
		addClass: (cls: string) => void;
		createDiv: (opts?: { cls?: string }) => HTMLElement;
	};
	target.addClass = (cls: string) => {
		el.classList.add(...cls.split(/\s+/).filter(Boolean));
	};
	target.createDiv = (opts?: { cls?: string }) => {
		const child = el.cloneNode(false) as HTMLElement;
		child.removeAttribute("id");
		child.removeAttribute("class");
		if (opts?.cls) child.className = opts.cls;
		attachObsidianDomHelpers(child);
		el.appendChild(child);
		return child;
	};
	return el;
}
