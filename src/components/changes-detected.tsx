/**
 * "Changes Detected", the amendment diff, as the bid manager reads it.
 *
 * Three lists, in the order the spec names them: ADDED, MODIFIED (old vs new)
 * and REMOVED. Everything shown here comes from the deterministic diff in
 * `~/lib/amendments/diff`; nothing is re-derived in the view, so what the CSV
 * exports is exactly what the screen shows.
 */

import { useMemo } from "react";

import type { AmendmentDiff, DiffScope, RequirementChange } from "~/lib/amendments/diff";
import { changeCount } from "~/lib/amendments/diff";
import { CSV_MIME, buildChangesCsv, changesCsvFileName } from "~/lib/amendments/csv";
import { saveBytes } from "~/lib/export/download";
import { sourceLabel } from "~/lib/parser/provenance";
import type { ParsedRequirement } from "~/lib/parser/types";

const KIND_STYLE = {
  added: "border-ok-border bg-ok-bg text-ok",
  modified: "border-warn-border bg-warn-bg text-warn",
  removed: "border-neutral-border bg-neutral-bg text-neutral",
} as const;

function rowLabel(row: ParsedRequirement): string {
  return sourceLabel({
    page: row.page,
    section: row.section,
    sectionNumber: row.sectionNumber,
    line: row.line,
  });
}

function EntryHeader({ change }: { change: RequirementChange }) {
  const subject = change.after ?? change.before;
  if (subject === null) return null;
  const tone =
    change.kind === "added"
      ? "text-ok"
      : change.kind === "removed"
        ? "text-neutral"
        : "text-warn";
  return (
    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 font-mono text-[10px] uppercase tracking-[0.12em]">
      <span className={`font-semibold ${tone}`}>{change.kind.toUpperCase()}</span>
      <span className="text-strong">
        {change.before && change.after && change.before.id !== change.after.id
          ? `${change.before.id} → ${change.after.id}`
          : subject.id}
      </span>
      <span className="text-soft">{subject.category}</span>
      <span
        className={
          subject.obligation === "Mandatory" ? "text-brand" : "text-soft"
        }
      >
        {subject.obligation}
      </span>
      <span className="text-muted">{rowLabel(subject)}</span>
    </div>
  );
}

