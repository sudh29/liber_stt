# Contributing

Thanks for helping improve Liber Voice. Bug reports, reproducible test cases, documentation fixes, and focused pull requests are welcome.

## Development setup

1. Install Node.js and npm, then clone the repository.
2. Run `npm install`.
3. Create a feature branch from `dev` and keep changes focused.
4. Open a pull request against `dev`. Release-ready changes are promoted from `dev` to `main` by maintainers.

Before opening a pull request, run the repository quality gates:

```sh
npm run lint
npx tsc --noEmit -skipLibCheck
npm run test:coverage
npm run build
```

Keep statement coverage at or above 95%. Include reproduction steps and relevant platform details when changing audio capture, playback, or inference behavior.

## Mobile and privacy requirements

Follow the engineering requirements in [`AGENTS.md`](AGENTS.md), especially:

- Do not import Node built-ins in `src/`; use Obsidian vault APIs for storage.
- Do not make background network requests at startup; model downloads must follow an explicit user action.
- Preserve the synchronous user-gesture chain for microphone and audio-context creation on iPadOS/iOS.
- Clean up workers, audio contexts, media streams, and listeners during unload/disposal.
- Keep `isDesktopOnly` false and consider Android WebView and iPadOS/iOS WebKit when changing shared code.

For changes affecting mobile capture or layout, follow the [device QA checklist](docs/DEVICE-QA.md) and include the results in the pull request, or explain why device testing was not available.
