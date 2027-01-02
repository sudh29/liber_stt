/**
 * Comprehensive Obsidian API mock for Vitest unit, integration, and E2E tests.
 */

export class MockElement {
	tagName: string;
	className = "";
	classList = new Set<string>();
	textContent = "";
	innerHTML = "";
	value = "";
	isConnected = true;
	children: MockElement[] = [];
	parentElement: MockElement | null = null;
	style: Record<string, string> = {};
	attributes = new Map<string, string>();
	private listeners = new Map<string, Array<(...args: any[]) => void>>();

	constructor(
		tagName = "div",
		options?: string | { cls?: string; text?: string; attr?: Record<string, string> }
	) {
		this.tagName = tagName.toUpperCase();
		if (typeof options === "string") {
			this.addClass(options);
		} else if (options) {
			if (options.cls) this.addClass(options.cls);
			if (options.text) this.textContent = options.text;
			if (options.attr) {
				for (const [k, v] of Object.entries(options.attr)) {
					this.setAttribute(k, v);
				}
			}
		}
	}

	setAttribute(k: string, v: string): void {
		this.attributes.set(k, v);
	}

	getAttribute(k: string): string | null {
		return this.attributes.get(k) ?? null;
	}

	addClass(...classes: string[]): this {
		for (const cls of classes) {
			cls.split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c));
		}
		this.className = Array.from(this.classList).join(" ");
		return this;
	}

	removeClass(...classes: string[]): this {
		for (const cls of classes) {
			cls.split(/\s+/).filter(Boolean).forEach((c) => this.classList.delete(c));
		}
		this.className = Array.from(this.classList).join(" ");
		return this;
	}

	toggleClass(cls: string, force?: boolean): this {
		const add = force !== undefined ? force : !this.hasClass(cls);
		if (add) this.addClass(cls);
		else this.removeClass(cls);
		return this;
	}

	hasClass(cls: string): boolean {
		return this.classList.has(cls);
	}

	setText(text: string): this {
		this.textContent = text;
		return this;
	}

	empty(): this {
		this.children = [];
		this.textContent = "";
		this.innerHTML = "";
		return this;
	}

	replaceChildren(...nodes: MockElement[]): void {
		this.children = [...nodes];
	}

	createDiv(options?: any): MockElement {
		return this.createEl("div", options);
	}

	createEl(tag: string, options?: any): MockElement {
		const el = new MockElement(tag, options);
		el.parentElement = this;
		this.children.push(el);
		return el;
	}

	appendChild(child: MockElement): MockElement {
		child.parentElement = this;
		this.children.push(child);
		return child;
	}

	insertBefore(child: MockElement, _ref: MockElement | null): MockElement {
		child.parentElement = this;
		this.children.unshift(child);
		return child;
	}

	remove(): void {
		if (this.parentElement) {
			this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
		}
	}

	closest(selector: string): MockElement | null {
		const s = selector.toLowerCase();
		if (this.tagName.toLowerCase() === s) return this;
		if (selector.startsWith(".") && this.hasClass(selector.slice(1))) return this;
		return this.parentElement ? this.parentElement.closest(selector) : null;
	}

	querySelector(selector: string): MockElement | null {
		return this.querySelectorAll(selector)[0] ?? null;
	}

	querySelectorAll(selector: string): MockElement[] {
		const out: MockElement[] = [];
		const isClass = selector.startsWith(".");
		const cls = isClass ? selector.slice(1) : "";
		const tag = selector.toUpperCase();
		const walk = (n: MockElement) => {
			for (const c of n.children) {
				if ((isClass && c.hasClass(cls)) || (!isClass && c.tagName === tag)) out.push(c);
				walk(c);
			}
		};
		walk(this);
		return out;
	}

	addEventListener(event: string, handler: (...args: any[]) => void): void {
		if (!this.listeners.has(event)) this.listeners.set(event, []);
		this.listeners.get(event)!.push(handler);
	}

	removeEventListener(event: string, handler: (...args: any[]) => void): void {
		const list = this.listeners.get(event);
		if (list) this.listeners.set(event, list.filter((h) => h !== handler));
	}

	dispatchEvent(ev: any): boolean {
		const type = typeof ev === "string" ? ev : ev?.type;
		const list = this.listeners.get(type);
		if (!list) return false;
		for (const h of list) h(ev);
		return true;
	}

	setCssProps(props: Record<string, string>): void {
		for (const [k, v] of Object.entries(props)) this.style[k] = v;
	}
}

