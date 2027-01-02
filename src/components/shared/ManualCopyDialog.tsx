import React from "react";
import { t } from "@/utils/i18n/i18n";
import "./ManualCopyDialog.css";

interface ManualCopyDialogProps {
	text: string;
	onClose: () => void;
}

export function ManualCopyDialog({ text, onClose }: ManualCopyDialogProps) {
	const textAreaRef = React.useRef<HTMLTextAreaElement>(null);

	React.useEffect(() => {
		const previousFocus = document.activeElement;
		textAreaRef.current?.focus();
		textAreaRef.current?.select();

		return () => {
			if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
				previousFocus.focus();
			}
		};
	}, []);

	return (
		<div className="liber-voice-manual-copy-overlay">
			<section
				className="liber-voice-manual-copy-dialog"
				role="dialog"
				aria-modal="true"
				aria-labelledby="liber-voice-manual-copy-title"
				aria-describedby="liber-voice-manual-copy-instructions"
				onKeyDown={(event) => {
					if (event.key === "Escape") {
						event.preventDefault();
						onClose();
						return;
					}
					if (event.key === "Tab") {
						const focusable = Array.from(
							event.currentTarget.querySelectorAll<HTMLElement>(
								"textarea:not([disabled]), button:not([disabled])"
							)
						);
						const first = focusable[0];
						const last = focusable.at(-1);
						if (event.shiftKey && document.activeElement === first) {
							event.preventDefault();
							last?.focus();
						} else if (!event.shiftKey && document.activeElement === last) {
							event.preventDefault();
							first?.focus();
						}
					}
				}}
			>
				<h2 id="liber-voice-manual-copy-title">{t("copyDialog.title")}</h2>
				<p id="liber-voice-manual-copy-instructions">{t("copyDialog.instructions")}</p>
				<label htmlFor="liber-voice-manual-copy-text">{t("copyDialog.label")}</label>
				<textarea
					ref={textAreaRef}
					id="liber-voice-manual-copy-text"
					value={text}
					readOnly
					aria-label={t("copyDialog.label")}
				/>
				<div className="liber-voice-manual-copy-actions">
					<button type="button" onClick={onClose}>
						{t("common.close")}
					</button>
				</div>
			</section>
		</div>
	);
}
