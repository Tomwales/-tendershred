/**
 * The compliance matrix panel: summary strip, bid / no-bid gatekeeper, filters
 * and the table itself. Shared by the un-gated demo, the project page and the
 * read-only share link so all three show the same matrix.
 *
 * The demo passes rows with no compliance verdicts, which is what keeps it
 * verdict-free; nothing here reaches for an account.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ShieldCheck, TriangleAlert } from "lucide-react";

import { MatrixTable } from "~/components/matrix-table";
import type { MatrixRow } from "~/components/matrix-table";
import {
  AddRowForm,
  ExcludedRows,
  ReviewProgressStrip,
} from "~/components/review-panel";
import type { ReviewSubmit, ReviewUndo } from "~/components/review-panel";
import { SourceViewer } from "~/components/source-viewer";
import { track } from "~/lib/analytics/client";
import { estimateWritingEffort, formatWords } from "~/lib/parser/effort";
import { sourceLabel } from "~/lib/parser/provenance";
import type { PageSpan } from "~/lib/parser/provenance";
import {
  activeFilterCount,
  DEFAULT_MATRIX_FILTERS,
  filterMatrixRows,
} from "~/lib/matrix/filters";
import type {
  CategoryFilter,
  MatrixFilterState,
  ObligationFilter,
  RequirementTypeFilter,
} from "~/lib/matrix/filters";
import { CATEGORIES, OBLIGATIONS, REQUIREMENT_TYPES } from "~/lib/parser/types";
import type { Category } from "~/lib/parser/types";
import type { ReviewCounts } from "~/lib/review/types";
import {
  dealbreakerSubLabel,
  excludedMatchesFilter,
  REVIEW_FILTERS,
  reviewProgress,
} from "~/lib/review/ui";

/**
 * The review wiring the saved-project view passes in. Without it the panel is
 * read-only, which is what the demo and the share link get.
 */
export interface ReviewControl {
  projectId: string;
  counts: ReviewCounts;
  /** Rejected and merged-away rows, with their quotes intact. */
  excluded: MatrixRow[];
  /** The requirement id (or "add") with a request in flight, or null. */
  pending: string | null;
  error: string | null;
  onSubmit: ReviewSubmit;
  onUndo: ReviewUndo;
}

/** `Certification or standard: "ISO 27001"` → its kind and the phrase that fired. */
function splitReason(reason: string | null | undefined): {
  kind: string;
  phrase: string | null;
} {
  if (!reason) return { kind: "Flagged requirement", phrase: null };
  const index = reason.indexOf(": ");
  if (index === -1) return { kind: reason, phrase: null };
  return {
    kind: reason.slice(0, index),
    phrase: reason.slice(index + 2).replace(/^"|"$/g, ""),
  };
}

export interface MatrixSummaryStats {
  byCategory: Record<Category, number>;
  dealbreakers: number;
}

