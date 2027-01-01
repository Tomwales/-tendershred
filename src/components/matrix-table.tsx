/** The compliance matrix table, shared by the demo and the project page. */

import { Fragment, useState } from "react";
import { TriangleAlert } from "lucide-react";

import { RowReviewPanel, STATUS_STYLE, STATUS_TEXT } from "~/components/review-panel";
import type { ReviewSubmit, ReviewUndo } from "~/components/review-panel";
import type { RequirementCompliance } from "~/lib/compliance/apply";
import { highlightSegments } from "~/lib/parser/highlight";
import { sourceLabel } from "~/lib/parser/provenance";
import type {
  Actor,
  Category,
  EvaluationCriterion,
  ExtractionReason,
  Obligation,
  Polarity,
  RequirementType,
  ResponseType,
  ReviewStatus,
  TriggerKeyword,
} from "~/lib/parser/types";
import type { RequirementOriginals } from "~/lib/review/types";
import {
  correctionBadge,
  correctionMarker,
  correctedSummary,
  parserSaid,
  statusOf,
} from "~/lib/review/ui";

export interface MatrixRow {
  key: string;
  ref: string;
  quote: string;
  category: Category;
  obligation: Obligation;
  wordLimit: number | null;
  /** Provenance: page in the uploaded document (PDF), section heading, source line. */
  page?: number | null;
  section?: string | null;
  /** Numbering the section heading carries ("2.3"), when it has one. */
  sectionNumber?: string | null;
  line?: number | null;
  /** True when the parser's potential-dealbreaker table fired on this row's own quote. */
  potentialDealbreaker?: boolean;
  /** Which phrase fired, e.g. `Certification or standard: "ISO 27001"`. */
  potentialDealbreakerReason?: string | null;
  /** Requirement typing, when the row came from a typed parse. */
  requirementType?: RequirementType;
  actor?: Actor;
  polarity?: Polarity;
  responseType?: ResponseType;
  reviewStatus?: ReviewStatus;
  extractionReason?: ExtractionReason | null;
  evaluationCriteria?: EvaluationCriterion[];
  /**
   * Trigger phrases as character offsets into `quote`. Highlighting cuts the
   * quote at these offsets; the text itself is never rewritten.
   */
  triggers?: TriggerKeyword[];
  /** Display value for the deadline column. */
  deadline: string | null;
  deadlineTitle?: string | null;
  /** Coverage against the evidence library; omitted where it does not apply. */
  coverage?: {
    score: number;
    evidenceTitle: string | null;
    evidenceType?: string | null;
    matchedTerms?: string[];
  };
  /** Verdict against the compliance profile; absent on the demo, which has no profile. */
  compliance?: RequirementCompliance;
  /** True when a reviewer's correction touched this row. */
  corrected?: boolean;
  /** True when a reviewer confirmed this row as a risk. */
  riskFlagged?: boolean;
  /** The parser's values for the fields a correction changed. */
  original?: RequirementOriginals | null;
  /** How the row came to exist, for rows a reviewer introduced. */
  introducedBy?: "add" | "split" | null;
  /** For a split child: the row it was carved out of. */
  splitFrom?: string | null;
  /** For a merged row: the row ids absorbed into it. */
  mergedFrom?: string[];
  /** For a row absorbed by a merge: the surviving row's id and reference. */
  mergedInto?: string | null;
  mergedIntoRef?: string | null;
  /** The reviewer's note, when one was recorded. */
  reviewNote?: string | null;
}

const VERDICT_STYLE: Record<RequirementCompliance["verdict"], string> = {
  met: "text-ok border-ok-border bg-ok-bg",
  expiring_soon: "text-warn border-warn-border bg-warn-bg",
  expired: "text-warn border-warn-border bg-warn-bg",
  not_met: "text-warn border-warn-border bg-warn-bg",
  needs_answer: "text-neutral border-neutral-border bg-neutral-bg",
};

const VERDICT_LABEL: Record<RequirementCompliance["verdict"], string> = {
  met: "Met",
  expiring_soon: "Expiring",
  expired: "Expired",
  not_met: "Not met",
  needs_answer: "Needs answer",
};

const CATEGORY_STYLE: Record<Category, string> = {
  Technical: "text-info border-info-border bg-info-bg",
  Commercial: "text-neutral border-neutral-border bg-neutral-bg",
  Legal: "text-neutral border-neutral-border bg-neutral-bg",
  Experience: "text-neutral border-neutral-border bg-neutral-bg",
};

/** Score colour bands: strong, partial, weak, none. */
function scoreStyle(score: number): string {
  if (score >= 70) return "text-ok";
  if (score >= 40) return "text-warn";
  if (score > 0) return "text-warn";
  return "text-muted";
}

