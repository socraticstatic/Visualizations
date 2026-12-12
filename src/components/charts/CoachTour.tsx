/**
 * Lightweight, dismissible 4-step coach tour for /charts.
 *
 * Anchors to elements by `data-tour` attribute (string id), positions a
 * tooltip below each target, dims the rest of the page, and persists a
 * "seen" flag in localStorage so it only auto-opens once. Users can re-open
 * it from a "Tour" button in the header.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";

const SEEN_KEY = "chart-tour-seen-v1";

interface Step {
  target: string; // data-tour="..."
  title: string;
  body: string;
}

const STEPS: Step[] = [
  {
    target: "chart-kind",
    title: "1 · Pick a chart kind",
    body:
      "Each kind is locked to one palette family (categorical, sequential, or diverging) and to the best-practice posture for the job. You can't pick a wrong color method here.",
  },
  {
    target: "n-slider",
    title: "2 · Set the series or step count",
    body:
      "Drag the slider or use the − / + steppers. The blue zone is safe by construction; each tick is one step. Past the safe cap the track turns amber — you can still go there, and the audit panel shows exactly which floor breaks.",
  },
  {
    target: "vision-preview",
    title: "3 · Preview other eyes",
    body:
      "Flip the live chart through deutan, protan, tritan, and grayscale simulation. Dash, decal, and marker patterns stay on in every mode — they are what keep series identifiable when color collapses.",
  },
  {
    target: "export-palette",
    title: "4 · Export the system",
    body:
      "When the palette looks right, export it as CSS variables, Tailwind config, an ECharts theme, Figma Tokens, or a printable SVG swatch sheet. The audit report and share link live next to it.",
  },
];

export function useShouldAutoOpenTour(): [boolean, () => void] {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try {
      if (!localStorage.getItem(SEEN_KEY)) setOpen(true);
    } catch {
      /* ignore */
    }
  }, []);
  function close() {
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* ignore */
    }
    setOpen(false);
  }
  return [open, close];
}

interface Props {
  open: boolean;
  onClose: () => void;
}

