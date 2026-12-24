/**
 * Amendment / addenda diff checker.
 *
 * Two compliance matrices go in; a change log comes out:
 *
 *   - ADDED, a requirement the addendum introduced
 *   - MODIFIED, the same requirement, with its verbatim text, word limit,
 *                mandatory status or deadline changed (old and new both kept)
 *   - REMOVED, a requirement the addendum dropped
 *
 * Matching is deterministic TypeScript with no model and no randomness:
 *
 *   1. Exact pass, quotes that are identical once whitespace, case and
 *      punctuation are folded are the same requirement.
 *   2. Fuzzy pass, the remaining quotes are scored by Dice coefficient over
 *      their word sets. A pair needs both a minimum score and a minimum number
 *      of shared words, so two short sentences that happen to share a phrase
 *      are not called an amendment. Candidates are taken best score first,
 *      ties broken by document order, so the same two documents always produce
 *      the same pairing.
 *
 * Anything left over is genuinely added or removed. A requirement that was
 * rewritten beyond recognition is reported as one REMOVED plus one ADDED
 * rather than guessed at, the diff never invents a correspondence.
 */

import { normaliseQuote } from "~/lib/fingerprint";
import type { Deadline, ParsedRequirement } from "~/lib/parser/types";

export type ChangeKind = "added" | "modified" | "removed";

/** Which attributes of a matched pair moved, and what they moved from and to. */
export type ChangedField = "quote" | "obligation" | "wordLimit" | "deadline";

export interface FieldChange {
  field: ChangedField;
  /** Display label, e.g. "Verbatim text", "Mandatory status". */
  label: string;
  /** Old value as text; null when it was absent. */
  before: string | null;
  /** New value as text; null when it was absent. */
  after: string | null;
}

export interface RequirementChange {
  kind: ChangeKind;
  /** The row in the original matrix; null for an addition. */
  before: ParsedRequirement | null;
  /** The row in the amended matrix; null for a removal. */
  after: ParsedRequirement | null;
  /** 1 for an exact quote match, otherwise the token overlap that paired them. */
  similarity: number;
  /** Empty for added and removed rows. */
  fields: FieldChange[];
}

export interface AmendmentDiff {
  added: RequirementChange[];
  modified: RequirementChange[];
  removed: RequirementChange[];
  /** Rows present in both matrices with nothing changed. */
  unchanged: number;
  beforeCount: number;
  afterCount: number;
}

/**
 * Fuzzy threshold: the two quotes must share most of their words. 0.65 accepts
 * a changed number, deadline, obligation or a clause added mid-sentence, and
 * rejects two sentences that merely talk about the same subject.
 */
export const MIN_SIMILARITY = 0.65;
/**
 * …and must share at least this many distinct words, so short obligations that
 * both begin "The Supplier must…" cannot be paired with each other.
 */
export const MIN_SHARED_TOKENS = 4;

const FIELD_LABEL: Record<ChangedField, string> = {
  quote: "Verbatim text",
  obligation: "Mandatory status",
  wordLimit: "Word limit",
  deadline: "Deadline",
};

/**
 * Canonical form of a quote for matching: layout, case and punctuation folded.
 * The stored quote itself is never touched, only the comparison uses this.
 */
