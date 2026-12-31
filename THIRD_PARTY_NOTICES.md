# Third-Party Notices

This project incorporates and interoperates with the following open-source projects:

## 1. tinyasr / TelegramMessenger TinyASR
- **Repositories**: https://github.com/dkaraush/tinyasr and https://huggingface.co/TelegramMessenger/TinyASR
- **License**: Apache License 2.0 (https://www.apache.org/licenses/LICENSE-2.0)
- **Bundled Components**: `src/assets/wasm/tinyasr.wasm.gz` and `src/assets/wasm/tinyasr-relaxed.wasm.gz` are compressed copies of the prebuilt WebAssembly binaries from `dkaraush/tinyasr/web/`.
- **Optional Downloaded Components**: Quantized `.tzf.gz` language packs, `tinylid.bin.gz`, and `tinypar.tpar.gz` downloaded at runtime on user request.

## 2. Silero VAD
- **Repository**: https://github.com/snakers4/silero-vad
- **License**: MIT License
- **Usage**: Voice activity detection model (`silero_vad.onnx.gz`) downloaded on user request alongside TinyASR language packs.

## 3. fflate
- **Repository**: https://github.com/101arrowz/fflate
- **License**: MIT License
- **Usage**: Cross-platform client-side gzip decompression fallback.
