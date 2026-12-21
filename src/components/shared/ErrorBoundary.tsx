import { Component, type ReactNode } from "react";

/** Without this, one rendering error leaves an empty window and no way out. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="crashScreen" role="alert">
        <h1>HydraGit ran into a problem</h1>
        <p>Your repositories are not affected.</p>
        <pre>{this.state.error.message}</pre>
        <button className="button primary" type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </main>
    );
  }
}
