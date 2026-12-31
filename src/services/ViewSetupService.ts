import * as React from "react";
import { createRoot, Root } from "react-dom/client";
import type { SttSidebarView } from "@/views/SttSidebarView";
import { SttRoot } from "@/components/root/SttRoot";

export interface ViewSetupResult {
	container: HTMLElement;
	reactRoot: Root;
}

/**
 * Sets up the sidebar view DOM shell and mounts React root with Liber Music's
 * mobile-drawer-safe `.liber-stt` CSS isolation wrapper.
 */
export class ViewSetupService {
	setupView(containerEl: HTMLElement, view: SttSidebarView): ViewSetupResult {
		const leafContent = containerEl.closest(".workspace-leaf-content");
		leafContent?.addClass("liber-stt");
		const viewHeaderEl =
			leafContent?.querySelector(".view-header") ?? containerEl.querySelector(".view-header");
		const viewContentEl =
			leafContent?.querySelector(".view-content") ?? containerEl.querySelector(".view-content");
		const viewContent = viewContentEl instanceof HTMLElement ? viewContentEl : null;
		viewContent?.addClass("liber-stt");

		let container: HTMLElement | null = null;
		if (viewHeaderEl instanceof HTMLElement) {
			container = viewContent;
		} else if (leafContent instanceof HTMLElement) {
			container = leafContent;
		} else {
			const children = Array.from(containerEl.children);
			container = (children[children.length - 1] as HTMLElement | undefined) ?? containerEl;
		}

		if (!container) {
			throw new Error("Unable to locate view content container");
		}

		const oldMounts = container.querySelectorAll(".liber-stt-react-root");
		oldMounts.forEach((el) => el.remove());

		const reactMount = container.createDiv();
		reactMount.className = "liber-stt liber-stt-container liber-stt-react-root";
		container.insertBefore(reactMount, container.firstChild);

		const reactRoot = createRoot(reactMount);
		reactRoot.render(React.createElement(SttRoot, { view }));

		return { container, reactRoot };
	}
}
