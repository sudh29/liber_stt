import { App, normalizePath, TFile } from "obsidian";
import { sanitizeVaultFolderPath } from "@/utils/path";

/**
 * Pure helper to append a bullet entry under a target heading in a Markdown note,
 * preserving all existing content (adapted from Liber Music ScrobblerService).
 */
export function appendTranscriptUnderHeading(
	content: string,
	heading: string,
	entry: string
): string {
	const trimmedContent = content.trimEnd();
	const cleanHeading = heading.trim() || "## Voice notes";
	const bullet = entry.trim();
	if (!bullet) return content;

	if (!trimmedContent) {
		return `${cleanHeading}\n${bullet}\n`;
	}

	const headingIndex = trimmedContent.indexOf(cleanHeading);
	if (headingIndex === -1) {
		return `${trimmedContent}\n\n${cleanHeading}\n${bullet}\n`;
	}

	const afterHeadingIndex = headingIndex + cleanHeading.length;
	const rest = trimmedContent.slice(afterHeadingIndex);
	const headingMatch = cleanHeading.match(/^(#+)/);
	const level = headingMatch?.[1] ? headingMatch[1].length : 2;
	const nextHeadingRegex = new RegExp(`(^|\\n)(#{1,${level}})\\s+`, "m");

	const nextMatch = rest.match(nextHeadingRegex);
	if (nextMatch && nextMatch.index !== undefined) {
		const insertPos = afterHeadingIndex + nextMatch.index;
		const body = trimmedContent.slice(afterHeadingIndex, insertPos).trimEnd();
		const before = trimmedContent.slice(0, afterHeadingIndex);
		const after = trimmedContent.slice(insertPos);
		const updatedBody = body ? `${body}\n${bullet}` : `\n${bullet}`;
		return `${before}${updatedBody}\n${after.trimStart() ? after : ""}\n`;
	}

	return `${trimmedContent}\n${bullet}\n`;
}

/**
 * Appends finalized transcripts to today's Obsidian Daily Note safely via vault.process.
 */
export class DailyNoteExportService {
	constructor(private readonly app: App) {}

	getDailyNotePath(date = new Date()): string {
		const pad = (n: number) => String(n).padStart(2, "0");
		const dateStr = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

		const appAny = this.app as unknown as {
			internalPlugins?: {
				getPluginById?: (id: string) => {
					instance?: { options?: { folder?: string } };
				} | null;
			};
		};
		const dailyPlugin = appAny.internalPlugins?.getPluginById?.("daily-notes");
		const rawFolder = dailyPlugin?.instance?.options?.folder?.trim() ?? "";
		const folder = sanitizeVaultFolderPath(rawFolder, "");
		return normalizePath(folder ? `${folder}/${dateStr}.md` : `${dateStr}.md`);
	}

	async appendTranscript(
		text: string,
		heading: string,
		options?: { audioFile?: TFile | null; date?: Date }
	): Promise<TFile> {
		const cleanText = text.trim();
		if (!cleanText) {
			throw new Error("Transcript is empty.");
		}

		const now = options?.date ?? new Date();
		const pad = (n: number) => String(n).padStart(2, "0");
		const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
		const audioRef = options?.audioFile ? ` ![[${options.audioFile.path}]]` : "";
		const entry = `- **${timeStr}** — ${cleanText}${audioRef}`;

		const notePath = this.getDailyNotePath(now);
		const existing = this.app.vault.getAbstractFileByPath(notePath);
		if (existing instanceof TFile) {
			if (typeof this.app.vault.process === "function") {
				await this.app.vault.process(existing, (content) =>
					appendTranscriptUnderHeading(content, heading, entry)
				);
			} else {
				const content = await this.app.vault.read(existing);
				await this.app.vault.modify(
					existing,
					appendTranscriptUnderHeading(content, heading, entry)
				);
			}
			return existing;
		}

		const slash = notePath.lastIndexOf("/");
		if (slash !== -1) {
			const folder = notePath.slice(0, slash);
			if (!this.app.vault.getAbstractFileByPath(folder)) {
				try {
					await this.app.vault.createFolder(folder);
				} catch {
					// Folder may already exist
				}
			}
		}

		return await this.app.vault.create(notePath, `${heading.trim() || "## Voice notes"}\n${entry}\n`);
	}
}
