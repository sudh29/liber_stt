// @vitest-environment happy-dom
import { act } from "react";
import { fireEvent } from "@testing-library/react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ManualCopyDialog } from "./ManualCopyDialog";

describe("ManualCopyDialog", () => {
	let container: HTMLDivElement;
	let root: Root | null = null;
	let previousFocus: HTMLButtonElement;

	beforeEach(() => {
		container = document.createElement("div");
		document.body.appendChild(container);
		previousFocus = document.createElement("button");
		document.body.appendChild(previousFocus);
		previousFocus.focus();
	});

	afterEach(async () => {
		if (root) {
			await act(async () => {
				root?.unmount();
			});
			root = null;
		}
		container.remove();
		previousFocus.remove();
		vi.restoreAllMocks();
	});

	it("selects the transcript, traps dialog focus, closes on Escape, and restores focus", async () => {
		const onClose = vi.fn();
		root = createRoot(container);
		await act(async () => {
			root!.render(<ManualCopyDialog text="Transcript to copy" onClose={onClose} />);
		});

		const dialog = container.querySelector('[role="dialog"]') as HTMLElement;
		const textArea = container.querySelector("textarea") as HTMLTextAreaElement;
		const closeButton = container.querySelector("button") as HTMLButtonElement;
		expect(dialog.getAttribute("aria-modal")).toBe("true");
		expect(textArea.value).toBe("Transcript to copy");
		expect(textArea.readOnly).toBe(true);
		expect(document.activeElement).toBe(textArea);
		expect(textArea.selectionStart).toBe(0);
		expect(textArea.selectionEnd).toBe(textArea.value.length);

		textArea.focus();
		const shiftTab = new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true });
		dialog.dispatchEvent(shiftTab);
		expect(shiftTab.defaultPrevented).toBe(true);
		expect(document.activeElement).toBe(closeButton);

		closeButton.focus();
		const tab = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
		dialog.dispatchEvent(tab);
		expect(tab.defaultPrevented).toBe(true);
		expect(document.activeElement).toBe(textArea);

		fireEvent.keyDown(dialog, { key: "Escape" });
		expect(onClose).toHaveBeenCalledTimes(1);
		fireEvent.click(closeButton);
		expect(onClose).toHaveBeenCalledTimes(2);

		await act(async () => {
			root?.unmount();
		});
		root = null;
		expect(document.activeElement).toBe(previousFocus);
	});
});