/**
 * The verbatim quote, with the parser's trigger phrases tinted in place.
 *
 * Only the stored character offsets are used: the segments are cut out of the
 * quote itself and render back to exactly the same string, so copying the cell
 * or exporting the matrix still yields the source wording, byte for byte.
 */
function HighlightedQuote({
  quote,
  triggers,
}: {
  quote: string;
  triggers?: TriggerKeyword[];
}) {
  const segments = highlightSegments(quote, triggers);
  return (
    <>
      {segments.map((segment, index) =>
        segment.kind === null ? (
          <span key={index}>{segment.text}</span>
        ) : segment.kind === "trigger" ? (
          <mark
            key={index}
            className="rounded-[3px] bg-[#FEF2F2] px-0.5 text-ink underline decoration-[#FECDCA] decoration-2 underline-offset-2"
          >
            {segment.text}
          </mark>
        ) : (
          <mark
            key={index}
            className="rounded-[3px] bg-warn-bg px-0.5 font-medium text-warn underline decoration-warn-border decoration-2 underline-offset-2"
          >
            {segment.text}
          </mark>
        ),
      )}
    </>
  );
}

/**
 * What the parser originally said about a corrected row, printed under its
 * quote: the changed field values, or how the row came to exist.
 */
function CorrectionDetail({
  row,
  refs,
}: {
  row: MatrixRow;
  refs: Map<string, string>;
}) {
  const marker = correctionMarker(row);
  if (!marker) return null;
  const lines: string[] = [];
  const said = parserSaid(row);
  if (said) lines.push(said);
  const corrected = correctedSummary(row);
  if (corrected) lines.push(corrected);
  if (marker.kind === "added") lines.push("Added by reviewer from the tender text");
  if (marker.kind === "split") {
    const parent = row.splitFrom ? refs.get(row.splitFrom) : undefined;
    lines.push(`Split from ${parent ?? "the parent row"}`);
  }
  if (marker.kind === "merged" && row.mergedFrom && row.mergedFrom.length > 0) {
    lines.push(`Merged from ${row.mergedFrom.map((id) => refs.get(id) ?? id).join(", ")}`);
  }
  if (marker.kind === "reclassified" && !said) lines.push("Reclassified by reviewer");
  if (row.reviewNote) lines.push(`Note: ${row.reviewNote}`);
  if (lines.length === 0) return null;
  return (
    <span className="mt-1.5 block font-mono text-[10px] leading-relaxed text-info">
      {lines.map((line) => (
        <span key={line} className="block">
          {line}
        </span>
      ))}
    </span>
  );
}

