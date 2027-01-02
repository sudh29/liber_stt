// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as React from "react";
import { App } from "obsidian";
import LiberVoicePlugin from "@/main";
import { VIEW_TYPE_STT } from "@/views/SttSidebarView";
import { SttRoot } from "@/components/root/SttRoot";

describe("E2E: Liber Voice Plugin Lifecycle & UI", () => {
	afterEach(() => vi.restoreAllMocks());

	it("registers commands, ribbon, view, settings tab, and renders React tabs cleanly", async () => {
		const app = new App();
		const plugin = new LiberVoicePlugin(app as any, { id: "liber-voice", version: "1.5.0" });
		const fetchSpy = vi.spyOn(globalThis, "fetch");

		await plugin.onload();
		expect(fetchSpy).not.toHaveBeenCalled();

		expect(plugin.commands.some((c) => c.id === "toggle-dictation")).toBe(true);
		expect(plugin.commands.some((c) => c.id === "dictate-to-cursor")).toBe(true);
		expect(plugin.commands.some((c) => c.id === "dictate-in-sidebar")).toBe(true);
		expect(plugin.commands.some((c) => c.id === "open-view")).toBe(true);
		expect(plugin.commands.some((c) => c.id === "transcribe-file")).toBe(true);
		expect(plugin.commands.some((c) => c.id === "insert-last")).toBe(true);
		expect(plugin.commands.some((c) => c.id === "open-settings")).toBe(true);
		expect(plugin.ribbonIcons.some((r) => r.icon === "mic")).toBe(true);
		expect(plugin.views.has(VIEW_TYPE_STT)).toBe(true);
		expect(plugin.settingTab).toBeDefined();

		// Exercise declarative settings tab definitions, visibility predicates & control mutators
		const defs = plugin.settingTab.getSettingDefinitions();
		expect(defs.length).toBeGreaterThan(10);
		for (const def of defs) {
			if (typeof def.visible === "function") def.visible();
		}
		expect(plugin.settingTab.getControlValue("beamWidth")).toBe("1");
		expect(plugin.settingTab.getControlValue("smartSpacing")).toBe(true);
		await plugin.settingTab.setControlValue("beamWidth", "4");
		expect(plugin.settings.beamWidth).toBe(4);
		await plugin.settingTab.setControlValue("defaultLanguage", "fr");
		expect(plugin.settings.selectedModelFile).toBe("fr-de.tzf");
		await plugin.settingTab.setControlValue("keepScreenAwake", false);
		await plugin.settingTab.setControlValue("saveAudioClips", true);
		await plugin.settingTab.setControlValue("audioClipsFolder", "Clips/Sub");
		expect(plugin.settings.audioClipsFolder).toBe("Clips/Sub");
		await plugin.settingTab.setControlValue("audioClipsFolder", "../escape");
		expect(plugin.settings.audioClipsFolder).toBe("Clips/Sub");
		await plugin.settingTab.setControlValue("modelsSubdir", "models-v2");
		expect(plugin.settings.modelsSubdir).toBe("models-v2");
		await plugin.settingTab.setControlValue("modelsSubdir", "../bad");
		expect(plugin.settings.modelsSubdir).toBe("models-v2");
		await plugin.settingTab.setControlValue("modelMirror", "custom");

		await plugin.activateView();
		const leaves = app.workspace.getLeavesOfType(VIEW_TYPE_STT);
		expect(leaves.length).toBe(1);

		vi.spyOn(plugin.controller, "refreshLocalState").mockResolvedValue(undefined);
		const fakeView = { app, plugin } as any;
		await act(async () => {
			render(React.createElement(SttRoot, { view: fakeView }));
			await Promise.resolve();
		});

		expect(screen.getByRole("button", { name: /start dictation/i })).toBeTruthy();

		const user = userEvent.setup();
		await act(async () => {
			await user.click(screen.getByRole("button", { name: /^models$/i }));
		});
		expect(screen.getByText(/TinyASR offline models/i)).toBeTruthy();

		await act(async () => {
			await user.click(screen.getByRole("button", { name: /^transcribe file$/i }));
		});
		expect(screen.getByRole("button", { name: /enter vault audio path/i })).toBeTruthy();

		await act(async () => {
			plugin.onunload();
			await Promise.resolve();
		});
		fetchSpy.mockRestore();
	});
});
