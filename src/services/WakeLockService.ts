/**
 * Screen Wake Lock service (adapted from Liber Music Player) to prevent mobile/iPadOS screens
 * from sleeping during active dictation sessions.
 */

interface WakeLockSentinelLike {
	release(): Promise<void>;
	addEventListener(type: "release", listener: () => void): void;
}

interface NavigatorWithWakeLock {
	wakeLock?: {
		request(type: "screen"): Promise<WakeLockSentinelLike>;
	};
}

export class WakeLockService {
	private sentinel: WakeLockSentinelLike | null = null;
	private enabled = false;
	private active = false;
	private visibilityHandler: (() => void) | null = null;

	constructor() {
		if (typeof document !== "undefined") {
			this.visibilityHandler = () => {
				if (document.visibilityState === "visible" && this.enabled && this.active) {
					void this.acquireLock();
				}
			};
			document.addEventListener("visibilitychange", this.visibilityHandler);
		}
	}

	setEnabled(enabled: boolean): void {
		this.enabled = enabled;
		if (!enabled) {
			void this.releaseLock();
		} else if (this.active) {
			void this.acquireLock();
		}
	}

	setActive(active: boolean): void {
		this.active = active;
		if (active && this.enabled) {
			void this.acquireLock();
		} else if (!active) {
			void this.releaseLock();
		}
	}

	private async acquireLock(): Promise<void> {
		if (typeof navigator === "undefined") return;
		const nav = navigator as unknown as NavigatorWithWakeLock;
		if (!nav.wakeLock || typeof nav.wakeLock.request !== "function") return;
		if (this.sentinel) return;

		try {
			const lock = await nav.wakeLock.request("screen");
			this.sentinel = lock;
			lock.addEventListener("release", () => {
				if (this.sentinel === lock) {
					this.sentinel = null;
				}
			});
		} catch (err) {
			console.debug("Wake lock unavailable:", err);
		}
	}

	private async releaseLock(): Promise<void> {
		if (this.sentinel) {
			const lock = this.sentinel;
			this.sentinel = null;
			try {
				await lock.release();
			} catch {
				// Ignore release error
			}
		}
	}

	destroy(): void {
		if (this.visibilityHandler && typeof document !== "undefined") {
			document.removeEventListener("visibilitychange", this.visibilityHandler);
			this.visibilityHandler = null;
		}
		void this.releaseLock();
	}
}
