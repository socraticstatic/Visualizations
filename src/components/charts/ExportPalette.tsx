/**
 * Export modal for the current palette snapshot.
 *
 * Tabs across the five emitters in `paletteExport.ts`. Each tab shows the
 * generated text in a read-only textarea with copy + download actions.
 * SVG tab gets a live preview above the source.
 *
 * Radix Dialog supplies the focus trap, Esc handling and focus restore, the
 * same as ReferenceDrawer. The hand-rolled version declared aria-modal but
 * let Tab walk out into the page behind it, had no Escape, and left focus on
 * the trigger underneath the overlay.
 */
import { useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { EXPORT_FORMATS, type ExportFormat, type PaletteExport } from "@/charts/paletteExport";

interface Props {
  open: boolean;
  onClose: () => void;
  snapshot: PaletteExport;
}

export function ExportPalette({ open, onClose, snapshot }: Props) {
  const [active, setActive] = useState<ExportFormat>("css");
  const [copied, setCopied] = useState(false);

  const fmt = useMemo(() => EXPORT_FORMATS.find((f) => f.id === active)!, [active]);
  const content = useMemo(() => fmt.build(snapshot), [fmt, snapshot]);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  /** Arrow keys, Home and End move between tabs, as the tab pattern expects. */
  function onTabKey(e: React.KeyboardEvent, i: number) {
    const last = EXPORT_FORMATS.length - 1;
    const to =
      e.key === "ArrowRight" ? (i === last ? 0 : i + 1)
      : e.key === "ArrowLeft" ? (i === 0 ? last : i - 1)
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : -1;
    if (to < 0) return;
    e.preventDefault();
    setActive(EXPORT_FORMATS[to].id);
    tabRefs.current[to]?.focus();
  }

  const RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chart-focus";

  async function copy() {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* ignore — user can still select & copy manually */
    }
  }

  function download() {
    const blob = new Blob([content], { type: fmt.mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fmt.filename(snapshot.name);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <Dialog.Root open={open} onOpenChange={(v) => !v && onClose()}>
      <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80" />
      <Dialog.Content
        className="fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[calc(100vw-2rem)] max-w-4xl -translate-x-1/2 -translate-y-1/2 flex-col panel shadow-2xl outline-none"
      >
        <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-chart-grid">
          <div className="min-w-0">
            <Dialog.Title className="text-sm font-medium text-foreground">Export palette</Dialog.Title>
            <Dialog.Description className="truncate text-[11px] text-chart-axis">
              {snapshot.name} · {snapshot.themeA.theme} · N={snapshot.themeA.effectiveN}
            </Dialog.Description>
          </div>
          <Dialog.Close
            className={`tap-target inline-flex shrink-0 items-center rounded px-2 py-1 text-xs text-chart-axis hover:text-foreground ${RING}`}
          >
            Close <span aria-hidden="true">&nbsp;✕</span>
          </Dialog.Close>
        </header>

        <div className="flex gap-1 px-4 pt-3 flex-wrap" role="tablist" aria-label="Export format">
          {EXPORT_FORMATS.map((f, i) => (
            <button
              key={f.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`export-tab-${f.id}`}
              aria-selected={active === f.id}
              aria-controls="export-panel"
              tabIndex={active === f.id ? 0 : -1}
              onClick={() => setActive(f.id)}
              onKeyDown={(e) => onTabKey(e, i)}
              className={`tap-target text-xs px-3 py-1.5 rounded-t border-b-2 transition-colors ${RING} ${
                active === f.id
                  ? "border-chart-info text-foreground bg-chart-bg"
                  : "border-transparent text-chart-axis hover:text-foreground"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div
          id="export-panel"
          role="tabpanel"
          aria-labelledby={`export-tab-${active}`}
          className="flex-1 overflow-auto px-4 pb-4 space-y-3"
        >
          {active === "svg" && (
            <div
              className="rounded border border-chart-grid bg-chart-bg p-2 overflow-auto"
              aria-label="SVG preview"
              dangerouslySetInnerHTML={{ __html: content }}
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 break-all text-[11px] text-chart-axis">
              {fmt.filename(snapshot.name)} · {fmt.language}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={copy}
                className={`tap-target inline-flex items-center text-xs px-3 py-1 rounded border border-chart-grid bg-chart-bg text-foreground hover:bg-chart-grid/30 ${RING}`}
              >
                <span aria-live="polite">{copied ? "Copied ✓" : "Copy"}</span>
              </button>
              <button
                type="button"
                onClick={download}
                className={`tap-target inline-flex items-center text-xs px-3 py-1 rounded border border-chart-grid bg-chart-info-strong text-chart-bg font-medium hover:opacity-90 ${RING} focus-visible:ring-offset-1`}
              >
                Download
              </button>
            </div>
          </div>
          <textarea
            readOnly
            aria-label={`${fmt.label} source`}
            value={content}
            className="w-full h-[40vh] resize-none rounded border border-chart-grid bg-chart-bg p-3 text-[11px] font-mono text-foreground leading-relaxed"
            spellCheck={false}
            onFocus={(e) => e.currentTarget.select()}
          />
        </div>
      </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