export class TAbstractFile {
	path = "";
	name = "";
	parent: TFolder | null = null;
	vault: Vault | null = null;
}

export class TFile extends TAbstractFile {
	stat = { ctime: 0, mtime: 0, size: 0 };
	basename = "";
	extension = "";

	constructor(path = "", name = "") {
		super();
		this.path = path.replace(/^\/+/, "");
		this.name = name || this.path.split("/").pop() || "";
		this.basename = this.name.replace(/\.[^/.]+$/, "");
		const match = this.name.match(/\.([^.]+)$/);
		this.extension = match?.[1] ?? "";
	}
}

export class TFolder extends TAbstractFile {
	children: TAbstractFile[] = [];
	constructor(path = "", name = "") {
		super();
		this.path = path.replace(/^\/+/, "");
		this.name = name || this.path.split("/").pop() || "";
	}
}

export interface EditorPosition {
	line: number;
	ch: number;
}

export class MockEditor {
	private content: string;
	private cursorOffset: number;

	constructor(initialContent = "", initialOffset?: number) {
		this.content = initialContent;
		this.cursorOffset = initialOffset ?? initialContent.length;
	}

	getValue(): string {
		return this.content;
	}

	setValue(next: string): void {
		this.content = next;
		this.cursorOffset = Math.min(this.cursorOffset, next.length);
	}

	posToOffset(pos: EditorPosition): number {
		const lines = this.content.split("\n");
		let off = 0;
		const lineLimit = Math.min(pos.line, lines.length - 1);
		for (let i = 0; i < lineLimit; i++) {
			off += (lines[i]?.length ?? 0) + 1;
		}
		const lineLen = lines[lineLimit]?.length ?? 0;
		return off + Math.min(pos.ch, lineLen);
	}

	offsetToPos(offset: number): EditorPosition {
		const clamped = Math.max(0, Math.min(offset, this.content.length));
		const before = this.content.slice(0, clamped);
		const lines = before.split("\n");
		return {
			line: lines.length - 1,
			ch: lines[lines.length - 1]?.length ?? 0,
		};
	}

	getCursor(_which?: "from" | "to" | "head" | "anchor"): EditorPosition {
		return this.offsetToPos(this.cursorOffset);
	}

	setCursor(pos: EditorPosition): void {
		this.cursorOffset = this.posToOffset(pos);
	}

	getRange(from: EditorPosition, to: EditorPosition): string {
		const a = this.posToOffset(from);
		const b = this.posToOffset(to);
		return this.content.slice(Math.min(a, b), Math.max(a, b));
	}

	replaceRange(replacement: string, from: EditorPosition, to: EditorPosition): void {
		const a = this.posToOffset(from);
		const b = this.posToOffset(to);
		this.content = this.content.slice(0, a) + replacement + this.content.slice(b);
		if (this.cursorOffset >= a && this.cursorOffset <= b) {
			this.cursorOffset = a + replacement.length;
		} else if (this.cursorOffset > b) {
			this.cursorOffset += replacement.length - (b - a);
		}
	}
}

export class MarkdownView {
	file: TFile | null;
	editor: MockEditor;

	constructor(file: TFile | null = null, editor?: MockEditor) {
		this.file = file;
		this.editor = editor ?? new MockEditor();
	}
}

export class Vault {
	configDir = ".obsidian";
	private files = new Map<string, TFile>();
	private folders = new Set<string>([""]);
	private data = new Map<string, string | ArrayBuffer>();

	adapter = {
		exists: async (p: string): Promise<boolean> => {
			const norm = normalizePath(p);
			return this.data.has(norm) || this.folders.has(norm);
		},
		read: async (p: string): Promise<string> => {
			const val = this.data.get(normalizePath(p));
			return typeof val === "string" ? val : "";
		},
		readBinary: async (p: string): Promise<ArrayBuffer> => {
			const val = this.data.get(normalizePath(p));
			if (val instanceof ArrayBuffer) return val.slice(0);
			if (typeof val === "string") return new TextEncoder().encode(val).buffer;
			throw new Error(`File not found: ${p}`);
		},
		write: async (p: string, content: string): Promise<void> => {
			this.data.set(normalizePath(p), content);
		},
		writeBinary: async (p: string, buf: ArrayBuffer): Promise<void> => {
			this.data.set(normalizePath(p), buf.slice(0));
		},
		mkdir: async (p: string): Promise<void> => {
			this.folders.add(normalizePath(p));
		},
		remove: async (p: string): Promise<void> => {
			this.data.delete(normalizePath(p));
		},
		stat: async (p: string): Promise<{ size: number; mtime: number } | null> => {
			const val = this.data.get(normalizePath(p));
			if (val === undefined) return null;
			const size = val instanceof ArrayBuffer ? val.byteLength : val.length;
			return { size, mtime: 1000 };
		},
		list: async (p: string): Promise<{ files: string[]; folders: string[] }> => {
			const prefix = normalizePath(p);
			const files: string[] = [];
			const folders: string[] = [];
			for (const key of this.data.keys()) {
				if (key.startsWith(prefix + "/") && !key.slice(prefix.length + 1).includes("/")) {
					files.push(key);
				}
			}
			for (const dir of this.folders) {
				if (dir.startsWith(prefix + "/") && !dir.slice(prefix.length + 1).includes("/")) {
					folders.push(dir);
				}
			}
			return { files, folders };
		},
	};

