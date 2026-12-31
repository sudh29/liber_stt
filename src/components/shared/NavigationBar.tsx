import React from "react";
import { type IconName, setIcon } from "obsidian";
import type { SttTabState } from "@/types";
import { t } from "@/utils/i18n/i18n";
import "./NavigationBar.css";

interface NavTabButtonProps {
	icon: IconName;
	label: string;
	active?: boolean;
	showBadge?: boolean;
	onClick: () => void;
}

function NavTabButton({ icon, label, active, showBadge, onClick }: NavTabButtonProps) {
	const btnRef = React.useRef<HTMLButtonElement>(null);

	React.useEffect(() => {
		if (btnRef.current) {
			setIcon(btnRef.current, icon);
		}
	}, [icon]);

	return (
		<div className="liber-stt-nav-icon-wrapper">
			<button
				ref={btnRef}
				type="button"
				className={`clickable-icon liber-stt-nav-button ${active ? "active" : ""}`}
				aria-label={label}
				aria-pressed={active}
				onClick={onClick}
			/>
			{showBadge ? <span className="liber-stt-nav-badge" aria-hidden="true" /> : null}
		</div>
	);
}

export interface NavigationBarProps {
	activeTab: SttTabState["activeTab"];
	missingRequiredModel: boolean;
	onSelectTab: (tab: SttTabState["activeTab"]) => void;
	onOpenSettings: () => void;
}

export function NavigationBar({
	activeTab,
	missingRequiredModel,
	onSelectTab,
	onOpenSettings,
}: NavigationBarProps) {
	return (
		<nav className="liber-stt-nav-buttons" aria-label="Liber Speech-to-Text sections">
			<NavTabButton
				icon="mic"
				label={t("nav.dictate")}
				active={activeTab === "dictate"}
				onClick={() => onSelectTab("dictate")}
			/>
			<NavTabButton
				icon="file-audio"
				label={t("nav.transcribe")}
				active={activeTab === "transcribe"}
				onClick={() => onSelectTab("transcribe")}
			/>
			<NavTabButton
				icon="download"
				label={t("nav.models")}
				active={activeTab === "models"}
				showBadge={missingRequiredModel}
				onClick={() => onSelectTab("models")}
			/>
			<NavTabButton
				icon="settings"
				label={t("nav.settings")}
				onClick={onOpenSettings}
			/>
		</nav>
	);
}
