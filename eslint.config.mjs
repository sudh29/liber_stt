import js from "@eslint/js";
import tseslint from "typescript-eslint";
import obsidianmd from "eslint-plugin-obsidianmd";
import globals from "globals";

export default tseslint.config(
	js.configs.recommended,
	{
		ignores: [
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
			"vite.config.ts",
			"tests/**",
			"src/**/*.test.ts",
			"src/**/*.test.tsx",
		],
	},
	{
		files: ["main.ts", "src/**/*.ts", "src/**/*.tsx"],
		languageOptions: {
			globals: {
				...globals.browser,
				...globals.worker,
			},
			parserOptions: {
				projectService: {
					allowDefaultProject: [
						"eslint.config.mjs",
						"manifest.json",
					],
				},
				tsconfigRootDir: import.meta.dirname,
				sourceType: "module",
				ecmaVersion: 2022,
			},
		},
		rules: {
			"no-unused-vars": "off",
			"@typescript-eslint/no-unused-vars": [
				"warn",
				{
					args: "none",
					argsIgnorePattern: "^_",
					varsIgnorePattern: "^_",
				},
			],
			"@typescript-eslint/ban-ts-comment": "off",
			"no-prototype-builtins": "off",
			"@typescript-eslint/no-empty-function": "off",
			"@typescript-eslint/no-explicit-any": "warn",
			"@typescript-eslint/require-await": "error",
			"@typescript-eslint/no-unnecessary-type-assertion": "error",
			"@typescript-eslint/no-floating-promises": "error",
			"@typescript-eslint/no-misused-promises": "error",
			"@typescript-eslint/await-thenable": "error",
			"@typescript-eslint/no-base-to-string": "warn",
			"@typescript-eslint/no-this-alias": "error",
			"@typescript-eslint/no-deprecated": "warn",

			"no-console": ["error", { allow: ["warn", "error", "debug"] }],
			"no-case-declarations": "error",
			"no-constant-condition": "error",
			"prefer-const": "error",
			"no-var": "error",
			"sort-imports": [
				"warn",
				{
					ignoreCase: true,
					ignoreDeclarationSort: true,
					ignoreMemberSort: false,
					memberSyntaxSortOrder: ["none", "all", "multiple", "single"],
				},
			],
		},
	},
	...obsidianmd.configs.recommended,
	{
		files: ["src/**/*.test.ts", "src/**/*.test.tsx"],
		rules: {
			"obsidianmd/no-tfile-tfolder-cast": "off",
			"@typescript-eslint/no-explicit-any": "off",
			"@typescript-eslint/no-unsafe-assignment": "off",
			"@typescript-eslint/no-unnecessary-type-assertion": "off",
		},
	},
);