export function matchKey(quote: string): string {
  return normaliseQuote(quote)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** The distinct words of a quote, in canonical form. */
export function quoteTokens(quote: string): string[] {
  const key = matchKey(quote);
  return key.length === 0 ? [] : Array.from(new Set(key.split(" ")));
}

/** Dice coefficient over the two word sets: 0 = nothing shared, 1 = identical. */
export function quoteSimilarity(a: string, b: string): number {
  return overlap(a, b).score;
}

function overlap(a: string, b: string): { score: number; shared: number } {
  const left = quoteTokens(a);
  const right = quoteTokens(b);
  if (left.length === 0 || right.length === 0) return { score: 0, shared: 0 };
  const rightSet = new Set(right);
  let shared = 0;
  for (const token of left) if (rightSet.has(token)) shared += 1;
  return { score: (2 * shared) / (left.length + right.length), shared };
}

/** Deadline comparison key: the ISO date when there is one, else the raw phrase. */
function deadlineKey(deadline: Deadline | null): string | null {
  if (deadline === null) return null;
  const value = (deadline.iso ?? deadline.raw ?? "").trim().toLowerCase();
  return value.length > 0 ? value : null;
}

function deadlineLabel(deadline: Deadline | null): string | null {
  if (deadline === null) return null;
  const value = (deadline.iso ?? deadline.raw ?? "").trim();
  return value.length > 0 ? value : null;
}

function wordLimitLabel(limit: number | null): string | null {
  return limit === null ? null : `${limit.toLocaleString("en-GB")} words`;
}

/** Every attribute that moved between two matched rows. */
export function changedFields(
  before: ParsedRequirement,
  after: ParsedRequirement,
): FieldChange[] {
  const fields: FieldChange[] = [];

  if (matchKey(before.quote) !== matchKey(after.quote)) {
    fields.push({
      field: "quote",
      label: FIELD_LABEL.quote,
      before: before.quote,
      after: after.quote,
    });
  }
  if (before.obligation !== after.obligation) {
    fields.push({
      field: "obligation",
      label: FIELD_LABEL.obligation,
      before: before.obligation,
      after: after.obligation,
    });
  }
  if (before.wordLimit !== after.wordLimit) {
    fields.push({
      field: "wordLimit",
      label: FIELD_LABEL.wordLimit,
      before: wordLimitLabel(before.wordLimit),
      after: wordLimitLabel(after.wordLimit),
    });
  }
  if (deadlineKey(before.deadline) !== deadlineKey(after.deadline)) {
    fields.push({
      field: "deadline",
      label: FIELD_LABEL.deadline,
      before: deadlineLabel(before.deadline),
      after: deadlineLabel(after.deadline),
    });
  }

  return fields;
}

/**
 * Diff two parsed matrices.
 * Pure function: the same two matrices always produce the same change log.
 */
export function diffMatrices(
  before: readonly ParsedRequirement[],
  after: readonly ParsedRequirement[],
): AmendmentDiff {
  const beforeUsed = new Array<boolean>(before.length).fill(false);
  const afterUsed = new Array<boolean>(after.length).fill(false);
  const pairs: Array<{ beforeIndex: number; afterIndex: number; similarity: number }> = [];

  // 1. Exact pass, in document order, so an unchanged tender pairs row for row.
  const byKey = new Map<string, number[]>();
  for (let j = 0; j < after.length; j += 1) {
    const key = matchKey(after[j].quote);
    if (key.length === 0) continue;
    const bucket = byKey.get(key);
    if (bucket) bucket.push(j);
    else byKey.set(key, [j]);
  }
  for (let i = 0; i < before.length; i += 1) {
    const key = matchKey(before[i].quote);
    if (key.length === 0) continue;
    const bucket = byKey.get(key);
    if (!bucket || bucket.length === 0) continue;
    const afterIndex = bucket.shift() as number;
    beforeUsed[i] = true;
    afterUsed[afterIndex] = true;
    pairs.push({ beforeIndex: i, afterIndex, similarity: 1 });
  }

  // 2. Fuzzy pass over what is left: score every remaining pair, then take the
  //    best ones greedily. Ties resolve by document order, never by chance.
  const candidates: Array<{
    beforeIndex: number;
    afterIndex: number;
    similarity: number;
  }> = [];
  for (let i = 0; i < before.length; i += 1) {
    if (beforeUsed[i]) continue;
    for (let j = 0; j < after.length; j += 1) {
      if (afterUsed[j]) continue;
      const { score, shared } = overlap(before[i].quote, after[j].quote);
      if (shared < MIN_SHARED_TOKENS || score < MIN_SIMILARITY) continue;
      candidates.push({ beforeIndex: i, afterIndex: j, similarity: score });
    }
  }
  candidates.sort(
    (a, b) =>
      b.similarity - a.similarity ||
      a.beforeIndex - b.beforeIndex ||
      a.afterIndex - b.afterIndex,
  );
  for (const candidate of candidates) {
    if (beforeUsed[candidate.beforeIndex] || afterUsed[candidate.afterIndex]) continue;
    beforeUsed[candidate.beforeIndex] = true;
    afterUsed[candidate.afterIndex] = true;
    pairs.push(candidate);
  }

  // 3. Classify the pairs, then the leftovers.
  const modified: RequirementChange[] = [];
  let unchanged = 0;

  const ordered = pairs.slice().sort((a, b) => a.beforeIndex - b.beforeIndex);
  for (const pair of ordered) {
    const beforeRow = before[pair.beforeIndex];
    const afterRow = after[pair.afterIndex];
    const fields = changedFields(beforeRow, afterRow);
    if (fields.length === 0) {
      unchanged += 1;
      continue;
    }
    modified.push({
      kind: "modified",
      before: beforeRow,
      after: afterRow,
      similarity: pair.similarity,
      fields,
    });
  }

  const added: RequirementChange[] = [];
  for (let j = 0; j < after.length; j += 1) {
    if (afterUsed[j]) continue;
    added.push({
      kind: "added",
      before: null,
      after: after[j],
      similarity: 0,
      fields: [],
    });
  }

  const removed: RequirementChange[] = [];
  for (let i = 0; i < before.length; i += 1) {
    if (beforeUsed[i]) continue;
    removed.push({
      kind: "removed",
      before: before[i],
      after: null,
      similarity: 0,
      fields: [],
    });
  }

  return {
    added,
    modified,
    removed,
    unchanged,
    beforeCount: before.length,
    afterCount: after.length,
  };
}

/**
 * What the pasted document claims to be.
 *
 * A **revised tender** is the whole document again, so a clause it no longer
 * contains really has been removed. An **addendum** is usually only the changed
 * clauses: the tender's other clauses are absent from it without being removed,
 * so reporting them as REMOVED would be wrong. In that scope the removal list is
 * dropped from the view and the export, and the view says why.
 */
export type DiffScope = "revised" | "addendum";

export function scopeDiff(diff: AmendmentDiff, scope: DiffScope): AmendmentDiff {
  if (scope === "revised") return diff;
  return { ...diff, removed: [] };
}

/** Total number of changes in the log. */
export function changeCount(diff: AmendmentDiff): number {
  return diff.added.length + diff.modified.length + diff.removed.length;
}

/** True when the two matrices are identical. */
export function hasChanges(diff: AmendmentDiff): boolean {
  return changeCount(diff) > 0;
}

/** `Word limit: 500 words → 750 words`, used by the view and the CSV. */
export function describeFieldChange(change: FieldChange): string {
  const before = change.before ?? "none";
  const after = change.after ?? "none";
  return `${change.label}: ${before} → ${after}`;
}
