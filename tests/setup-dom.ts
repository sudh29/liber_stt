import { afterEach, vi } from "vitest";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
	vi.restoreAllMocks();
});

if (typeof (globalThis as any).window === "undefined") {
	(globalThis as any).window = globalThis;
}

if (typeof window !== "undefined" && typeof HTMLElement !== "undefined") {
	const proto = HTMLElement.prototype as unknown as Record<string, unknown>;

	if (!proto.createDiv) {
		proto.createDiv = function (this: HTMLElement, options?: string | { cls?: string; text?: string; attr?: Record<string, string> }) {
			const div = document.createElement("div");
			if (typeof options === "string") div.className = options;
			else if (options?.cls) div.className = options.cls;
			if (typeof options === "object" && options?.text) div.textContent = options.text;
			if (typeof options === "object" && options?.attr) {
				for (const [k, v] of Object.entries(options.attr)) div.setAttribute(k, v);
			}
			this.appendChild(div);
			return div;
		};
	}

	if (!proto.createEl) {
		proto.createEl = function (this: HTMLElement, tag: string, options?: string | { cls?: string; text?: string; attr?: Record<string, string> }) {
			const el = document.createElement(tag);
			if (typeof options === "string") el.className = options;
			else if (options?.cls) el.className = options.cls;
			if (typeof options === "object" && options?.text) el.textContent = options.text;
			if (typeof options === "object" && options?.attr) {
				for (const [k, v] of Object.entries(options.attr)) el.setAttribute(k, v);
			}
			this.appendChild(el);
			return el;
		};
	}

	if (!proto.empty) {
		proto.empty = function (this: HTMLElement) {
			this.replaceChildren();
			return this;
		};
	}

	if (!proto.setText) {
		proto.setText = function (this: HTMLElement, text: string) {
			this.textContent = text;
			return this;
		};
	}

	if (!proto.addClass) {
		proto.addClass = function (this: HTMLElement, ...classes: string[]) {
			for (const cls of classes) {
				this.classList.add(...cls.split(/\s+/).filter(Boolean));
			}
			return this;
		};
	}

	if (!proto.removeClass) {
		proto.removeClass = function (this: HTMLElement, ...classes: string[]) {
			for (const cls of classes) {
				this.classList.remove(...cls.split(/\s+/).filter(Boolean));
			}
			return this;
		};
	}

	if (!proto.toggleClass) {
		proto.toggleClass = function (this: HTMLElement, cls: string, force?: boolean) {
			this.classList.toggle(cls, force);
			return this;
		};
	}

	if (!proto.hasClass) {
		proto.hasClass = function (this: HTMLElement, cls: string) {
			return this.classList.contains(cls);
		};
	}

	if (!proto.setCssProps) {
		proto.setCssProps = function (this: HTMLElement, props: Record<string, string>) {
			for (const [k, v] of Object.entries(props)) {
				this.style.setProperty(k, v);
			}
		};
	}

	const createElFn = function (
		tag: string,
		options?: string | { cls?: string; text?: string; attr?: Record<string, string> }
	) {
		const el = document.createElement(tag);
		if (typeof options === "string") el.className = options;
		else if (options?.cls) el.className = options.cls;
		if (typeof options === "object" && options?.text) el.textContent = options.text;
		if (typeof options === "object" && options?.attr) {
			for (const [k, v] of Object.entries(options.attr)) el.setAttribute(k, v);
		}
		return el;
	};

	if (typeof (globalThis as any).createEl === "undefined") {
		(globalThis as any).createEl = createElFn;
	}
	if (typeof (window as any).createEl === "undefined") {
		(window as any).createEl = createElFn;
	}
}