	getFiles(): TFile[] {
		return Array.from(this.files.values());
	}

	getAbstractFileByPath(p: string): TAbstractFile | null {
		return this.files.get(normalizePath(p)) ?? null;
	}

	async createFolder(p: string): Promise<TFolder> {
		const norm = normalizePath(p);
		this.folders.add(norm);
		return new TFolder(norm);
	}

	async create(p: string, content: string): Promise<TFile> {
		const norm = normalizePath(p);
		const file = new TFile(norm);
		file.stat.size = content.length;
		this.files.set(norm, file);
		this.data.set(norm, content);
		return file;
	}

	async createBinary(p: string, buf: ArrayBuffer): Promise<TFile> {
		const norm = normalizePath(p);
		const file = new TFile(norm);
		file.stat.size = buf.byteLength;
		this.files.set(norm, file);
		this.data.set(norm, buf.slice(0));
		return file;
	}

	async read(file: TFile): Promise<string> {
		const val = this.data.get(file.path);
		return typeof val === "string" ? val : "";
	}

	async readBinary(file: TFile): Promise<ArrayBuffer> {
		const val = this.data.get(file.path);
		if (val instanceof ArrayBuffer) return val.slice(0);
		return new ArrayBuffer(0);
	}

	async modify(file: TFile, next: string): Promise<void> {
		this.data.set(file.path, next);
	}

	async process(file: TFile, fn: (data: string) => string): Promise<string> {
		const current = await this.read(file);
		const next = fn(current);
		this.data.set(file.path, next);
		return next;
	}
}

export class WorkspaceLeaf {
	view: any = null;
	containerEl = new MockElement("div", { cls: "workspace-leaf" });
	constructor(public app: App) {}
	async setViewState(_state: any): Promise<void> {}
	async openFile(_file: TFile): Promise<void> {}
}

export class Workspace {
	private leaves: WorkspaceLeaf[] = [];
	private activeView: any = null;
	private listeners = new Map<string, Array<(...args: any[]) => void>>();

	constructor(public app?: App) {}

	getLeavesOfType(_type: string): WorkspaceLeaf[] {
		return this.leaves;
	}

	getRightLeaf(_split: boolean): WorkspaceLeaf {
		const leaf = new WorkspaceLeaf(this.app as App);
		this.leaves.push(leaf);
		return leaf;
	}

	getLeaf(_newLeaf?: boolean): WorkspaceLeaf {
		const leaf = new WorkspaceLeaf(this.app as App);
		this.leaves.push(leaf);
		return leaf;
	}

	getActiveViewOfType<T>(ctor: any): T | null {
		return this.activeView instanceof ctor ? (this.activeView as T) : null;
	}

	getActiveFile(): TFile | null {
		return this.activeView?.file instanceof TFile ? this.activeView.file : null;
	}

	setActiveView(view: any): void {
		this.activeView = view;
	}

	revealLeaf(_leaf: WorkspaceLeaf): void {}

	on(event: string, cb: (...args: any[]) => void): any {
		if (!this.listeners.has(event)) this.listeners.set(event, []);
		this.listeners.get(event)!.push(cb);
		return { event, cb };
	}

	off(event: string, cb: (...args: any[]) => void): void {
		const list = this.listeners.get(event);
		if (list) this.listeners.set(event, list.filter((x) => x !== cb));
	}

	trigger(event: string, ...args: any[]): void {
		for (const cb of this.listeners.get(event) ?? []) cb(...args);
	}
}

export class App {
	vault = new Vault();
	workspace = new Workspace(this);
	metadataCache = {
		getFileCache: (_file: TFile) => ({ headings: [] as Array<{ heading: string }> }),
	};
}

