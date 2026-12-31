// @vitest-environment happy-dom
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { App } from "obsidian";
import LiberVoicePlugin from "@/main";
import { ViewSetupService } from "@/services/ViewSetupService";
import { WakeLockService } from "@/services/WakeLockService";
import { SttSidebarView } from "@/views/SttSidebarView";
import { t, tWithParams } from "@/utils/i18n/i18n";
import { copyTextToClipboard } from "@/utils/ui/clipboard";

describe("UI Utilities & ViewSetupService", () => {
	it("resolves i18n strings and parameter interpolation", () => {
		expect(t("nav.dictate")).toBe("Dictate");
		expect(t("missing.key")).toBe("missing.key");
		expect(tWithParams("notice.modelDownloaded", { file: "en-ru-uk.tzf" })).toContain("en-ru-uk.tzf");
	});

	it("copies text via navigator.clipboard or execCommand fallback", async () => {
		const writeText = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(navigator, "clipboard", {
			value: { writeText },
			configurable: true,
		});
		expect(await copyTextToClipboard("hello")).toBe(true);
		expect(writeText).toHaveBeenCalledWith("hello");

		Object.defineProperty(navigator, "clipboard", {
			value: { writeText: vi.fn().mockRejectedValue(new Error("blocked")) },
			configurable: true,
		});
		(document as any).execCommand = vi.fn().mockReturnValue(true);
		expect(await copyTextToClipboard("fallback")).toBe(true);

		(document as any).execCommand = vi.fn(() => {
			throw new Error("execCommand failed");
		});
		expect(await copyTextToClipboard("fail")).toBe(false);

		Object.defineProperty(navigator, "clipboard", {
			value: undefined,
			configurable: true,
		});
		(document as any).execCommand = undefined;
		expect(await copyTextToClipboard("no-api")).toBe(false);
	});

	it("mounts SttRoot inside Obsidian leaf container via ViewSetupService and falls back without view-header", async () => {
		const app = new App();
		const plugin = new LiberVoicePlugin(app as any, { id: "liber-voice", version: "1.5.0" });
		await plugin.onload();

		const leaf = app.workspace.getRightLeaf(false);
		const view = new SttSidebarView(leaf as any, plugin);

		const container = document.createElement("div");
		const viewHeader = document.createElement("div");
		viewHeader.className = "view-header";
		const viewContent = document.createElement("div");
		viewContent.className = "view-content";
		const stale = document.createElement("div");
		stale.className = "liber-voice-react-root";
		viewContent.appendChild(stale);
		container.appendChild(viewHeader);
		container.appendChild(viewContent);

		const setup = new ViewSetupService();
		let res!: ReturnType<ViewSetupService["setupView"]>;
		await act(async () => {
			res = setup.setupView(container, view);
		});
		expect(viewContent.classList.contains("liber-voice")).toBe(true);
		expect(viewContent.querySelectorAll(".liber-voice-react-root").length).toBe(1);
		await act(async () => {
			res.reactRoot.unmount();
		});

		const bareContainer = document.createElement("div");
		let res2!: ReturnType<ViewSetupService["setupView"]>;
		await act(async () => {
			res2 = setup.setupView(bareContainer, view);
		});
		expect(bareContainer.querySelector(".liber-voice-react-root")).not.toBeNull();
		await act(async () => {
			res2.reactRoot.unmount();
		});
		plugin.onunload();
	});

	it("manages WakeLockService lifecycle across visibility changes and errors", async () => {
		const releaseListeners: Array<() => void> = [];
		const releaseMock = vi.fn().mockResolvedValue(undefined);
		const requestMock = vi
			.fn()
			.mockResolvedValueOnce({
				release: releaseMock,
				addEventListener: (_: string, fn: () => void) => releaseListeners.push(fn),
			})
			.mockRejectedValueOnce(new Error("Battery saver"));

		Object.defineProperty(navigator, "wakeLock", {
			configurable: true,
			value: { request: requestMock },
		});

		const wake = new WakeLockService();
		wake.setEnabled(true);
		wake.setActive(true);
		await Promise.resolve();
		await Promise.resolve();
		expect(requestMock).toHaveBeenCalledTimes(1);

		wake.setActive(false);
		expect(releaseMock).toHaveBeenCalledTimes(1);

		wake.setActive(true);
		await Promise.resolve();
		Object.defineProperty(document, "visibilityState", {
			configurable: true,
			value: "visible",
		});
		releaseListeners.forEach((fn) => fn());
		document.dispatchEvent(new Event("visibilitychange"));
		await Promise.resolve();
		expect(requestMock).toHaveBeenCalledTimes(3);

		wake.setEnabled(false);
		wake.destroy();
	});
});
