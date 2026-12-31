import { App, Editor, MarkdownView, normalizePath, TFile } from "obsidian";
import type { InsertionMode } from "@/types";
import { formatInsertionSpan } from "./TranscriptFormatter";

interface ActiveEditorAnchor {
	filePath: string;
	view: MarkdownView;
	editor: Editor;
	startOffset: number;
	currentSpanText: string;
	charBefore: string;
	charAfter: string;
	conflictDetected: boolean;
}

export interface EditorInsertionOptions {
	mode: InsertionMode;
	smartSpacing: boolean;
	trailingSpace: boolean;
}

/**
 * Safely streams or inserts dictated speech into Obsidian Markdown notes.
 * Preserves existing note content, cursor safety, and undo history, with conflict
 * protection if the user edits text while dictating.
 */
export class EditorIntegrationService {
	private anchor: ActiveEditorAnchor | null = null;
	private lastKnownMarkdownView: MarkdownView | null = null;

	constructor(private readonly app: App) {}

	/** Tracks the most recently focused MarkdownView so sidebar clicks still know the target note. */
	rememberActiveMarkdownView(): MarkdownView | null {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (view && view.editor) {
			this.lastKnownMarkdownView = view;
		}
		return this.lastKnownMarkdownView;
	}

	getTargetNotePath(): string | null {
		const active = this.app.workspace.getActiveViewOfType(MarkdownView) ?? this.lastKnownMarkdownView;
		return active?.file?.path ?? null;
	}

	/** Captures the active Markdown editor cursor anchor at the start of dictation. */
	captureSessionAnchor(): string | null {
		const active = this.app.workspace.getActiveViewOfType(MarkdownView);
		const view = active ?? (this.lastKnownMarkdownView?.file ? this.lastKnownMarkdownView : null);
		if (!view || !view.editor || !view.file) {
			this.anchor = null;
			return null;
		}

		this.lastKnownMarkdownView = view;
		const editor = view.editor;
		const cursor = editor.getCursor("to");
		const startOffset = editor.posToOffset(cursor);
		const charBefore =
			startOffset > 0
				? editor.getRange(editor.offsetToPos(startOffset - 1), cursor)
				: "";
		const nextPos = editor.offsetToPos(startOffset + 1);
		const charAfter = editor.getRange(cursor, nextPos);

		this.anchor = {
			filePath: view.file.path,
			view,
			editor,
			startOffset,
			currentSpanText: "",
			charBefore,
			charAfter,
			conflictDetected: false,
		};
		return view.file.path;
	}

	hasActiveAnchor(): boolean {
		return Boolean(this.anchor && !this.anchor.conflictDetected);
	}

	/**
	 * Updates the live streaming dictation span at the captured cursor anchor.
	 * Returns true if applied to the editor, false if manual/conflicted/no editor.
	 */
	updateLiveDraft(rawText: string, options: EditorInsertionOptions, isFinal = false): boolean {
		if (options.mode === "manual") return false;
		const anchor = this.anchor;
		if (!anchor || anchor.conflictDetected) return false;
		if (!anchor.view.file || anchor.view.file.path !== anchor.filePath) {
			anchor.conflictDetected = true;
			return false;
		}

		const nextSpan = formatInsertionSpan(rawText, anchor.charBefore, anchor.charAfter, {
			smartSpacing: options.smartSpacing,
			trailingSpace: isFinal ? options.trailingSpace : false,
		});

		if (nextSpan === anchor.currentSpanText) {
			return true;
		}

		const editor = anchor.editor;
		const startPos = editor.offsetToPos(anchor.startOffset);
		const oldEndOffset = anchor.startOffset + anchor.currentSpanText.length;
		const oldEndPos = editor.offsetToPos(oldEndOffset);

		// Verify existing span was not externally mutated before replacing
		const existingSlice = editor.getRange(startPos, oldEndPos);
		if (existingSlice !== anchor.currentSpanText) {
			anchor.conflictDetected = true;
			return false;
		}

		const cursorBeforeEdit = editor.posToOffset(editor.getCursor());
		const cursorWasAtSpanEnd = cursorBeforeEdit === oldEndOffset;

		editor.replaceRange(nextSpan, startPos, oldEndPos);
		anchor.currentSpanText = nextSpan;

		if (cursorWasAtSpanEnd) {
			editor.setCursor(editor.offsetToPos(anchor.startOffset + nextSpan.length));
		}

		return true;
	}

