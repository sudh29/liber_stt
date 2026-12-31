/**
 * Self-contained classic Web Worker script that executes TinyASR & TinyLID WebAssembly off the UI thread.
 * Uses only standard Web Worker + WebAssembly + TextEncoder/TextDecoder APIs for 100% compatibility
 * across Linux Electron, Android Chromium WebView, and iPadOS/iOS WKWebView.
 */
export const TINYASR_WORKER_SOURCE = `
let ex = null;
let vad = null;
let para = null;
let lid = 0;
let lidLangs = [];
let session = 0;
const models = new Map();
const enc = new TextEncoder();
const dec = new TextDecoder("utf-8");

function memU8() {
	return new Uint8Array(ex.memory.buffer);
}

function readCStr(ptr) {
	if (!ptr) return "";
	const m = memU8();
	let end = ptr;
	while (end < m.length && m[end] !== 0) end++;
	return dec.decode(m.subarray(ptr, end));
}

function putBytes(bytes) {
	const p = ex.tinyasr_alloc(bytes.length);
	if (bytes.length > 0) memU8().set(bytes, p);
	return [p, bytes.length];
}

function putCStr(str) {
	const b = enc.encode(str || "");
	const z = new Uint8Array(b.length + 1);
	z.set(b, 0);
	z[b.length] = 0;
	return putBytes(z);
}

function withFloat32(arr, fn) {
	const byteLen = arr.length * 4;
	const p = ex.tinyasr_alloc(byteLen);
	if (arr.length > 0) new Float32Array(ex.memory.buffer, p, arr.length).set(arr);
	try {
		return fn(p);
	} finally {
		ex.tinyasr_dealloc(p, byteLen);
	}
}

function applyPara(modelPtr) {
	if (!para || !para.length) return;
	const errPtr = ex.tinyasr_alloc(256);
	memU8()[errPtr] = 0;
	const [pPtr, pLen] = putBytes(para);
	try {
		ex.tinyasr_set_para(modelPtr, pPtr, pLen, errPtr, 256);
	} finally {
		ex.tinyasr_dealloc(pPtr, pLen);
		ex.tinyasr_dealloc(errPtr, 256);
	}
}

function freeSession() {
	if (session) {
		ex.tinyasr_session_free(session);
		session = 0;
	}
}

function unloadModel(file) {
	const ptr = models.get(file);
	if (!ptr) return;
	models.delete(file);
	ex.tinyasr_free(ptr);
}

function loadLid(bytes) {
	if (lid) {
		ex.tinylid_free(lid);
		lid = 0;
		lidLangs = [];
	}
	if (!bytes || !bytes.length) return;
	const p = ex.tinylid_alloc(bytes.length);
	memU8().set(bytes, p);
	lid = ex.tinylid_load(p, bytes.length);
	ex.tinylid_dealloc(p, bytes.length);
	if (!lid) return;
	const n = ex.tinylid_num_languages(lid);
	for (let i = 0; i < n; i++) {
		lidLangs.push(readCStr(ex.tinylid_language(lid, i)));
	}
}

function applyContext(fn, handle, ctx) {
	if (!ctx) return;
	const [tPtr, tLen] = putCStr(ctx.title || "");
	const [dPtr, dLen] = putCStr(ctx.description || "");
	const [cPtr, cLen] = putCStr(ctx.caption || "");
	try {
		fn(handle, tPtr, dPtr, cPtr, typeof ctx.score === "number" ? ctx.score : 1.5);
	} finally {
		ex.tinyasr_dealloc(tPtr, tLen);
		ex.tinyasr_dealloc(dPtr, dLen);
		ex.tinyasr_dealloc(cPtr, cLen);
	}
}

function startSession(m) {
	freeSession();
	const modelPtr = models.get(m.modelFile);
	if (!modelPtr) throw new Error("Speech model not loaded: " + m.modelFile);
	const [lPtr, lLen] = putCStr(m.lang || "");
	const errPtr = ex.tinyasr_alloc(512);
	memU8()[errPtr] = 0;
	let s = 0;
	try {
		s = ex.tinyasr_session_new(modelPtr, lPtr, ex.tinyasr_clock(), m.beam || 1, m.lowCpu ? 1 : 0, errPtr, 512);
		const err = readCStr(errPtr);
		if (!s) throw new Error(err || "Could not start TinyASR session");
	} finally {
		ex.tinyasr_dealloc(lPtr, lLen);
		ex.tinyasr_dealloc(errPtr, 512);
	}
	session = s;
	if (m.context) applyContext(ex.tinyasr_session_set_context, session, m.context);
	return readCStr(ex.tinyasr_session_lang(session)) || m.lang;
}

function finishSession() {
	if (!session) return [];
	const s = session;
	session = 0;
	try {
		const j = readCStr(ex.tinyasr_session_finish(s));
		return j ? JSON.parse(j) : [];
	} finally {
		ex.tinyasr_session_free(s);
	}
}

self.onmessage = async (ev) => {
	const msg = ev.data;
	const id = msg.id;
	try {
		if (msg.type === "init") {
			const res = await WebAssembly.instantiate(msg.wasm, {
				env: { now: () => performance.now() / 1000 },
			});
			ex = res.instance.exports;
			vad = new Uint8Array(msg.vad);
			para = msg.para ? new Uint8Array(msg.para) : null;
			if (msg.lid) loadLid(new Uint8Array(msg.lid));
			self.postMessage({ id, ok: true, result: { abiVersion: ex.tinyasr_version() } });
			return;
		}
		if (msg.type === "loadModel") {
			if (!models.has(msg.file)) {
				if (msg.unloadOthers) {
					freeSession();
					for (const k of Array.from(models.keys())) unloadModel(k);
				}
				const [aPtr, aLen] = putBytes(new Uint8Array(msg.buf));
				const [vPtr, vLen] = putBytes(vad);
				const errPtr = ex.tinyasr_alloc(512);
				memU8()[errPtr] = 0;
				let ptr = 0;
				try {
					ptr = ex.tinyasr_load(aPtr, aLen, vPtr, vLen, errPtr, 512);
					const err = readCStr(errPtr);
					if (!ptr) throw new Error(err || "Could not load model " + msg.file);
				} finally {
					ex.tinyasr_dealloc(aPtr, aLen);
					ex.tinyasr_dealloc(vPtr, vLen);
					ex.tinyasr_dealloc(errPtr, 512);
				}
				try { applyPara(ptr); } catch {}
				models.set(msg.file, ptr);
			}
			const modelPtr = models.get(msg.file);
			const n = ex.tinyasr_lang_count(modelPtr);
			const langs = [];
			for (let i = 0; i < n; i++) langs.push(readCStr(ex.tinyasr_lang(modelPtr, i)));
			self.postMessage({ id, ok: true, result: langs });
			return;
		}
		if (msg.type === "unloadModel") {
			unloadModel(msg.file);
			self.postMessage({ id, ok: true, result: null });
			return;
		}
		if (msg.type === "startSession") {
			const lang = startSession(msg);
			self.postMessage({ id, ok: true, result: lang });
			return;
		}
		if (msg.type === "pushAudio") {
			if (!session || !msg.pcm || !msg.pcm.length) {
				self.postMessage({ id, ok: true, result: [] });
				return;
			}
			const j = readCStr(withFloat32(msg.pcm, (p) => ex.tinyasr_session_push(session, p, msg.pcm.length)));
			self.postMessage({ id, ok: true, result: j ? JSON.parse(j) : [] });
			return;
		}
		if (msg.type === "replaySession") {
			startSession(msg);
			const events = [];
			for (const chunk of msg.chunks || []) {
				if (!chunk || !chunk.length) continue;
				const j = readCStr(withFloat32(chunk, (p) => ex.tinyasr_session_push(session, p, chunk.length)));
				if (j) events.push(...JSON.parse(j));
			}
			if (msg.finish) events.push(...finishSession());
			self.postMessage({ id, ok: true, result: events });
			return;
		}
		if (msg.type === "finishSession") {
			const events = finishSession();
			self.postMessage({ id, ok: true, result: events });
			return;
		}
		if (msg.type === "transcribeFile") {
			freeSession();
			const t0 = performance.now();
			const modelPtr = models.get(msg.modelFile);
			if (!modelPtr) throw new Error("Speech model not loaded: " + msg.modelFile);
			const [lPtr, lLen] = putCStr(msg.lang || "");
			const errPtr = ex.tinyasr_alloc(512);
			memU8()[errPtr] = 0;
			let f = 0;
			try {
				f = ex.tinyasr_file_new(modelPtr, lPtr, msg.beam || 1, errPtr, 512);
				const err = readCStr(errPtr);
				if (!f) throw new Error(err || "Could not start file transcription");
			} finally {
				ex.tinyasr_dealloc(lPtr, lLen);
				ex.tinyasr_dealloc(errPtr, 512);
			}
			const words = [];
			const totalSec = msg.pcm.length / 16000;
			try {
				if (msg.context) applyContext(ex.tinyasr_file_set_context, f, msg.context);
				const drain = () => {
					for (let r; (r = ex.tinyasr_file_next(f)); ) {
						const batch = JSON.parse(readCStr(r));
						words.push(...batch);
						const pos = ex.tinyasr_file_position(f);
						const done = totalSec > 0 ? Math.min(1, Math.max(0, pos / totalSec)) : 1;
						const curLang = readCStr(ex.tinyasr_file_lang(f)) || msg.lang;
						self.postMessage({ type: "fileProgress", id, progress: done, lang: curLang });
					}
				};
				for (let off = 0; off < msg.pcm.length; off += 80000) {
					const ch = msg.pcm.subarray(off, Math.min(off + 80000, msg.pcm.length));
					withFloat32(ch, (p) => ex.tinyasr_file_push(f, p, ch.length));
					drain();
				}
				ex.tinyasr_file_finish(f);
				drain();
				const finalLang = readCStr(ex.tinyasr_file_lang(f)) || msg.lang;
				const elapsedSec = (performance.now() - t0) / 1000;
				const rtf = totalSec > 0 ? elapsedSec / totalSec : 0;
				self.postMessage({
					id,
					ok: true,
					result: { words, lang: finalLang, rtf, durationSec: totalSec },
				});
			} finally {
				ex.tinyasr_file_free(f);
			}
			return;
		}
		if (msg.type === "predictLanguage") {
			if (!lid || !lidLangs.length || !msg.pcm || !msg.pcm.length) {
				self.postMessage({ id, ok: true, result: null });
				return;
			}
			const n = lidLangs.length;
			const a = ex.tinylid_alloc(msg.pcm.length * 4);
			const o = ex.tinylid_alloc(n * 4);
			new Float32Array(ex.memory.buffer, a, msg.pcm.length).set(msg.pcm);
			try {
				const rc = ex.tinylid_predict(lid, a, msg.pcm.length, 16000, 0, o);
				if (rc !== 0) {
					self.postMessage({ id, ok: true, result: null });
					return;
				}
				const probs = new Float32Array(ex.memory.buffer, o, n).slice();
				const top = Array.from(probs, (p, i) => ({ lang: lidLangs[i] || "unknown", p }))
					.sort((a, b) => b.p - a.p)
					.slice(0, 5);
				const best = top[0];
				self.postMessage({
					id,
					ok: true,
					result: best ? { lang: best.lang, p: best.p, top } : null,
				});
			} finally {
				ex.tinylid_dealloc(a, msg.pcm.length * 4);
				ex.tinylid_dealloc(o, n * 4);
			}
			return;
		}
		if (msg.type === "dispose") {
			freeSession();
			for (const k of Array.from(models.keys())) unloadModel(k);
			if (lid) { ex.tinylid_free(lid); lid = 0; }
			self.postMessage({ id, ok: true, result: null });
		}
	} catch (err) {
		self.postMessage({
			id,
			ok: false,
			error: err && err.stack ? String(err.stack) : String(err),
		});
	}
};
`;
