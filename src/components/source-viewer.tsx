/**
 * The split-screen source viewer.
 *
 * Opens on the right of the matrix with the tender text as it was parsed,
 * scrolled to the requirement and with its verbatim quote highlighted in
 * red. It only ever reads what the matrix already carries: the quote, the
 * recorded line and (for a PDF) the page. Escape and the close button dismiss
 * it; the caller returns focus to the row that opened it.
 *
 * On a wide screen it is a sticky right-hand column beside the table; below
 * that it slides in over the page with a backdrop, and the close button is
 * reachable by thumb.
 */

import { useEffect, useMemo, useRef } from "react";
import { X } from "lucide-react";

import { sourceLabel } from "~/lib/parser/provenance";
import type { PageSpan } from "~/lib/parser/provenance";
import { locateInSource, splitLine } from "~/lib/parser/source-window";

/** The row fields the viewer needs; a `MatrixRow` satisfies it. */
export interface SourceTarget {
  key: string;
  ref: string;
  quote: string;
  line?: number | null;
  page?: number | null;
  section?: string | null;
  sectionNumber?: string | null;
}

export function SourceViewer({
  target,
  source,
  pageSpans,
  onClose,
}: {
  target: SourceTarget;
  /** The raw text the matrix was parsed from; null when it is not available. */
  source: string | null;
  /** PDF page boundaries, when the caller has them. */
  pageSpans?: PageSpan[];
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const markRef = useRef<HTMLElement | null>(null);
  const anchorRef = useRef<HTMLDivElement | null>(null);

  const window = useMemo(
    () =>
      source === null
        ? null
        : locateInSource({
            source,
            quote: target.quote,
            line: target.line,
            page: target.page,
            pageSpans,
          }),
    [source, target.quote, target.line, target.page, pageSpans],
  );

  // Focus the close button so Escape and the button are both one keystroke away.
  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // Scroll the pane (not the page) to the highlighted quote, or to the recorded
  // line when the quote could not be matched.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const focus = markRef.current ?? anchorRef.current;
    if (!focus) return;
    const focusBox = focus.getBoundingClientRect();
    const scrollerBox = scroller.getBoundingClientRect();
    const target =
      focusBox.top -
      scrollerBox.top -
      scrollerBox.height / 2 +
      focusBox.height / 2;
    scroller.scrollTop = Math.max(0, scroller.scrollTop + target);
  }, [window]);

  const location = sourceLabel({
    page: target.page,
    section: target.section,
    sectionNumber: target.sectionNumber,
    line: target.line,
  });

  return (
    <>
      <div
        aria-hidden
        onClick={onClose}
        className="fixed inset-0 z-40 bg-ink/40 backdrop-blur-sm lg:hidden"
      />
      <aside
        aria-label={`Source text for ${target.ref}`}
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[560px] flex-col border-l border-line bg-surface lg:static lg:z-0 lg:max-h-[calc(100dvh-2rem)] lg:w-auto lg:max-w-none lg:rounded-xl lg:border lg:border-line lg:shadow-[0_1px_3px_rgba(0,0,0,0.04),0_8px_24px_rgba(0,0,0,0.03)]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-meta">
              Source text
            </p>
            <p
              className="mt-1 truncate font-mono text-[11px] text-strong"
              title={location}
            >
              <span className="text-heading">{target.ref}</span>
              <span className="text-muted"> · </span>
              {location}
            </p>
            {window ? (
              <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.06em] text-meta">
                {window.page !== null
                  ? `Page ${window.page} of the extracted text · lines ${window.firstLine}–${
                      window.firstLine + window.lines.length - 1
                    }`
                  : `Lines ${window.firstLine}–${window.firstLine + window.lines.length - 1} of ${
                      window.totalLines
                    }`}
              </p>
            ) : null}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close source viewer"
            title="Close (Esc)"
            className="btn-ui btn-ui-secondary btn-ui-sm shrink-0 px-2"
          >
            <X aria-hidden className="h-3.5 w-3.5" />
          </button>
        </div>

        {window === null ? (
          <p className="px-4 py-6 font-mono text-[12px] leading-relaxed text-soft">
            The source text for this matrix is not available here.
          </p>
        ) : (
          <>
            {window.highlight === null ? (
              <p className="border-b border-hairline px-4 py-2 font-mono text-[10px] leading-relaxed text-warn">
                The quote could not be matched exactly in the source text, so the
                pane opens on the recorded line instead.
              </p>
            ) : null}
            <div
              ref={scrollerRef}
              tabIndex={0}
              className="min-h-0 flex-1 overflow-auto bg-well/30 px-4 py-3 font-mono text-[12.5px] leading-[1.7] text-strong focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-brand/40"
            >
              {window.lines.map((line) => {
                const { before, marked, after } = splitLine(
                  line,
                  window.highlight,
                );
                const isAnchor = line.number === window.anchorLine;
                return (
                  <div
                    key={line.number}
                    ref={
                      isAnchor
                        ? (element) => {
                            anchorRef.current = element;
                          }
                        : undefined
                    }
                    className="flex gap-3"
                  >
                    <span
                      aria-hidden
                      className="w-9 shrink-0 select-none text-right text-[10px] tabular-nums text-muted"
                    >
                      {line.number}
                    </span>
                    <span className="min-w-0 whitespace-pre-wrap break-words">
                      {marked === null ? (
                        before.length > 0 ? (
                          before
                        ) : (
                          "\u00a0"
                        )
                      ) : (
                        <>
                          {before}
                          <mark
                            ref={
                              line.number === window.highlight?.startLine
                                ? (element) => {
                                    markRef.current = element;
                                  }
                                : undefined
                            }
                            className="rounded-sm bg-ok-bg text-ok"
                          >
                            {marked}
                          </mark>
                          {after}
                        </>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="border-t border-line px-4 py-2 font-mono text-[10px] uppercase tracking-[0.06em] text-meta">
              Verbatim source · nothing here is generated · Esc to close
            </p>
          </>
        )}
      </aside>
    </>
  );
}