function ChangeCard({ change }: { change: RequirementChange }) {
  const quoteChanged = change.fields.some((field) => field.field === "quote");
  const beforeQuote = change.before?.quote ?? null;
  const afterQuote = change.after?.quote ?? null;

  return (
    <li className={`rounded-[2px] border px-3 py-2.5 ${KIND_STYLE[change.kind]}`}>
      <EntryHeader change={change} />

      {change.fields.length > 0 ? (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {change.fields.map((field) => (
            <li
              key={field.field}
              className="rounded-[2px] border border-warn-border bg-warn-bg px-2 py-1 font-mono text-[10px] tracking-[0.04em] text-warn"
            >
              {field.label}
              {field.field === "quote" ? null : (
                <span className="text-body">
                  {" "}
                  {field.before ?? "none"} → {field.after ?? "none"}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {quoteChanged && beforeQuote !== null && afterQuote !== null ? (
        <div className="mt-2 space-y-2">
          <div className="rounded-[2px] border border-ok-border bg-ok-bg px-2.5 py-2">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-ok">
              Before · {rowLabel(change.before as ParsedRequirement)}
            </p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-body">{beforeQuote}</p>
          </div>
          <div className="rounded-lg border border-neutral-border bg-neutral-bg px-2.5 py-2">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-neutral">
              After · {rowLabel(change.after as ParsedRequirement)}
            </p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink">{afterQuote}</p>
          </div>
        </div>
      ) : (
        <p
          className={`mt-1.5 text-[12.5px] leading-relaxed ${
            change.kind === "removed" ? "text-soft" : "text-ink"
          }`}
        >
          {change.after?.quote ?? change.before?.quote}
        </p>
      )}
    </li>
  );
}

function Group({
  title,
  tone,
  changes,
  note,
}: {
  title: string;
  tone: "added" | "modified" | "removed";
  changes: RequirementChange[];
  note?: string;
}) {
  if (changes.length === 0) return null;
  const toneText =
    tone === "added"
      ? "text-ok"
      : tone === "modified"
        ? "text-warn"
        : "text-neutral";
  return (
    <section aria-label={`${title} requirements`} className="mt-4">
      <h4 className="flex items-baseline gap-2 font-mono text-[11px] uppercase tracking-[0.08em]">
        <span className={toneText}>{title}</span>
        <span className="text-muted tabular-nums">{changes.length}</span>
      </h4>
      {note ? (
        <p className="mt-1 font-mono text-[10px] leading-relaxed text-muted">{note}</p>
      ) : null}
      <ul className="mt-2 space-y-2">
        {changes.map((change) => (
          <ChangeCard
            key={`${change.kind}-${change.before?.id ?? "new"}-${change.after?.id ?? "gone"}`}
            change={change}
          />
        ))}
      </ul>
    </section>
  );
}

export function ChangesDetected({
  diff,
  scope,
  beforeLabel,
  afterLabel,
}: {
  diff: AmendmentDiff;
  scope: DiffScope;
  beforeLabel: string;
  afterLabel: string;
}) {
  const total = changeCount(diff);
  const csv = useMemo(() => buildChangesCsv(diff), [diff]);

  function download() {
    const bytes = new TextEncoder().encode(`\uFEFF${csv}`);
    saveBytes(bytes, changesCsvFileName(new Date()), CSV_MIME);
  }

  return (
    <section
      aria-label="Changes Detected"
      className="rounded-xl border border-line bg-surface p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold tracking-[-0.02em] text-heading">
            Changes Detected
          </h3>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.08em] text-meta">
            {beforeLabel} ({diff.beforeCount}) → {afterLabel} ({diff.afterCount})
          </p>
        </div>
        <button
          type="button"
          onClick={download}
          disabled={total === 0}
          className="btn-ui btn-ui-secondary btn-ui-sm"
        >
          Export CSV
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-line bg-well/50 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.08em] text-meta">
        <span>
          Added:{" "}
          <span className="font-semibold tabular-nums text-ok">
            {diff.added.length}
          </span>
        </span>
        <span>
          Modified:{" "}
          <span className="font-semibold tabular-nums text-warn">
            {diff.modified.length}
          </span>
        </span>
        <span>
          Removed:{" "}
          <span className="font-semibold tabular-nums text-neutral">
            {diff.removed.length}
          </span>
        </span>
        <span>
          Unchanged:{" "}
          <span className="tabular-nums text-strong">{diff.unchanged}</span>
        </span>
        <span className="text-muted">
          {scope === "addendum" ? "addendum scope" : "revised tender scope"}
        </span>
      </div>

      {total === 0 ? (
        <p className="mt-4 font-mono text-[12px] leading-relaxed text-body">
          No requirement changed between these two documents: every quote, word
          limit, obligation and deadline matches.
        </p>
      ) : null}

      <Group
        title="Added"
        tone="added"
        changes={diff.added}
        note="Requirements the amended document introduces."
      />
      <Group
        title="Modified"
        tone="modified"
        changes={diff.modified}
        note="The same requirement, with the change shown old → new."
      />
      <Group
        title="Removed"
        tone="removed"
        changes={diff.removed}
        note="Requirements the amended document no longer contains."
      />
      {scope === "addendum" && diff.removed.length === 0 && total > 0 ? (
        <p className="mt-4 font-mono text-[10px] leading-relaxed text-muted">
          Addendum scope: clauses this document does not repeat are not reported
          as removed. Choose “Revised tender” for the full document to check
          removals.
        </p>
      ) : null}
    </section>
  );
}
