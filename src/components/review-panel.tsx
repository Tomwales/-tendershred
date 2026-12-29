/**
 * Review controls for a saved project: the per-row editor, the "add missed
 * row" form, the excluded (rejected / merged away) list and the review
 * progress strip.
 *
 * Only the saved-project view renders these. The demo and the read-only share
 * link use MatrixPanel without a `review` prop, so they stay read-only.
 */

import { useState } from "react";
import type { ReactNode } from "react";

import { sourceLabel } from "~/lib/parser/provenance";
import {
  ACTORS,
  CATEGORIES,
  OBLIGATIONS,
  REQUIREMENT_TYPES,
  RESPONSE_TYPES,
} from "~/lib/parser/types";
import type {
  Actor,
  Category,
  Obligation,
  RequirementType,
  ResponseType,
  ReviewStatus,
} from "~/lib/parser/types";
import {
  buildAcceptRequest,
  buildAddRequest,
  buildEditRequest,
  buildMergeRequest,
  buildReclassifyRequest,
  buildRejectRequest,
  buildRiskRequest,
  buildSplitRequest,
  correctionMarker,
  defaultSplitQuote,
  isUndoable,
  originalChanges,
  quoteSnippet,
  reviewRequestError,
  statusOf,
  undoTarget,
} from "~/lib/review/ui";
import type { ReviewProgress, ReviewRequest } from "~/lib/review/ui";
import type { MatrixRow } from "~/components/matrix-table";

export type ReviewResult = { ok: boolean; error?: string };
export type ReviewSubmit = (request: ReviewRequest) => Promise<ReviewResult>;
export type ReviewUndo = (requirementId: string) => Promise<ReviewResult>;

const INPUT =
  "w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[13px] leading-snug text-heading outline-none placeholder:text-muted focus:border-brand focus:ring-1 focus:ring-brand/20";
const SELECT = `${INPUT} cursor-pointer`;
const LABEL = "font-mono text-[10px] uppercase tracking-[0.08em] text-meta";

export const STATUS_STYLE: Record<ReviewStatus, string> = {
  unreviewed: "text-meta border-line bg-well",
  accepted: "text-ok border-ok-border bg-ok-bg",
  reclassified: "text-info border-info-border bg-info-bg",
  rejected: "text-neutral border-neutral-border bg-neutral-bg",
};

export const STATUS_TEXT: Record<ReviewStatus, string> = {
  unreviewed: "Unreviewed",
  accepted: "Accepted",
  reclassified: "Reclassified",
  rejected: "Rejected",
};

