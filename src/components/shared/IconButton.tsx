import React from "react";
import { type IconName, setIcon } from "obsidian";

export interface IconButtonProps {
	icon: IconName;
	label: string;
	className?: string;
	disabled?: boolean;
	pressed?: boolean;
	onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

export function IconButton({
	icon,
	label,
	className = "",
	disabled = false,
	pressed,
	onClick,
}: IconButtonProps) {
	const btnRef = React.useRef<HTMLButtonElement>(null);

	React.useEffect(() => {
		if (btnRef.current) {
			setIcon(btnRef.current, icon);
		}
	}, [icon]);

	return (
		<button
			ref={btnRef}
			type="button"
			className={className}
			aria-label={label}
			aria-pressed={pressed}
			disabled={disabled}
			onClick={onClick}
		/>
	);
}
