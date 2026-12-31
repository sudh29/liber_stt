/**
 * Cross-platform clipboard helper (Desktop Electron, Android Chromium, iOS/iPadOS WKWebView).
 */

interface LegacyClipboardDocument {
	execCommand(commandId: string): boolean;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
	if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
		try {
			await navigator.clipboard.writeText(text);
			return true;
		} catch {
			// Fall back to execCommand when clipboard permission is unavailable
		}
	}

	if (typeof document !== "undefined") {
		try {
			const textArea = createEl("textarea", { cls: "liber-voice-clipboard-hidden" });
			textArea.value = text;
			textArea.setAttribute("readonly", "");
			document.body.appendChild(textArea);
			textArea.select();
			const legacyDoc = document as unknown as LegacyClipboardDocument;
			const ok = typeof legacyDoc.execCommand === "function" ? legacyDoc.execCommand("copy") : false;
			textArea.remove();
			return Boolean(ok);
		} catch {
			return false;
		}
	}

	return false;
}