export function MatrixPanel({
  rows,
  empty,
  caption,
  heading,
  source,
  pageSpans,
  stats,
  fingerprint,
  actions,
  review,
}: {
  /** Every row of the matrix; filtering happens inside. */
  rows: MatrixRow[];
  /** Shown when the matrix has no rows at all. */
  empty: string;
  /** Extra monospace line above the summary bar (e.g. the demo's parse stats). */
  caption?: string;
  /** Optional heading for the panel. */
  heading?: string;
  /** The raw text the matrix was parsed from; null when it is not available here. */
  source?: string | null;
  /** PDF page boundaries, when the caller has them, so the pane opens on the page. */
  pageSpans?: PageSpan[];
  /** Per-category counts from a live parse; shown as stat cells when present. */
  stats?: MatrixSummaryStats;
  /** Source SHA-256 shown as a short emerald pill beside the counts. */
  fingerprint?: { hash: string } | null;
  /** Extra controls on the right of the summary strip (export, save, ...). */
  actions?: ReactNode;
  /**
   * Review controls for the saved-project view. Left out on the demo and the
   * read-only share link, which is what keeps both read-only.
   */
  review?: ReviewControl;
}) {
  const [filters, setFilters] = useState<MatrixFilterState>(DEFAULT_MATRIX_FILTERS);
  const [adding, setAdding] = useState(false);
  const [gatekeeperOpen, setGatekeeperOpen] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [reveal, setReveal] = useState<string | null>(null);
  // The row whose source is open in the split-screen pane, by key.
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const rowElements = useRef(new Map<string, HTMLTableRowElement>());

  const progress = useMemo(
    () => (review ? reviewProgress(review.counts) : null),
    [review],
  );
  const excludedVisible = useMemo(
    () =>
      review
        ? review.excluded.filter((row) =>
            excludedMatchesFilter(row, filters.reviewStatus),
          )
        : [],
    [review, filters.reviewStatus],
  );

  const dealbreakers = useMemo(
    () => rows.filter((row) => row.potentialDealbreaker === true),
    [rows],
  );
  const mandatoryDealbreakers = dealbreakers.filter(
    (row) => row.obligation === "Mandatory",
  ).length;
  const dealbreakerSub = dealbreakerSubLabel(
    dealbreakers.length,
    mandatoryDealbreakers,
  );
  const effort = useMemo(() => estimateWritingEffort(rows), [rows]);

  const groups = useMemo(() => {
    const byKind = new Map<
      string,
      Array<{ row: MatrixRow; phrase: string | null }>
    >();
    for (const row of dealbreakers) {
      const { kind, phrase } = splitReason(row.potentialDealbreakerReason);
      const bucket = byKind.get(kind) ?? [];
      bucket.push({ row, phrase });
      byKind.set(kind, bucket);
    }
    return Array.from(byKind, ([kind, entries]) => ({ kind, entries }));
  }, [dealbreakers]);

  const visible = useMemo(() => filterMatrixRows(rows, filters), [rows, filters]);

  const filterCount = activeFilterCount(filters);
  const filtersActive = filterCount > 0;

  const flaggedCount = useMemo(
    () => rows.filter((row) => row.riskFlagged === true).length,
    [rows],
  );
  const correctedCount = useMemo(
    () => rows.filter((row) => row.corrected === true).length,
    [rows],
  );

  const resetFilters = useCallback(() => {
    setFilters(DEFAULT_MATRIX_FILTERS);
  }, []);

  // A gatekeeper entry jumps to its row: clear any filter hiding it, then scroll.
  useEffect(() => {
    if (reveal === null) return;
    const element = document.getElementById(`req-${reveal}`);
    element?.scrollIntoView({ block: "center", behavior: "smooth" });
    setReveal(null);
  }, [reveal]);

  function jumpToRow(key: string) {
    setFilters(DEFAULT_MATRIX_FILTERS);
    setReveal(key);
  }

  const registerRow = useCallback(
    (key: string, element: HTMLTableRowElement | null) => {
      if (element) rowElements.current.set(key, element);
      else rowElements.current.delete(key);
    },
    [],
  );

  const selectedRow = useMemo(
    () => visible.find((row) => row.key === selectedKey) ?? null,
    [visible, selectedKey],
  );

  // Closing hands focus back to the row that opened the pane.
  const closeViewer = useCallback(() => {
    const element =
      selectedKey === null ? undefined : rowElements.current.get(selectedKey);
    setSelectedKey(null);
    element?.focus();
  }, [selectedKey]);

  // A filter that hides the open row also closes its pane.
  useEffect(() => {
    if (
      selectedKey !== null &&
      !visible.some((row) => row.key === selectedKey)
    ) {
      setSelectedKey(null);
    }
  }, [visible, selectedKey]);

  const dealbreakersTone = dealbreakers.length > 0 ? "text-brand" : "text-heading";

  return (
    <div
      className={
        selectedRow
          ? "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(340px,44%)] lg:items-start lg:gap-5"
          : ""
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        {heading ? (
          <h3 className="text-lg font-semibold tracking-[-0.02em] text-heading">
            {heading}
          </h3>
        ) : null}
        {caption ? (
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-meta">
            {caption}
          </p>
        ) : null}

        <div className="card-elevated flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {stats ? (
              CATEGORIES.map((name) => (
                <StatCell
                  key={name}
                  label={name}
                  value={stats.byCategory[name].toLocaleString()}
                />
              ))
            ) : (
              <StatCell label="Requirements" value={rows.length.toLocaleString()} />
            )}
            <div className="flex flex-col gap-0.5">
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-meta">
                Potential dealbreakers
              </span>
              <span
                className={`text-[15px] font-semibold leading-tight tabular-nums ${dealbreakersTone}`}
                title={
                  mandatoryDealbreakers > 0
                    ? `${mandatoryDealbreakers} of them mandatory`
                    : undefined
                }
              >
                {dealbreakers.length}
                {dealbreakerSub ? (
                  <span className="ml-2 font-mono text-[10px] font-normal text-meta">
                    · {dealbreakerSub}
                  </span>
                ) : null}
              </span>
            </div>
            <div
              className="flex flex-col gap-0.5"
              title={`Stated word limits total ${formatWords(effort.stated)}; the estimate adds ${
                effort.estimatedCount
              } open-ended mandatory requirement${effort.estimatedCount === 1 ? "" : "s"} at 250 words each.`}
            >
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-meta">
                Est. writing effort
              </span>
              <span className="text-[15px] font-semibold leading-tight tabular-nums text-heading">
                ~{formatWords(effort.total)} words
              </span>
            </div>
          </div>

          {fingerprint ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-ok-border bg-ok-bg px-2.5 py-1 font-mono text-[10px] font-medium text-ok"
              title={`Source SHA-256: ${fingerprint.hash}`}
            >
              <ShieldCheck aria-hidden className="h-3.5 w-3.5" />
              SHA-256 {fingerprint.hash.slice(0, 10)}…
            </span>
          ) : null}

          {actions ? (
            <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>
          ) : null}
        </div>

        {progress ? <ReviewProgressStrip progress={progress} /> : null}
        {review?.error ? (
          <p role="alert" className="font-mono text-[11px] text-brand">
            {review.error}
          </p>
        ) : null}

        <section
          aria-label="Bid / No-Bid Gatekeeper Summary"
          className="card-elevated overflow-hidden"
        >
          <button
            type="button"
            onClick={() => setGatekeeperOpen((open) => !open)}
            aria-expanded={gatekeeperOpen}
            aria-controls="gatekeeper-body"
            className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-gray-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40"
          >
            <span className="flex items-center gap-2 text-[13px] font-medium text-heading">
              <TriangleAlert
                aria-hidden
                className={`h-4 w-4 ${
                  dealbreakers.length > 0 ? "text-brand" : "text-muted"
                }`}
              />
              Bid / No-Bid Gatekeeper Summary
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-meta">
              {dealbreakers.length} flagged · {gatekeeperOpen ? "hide" : "show"}
            </span>
          </button>

          {gatekeeperOpen ? (
            <div id="gatekeeper-body" className="border-t border-line">
              {dealbreakers.length === 0 ? (
                <p className="px-4 py-5 text-sm text-body">
                  No dealbreaker wording found in this matrix. No certification,
                  insurance, turnover, years-of-experience or pass/fail phrase
                  fired on any quote.
                </p>
              ) : (
                <>
                  <p className="px-4 pt-3 font-mono text-[10px] uppercase tracking-[0.08em] text-meta">
                    Every disqualifier the rule table found, grouped by kind ·
                    click one to jump to its row
                  </p>
                  <div className="divide-y divide-line">
                    {groups.map((group) => (
                      <div key={group.kind} className="px-4 py-3">
                        <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-heading">
                          {group.kind}
                          <span className="ml-2 text-meta">
                            {group.entries.length}
                          </span>
                        </p>
                        <ul className="mt-2 space-y-1.5">
                          {group.entries.map(({ row, phrase }) => (
                            <li key={row.key}>
                              <a
                                href={`#req-${row.key}`}
                                onClick={(event) => {
                                  event.preventDefault();
                                  jumpToRow(row.key);
                                }}
                                className="block rounded-lg border border-line px-3 py-2 transition hover:border-rule hover:bg-well/60"
                              >
                                <span className="flex flex-wrap items-baseline gap-x-2 font-mono text-[10px] uppercase tracking-[0.06em]">
                                  <span className="font-medium text-heading">
                                    {row.ref}
                                  </span>
                                  {phrase ? (
                                    <span className="rounded border border-tint-border bg-tint px-1.5 py-0.5 text-brand">
                                      “{phrase}”
                                    </span>
                                  ) : null}
                                  {row.obligation === "Mandatory" ? (
                                    <span className="rounded border border-tint-border bg-tint px-1.5 py-0.5 text-brand">
                                      Mandatory
                                    </span>
                                  ) : (
                                    <span className="text-meta">
                                      {row.obligation}
                                    </span>
                                  )}
                                  <span className="text-meta">
                                    {sourceLabel({
                                      page: row.page,
                                      section: row.section,
                                      sectionNumber: row.sectionNumber,
                                      line: row.line,
                                    })}
                                  </span>
                                </span>
                                <span className="mt-1 line-clamp-2 block text-[13.5px] leading-relaxed text-body">
                                  {row.quote}
                                </span>
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : null}
        </section>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-xl border border-line bg-surface px-3 py-2.5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <FilterGroup
            label="Category"
            options={["All", ...CATEGORIES] as CategoryFilter[]}
            value={filters.category}
            onChange={(category) =>
              setFilters((current) => ({ ...current, category }))
            }
          />
          <FilterGroup
            label="Obligation"
            options={["All", ...OBLIGATIONS] as ObligationFilter[]}
            value={filters.obligation}
            onChange={(obligation) =>
              setFilters((current) => ({ ...current, obligation }))
            }
          />
          <label className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-meta">
              Requirement type
            </span>
            <select
              value={filters.requirementType}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  requirementType: event.target.value as RequirementTypeFilter,
                }))
              }
              aria-label="Requirement type"
              className="cursor-pointer rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12.5px] font-medium leading-none text-body outline-none transition max-sm:min-h-10 focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              <option value="All">All types</option>
              {REQUIREMENT_TYPES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          {review ? (
            <FilterGroup
              label="Review status"
              options={[...REVIEW_FILTERS]}
              value={filters.reviewStatus}
              onChange={(reviewStatus) =>
                setFilters((current) => ({ ...current, reviewStatus }))
              }
            />
          ) : null}
          <button
            type="button"
            onClick={() =>
              setFilters((current) => ({
                ...current,
                risk: current.risk === "dealbreakers" ? "All" : "dealbreakers",
              }))
            }
            aria-pressed={filters.risk === "dealbreakers"}
            className={filterPillClass(filters.risk === "dealbreakers")}
          >
            <TriangleAlert aria-hidden className="h-3.5 w-3.5" />
            Potential dealbreakers only ({dealbreakers.length})
          </button>
          {review ? (
            <>
              <button
                type="button"
                onClick={() =>
                  setFilters((current) => ({
                    ...current,
                    risk: current.risk === "flagged" ? "All" : "flagged",
                  }))
                }
                aria-pressed={filters.risk === "flagged"}
                title="Rows a reviewer confirmed as a risk"
                className={filterPillClass(filters.risk === "flagged")}
              >
                Risk-flagged ({flaggedCount})
              </button>
              <button
                type="button"
                onClick={() =>
                  setFilters((current) => ({
                    ...current,
                    correctedOnly: !current.correctedOnly,
                  }))
                }
                aria-pressed={filters.correctedOnly}
                title="Rows carrying a reviewer correction"
                className={filterPillClass(filters.correctedOnly)}
              >
                Corrected rows ({correctedCount})
              </button>
            </>
          ) : null}
          {review ? (
            <button
              type="button"
              onClick={() => setAdding((on) => !on)}
              aria-expanded={adding}
              className="btn-ui btn-ui-secondary btn-ui-sm"
            >
              {adding ? "Close add row form" : "Add missed row"}
            </button>
          ) : null}
          <span className="ml-auto font-mono text-[11px] tabular-nums text-meta">
            {filtersActive
              ? `showing ${visible.length} of ${rows.length} · ${filterCount} active filter${filterCount === 1 ? "" : "s"}`
              : `${rows.length} shown`}
          </span>
        </div>

        {review && adding ? (
          <AddRowForm
            projectId={review.projectId}
            pending={review.pending}
            onSubmit={review.onSubmit}
            onCancel={() => setAdding(false)}
          />
        ) : null}

        <MatrixTable
          rows={visible}
          empty={
            rows.length === 0 ? empty : "No requirements match these filters."
          }
          onSelect={(row) => {
            setSelectedKey(row.key);
            track("source_open");
          }}
          selectedKey={selectedKey}
          registerRow={registerRow}
          maxHeightClass={expanded ? undefined : "max-h-[640px]"}
          review={
            review
              ? {
                  projectId: review.projectId,
                  pending: review.pending,
                  onSubmit: review.onSubmit,
                  onUndo: review.onUndo,
                }
              : undefined
          }
        />

        {review ? (
          <ExcludedRows
            rows={excludedVisible}
            pending={review.pending}
            onUndo={review.onUndo}
          />
        ) : null}

        {visible.length === 0 && rows.length > 0 && filtersActive ? (
          <div>
            <button
              type="button"
              onClick={resetFilters}
              className="btn-ui btn-ui-secondary btn-ui-sm"
            >
              Reset filters
            </button>
          </div>
        ) : null}

        {visible.length > 6 ? (
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setExpanded((on) => !on)}
              className="btn-ui btn-ui-secondary btn-ui-sm"
              aria-expanded={expanded}
            >
              {expanded
                ? "Collapse matrix"
                : `Expand all ${visible.length} requirements`}
            </button>
          </div>
        ) : null}
      </div>

      {selectedRow ? (
        <SourceViewer
          target={selectedRow}
          source={source ?? null}
          pageSpans={pageSpans}
          onClose={closeViewer}
        />
      ) : null}
    </div>
  );
}

/** A toggle pill in the filter row: red-tinted when active, quiet when not. */
function filterPillClass(active: boolean): string {
  return `inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12.5px] font-medium transition max-sm:min-h-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
    active
      ? "border-tint-border bg-tint text-brand"
      : "border-line bg-surface text-body hover:border-rule hover:text-heading"
  }`;
}

function StatCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-meta">
        {label}
      </span>
      <span className="text-[15px] font-semibold leading-tight tabular-nums text-heading">
        {value}
      </span>
    </div>
  );
}

function FilterGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: T[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-meta">
        {label}
      </span>
      <div
        role="group"
        aria-label={label}
        className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-line bg-well p-0.5"
      >
        {options.map((option) => {
          const active = option === value;
          return (
            <button
              key={option}
              type="button"
              onClick={() => onChange(option)}
              aria-pressed={active}
              className={`cursor-pointer rounded-md px-2.5 py-1.5 text-[12.5px] font-medium leading-none transition max-sm:min-h-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                active
                  ? "bg-ink text-white shadow-sm"
                  : "text-body hover:text-heading"
              }`}
            >
              {option}
            </button>
          );
        })}
      </div>
    </div>
  );
}