export function CoachTour({ open, onClose }: Props) {
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [tipH, setTipH] = useState(200);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  // The parent passes a fresh arrow each render. Reading it through a ref
  // keeps the focus effect below from re-running (and pulling focus back to
  // the tip) every time the builder re-renders under the tour.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Reset to step 0 each time the tour is opened.
  useEffect(() => {
    if (open) setStep(0);
  }, [open]);

  /**
   * Keyboard: the tip takes focus when the tour opens, Escape closes it, and
   * focus goes back to whatever had it before (the "Take the tour" button
   * when it was opened by hand). Without this a keyboard user met a dialog
   * they could not reach and could only leave by tabbing past the whole page.
   */
  useEffect(() => {
    if (!open) return;
    returnFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    tipRef.current?.focus({ preventScroll: true });
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      const back = returnFocusRef.current;
      if (back && back !== document.body && document.contains(back)) {
        back.focus({ preventScroll: true });
      }
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;

    const target = () =>
      document.querySelector<HTMLElement>(`[data-tour="${STEPS[step].target}"]`);

    /**
     * Read-only. Safe to run on every scroll event and on the tick below.
     *
     * This used to also call scrollIntoView. Since it is bound to `scroll` and
     * runs on a 400ms interval, the tour dragged the reader back to its anchor
     * about three times a second — directly contradicting the comment below
     * about staying open while the user tries the control being described.
     * Scrolling now happens once per step, never in response to scrolling.
     */
    function measure() {
      const el = target();
      setRect(el ? el.getBoundingClientRect() : null);
      if (tipRef.current) setTipH(tipRef.current.offsetHeight);
    }

    /** Scrolling happens once per step, never in response to scrolling. */
    const el = target();
    if (el) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: reduce ? "instant" : "smooth", block: "center" });
    }

    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    // Layout can shift without a scroll or resize event (builder changes
    // re-render the panel the tour points at). Re-measure on a slow tick so
    // the highlight tracks its anchor instead of floating over stale space —
    // this is what lets the tour stay open while the user tries the control
    // it is describing.
    const tick = window.setInterval(measure, 400);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
      window.clearInterval(tick);
    };
  }, [open, step]);

  if (!open) return null;

  function next() {
    if (step >= STEPS.length - 1) {
      onClose();
      return;
    }
    setStep(step + 1);
  }
  function prev() {
    setStep(Math.max(0, step - 1));
  }

  const PAD = 8;
  const tip = STEPS[step];

  // 360px is the comfortable width; on a 360px-wide phone that was the whole
  // viewport plus the 16px gutter, so the tip ran off the right edge.
  const EDGE = 16;
  const width = Math.min(360, window.innerWidth - EDGE * 2);
  // Below the anchor when it fits, above it when it doesn't, and never off
  // either edge. The old fixed 220px allowance pushed a tall tip (long body
  // copy on a narrow screen) below the fold with its buttons out of reach.
  let top = 80;
  if (rect) {
    const below = rect.bottom + PAD;
    const above = rect.top - PAD - tipH;
    const maxTop = window.innerHeight - tipH - EDGE;
    top = below <= maxTop ? below : above >= EDGE ? above : maxTop;
    top = Math.max(EDGE, top);
  }
  const tipStyle: React.CSSProperties = {
    position: "fixed",
    top,
    left: rect
      ? Math.max(EDGE, Math.min(rect.left, window.innerWidth - width - EDGE))
      : Math.max(EDGE, Math.min(24, window.innerWidth - width - EDGE)),
    width,
  };

  const highlightStyle: React.CSSProperties | null = rect
    ? {
        position: "fixed",
        top: rect.top - 4,
        left: rect.left - 4,
        width: rect.width + 8,
        height: rect.height + 8,
        borderRadius: 8,
        boxShadow: "0 0 0 9999px hsla(0, 0%, 0%, 0.55)",
        border: "2px solid hsl(var(--chart-info))",
        pointerEvents: "none",
        zIndex: 60,
      }
    : null;

  return (
    // pointer-events-none on the layer: it covered the whole viewport and
    // swallowed every click, so the control a step describes could not be
    // tried while the tour was open. Only the tip (and the plain dim when
    // there is no anchor) take pointer input now.
    <div className="pointer-events-none fixed inset-0 z-50" aria-live="polite">
      {highlightStyle ? (
        <div style={highlightStyle} />
      ) : (
        <div className="pointer-events-auto absolute inset-0 bg-background/60" onClick={onClose} />
      )}
      <div
        ref={tipRef}
        style={tipStyle}
        tabIndex={-1}
        className="pointer-events-auto z-[70] panel shadow-2xl p-3 space-y-2 outline-none"
        role="dialog"
        aria-label={tip.title}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-medium text-foreground">{tip.title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="tap-target inline-flex items-center justify-center rounded px-1 text-[11px] text-chart-muted-text hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chart-focus"
            aria-label="Skip tour"
          >
            Skip <span aria-hidden="true">&nbsp;✕</span>
          </button>
        </div>
        <p className="text-[12px] text-foreground/85 leading-snug">{tip.body}</p>
        <div className="flex items-center justify-between pt-1">
          <span className="text-[10px] text-chart-axis">
            {step + 1} / {STEPS.length}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={prev}
              disabled={step === 0}
              className="tap-target inline-flex items-center justify-center text-xs px-3 py-1 rounded border border-chart-grid bg-chart-bg text-foreground disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chart-focus"
            >
              Back
            </button>
            <button
              type="button"
              onClick={next}
              className="tap-target inline-flex items-center justify-center text-xs px-3 py-1 rounded border border-chart-grid bg-chart-info-strong text-chart-bg font-medium hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chart-focus focus-visible:ring-offset-1"
            >
              {step === STEPS.length - 1 ? "Done" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