function StatusPill({ status }: { status: ReviewStatus }) {
  return (
    <span
      className={`inline-block rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.08em] ${STATUS_STYLE[status]}`}
    >
      {STATUS_TEXT[status]}
    </span>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className={LABEL}>{label}</span>
      {children}
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Progress strip                                                      */
/* ------------------------------------------------------------------ */

export function ReviewProgressStrip({ progress }: { progress: ReviewProgress }) {
  const segments = progress.segments.filter((segment) => segment.count > 0);
  return (
    <section
      aria-label="Review progress"
      className="card-elevated flex flex-col gap-3 px-4 py-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="flex items-center gap-2 text-[13px] font-medium text-heading">
          Review progress
        </span>
        <span className="font-mono text-[11px] tabular-nums text-meta">
          {progress.reviewed} of {progress.active} active rows reviewed ·{" "}
          {progress.reviewedPct}%
        </span>
      </div>
      <div
        role="img"
        aria-label={`Review progress: ${progress.accepted} accepted, ${progress.reclassified} reclassified, ${progress.rejected} rejected, ${progress.unreviewed} unreviewed`}
        className="flex h-2 w-full overflow-hidden rounded-full bg-well"
      >
        {segments.map((segment) => (
          <span
            key={segment.key}
            title={`${segment.label}: ${segment.count} (${segment.pct}%)`}
            style={{ width: `${segment.pct}%` }}
            className={
              segment.key === "accepted"
                ? "bg-ok"
                : segment.key === "reclassified"
                  ? "bg-info"
                  : "bg-rule"
            }
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
        <ProgressCell label="Accepted" value={progress.accepted} tone="text-ok" />
        <ProgressCell label="Reclassified" value={progress.reclassified} tone="text-info" />
        <ProgressCell label="Rejected" value={progress.rejected} tone="text-neutral" />
        <ProgressCell label="Unreviewed" value={progress.unreviewed} tone="text-heading" />
        {progress.merged > 0 ? (
          <ProgressCell label="Merged away" value={progress.merged} tone="text-meta" />
        ) : null}
        {progress.added > 0 ? (
          <ProgressCell label="Added" value={progress.added} tone="text-meta" />
        ) : null}
        {progress.split > 0 ? (
          <ProgressCell label="Split" value={progress.split} tone="text-meta" />
        ) : null}
      </div>
    </section>
  );
}

function ProgressCell({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <span className="flex flex-col gap-0.5">
      <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-meta">
        {label}
      </span>
      <span className={`text-[15px] font-semibold leading-tight tabular-nums ${tone}`}>
        {value}
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Per-row editor                                                      */
/* ------------------------------------------------------------------ */

export function RowReviewPanel({
  projectId,
  row,
  otherRows,
  pending,
  onSubmit,
  onUndo,
  onClose,
}: {
  projectId: string;
  row: MatrixRow;
  /** The other rows in the matrix, offered for a merge. */
  otherRows: MatrixRow[];
  /** The requirement id (or "add") with a request in flight, or null. */
  pending: string | null;
  onSubmit: ReviewSubmit;
  onUndo: ReviewUndo;
  onClose: () => void;
}) {
  const busy = pending !== null;
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const [category, setCategory] = useState<Category>(row.category);
  const [obligation, setObligation] = useState<Obligation>(row.obligation);
  const [requirementType, setRequirementType] = useState<RequirementType | "">(
    row.requirementType ?? "",
  );

  const [actor, setActor] = useState<Actor>(row.actor ?? "supplier");
  const [responseType, setResponseType] = useState<ResponseType>(
    row.responseType ?? "narrative",
  );

  const [splitQuote, setSplitQuote] = useState(() => defaultSplitQuote(row.quote));
  const [mergeIds, setMergeIds] = useState<string[]>([]);

  const status = statusOf(row);
  const flagged = row.potentialDealbreaker === true;
  const changes = originalChanges(row);
  const marker = correctionMarker(row);

  async function run(request: ReviewRequest): Promise<void> {
    const problem = reviewRequestError(request);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    const result = await onSubmit(request);
    if (result.ok) onClose();
    else setError(result.error ?? "That review action was not saved.");
  }

  async function undo(): Promise<void> {
    setError(null);
    const result = await onUndo(undoTarget(row));
    if (result.ok) onClose();
    else setError(result.error ?? "That correction could not be removed.");
  }

  return (
    <div
      aria-label={`Review ${row.ref}`}
      className="flex flex-col gap-4 rounded-xl border border-line bg-well/50 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-heading">
            Review {row.ref}
          </span>
          <StatusPill status={status} />
          {marker ? (
            <span className="rounded-md border border-info-border bg-info-bg px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.08em] text-info">
              {marker.label}
            </span>
          ) : null}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="btn-ui btn-ui-ghost btn-ui-sm"
        >
          Close
        </button>
      </div>

      {changes.length > 0 ? (
        <p className="font-mono text-[10.5px] leading-relaxed text-meta">
          {changes
            .map((change) => `${change.label}: parser said ${change.parserValue}, now ${change.currentValue}`)
            .join(" · ")}
        </p>
      ) : null}

      <Field label="Reviewer note (optional, kept with this row's correction)">
        <input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={2000}
          placeholder="Why this row was changed"
          className={INPUT}
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3">
          <span className={LABEL}>Accept or reject</span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(buildAcceptRequest(projectId, row.key, note))}
              className="btn-ui btn-ui-primary btn-ui-sm"
            >
              {pending === row.key ? "Saving…" : "Accept"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(buildRejectRequest(projectId, row.key, note))}
              className="btn-ui btn-ui-secondary btn-ui-sm"
            >
              Reject
            </button>
          </div>
          <span className="text-[12px] leading-snug text-meta">
            Rejecting takes the row out of the matrix; the quote stays in the
            excluded list and the export record.
          </span>
        </div>

        <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3">
          <span className={LABEL}>Confirm or remove the risk flag</span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || flagged}
              onClick={() => void run(buildRiskRequest(projectId, row.key, true, note))}
              className="btn-ui btn-ui-secondary btn-ui-sm"
            >
              Confirm risk flag
            </button>
            <button
              type="button"
              disabled={busy || !flagged}
              onClick={() => void run(buildRiskRequest(projectId, row.key, false, note))}
              className="btn-ui btn-ui-secondary btn-ui-sm"
            >
              Remove risk flag
            </button>
          </div>
          <span className="text-[12px] leading-snug text-meta">
            {flagged
              ? `Currently flagged${row.potentialDealbreakerReason ? `: ${row.potentialDealbreakerReason}` : ""}.`
              : "Currently not flagged."}
          </span>
        </div>

        <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3">
          <span className={LABEL}>Reclassify</span>
          <div className="grid gap-2 sm:grid-cols-3">
            <Field label="Category">
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value as Category)}
                className={SELECT}
              >
                {CATEGORIES.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Obligation">
              <select
                value={obligation}
                onChange={(event) => setObligation(event.target.value as Obligation)}
                className={SELECT}
              >
                {OBLIGATIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Requirement type">
              <select
                value={requirementType}
                onChange={(event) =>
                  setRequirementType(event.target.value as RequirementType | "")
                }
                className={SELECT}
              >
                <option value="">Keep as parsed</option>
                {REQUIREMENT_TYPES.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(
                  buildReclassifyRequest(
                    projectId,
                    row.key,
                    {
                      category,
                      obligation,
                      requirementType: requirementType === "" ? null : requirementType,
                    },
                    note,
                  ),
                )
              }
              className="btn-ui btn-ui-secondary btn-ui-sm"
            >
              Apply reclassification
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3">
          <span className={LABEL}>Edit actor and response type</span>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Actor">
              <select
                value={actor}
                onChange={(event) => setActor(event.target.value as Actor)}
                className={SELECT}
              >
                {ACTORS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Response type">
              <select
                value={responseType}
                onChange={(event) => setResponseType(event.target.value as ResponseType)}
                className={SELECT}
              >
                {RESPONSE_TYPES.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(buildEditRequest(projectId, row.key, { actor, responseType }, note))
              }
              className="btn-ui btn-ui-secondary btn-ui-sm"
            >
              Save actor and response type
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3">
          <span className={LABEL}>Split this row</span>
          <Field label="Quote for the new row (word for word from this row)">
            <textarea
              value={splitQuote}
              onChange={(event) => setSplitQuote(event.target.value)}
              rows={3}
              spellCheck={false}
              className={INPUT}
            />
          </Field>
          <div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(buildSplitRequest(projectId, row.key, { quote: splitQuote }, note))
              }
              className="btn-ui btn-ui-secondary btn-ui-sm"
            >
              Split out this row
            </button>
          </div>
          <span className="text-[12px] leading-snug text-meta">
            The new row keeps this row's category, obligation and source, and
            is numbered {row.ref}a.
          </span>
        </div>

        <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3">
          <span className={LABEL}>Merge rows into this one</span>
          <Field label="Rows to absorb (quote kept in the excluded list)">
            <select
              multiple
              size={4}
              value={mergeIds}
              onChange={(event) =>
                setMergeIds(Array.from(event.target.selectedOptions, (option) => option.value))
              }
              className={`${SELECT} min-h-[84px]`}
            >
              {otherRows.map((other) => (
                <option key={other.key} value={other.key}>
                  {other.ref} · {quoteSnippet(other.quote, 60)}
                </option>
              ))}
            </select>
          </Field>
          <div>
            <button
              type="button"
              disabled={busy || mergeIds.length === 0}
              onClick={() =>
                void run(buildMergeRequest(projectId, row.key, mergeIds, note))
              }
              className="btn-ui btn-ui-secondary btn-ui-sm"
            >
              Merge selected into this row
            </button>
          </div>
        </div>
      </div>

      {error ? (
        <p role="alert" className="font-mono text-[11px] text-brand">
          {error}
        </p>
      ) : null}

      {isUndoable(row) ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void undo()}
            className="btn-ui btn-ui-ghost btn-ui-sm"
          >
            {row.introducedBy ? "Remove this added row" : "Remove correction"}
          </button>
          <span className="text-[12px] text-meta">
            Returns the row to what the parser said; the quote is untouched.
          </span>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Add a missed row                                                    */
/* ------------------------------------------------------------------ */

export function AddRowForm({
  projectId,
  pending,
  onSubmit,
  onCancel,
}: {
  projectId: string;
  pending: string | null;
  onSubmit: ReviewSubmit;
  onCancel: () => void;
}) {
  const busy = pending !== null;
  const [error, setError] = useState<string | null>(null);
  const [quote, setQuote] = useState("");
  const [category, setCategory] = useState<Category>("Technical");
  const [obligation, setObligation] = useState<Obligation>("Mandatory");
  const [requirementType, setRequirementType] = useState<RequirementType>("supplier obligation");
  const [actor, setActor] = useState<Actor>("supplier");
  const [responseType, setResponseType] = useState<ResponseType>("narrative");
  const [wordLimit, setWordLimit] = useState("");
  const [deadline, setDeadline] = useState("");
  const [flagged, setFlagged] = useState(false);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");

  async function submit(): Promise<void> {
    const request = buildAddRequest(
      projectId,
      {
        quote,
        category,
        obligation,
        requirementType,
        actor,
        responseType,
        wordLimit: wordLimit.trim() === "" ? null : Number(wordLimit),
        deadlineRaw: deadline.trim() === "" ? null : deadline,
        potentialDealbreaker: flagged,
        potentialDealbreakerReason: flagged ? reason : null,
      },
      note,
    );
    const problem = reviewRequestError(request);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    const result = await onSubmit(request);
    if (result.ok) onCancel();
    else setError(result.error ?? "That row was not added.");
  }

  return (
    <section
      aria-label="Add a missed row"
      className="card-elevated flex flex-col gap-3 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-heading">Add a missed row</span>
        <button type="button" onClick={onCancel} className="btn-ui btn-ui-ghost btn-ui-sm">
          Cancel
        </button>
      </div>
      <Field label="Verbatim sentence from the tender (it must appear in the tender text)">
        <textarea
          value={quote}
          onChange={(event) => setQuote(event.target.value)}
          rows={2}
          spellCheck={false}
          placeholder="Paste the sentence exactly as the tender words it"
          className={INPUT}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Category">
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value as Category)}
            className={SELECT}
          >
            {CATEGORIES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Obligation">
          <select
            value={obligation}
            onChange={(event) => setObligation(event.target.value as Obligation)}
            className={SELECT}
          >
            {OBLIGATIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Requirement type">
          <select
            value={requirementType}
            onChange={(event) => setRequirementType(event.target.value as RequirementType)}
            className={SELECT}
          >
            {REQUIREMENT_TYPES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Actor">
          <select
            value={actor}
            onChange={(event) => setActor(event.target.value as Actor)}
            className={SELECT}
          >
            {ACTORS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Response type">
          <select
            value={responseType}
            onChange={(event) => setResponseType(event.target.value as ResponseType)}
            className={SELECT}
          >
            {RESPONSE_TYPES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Word limit (optional)">
          <input
            value={wordLimit}
            onChange={(event) => setWordLimit(event.target.value.replace(/[^0-9]/g, ""))}
            inputMode="numeric"
            placeholder="e.g. 500"
            className={INPUT}
          />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Deadline as written (optional)">
          <input
            value={deadline}
            onChange={(event) => setDeadline(event.target.value)}
            placeholder="e.g. 12 March 2027, 12:00"
            className={INPUT}
          />
        </Field>
        <Field label="Reviewer note (optional)">
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={2000}
            className={INPUT}
          />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-[13px] text-body">
        <input
          type="checkbox"
          checked={flagged}
          onChange={(event) => setFlagged(event.target.checked)}
          className="h-4 w-4 accent-brand"
        />
        Flag this row as a potential dealbreaker
      </label>
      {flagged ? (
        <Field label="Why it is a dealbreaker">
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="e.g. Certification or standard: ISO 27001"
            className={INPUT}
          />
        </Field>
      ) : null}
      {error ? (
        <p role="alert" className="font-mono text-[11px] text-brand">
          {error}
        </p>
      ) : null}
      <div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void submit()}
          className="btn-ui btn-ui-primary btn-ui-sm"
        >
          {pending === "add" ? "Adding…" : "Add row"}
        </button>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Rejected and merged-away rows                                       */
/* ------------------------------------------------------------------ */

export function ExcludedRows({
  rows,
  pending,
  onUndo,
}: {
  rows: MatrixRow[];
  pending: string | null;
  onUndo: ReviewUndo;
}) {
  const [error, setError] = useState<string | null>(null);
  if (rows.length === 0) return null;

  async function undo(id: string): Promise<void> {
    setError(null);
    const result = await onUndo(id);
    if (!result.ok) setError(result.error ?? "That correction could not be removed.");
  }

  return (
    <section
      aria-label="Rejected and merged rows"
      className="card-elevated flex flex-col gap-2 p-4"
    >
      <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-meta">
        Rejected and merged rows ({rows.length}) · quotes kept, out of the active matrix
      </span>
      <ul className="divide-y divide-line">
        {rows.map((row) => {
          const merged = typeof row.mergedInto === "string" && row.mergedInto.length > 0;
          return (
            <li key={row.key} className="flex flex-wrap items-start gap-3 py-2.5">
              <span className="flex w-[120px] shrink-0 flex-col gap-1 font-mono text-[11px] text-meta">
                <span className="font-medium text-heading">{row.ref}</span>
                <span
                  className={`inline-block w-fit rounded-md border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] ${
                    merged
                      ? "border-neutral-border bg-neutral-bg text-neutral"
                      : "border-line bg-well text-neutral"
                  }`}
                >
                  {merged ? `Merged into ${row.mergedIntoRef ?? "another row"}` : "Rejected"}
                </span>
              </span>
              <span className="min-w-0 flex-1 text-[13.5px] leading-relaxed text-body">
                {row.quote}
                <span className="mt-1 block font-mono text-[10px] uppercase tracking-[0.06em] text-meta">
                  {sourceLabel({
                    page: row.page,
                    section: row.section,
                    sectionNumber: row.sectionNumber,
                    line: row.line,
                  })}
                </span>
              </span>
              <button
                type="button"
                disabled={pending !== null}
                onClick={() => void undo(merged && row.mergedInto ? row.mergedInto : row.key)}
                title={
                  merged
                    ? `Removes the merge on ${row.mergedIntoRef ?? "the surviving row"}; that row returns to unreviewed`
                    : "Puts the row back in the matrix as unreviewed"
                }
                className="btn-ui btn-ui-secondary btn-ui-sm"
              >
                {merged ? "Undo merge" : "Restore row"}
              </button>
            </li>
          );
        })}
      </ul>
      {error ? (
        <p role="alert" className="font-mono text-[11px] text-brand">
          {error}
        </p>
      ) : null}
    </section>
  );
}
