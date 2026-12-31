import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = resolve(__dirname, ".");

const packageJson = JSON.parse(readFileSync(resolve(projectRoot, "package.json"), "utf8"));
const manifestPath = resolve(projectRoot, "manifest.json");
const versionsPath = resolve(projectRoot, "versions.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const versions = JSON.parse(readFileSync(versionsPath, "utf8"));

const targetVersion = process.env.npm_package_version || packageJson.version;
const { minAppVersion } = manifest;

if (!targetVersion) {
	console.error("❌ Unable to determine version");
	process.exit(1);
}

manifest.version = targetVersion;
writeFileSync(manifestPath, JSON.stringify(manifest, null, "\t") + "\n");

if (!versions[targetVersion]) {
	versions[targetVersion] = minAppVersion;
	writeFileSync(versionsPath, JSON.stringify(versions, null, "\t") + "\n");
}

console.log(`✅ Version sync completed: ${targetVersion} (minAppVersion: ${minAppVersion})`);
