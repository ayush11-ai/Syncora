import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export default class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "An unexpected error occurred.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Syncora UI error:", error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetHome = () => {
    localStorage.removeItem("syncora_active_project");
    window.history.replaceState({}, "", window.location.pathname);
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="error-boundary-page" role="alert">
        <div className="error-boundary-card">
          <div className="error-boundary-brand">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <rect width="24" height="24" rx="5" fill="#fafafa" />
              <path
                d="M8.5 7.5 3.5 12l5 4.5M15.5 7.5l5 4.5-5 4.5"
                stroke="#09090b"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
              <path d="m13.5 4.5-5 8h5l-3 7 6-9h-5l2-6z" fill="#09090b" />
            </svg>
            <span>Syncora</span>
          </div>

          <h1 className="error-boundary-title">Something went wrong</h1>
          <p className="error-boundary-desc">
            The interface ran into an unexpected error. Reload to recover your
            session, or return to Projects.
          </p>

          {this.state.message && (
            <pre className="error-boundary-detail">{this.state.message}</pre>
          )}

          <div className="error-boundary-actions">
            <button
              type="button"
              className="tool-btn error-boundary-btn"
              onClick={this.handleResetHome}
            >
              Back to Projects
            </button>
            <button
              type="button"
              className="run-btn error-boundary-btn"
              onClick={this.handleReload}
            >
              Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}