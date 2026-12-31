import { Component, ErrorInfo, ReactNode } from "react";
import { t } from "@/utils/i18n/i18n";

interface Props {
	children: ReactNode;
	fallbackTitle?: string;
}

interface State {
	hasError: boolean;
	error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
	constructor(props: Props) {
		super(props);
		this.state = { hasError: false, error: null };
	}

	static getDerivedStateFromError(error: Error): State {
		return { hasError: true, error };
	}

	componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
		console.error("Liber Speech-to-Text encountered an unhandled UI error:", error, errorInfo);
	}

	handleReset = (): void => {
		this.setState({ hasError: false, error: null });
	};

	render(): ReactNode {
		if (this.state.hasError) {
			return (
				<div className="liber-stt-error-boundary">
					<p className="liber-stt-error-title">
						{this.props.fallbackTitle || "Something went wrong in Liber Speech-to-Text."}
					</p>
					<pre className="liber-stt-error-detail">{this.state.error?.message}</pre>
					<button type="button" className="mod-cta" onClick={this.handleReset}>
						{t("common.ok")}
					</button>
				</div>
			);
		}
		return this.props.children;
	}
}
