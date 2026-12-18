import { useEffect, useRef } from "react";
import { Heart } from "lucide-react";
import { Link, useLocation } from "react-router";
import { PALETTE_VERSION } from "@/charts/version";

/**
 * The builder writes `dark` onto <html> from its chart-theme control, which is
 * an authoring choice, not a reading preference - and it leaves the class in
 * place when you navigate away. Reading pages follow the reader's system
 * instead, so a direct visit to a post is not stuck in whatever the builder
 * was last set to. Returning to the builder re-asserts its own theme on mount.
 */
function useSystemTheme() {
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => document.documentElement.classList.toggle("dark", mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
}

/**
 * After a router link (not on first load), start the reader at the top of the
 * new page and put focus on <main>.
 *
 * A client-side route change loads nothing, so a screen reader announced
 * nothing and keyboard focus stayed on a link that had just left the page;
 * the next Tab started from the top of the document or from nowhere. The
 * notes index also kept the scroll position of the post you came from.
 */
const loadPath = typeof window !== "undefined" ? window.location.pathname : "";
let settled = false;
function useFocusMainOnNavigate(ref: React.RefObject<HTMLElement | null>) {
  const { pathname } = useLocation();
  useEffect(() => {
    // The page the browser loaded is not a navigation: leave focus and
    // scroll (including a #fragment jump) to the browser.
    const initial = !settled && window.location.pathname === loadPath;
    settled = true;
    if (initial) return;
    window.scrollTo(0, 0);
    ref.current?.focus({ preventScroll: true });
  }, [pathname, ref]);
}

/**
 * Shell for every blog route.
 *
 * The blog is a section of the chart system, not a separate property, so the
 * bar keeps a single unambiguous way back to the builder rather than a nav
 * that competes with it. On mobile the bar stays one row: the wordmark
 * shortens, the sponsor label drops to its icon.
 */
export function BlogLayout({ children }: { children: React.ReactNode }) {
  useSystemTheme();
  const mainRef = useRef<HTMLElement | null>(null);
  useFocusMainOnNavigate(mainRef);
  return (
    <div className="min-h-dvh bg-[hsl(var(--page-bg))] text-foreground">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-chart-surface focus:px-3 focus:py-2 focus:text-sm focus:ring-2 focus:ring-chart-focus"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-chart-grid bg-[hsl(var(--page-bg)/0.92)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1100px] items-center gap-3 px-4 sm:px-6">
          <Link
            to="/"
            className="tap-target flex min-w-0 items-center gap-2 rounded-md text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chart-focus"
          >
            {/* The same brand mark the builder's bar and the browser tab use.
                This was still the old three-bar tile, so a reader moving
                between the builder and the notes saw the logo change. */}
            <img
              src={`${import.meta.env.BASE_URL}brand/mark-96.png`}
              alt=""
              width={24}
              height={24}
              className="h-6 w-6 shrink-0 rounded"
              aria-hidden
            />
            <span className="truncate">
              <span className="hidden sm:inline">Micah's Chart System</span>
              <span className="sm:hidden">Chart System</span>
            </span>
          </Link>

          <span className="text-chart-grid" aria-hidden>
            /
          </span>
          {/* inline-flex + items-center is load-bearing: .tap-target only sets
              a 44px minimum on coarse pointers, so a non-flex link renders its
              text at the top of that box instead of centered in the bar. */}
          <Link
            to="/blog"
            className="tap-target inline-flex items-center rounded-md text-sm text-chart-muted-text hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chart-focus"
          >
            Notes
          </Link>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            <Link
              to="/"
              className="tap-target hidden items-center rounded-md border border-chart-grid bg-chart-surface px-2.5 py-1 text-xs text-foreground transition-colors hover:bg-chart-grid/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chart-focus sm:inline-flex"
            >
              Open the builder
            </Link>
            <a
              href="https://github.com/sponsors/socraticstatic"
              target="_blank"
              rel="noopener noreferrer"
              className="tap-target inline-flex items-center gap-1.5 rounded-md border border-chart-grid bg-chart-surface px-2.5 py-1 text-xs text-foreground transition-colors hover:bg-chart-grid/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chart-focus"
              aria-label="Sponsor this project on GitHub"
            >
              <Heart className="h-3.5 w-3.5 text-chart-negative-text" aria-hidden />
              <span className="hidden sm:inline">Sponsor</span>
            </a>
          </div>
        </div>
      </header>

      <main id="content" ref={mainRef} tabIndex={-1} className="outline-none">
        {children}
      </main>

      <footer className="mt-16 border-t border-chart-grid">
        <div className="mx-auto flex max-w-[1100px] flex-col gap-3 px-4 py-6 text-xs text-chart-muted-text sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            Micah's Chart System · v{PALETTE_VERSION} · built by{" "}
            <a
              href="https://conscious-shell.com"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-sm text-foreground underline underline-offset-2 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chart-focus"
            >
              Micah Boswell
            </a>
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/" className="tap-target inline-flex items-center rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chart-focus">
              Builder
            </Link>
            <a
              href="https://www.npmjs.com/package/chart-color-system"
              target="_blank"
              rel="noopener noreferrer"
              className="tap-target inline-flex items-center rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chart-focus"
            >
              npm
            </a>
            <a
              href="https://github.com/socraticstatic/chart-color-audit"
              target="_blank"
              rel="noopener noreferrer"
              className="tap-target inline-flex items-center rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chart-focus"
            >
              Audit engine
            </a>
            <a
              href={`${import.meta.env.BASE_URL}mcp-docs.html`}
              className="tap-target inline-flex items-center rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chart-focus"
            >
              MCP
            </a>
            <a
              href="https://github.com/sponsors/socraticstatic"
              target="_blank"
              rel="noopener noreferrer"
              className="tap-target inline-flex items-center gap-1.5 rounded-md border border-chart-grid bg-chart-surface px-2.5 py-1 text-foreground transition-colors hover:bg-chart-grid/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chart-focus"
            >
              <Heart className="h-3.5 w-3.5 text-chart-negative-text" aria-hidden />
              Sponsor this project
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

/** Shared reading column. One measure for every post, set in one place. */
export function Prose({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-[68ch] px-4 sm:px-6">{children}</div>;
}

/**
 * The one measure a figure may break out to, for the rare block that genuinely
 * needs the width - a side-by-side comparison, not a three-column table.
 *
 * It exists so a post has two edges instead of however many someone typed. The
 * page had three: prose at 370, a specimen plate at 163, and tables at 187,
 * because the plate and the tables carried the same max-width with different
 * padding. Breaking out is a decision; three different left edges is a mistake.
 *
 * px-0 below sm is deliberate: a comparison plate runs to the bezel on a phone,
 * where the gutter costs more than it gives. Its caption re-adds its own.
 */
export function Wide({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-[1100px] px-0 sm:px-6">{children}</div>;
}