export class Notice {
	static lastMessage: string | null = null;
	constructor(public message: string, public timeout?: number) {
		Notice.lastMessage = message;
	}
	hide(): void {}
}

export class Plugin {
	app: App;
	manifest: Record<string, any>;
	commands: Array<{ id: string; name: string; callback: () => void }> = [];
	ribbonIcons: Array<{ icon: string; title: string; callback: () => void }> = [];
	views = new Map<string, any>();
	settingTab: any = null;
	private data: Record<string, any> = {};

	constructor(app: App, manifest: Record<string, any> = {}) {
		this.app = app;
		this.manifest = manifest;
	}

	async loadData(): Promise<any> {
		return this.data;
	}

	async saveData(data: any): Promise<void> {
		this.data = data;
	}

	addCommand(cmd: { id: string; name: string; callback: () => void }): void {
		this.commands.push(cmd);
	}

	addSettingTab(tab: any): void {
		this.settingTab = tab;
	}

	registerView(type: string, creator: any): void {
		this.views.set(type, creator);
	}

	addRibbonIcon(icon: string, title: string, callback: () => void): any {
		const item = { icon, title, callback };
		this.ribbonIcons.push(item);
		return item;
	}

	addStatusBarItem(): MockElement {
		return new MockElement("div", { cls: "status-bar-item" });
	}

	registerEvent(_ref: any): void {}
	registerDomEvent(_el: any, _type: string, _cb: any): void {}
}

export class PluginSettingTab {
	containerEl = new MockElement("div", { cls: "settings-container" });
	constructor(public app: App, public plugin: Plugin) {}
	getSettingDefinitions(): any[] { return []; }
	getControlValue(_key: string): unknown { return undefined; }
	setControlValue(_key: string, _value: unknown): void | Promise<void> {}
	update(): void {}
	display(): void {}
}

export class Setting {
	constructor(public containerEl: any) {}
	setName(_name: string): this { return this; }
	setDesc(_desc: string): this { return this; }
	setHeading(): this { return this; }
	addText(cb: (text: any) => void): this {
		const api = {
			setPlaceholder: () => api,
			setValue: () => api,
			onChange: () => api,
		};
		cb(api);
		return this;
	}
	addToggle(cb: (toggle: any) => void): this {
		const api = { setValue: () => api, onChange: () => api };
		cb(api);
		return this;
	}
	addDropdown(cb: (dropdown: any) => void): this {
		const api = { addOption: () => api, setValue: () => api, onChange: () => api };
		cb(api);
		return this;
	}
}

export class ItemView {
	app: App;
	containerEl = new MockElement("div", { cls: "view-container" });
	contentEl = new MockElement("div", { cls: "view-content" });
	constructor(public leaf: any) {
		this.app = leaf?.app;
		this.containerEl.appendChild(this.contentEl);
	}
	getViewType(): string { return "view"; }
	getDisplayText(): string { return "View"; }
	getIcon(): string { return "mic"; }
}

export class Modal {
	modalEl = new MockElement("div", { cls: "modal" });
	contentEl = new MockElement("div", { cls: "modal-content" });
	titleEl = new MockElement("div", { cls: "modal-title" });
	constructor(public app: App) {}
	setTitle(title: string): this {
		this.titleEl.setText(title);
		return this;
	}
	open(): void { void this.onOpen(); }
	close(): void { this.onClose(); }
	onOpen(): void | Promise<void> {}
	onClose(): void {}
}

export class FuzzySuggestModal<T> extends Modal {
	setPlaceholder(_text: string): void {}
	getItems(): T[] { return []; }
	getItemText(_item: T): string { return ""; }
	onChooseItem(_item: T): void {}
}

export function normalizePath(path: string): string {
	return path.replace(/[\\/]+/g, "/").replace(/^\/+|\/+$/g, "");
}

export function setIcon(el: any, iconId: string): void {
	if (el) el.setAttribute?.("data-icon", iconId);
}

export async function requestUrl(req: { url: string; method?: string }): Promise<{
	status: number;
	arrayBuffer: ArrayBuffer;
	text: string;
}> {
	const res = await fetch(req.url, { method: req.method ?? "GET" });
	const arrayBuffer = await res.arrayBuffer();
	return { status: res.status, arrayBuffer, text: "" };
}

export const Platform = {
	isDesktop: true,
	isMobile: false,
	isIosApp: false,
	isAndroidApp: false,
	isMacOS: false,
	isSafari: false,
};

if (typeof (globalThis as any).window === "undefined") {
	(globalThis as any).window = globalThis;
}
