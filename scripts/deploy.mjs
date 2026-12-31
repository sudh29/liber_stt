import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

function applyDotenvFile(filePath) {
	const content = fs.readFileSync(filePath, "utf8");
	for (const line of content.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith("#")) continue;
		const eq = trimmed.indexOf("=");
		if (eq === -1) continue;
		const key = trimmed.slice(0, eq).trim();
		if (!key) continue;
		let value = trimmed.slice(eq + 1).trim();
		if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
			value = value.slice(1, -1);
		}
		if (process.env[key] === undefined) {
			process.env[key] = value;
		}
	}
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "../");
const envPath = path.join(projectRoot, ".env");
const distDir = path.join(projectRoot, "dist");
const manifestPath = path.join(projectRoot, "manifest.json");

const log = {
	success: (msg) => console.log(`✅ ${msg}`),
	error: (msg) => console.error(`❌ ${msg}`),
	info: (msg) => console.log(`ℹ️  ${msg}`),
	warn: (msg) => console.warn(`⚠️  ${msg}`),
};

function copyDir(src, dest) {
	fs.mkdirSync(dest, { recursive: true });
	for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
		const srcPath = path.join(src, entry.name);
		const destPath = path.join(dest, entry.name);
		if (entry.isDirectory()) copyDir(srcPath, destPath);
		else fs.copyFileSync(srcPath, destPath);
	}
}

function createClickablePath(filePath, displayText) {
	const resolvedPath = path.resolve(filePath);
	let targetPathForUrl = resolvedPath;
	try {
		if (fs.existsSync(resolvedPath) && fs.lstatSync(resolvedPath).isDirectory()) {
			targetPathForUrl = resolvedPath.endsWith(path.sep) ? resolvedPath : resolvedPath + path.sep;
		}
	} catch {
		// Ignore URL fallback error
	}
	const fileUrl = pathToFileURL(targetPathForUrl).href;
	return `\x1b]8;;${fileUrl}\x1b\\${displayText ?? path.basename(resolvedPath)}\x1b]8;;\x1b\\`;
}

function parseMode(argv) {
	const arg = argv[2];
	if (arg === "dev" || arg === "build") return arg;
	log.error(`Unsupported mode argument: "${arg ?? ""}". Please specify "dev" or "build".`);
	process.exit(1);
}

function getVaultPath() {
	if (!fs.existsSync(envPath)) {
		log.warn(".env file not found, skipping vault deployment");
		process.exit(0);
	}
	applyDotenvFile(envPath);
	const vaultPath = process.env.VAULT_PATH?.trim();
	if (!vaultPath) {
		log.warn("VAULT_PATH is empty in .env, skipping vault deployment");
		process.exit(0);
	}
	return path.resolve(vaultPath);
}

function getPluginId() {
	const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
	if (!manifest.id) {
		log.error("Failed to read plugin ID from manifest.json.");
		process.exit(1);
	}
	return manifest.id;
}

function ensureDistReady() {
	fs.mkdirSync(distDir, { recursive: true });
	const hotreloadPath = path.join(distDir, ".hotreload");
	if (!fs.existsSync(hotreloadPath)) fs.writeFileSync(hotreloadPath, "");
}

function main() {
	const mode = parseMode(process.argv);
	const vaultPath = getVaultPath();
	const pluginId = getPluginId();
	const pluginDir = path.join(vaultPath, ".obsidian", "plugins", pluginId);
	if (path.resolve(pluginDir) === path.resolve(distDir)) process.exit(0);

	ensureDistReady();
	if (mode === "dev") {
		if (fs.existsSync(pluginDir)) fs.rmSync(pluginDir, { recursive: true, force: true });
		fs.mkdirSync(path.dirname(pluginDir), { recursive: true });
		fs.symlinkSync(distDir, pluginDir, process.platform === "win32" ? "junction" : "dir");
		log.info(`Linked: ${createClickablePath(distDir, "dist")} → ${createClickablePath(pluginDir, pluginId)}`);
	} else {
		if (fs.existsSync(pluginDir)) fs.rmSync(pluginDir, { recursive: true, force: true });
		fs.mkdirSync(pluginDir, { recursive: true });
		copyDir(distDir, pluginDir);
		log.info(`Copied: ${createClickablePath(distDir, "dist")} → ${createClickablePath(pluginDir, pluginId)}`);
	}
	log.success("Deployment complete!");
}

main();
