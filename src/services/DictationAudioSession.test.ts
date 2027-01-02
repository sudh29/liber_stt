import { describe, expect, it, vi } from "vitest";
import type { TinyAsrEngine } from "@/inference";
import type { TinyAsrEvent } from "@/types";
import { DictationAudioSession } from "./DictationAudioSession";

describe("DictationAudioSession", () => {
	it("buffers warm-up audio, drains it in order, and applies engine events serially", async () => {
		const first = new Float32Array([1, 2]);
		const second = new Float32Array([3, 4]);
		const events: TinyAsrEvent[] = [{ type: "partial", open: [], tail: [] }];
		const pushAudio = vi.fn().mockResolvedValue(events);
		const applyEvents = vi.fn();
		const capture = {
			start: vi.fn().mockResolvedValue(undefined),
			stop: vi.fn().mockResolvedValue(undefined),
			pause: vi.fn().mockResolvedValue(undefined),
			resume: vi.fn().mockResolvedValue(undefined),
		};
		const session = new DictationAudioSession(
			capture,
			{ pushAudio } as unknown as Pick<TinyAsrEngine, "pushAudio">,
			applyEvents
		);

		session.begin();
		expect(session.acceptChunk(first)).toBe(true);
		expect(session.acceptChunk(second)).toBe(true);
		expect(session.getRecordedSampleCount()).toBe(4);
		first[0] = 9;
		expect(session.getRecordedChunks()[0]?.[0]).toBe(1);
		expect(pushAudio).not.toHaveBeenCalled();

		session.markEngineReady();
		await session.drainAudioPushes();

		expect(pushAudio.mock.calls.map(([chunk]) => [...chunk])).toEqual([
			[1, 2],
			[3, 4],
		]);
		expect(applyEvents).toHaveBeenCalledTimes(2);
		expect(applyEvents).toHaveBeenNthCalledWith(1, events);
		expect(session.isEngineReady()).toBe(true);
		session.clearRecordedAudio();
		expect(session.getRecordedSampleCount()).toBe(0);
		expect(session.getRecordedChunks()).toHaveLength(0);
		session.acceptChunk(new Float32Array([5, 6, 7]));
		expect(session.getRecordedSampleCount()).toBe(3);
		session.begin();
		expect(session.getRecordedSampleCount()).toBe(0);
	});

	it("stops accepting chunks after deactivation and delegates capture pause, resume, and stop", async () => {
		const capture = {
			start: vi.fn().mockResolvedValue(undefined),
			stop: vi.fn().mockResolvedValue(undefined),
			pause: vi.fn().mockResolvedValue(undefined),
			resume: vi.fn().mockResolvedValue(undefined),
		};
		const session = new DictationAudioSession(
			capture,
			{ pushAudio: vi.fn().mockResolvedValue([]) } as unknown as Pick<TinyAsrEngine, "pushAudio">,
			vi.fn()
		);

		session.begin();
		await session.startCapture({ onChunk: vi.fn() }, { processingMode: "raw" });
		session.deactivate();
		expect(session.isActive()).toBe(false);
		expect(session.acceptChunk(new Float32Array([1]))).toBe(false);
		await session.pauseCapture();
		await session.resumeCapture();
		await session.stopCapture();

		expect(capture.pause).toHaveBeenCalledOnce();
		expect(capture.resume).toHaveBeenCalledOnce();
		expect(capture.start).toHaveBeenCalledOnce();
		expect(capture.stop).toHaveBeenCalledOnce();
	});
});
