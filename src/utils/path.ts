import { normalizePath } from "obsidian";

function hasControlChars(value: string): boolean {
	for (let i = 0; i < value.length; i++) {
		const code = value.charCodeAt(i);
		if (code < 0x20 || code === 0x7f) {
			return true;
		}
	}
	return false;
}

/**
 * Validates and normalizes a vault-relative folder path, rejecting traversal
 * (`.`, `..`), home/drive/URI prefixes, and ASCII control characters.
 */
export function sanitizeVaultFolderPath(rawPath: string | undefined, defaultPath = ""): string {
	const trimmed = (rawPath ?? "").trim();
	if (!trimmed) {
		return defaultPath;
	}
	if (hasControlChars(trimmed)) {
		throw new Error("Folder path cannot contain control characters.");
	}
	if (trimmed === "/") {
		return "";
	}
	if (trimmed.startsWith("~") || /^[a-zA-Z]:/.test(trimmed) || trimmed.includes("://")) {
		throw new Error("Folder path must stay inside the Obsidian vault.");
	}

	const rawSegments = trimmed
		.replace(/\\/g, "/")
		.split("/")
		.filter((segment) => segment.length > 0);

	if (rawSegments.some((segment) => segment === "." || segment === "..")) {
		throw new Error('Folder path cannot contain "." or ".." path traversal segments.');
	}

	return normalizePath(rawSegments.join("/"));
}

/**
 * Validates a plugin-relative subfolder (such as `modelsSubdir`) so paths cannot
 * escape `.obsidian/plugins/<plugin-id>/`.
 */
export function sanitizePluginSubdir(
	rawSubdir: string | undefined,
	defaultSubdir = "models"
): string {
	const trimmed = (rawSubdir ?? "").trim();
	if (!trimmed) {
		return defaultSubdir;
	}
	if (/^[\\/]/.test(trimmed)) {
		throw new Error("Model storage subfolder must be relative to the plugin directory.");
	}
	const sanitized = sanitizeVaultFolderPath(trimmed, defaultSubdir);
	return sanitized || defaultSubdir;
}

/**
 * Extracts and validates a single safe filename without directories or traversal segments.
 */
export function sanitizeModelFilename(file: string): string {
	const trimmed = file.trim();
	if (hasControlChars(trimmed)) {
		throw new Error("Model filename contains invalid control characters.");
	}
	const base = trimmed.replace(/^.*[\\/]/, "").replace(/\.gz$/i, "");
	if (!base || base === "." || base === "..") {
		throw new Error(`Invalid model filename "${file}".`);
	}
	return base;
}