	/**
	 * Finalizes the current dictation anchor and optionally appends an audio embed link.
	 */
	async finalizeSessionAnchor(
		finalRawText: string,
		options: EditorInsertionOptions,
		savedClipFile?: TFile | null,
		embedClipLink = false
	): Promise<{ inserted: boolean; conflict: boolean }> {
		const anchor = this.anchor;
		this.anchor = null;

		if (options.mode === "manual") {
			return { inserted: false, conflict: false };
		}

		const clipSuffix =
			savedClipFile && embedClipLink ? `\n![[${savedClipFile.path}]]\n` : "";
		const combinedText = clipSuffix ? `${finalRawText.trimEnd()}${clipSuffix}` : finalRawText;

		if (!anchor) {
			return { inserted: false, conflict: false };
		}
		if (anchor.conflictDetected) {
			return { inserted: false, conflict: true };
		}

		const editor = anchor.editor;
		const startPos = editor.offsetToPos(anchor.startOffset);
		const oldEndOffset = anchor.startOffset + anchor.currentSpanText.length;
		const oldEndPos = editor.offsetToPos(oldEndOffset);
		const existingSlice = editor.getRange(startPos, oldEndPos);

		if (existingSlice !== anchor.currentSpanText) {
			return { inserted: false, conflict: true };
		}

		const nextSpan = formatInsertionSpan(combinedText, anchor.charBefore, anchor.charAfter, {
			smartSpacing: options.smartSpacing,
			trailingSpace: options.trailingSpace,
		});

		if (!nextSpan && !anchor.currentSpanText) {
			return { inserted: false, conflict: false };
		}

		editor.replaceRange(nextSpan, startPos, oldEndPos);
		editor.setCursor(editor.offsetToPos(anchor.startOffset + nextSpan.length));
		return { inserted: true, conflict: false };
	}

	/**
	 * Manually inserts text at the current cursor of the active (or last remembered) Markdown editor,
	 * preserving all existing note content.
	 */
	insertAtCurrentCursor(
		rawText: string,
		options: Pick<EditorInsertionOptions, "smartSpacing" | "trailingSpace">
	): boolean {
		const active =
			this.app.workspace.getActiveViewOfType(MarkdownView) ??
			(this.lastKnownMarkdownView?.file ? this.lastKnownMarkdownView : null);
		if (!active || !active.editor) return false;

		const editor = active.editor;
		const cursor = editor.getCursor("to");
		const offset = editor.posToOffset(cursor);
		const charBefore =
			offset > 0 ? editor.getRange(editor.offsetToPos(offset - 1), cursor) : "";
		const charAfter = editor.getRange(cursor, editor.offsetToPos(offset + 1));

		const formatted = formatInsertionSpan(rawText, charBefore, charAfter, options);
		if (!formatted) return false;

		editor.replaceRange(formatted, cursor, cursor);
		editor.setCursor(editor.offsetToPos(offset + formatted.length));
		return true;
	}

	/**
	 * Creates a new Markdown note containing the transcript and opens it.
	 */
	async createNoteFromTranscript(text: string, titlePrefix = "Transcript"): Promise<TFile> {
		const now = new Date();
		const pad = (n: number) => String(n).padStart(2, "0");
		const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
		let path = normalizePath(`${titlePrefix} ${stamp}.md`);
		let suffix = 1;
		while (this.app.vault.getAbstractFileByPath(path)) {
			path = normalizePath(`${titlePrefix} ${stamp} (${suffix++}).md`);
		}
		const content = text.trimEnd() + "\n";
		const file = await this.app.vault.create(path, content);
		const leaf = this.app.workspace.getLeaf(false);
		await leaf.openFile(file);
		return file;
	}

	/**
	 * Appends text safely to an existing file on disk via vault.process (preserving all prior content).
	 */
	async appendToFile(file: TFile, text: string): Promise<void> {
		const addition = text.trim();
		if (!addition) return;

		if (typeof this.app.vault.process === "function") {
			await this.app.vault.process(file, (existing) => {
				if (!existing.trim()) return `${addition}\n`;
				return `${existing.trimEnd()}\n\n${addition}\n`;
			});
			return;
		}
		const existing = await this.app.vault.read(file);
		const next = existing.trim() ? `${existing.trimEnd()}\n\n${addition}\n` : `${addition}\n`;
		await this.app.vault.modify(file, next);
	}
}
