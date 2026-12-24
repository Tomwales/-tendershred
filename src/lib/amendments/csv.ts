/**
 * The amendment change log as CSV.
 *
 * One row per change, old and new side by side, so a bid manager can send it to
 * a colleague or paste it into a tracker. RFC 4180 quoting: a field containing
 * a comma, a quote or a line break is wrapped in quotes and its quotes doubled,
 * which matters here because tender quotes routinely contain all three.
 *
 * Pure and deterministic: no clock, no account, no network. The generated date
 * is passed in so the file name is reproducible too.
 */

import type { AmendmentDiff, RequirementChange } from "./diff";

export const CSV_MIME = "text/csv;charset=utf-8";

/** The columns, in order. Stable: the view and the tests both read them. */
export const CHANGE_CSV_COLUMNS = [
  "Change",
  "Before Ref",
  "After Ref",
  "Fields Changed",
  "Category",
  "Obligation",
  "Old Quote",
  "New Quote",
  "Old Word Limit",
  "New Word Limit",
  "Old Obligation",
  "New Obligation",
  "Old Deadline",
  "New Deadline",
  "Old Source",
  "New Source",
] as const;

/** One CSV field, quoted only when it has to be. */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function deadlineOf(change: RequirementChange, side: "before" | "after"): string {
  const row = change[side];
  if (row === null) return "";
  const deadline = row.deadline;
  if (deadline === null) return "";
  return (deadline.iso ?? deadline.raw ?? "").trim();
}

function wordLimitOf(change: RequirementChange, side: "before" | "after"): string {
  const row = change[side];
  if (row === null || row.wordLimit === null) return "";
  return String(row.wordLimit);
}

function rowCells(change: RequirementChange): string[] {
  const subject = change.after ?? change.before;
  return [
    change.kind.toUpperCase(),
    change.before?.id ?? "",
    change.after?.id ?? "",
    change.fields.map((field) => field.label).join("; "),
    subject?.category ?? "",
    subject?.obligation ?? "",
    change.before?.quote ?? "",
    change.after?.quote ?? "",
    wordLimitOf(change, "before"),
    wordLimitOf(change, "after"),
    change.before?.obligation ?? "",
    change.after?.obligation ?? "",
    deadlineOf(change, "before"),
    deadlineOf(change, "after"),
    change.before?.sourceLabel ?? "",
    change.after?.sourceLabel ?? "",
  ];
}

/**
 * The whole change log as CSV, in the order the view lists it: added,
 * modified, removed. A matrix with no changes still yields the header row, so
 * an empty diff downloads as a valid file rather than an empty one.
 */
export function buildChangesCsv(diff: AmendmentDiff): string {
  const lines: string[] = [CHANGE_CSV_COLUMNS.map(csvCell).join(",")];
  const changes = [...diff.added, ...diff.modified, ...diff.removed];
  for (const change of changes) lines.push(rowCells(change).map(csvCell).join(","));
  return `${lines.join("\r\n")}\r\n`;
}

export function changesCsvFileName(generatedAt: Date): string {
  return `tendershred-amendment-changes-${generatedAt.toISOString().slice(0, 10)}.csv`;
}
