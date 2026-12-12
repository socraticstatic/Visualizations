import { Component, type ErrorInfo, type ReactNode } from "react";
import { useLocation } from "react-router";

/**
 * The last line of defence for a route that throws while rendering.
 *
 * Without it, an exception anywhere in the builder (a solver edge case, a
 * chart option ECharts rejects, a bad share link) unmounted the whole tree
 * and left a blank page with no way forward. It renders nothing of its own
 * until something fails, so prerendered markup hydrates unchanged.
 */
class Boundary extends Component<{ resetKey: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Route render failed:", error, info.componentStack);
  }

  componentDidUpdate(prev: { resetKey: string }) {
    // A router link to another page gets a fresh try.
    if (this.state.failed && prev.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const base = import.meta.env.BASE_URL;
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[hsl(var(--page-bg))] p-6 text-foreground">
        <div className="max-w-[44ch] text-center" role="alert">
          <h1 className="font-display text-2xl font-semibold tracking-tight">Something broke on this page</h1>
          <p className="mt-2 text-sm text-chart-muted-text">
            The page hit an error and stopped drawing. Reloading usually clears it. If you came
            from a shared link, the builder without the link's settings is a safe place to start.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="tap-target inline-flex items-center rounded-md border border-chart-grid bg-chart-surface px-3 py-1.5 text-xs text-foreground transition-colors hover:bg-chart-grid/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chart-focus"
            >
              Reload the page
            </button>
            {/* A plain href, not a router Link: a full load starts the app clean. */}
            <a
              href={base}
              className="tap-target inline-flex items-center rounded-md px-3 py-1.5 text-xs text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chart-focus"
            >
              Open the builder
            </a>
          </div>
        </div>
      </main>
    );
  }
}

export function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <Boundary resetKey={pathname}>{children}</Boundary>;
}
