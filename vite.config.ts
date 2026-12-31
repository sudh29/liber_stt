import { defineConfig } from "vite-plus";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";

/** Vite plugin so `.gz` binary assets load as Uint8Array in Vitest identically to esbuild binary loader. */
function gzBinaryPlugin() {
	return {
		name: "gz-binary-loader",
		load(id) {
			if (!id.endsWith(".gz")) return null;
			const buf = fs.readFileSync(id);
			const b64 = buf.toString("base64");
			return `const b64 = ${JSON.stringify(b64)};
const bin = typeof Buffer !== "undefined"
	? Uint8Array.from(Buffer.from(b64, "base64"))
	: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
export default bin;`;
		},
	};
}

export default defineConfig({
	plugins: [
		gzBinaryPlugin(),
		react({
			compiler: false,
		}),
	],
	staged: {
		"*.{ts,tsx,js,mjs}": "vp lint",
	},
	test: {
		globals: true,
		isolate: true,
		environment: "node",
		setupFiles: [path.resolve(import.meta.dirname, "./tests/setup-dom.ts")],
		include: ["src/**/*.test.{ts,tsx}", "tests/**/*.test.{ts,tsx}"],
		coverage: {
			provider: "v8",
			reporter: ["text", "json", "html"],
			include: [
				"src/audio/**",
				"src/components/**",
				"src/constants/**",
				"src/editor/**",
				"src/inference/**",
				"src/services/**",
				"src/settings/**",
				"src/utils/**",
				"src/views/**",
			],
			exclude: [
				"**/*.css",
				"**/*.test.{ts,tsx}",
				"**/index.ts",
				"**/TinyAsrWorkerScript.ts",
				"**/TinyAsrTypes.ts",
			],
			thresholds: {
				statements: 95,
				branches: 81,
				functions: 95,
				lines: 95,
			},
		},
	},
	resolve: {
		alias: {
			"@": path.resolve(import.meta.dirname, "./src"),
			obsidian: path.resolve(import.meta.dirname, "./tests/mocks/obsidian.ts"),
		},
	},
	fmt: {},
	lint: {
		plugins: ["oxc", "typescript", "unicorn"],
		categories: {
			correctness: "warn",
		},
		ignorePatterns: [
			"node_modules/**",
			"dist/**",
			"coverage/**",
			"scripts/**",
			"esbuild.config.mjs",
			"eslint.config.mjs",
			"version-bump.mjs",
			"versions.json",
			"package.json",
			"main.js",
			"styles.css",
			"tests/**",
		],
		rules: {
			"no-unused-vars": "off",
			"no-console": "off",
			"unicorn/no-new-array": "off",
		},
	},
});