export function MatrixTable({
  rows,
  empty,
  onSelect,
  selectedKey,
  registerRow,
  maxHeightClass,
  review,
}: {
  rows: MatrixRow[];
  empty: string;
  /**
   * Makes every row open the split-screen source viewer. Rows stay real table
   * rows, but become focusable and open on Enter or Space as well as a click.
   */
  onSelect?: (row: MatrixRow) => void;
  /** The row whose source is open, highlighted so the split is obvious. */
  selectedKey?: string | null;
  /** Hands each row element back, so focus can return to it when the pane closes. */
  registerRow?: (key: string, element: HTMLTableRowElement | null) => void;
  /** Height cap on the scroll container, e.g. "max-h-[640px]" for a contained preview. */
  maxHeightClass?: string;
  /**
   * Present only on the saved-project view: turns on the per-row review
   * controls, the corrected marker and the review status pill. The demo and
   * the share link leave it out and stay read-only.
   */
  review?: {
    projectId: string;
    /** Rejected and merged-away rows: a merged row's absorbed row lives here. */
    excluded?: MatrixRow[];
    pending: string | null;
    onSubmit: ReviewSubmit;
    onUndo: ReviewUndo;
  };
}) {
  const showCoverage = rows.some((row) => row.coverage !== undefined);
  const showCompliance = rows.some((row) => row.compliance !== undefined);
  const columnCount =
    (showCoverage ? 8 : 7) + (showCompliance ? 1 : 0) + (review ? 1 : 0);
  const [openKey, setOpenKey] = useState<string | null>(null);
  // An absorbed row sits in the excluded list, not in `rows`, so the ref
  // lookup covers both: "Merged from REQ-003", never a raw requirement id.
  const refs = new Map<string, string>();
  for (const row of review?.excluded ?? []) refs.set(row.key, row.ref);
  for (const row of rows) refs.set(row.key, row.ref);

  return (
    <div
      role="region"
      aria-label="Compliance matrix"
      tabIndex={0}
      className={`overflow-auto rounded-xl border border-line bg-surface shadow-[0_1px_3px_rgba(0,0,0,0.04),0_8px_24px_rgba(0,0,0,0.03)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40 ${
        maxHeightClass ?? ""
      }`}
    >
      <table className="w-full min-w-[900px] border-collapse text-left">
        <thead>
          <tr className="sticky top-0 z-10 bg-well/80 font-mono text-[11px] uppercase tracking-[0.08em] text-meta backdrop-blur">
            <th scope="col" className="border-b border-line px-4 py-3 font-medium">
              ID
            </th>
            <th scope="col" className="border-b border-line px-4 py-3 font-medium">
              Verbatim quote
            </th>
            <th scope="col" className="border-b border-line px-4 py-3 font-medium">
              Source
            </th>
            <th scope="col" className="border-b border-line px-4 py-3 font-medium">
              Category
            </th>
            <th scope="col" className="border-b border-line px-4 py-3 font-medium">
              Mandatory / desirable
            </th>
            <th scope="col" className="border-b border-line px-4 py-3 text-right font-medium">
              Word limit
            </th>
            <th scope="col" className="border-b border-line px-4 py-3 text-right font-medium">
              Deadline
            </th>
            {showCoverage ? (
              <th scope="col" className="border-b border-line px-4 py-3 text-right font-medium">
                Coverage
              </th>
            ) : null}
            {showCompliance ? (
              <th scope="col" className="border-b border-line px-4 py-3 font-medium">
                Compliance
              </th>
            ) : null}
            {review ? (
              <th scope="col" className="border-b border-line px-4 py-3 text-right font-medium">
                Review
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <Fragment key={row.key}>
            <tr
              id={`req-${row.key}`}
              ref={
                onSelect
                  ? (element) => {
                      registerRow?.(row.key, element);
                    }
                  : undefined
              }
              tabIndex={onSelect ? 0 : undefined}
              aria-selected={onSelect ? selectedKey === row.key : undefined}
              onClick={onSelect ? () => onSelect(row) : undefined}
              onKeyDown={
                onSelect
                  ? (event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onSelect(row);
                      }
                    }
                  : undefined
              }
              title={
                onSelect
                  ? "Open the source text for this requirement"
                  : undefined
              }
              className={`scroll-mt-24 border-b border-gray-100 align-top transition-colors last:border-0 ${
                selectedKey === row.key
                  ? "bg-well/70"
                  : "hover:bg-gray-50/80"
              } ${
                onSelect
                  ? "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40"
                  : ""
              }`}
            >
              <td
                className={`whitespace-nowrap px-4 py-3.5 font-mono text-[12px] font-medium text-meta ${
                  row.potentialDealbreaker ? "shadow-[inset_3px_0_0_#D92D20]" : ""
                }`}
              >
                {row.ref}
                {row.potentialDealbreaker ? (
                  <span
                    className="mt-1.5 flex w-fit items-center gap-1 rounded-md border border-tint-border bg-tint px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.08em] text-brand"
                    title={row.potentialDealbreakerReason ?? "dealbreaker"}
                    aria-label="dealbreaker"
                  >
                    <TriangleAlert aria-hidden className="h-2.5 w-2.5" />
                    Dealbreaker
                  </span>
                ) : null}
                {review ? (
                  <span className="mt-1.5 flex flex-col items-start gap-1">
                    <span
                      className={`inline-block rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.08em] ${STATUS_STYLE[statusOf(row)]}`}
                    >
                      {STATUS_TEXT[statusOf(row)]}
                    </span>
                    {correctionBadge(row) ? (
                      <span
                        className="inline-block rounded-md border border-info-border bg-info-bg px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.08em] text-info"
                        title="A reviewer changed this row; the parser's original values are kept"
                      >
                        {correctionBadge(row)}
                      </span>
                    ) : null}
                  </span>
                ) : null}
              </td>
              <td className="max-w-xl px-4 py-3.5 text-[15px] leading-relaxed text-heading">
                <HighlightedQuote quote={row.quote} triggers={row.triggers} />
                {review ? <CorrectionDetail row={row} refs={refs} /> : null}
              </td>
              <td className="max-w-[200px] px-4 py-3.5 font-mono text-[11px] leading-relaxed text-meta">
                {sourceLabel({
                  page: row.page,
                  section: row.section,
                  sectionNumber: row.sectionNumber,
                  line: row.line,
                })}
              </td>
              <td className="px-4 py-3.5">
                <span
                  className={`inline-block rounded-md border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] ${CATEGORY_STYLE[row.category]}`}
                >
                  {row.category}
                </span>
              </td>
              <td className="px-4 py-3.5">
                {row.obligation === "Mandatory" ? (
                  <span className="inline-block rounded-md border border-tint-border bg-tint px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-brand">
                    Mandatory
                  </span>
                ) : (
                  <span className="inline-block rounded-md border border-warn-border bg-warn-bg px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-warn">
                    Desirable
                  </span>
                )}
              </td>
              <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono text-[12px] text-strong">
                {row.wordLimit === null ? (
                  <span className="text-muted">·</span>
                ) : (
                  <span
                    className="inline-block rounded-md border border-warn-border bg-warn-bg px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-warn"
                    title={`The tender states this limit: ${row.wordLimit.toLocaleString()} words`}
                  >
                    STRICT: {row.wordLimit.toLocaleString()}w
                  </span>
                )}
              </td>
              <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono text-[12px] text-strong">
                {row.deadline === null ? (
                  <span className="text-muted">·</span>
                ) : (
                  <span title={row.deadlineTitle ?? row.deadline}>
                    {row.deadline}
                  </span>
                )}
              </td>
              {showCoverage ? (
                <td className="px-4 py-3.5 text-right">
                  {row.coverage === undefined ? (
                    <span className="font-mono text-[12px] text-muted">
                      ·
                    </span>
                  ) : row.coverage.evidenceTitle ? (
                    <div className="flex flex-col items-end gap-0.5">
                      <span
                        className={`font-mono text-[13px] font-semibold tabular-nums ${scoreStyle(row.coverage.score)}`}
                        title={
                          row.coverage.matchedTerms &&
                          row.coverage.matchedTerms.length > 0
                            ? `matched: ${row.coverage.matchedTerms.join(", ")}`
                            : "covered by this evidence item"
                        }
                      >
                        {row.coverage.score}%
                      </span>
                      <span
                        className="max-w-[180px] truncate font-mono text-[10px] uppercase tracking-[0.06em] text-meta"
                        title={`${row.coverage.evidenceTitle}${row.coverage.evidenceType ? ` · ${row.coverage.evidenceType}` : ""}`}
                      >
                        {row.coverage.evidenceTitle}
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-end gap-0.5">
                      <span className="font-mono text-[13px] font-semibold tabular-nums text-muted">
                        0%
                      </span>
                      <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                        no evidence
                      </span>
                    </div>
                  )}
                </td>
              ) : null}
              {showCompliance ? (
                <td className="px-4 py-3.5">
                  {row.compliance === undefined ? (
                    <span className="font-mono text-[12px] text-muted">·</span>
                  ) : (
                    <div className="flex max-w-[220px] flex-col gap-1">
                      <span
                        className={`inline-block w-fit rounded-md border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] ${VERDICT_STYLE[row.compliance.verdict]}`}
                        title={row.compliance.reason}
                      >
                        {VERDICT_LABEL[row.compliance.verdict]}
                      </span>
                      <span
                        className="truncate font-mono text-[10px] uppercase tracking-[0.06em] text-body"
                        title={
                          row.compliance.factLabel ?? row.compliance.reason
                        }
                      >
                        {row.compliance.factLabel ?? "no matching fact"}
                      </span>
                      <span
                        className="font-mono text-[10px] tabular-nums text-meta"
                        title={
                          row.compliance.reference
                            ? `reference: ${row.compliance.reference}`
                            : "no reference recorded"
                        }
                      >
                        {row.compliance.expiresAt
                          ? `expires ${row.compliance.expiresAt}`
                          : "no expiry"}
                      </span>
                      {row.compliance.evidenceAttached ? (
                        <span
                          className="font-mono text-[10px] uppercase tracking-[0.06em] text-ok"
                          title="the document itself is attached to this fact in the compliance profile"
                        >
                          evidence attached
                        </span>
                      ) : row.compliance.evidenceName ? (
                        <span
                          className="max-w-[200px] truncate font-mono text-[10px] tracking-[0.04em] text-muted"
                          title={`typed file name on the fact (no document uploaded): ${row.compliance.evidenceName}`}
                        >
                          {row.compliance.evidenceName}
                        </span>
                      ) : null}
                    </div>
                  )}
                </td>
              ) : null}
              {review ? (
                <td className="px-4 py-3.5 text-right align-top">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      setOpenKey((open) => (open === row.key ? null : row.key));
                    }}
                    onKeyDown={(event) => event.stopPropagation()}
                    aria-expanded={openKey === row.key}
                    className={`btn-ui btn-ui-sm ${
                      openKey === row.key ? "btn-ui-primary" : "btn-ui-secondary"
                    }`}
                  >
                    {openKey === row.key ? "Close review" : "Review"}
                  </button>
                </td>
              ) : null}
            </tr>
            {review && openKey === row.key ? (
              <tr className="border-b border-gray-100 last:border-0">
                <td colSpan={columnCount} className="bg-well/40 px-4 py-4">
                  <RowReviewPanel
                    projectId={review.projectId}
                    row={row}
                    otherRows={rows.filter((other) => other.key !== row.key)}
                    pending={review.pending}
                    onSubmit={review.onSubmit}
                    onUndo={review.onUndo}
                    onClose={() => setOpenKey(null)}
                  />
                </td>
              </tr>
            ) : null}
            </Fragment>
          ))}
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={columnCount}
                className="px-4 py-12 text-center text-sm text-body"
              >
                {empty}
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
