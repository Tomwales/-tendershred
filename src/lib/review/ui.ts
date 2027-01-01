/**
 * Review UI helpers: pure, so the review screen's rules can be unit-tested
 * without a browser. Nothing here talks to the server or the store: the
 * builders only shape the request that `applyReviewCorrection` validates.
 *
 * Kept free of server imports (`node:crypto`, the store) so the browser bundle
 * can import it.
 */

import type {
  Actor,
  Category,
  Obligation,
  RequirementType,
  ResponseType,
  ReviewStatus,
} from "~/lib/parser/types";
import type {
  CorrectionAction,
  EffectiveRequirement,
  RequirementOriginals,
  ReviewCounts,
} from "./types";

/** The request payload `applyReviewCorrection` takes, as built in the browser. */
export interface AddedRowDraft {
  quote: string;
  category: Category | null;
  obligation: Obligation | null;
  requirementType: RequirementType | null;
  actor: Actor | null;
  responseType: ResponseType | null;
  wordLimit: number | null;
  deadlineRaw: string | null;
  deadlineIso: string | null;
  potentialDealbreaker: boolean | null;
  potentialDealbreakerReason: string | null;
}

export interface ReviewRequest {
  projectId: string;
  requirementId: string;
  action: CorrectionAction;
  note: string | null;
  category: Category | null;
  obligation: Obligation | null;
  requirementType: RequirementType | null;
  actor: Actor | null;
  responseType: ResponseType | null;
  potentialDealbreaker: boolean | null;
  addedRow: AddedRowDraft | null;
  mergedFrom: string[];
}

/** What the UI needs from one row to draw its correction marker and undo. */
export interface ReviewableRow {
  key: string;
  category: Category;
  obligation: Obligation;
  requirementType?: RequirementType;
  actor?: Actor;
  responseType?: ResponseType;
  potentialDealbreaker?: boolean;
  reviewStatus?: ReviewStatus;
  corrected?: boolean;
  original?: RequirementOriginals | null;
  introducedBy?: "add" | "split" | null;
  splitFrom?: string | null;
  mergedFrom?: string[];
  mergedInto?: string | null;
  reviewNote?: string | null;
}

/** A trimmed note, or null when the reviewer left it blank. */
export function noteValue(note: string | null | undefined): string | null {
  const trimmed = (note ?? "").trim();
  return trimmed.length > 0 ? trimmed : null;
}

function base(
  projectId: string,
  requirementId: string,
  action: CorrectionAction,
  note?: string | null,
): ReviewRequest {
  return {
    projectId,
    requirementId,
    action,
    note: noteValue(note),
    category: null,
    obligation: null,
    requirementType: null,
    actor: null,
    responseType: null,
    potentialDealbreaker: null,
    addedRow: null,
    mergedFrom: [],
  };
}

export function buildAcceptRequest(
  projectId: string,
  requirementId: string,
  note?: string | null,
): ReviewRequest {
  return base(projectId, requirementId, "accept", note);
}

export function buildRejectRequest(
  projectId: string,
  requirementId: string,
  note?: string | null,
): ReviewRequest {
  return base(projectId, requirementId, "reject", note);
}

export function buildReclassifyRequest(
  projectId: string,
  requirementId: string,
  changes: {
    category?: Category | null;
    obligation?: Obligation | null;
    requirementType?: RequirementType | null;
  },
  note?: string | null,
): ReviewRequest {
  const request = base(projectId, requirementId, "reclassify", note);
  request.category = changes.category ?? null;
  request.obligation = changes.obligation ?? null;
  request.requirementType = changes.requirementType ?? null;
  return request;
}

export function buildEditRequest(
  projectId: string,
  requirementId: string,
  changes: { actor?: Actor | null; responseType?: ResponseType | null },
  note?: string | null,
): ReviewRequest {
  const request = base(projectId, requirementId, "edit", note);
  request.actor = changes.actor ?? null;
  request.responseType = changes.responseType ?? null;
  return request;
}

export function buildRiskRequest(
  projectId: string,
  requirementId: string,
  confirm: boolean,
  note?: string | null,
): ReviewRequest {
  const request = base(projectId, requirementId, "risk", note);
  request.potentialDealbreaker = confirm;
  return request;
}

export function buildSplitRequest(
  projectId: string,
  requirementId: string,
  draft: {
    quote: string;
    category?: Category | null;
    obligation?: Obligation | null;
    requirementType?: RequirementType | null;
    actor?: Actor | null;
    responseType?: ResponseType | null;
  },
  note?: string | null,
): ReviewRequest {
  const request = base(projectId, requirementId, "split", note);
  request.addedRow = {
    quote: draft.quote.trim(),
    category: draft.category ?? null,
    obligation: draft.obligation ?? null,
    requirementType: draft.requirementType ?? null,
    actor: draft.actor ?? null,
    responseType: draft.responseType ?? null,
    wordLimit: null,
    deadlineRaw: null,
    deadlineIso: null,
    potentialDealbreaker: null,
    potentialDealbreakerReason: null,
  };
  return request;
}

export function buildMergeRequest(
  projectId: string,
  requirementId: string,
  mergedFrom: string[],
  note?: string | null,
): ReviewRequest {
  const request = base(projectId, requirementId, "merge", note);
  request.mergedFrom = Array.from(new Set(mergedFrom.filter((id) => id.length > 0)));
  return request;
}

export function buildAddRequest(projectId: string, draft: Partial<AddedRowDraft>, note?: string | null): ReviewRequest {
  const request = base(projectId, "", "add", note);
  request.addedRow = {
    quote: (draft.quote ?? "").trim(),
    category: draft.category ?? null,
    obligation: draft.obligation ?? null,
    requirementType: draft.requirementType ?? null,
    actor: draft.actor ?? null,
    responseType: draft.responseType ?? null,
    wordLimit:
      typeof draft.wordLimit === "number" && Number.isInteger(draft.wordLimit) && draft.wordLimit > 0
        ? draft.wordLimit
        : null,
    deadlineRaw: (draft.deadlineRaw ?? "").trim() || null,
    deadlineIso: (draft.deadlineIso ?? "").trim() || null,
    potentialDealbreaker: draft.potentialDealbreaker === true ? true : null,
    potentialDealbreakerReason:
      draft.potentialDealbreaker === true ? (draft.potentialDealbreakerReason ?? "").trim() || null : null,
  };
  return request;
}

/**
 * The same checks the server makes, run before sending so the reviewer sees
 * the message beside the form instead of after a round trip.
 */
export function reviewRequestError(request: ReviewRequest): string | null {
  switch (request.action) {
    case "reclassify":
      return request.category || request.obligation || request.requirementType
        ? null
        : "Pick a category, obligation or requirement type to reclassify the row.";
    case "edit":
      return request.actor || request.responseType
        ? null
        : "Pick an actor or a response type for the row.";
    case "risk":
      return typeof request.potentialDealbreaker === "boolean"
        ? null
        : "Confirm or remove the risk flag.";
    case "split":
      return request.addedRow && request.addedRow.quote.length > 0
        ? null
        : "Paste the part of the quote that becomes its own row, word for word.";
    case "merge":
      return request.mergedFrom.length > 0
        ? null
        : "Select at least one other row to merge into this one.";
    case "add":
      if (!request.addedRow || request.addedRow.quote.length === 0) {
        return "Paste the verbatim sentence from the tender.";
      }
      if (!request.addedRow.category || !request.addedRow.obligation) {
        return "Pick a category and Mandatory or Desirable for the new row.";
      }
      return null;
    default:
      return null;
  }
}

/* ------------------------------------------------------------------ */
/* Review status, progress and the filter                              */
/* ------------------------------------------------------------------ */

export const REVIEW_FILTERS = [
  "All",
  "Unreviewed",
  "Accepted",
  "Reclassified",
  "Rejected",
] as const;
export type ReviewFilter = (typeof REVIEW_FILTERS)[number];

export const REVIEW_STATUS_LABEL: Record<ReviewStatus, string> = {
  unreviewed: "Unreviewed",
  accepted: "Accepted",
  rejected: "Rejected",
  reclassified: "Reclassified",
};

export function statusOf(row: Pick<ReviewableRow, "reviewStatus">): ReviewStatus {
  return row.reviewStatus ?? "unreviewed";
}

/** Does a row in the matrix pass the review-status filter? */
export function matchesReviewFilter(
  row: Pick<ReviewableRow, "reviewStatus">,
  filter: ReviewFilter,
): boolean {
  if (filter === "All") return true;
  if (filter === "Rejected") return false; // rejected rows sit in the excluded list
  return statusOf(row) === filter.toLowerCase();
}

/**
 * Does an excluded row (rejected or merged away) pass the filter? Merged rows
 * are only shown under "All"; rejected rows under "All" and "Rejected".
 */
export function excludedMatchesFilter(
  row: Pick<ReviewableRow, "mergedInto" | "reviewStatus">,
  filter: ReviewFilter,
): boolean {
  const merged = typeof row.mergedInto === "string" && row.mergedInto.length > 0;
  if (filter === "All") return true;
  if (filter === "Rejected") return !merged;
  return false;
}

export interface ReviewProgressSegment {
  key: "accepted" | "reclassified" | "unreviewed";
  label: string;
  count: number;
  /** Share of active rows, 0-100, rounded. */
  pct: number;
}

export interface ReviewProgress {
  total: number;
  active: number;
  accepted: number;
  reclassified: number;
  rejected: number;
  unreviewed: number;
  merged: number;
  added: number;
  split: number;
  /** Accepted plus reclassified: active rows a reviewer has made a call on. */
  reviewed: number;
  /** Share of active rows reviewed, 0-100, rounded. 0 when nothing is active. */
  reviewedPct: number;
  segments: ReviewProgressSegment[];
}

export function reviewProgress(counts: ReviewCounts): ReviewProgress {
  const active = counts.active;
  const reviewed = counts.accepted + counts.reclassified;
  const pct = (count: number) => (active > 0 ? Math.round((count / active) * 100) : 0);
  return {
    total: counts.total,
    active,
    accepted: counts.accepted,
    reclassified: counts.reclassified,
    rejected: counts.rejected,
    unreviewed: counts.unreviewed,
    merged: counts.merged,
    added: counts.added,
    split: counts.split,
    reviewed,
    reviewedPct: pct(reviewed),
    segments: [
      { key: "accepted", label: "Accepted", count: counts.accepted, pct: pct(counts.accepted) },
      {
        key: "reclassified",
        label: "Reclassified",
        count: counts.reclassified,
        pct: pct(counts.reclassified),
      },
      { key: "unreviewed", label: "Unreviewed", count: counts.unreviewed, pct: pct(counts.unreviewed) },
    ],
  };
}

export interface ReviewCompletion {
  /** Rows still in the matrix that a reviewer accepted or reclassified. */
  accepted: number;
  /** Rows in the matrix a reviewer has not ruled on yet. */
  unreviewed: number;
  /** Rows a reviewer rejected (they sit in the excluded list). */
  rejected: number;
  /** Rows still in the matrix: not rejected, not merged away. */
  active: number;
  /** Accepted plus reclassified, as a share of active rows (0-100, rounded). */
  reviewedPct: number;
}

/**
 * Accepted / rejected / unreviewed counts read straight off the rows' own
 * `reviewStatus`, ignoring merged-away rows. Reclassified rows count as
 * reviewed, since a reviewer made a call on them.
 */
export function reviewCompletion(
  rows: ReadonlyArray<Pick<ReviewableRow, "reviewStatus" | "mergedInto">>,
): ReviewCompletion {
  let accepted = 0;
  let unreviewed = 0;
  let rejected = 0;
  let active = 0;
  for (const row of rows) {
    const merged = typeof row.mergedInto === "string" && row.mergedInto.length > 0;
    if (merged) continue;
    const status = statusOf(row);
    if (status === "rejected") {
      rejected += 1;
      continue;
    }
    active += 1;
    if (status === "accepted" || status === "reclassified") accepted += 1;
    else unreviewed += 1;
  }
  const reviewedPct = active > 0 ? Math.round((accepted / active) * 100) : 0;
  return { accepted, unreviewed, rejected, active, reviewedPct };
}

/* ------------------------------------------------------------------ */
/* What the parser originally said, and the corrected marker           */
/* ------------------------------------------------------------------ */

export interface OriginalChange {
  field:
    | "category"
    | "obligation"
    | "requirementType"
    | "actor"
    | "responseType"
    | "potentialDealbreaker";
  label: string;
  parserValue: string;
  currentValue: string;
}

function flagText(value: boolean | undefined): string {
  return value === true ? "flagged" : "not flagged";
}

function valueText(value: string | null | undefined): string {
  return value === undefined || value === null || value.length === 0 ? "none" : value;
}

/** Every field a correction changed, with what the parser said and what stands now. */
export function originalChanges(row: ReviewableRow): OriginalChange[] {
  const original = row.original;
  if (!original) return [];
  const changes: OriginalChange[] = [];
  if (row.category !== original.category) {
    changes.push({
      field: "category",
      label: "Category",
      parserValue: original.category,
      currentValue: row.category,
    });
  }
  if (row.obligation !== original.obligation) {
    changes.push({
      field: "obligation",
      label: "Obligation",
      parserValue: original.obligation,
      currentValue: row.obligation,
    });
  }
  if ((row.requirementType ?? null) !== original.requirementType) {
    changes.push({
      field: "requirementType",
      label: "Requirement type",
      parserValue: valueText(original.requirementType),
      currentValue: valueText(row.requirementType),
    });
  }
  if ((row.actor ?? null) !== original.actor) {
    changes.push({
      field: "actor",
      label: "Actor",
      parserValue: valueText(original.actor),
      currentValue: valueText(row.actor),
    });
  }
  if ((row.responseType ?? null) !== original.responseType) {
    changes.push({
      field: "responseType",
      label: "Response type",
      parserValue: valueText(original.responseType),
      currentValue: valueText(row.responseType),
    });
  }
  if ((row.potentialDealbreaker === true) !== original.potentialDealbreaker) {
    changes.push({
      field: "potentialDealbreaker",
      label: "Risk flag",
      parserValue: flagText(original.potentialDealbreaker),
      currentValue: flagText(row.potentialDealbreaker),
    });
  }
  return changes;
}

/** One line: "Parser originally said: Commercial, Mandatory, buyer". */
export function parserSaid(row: ReviewableRow): string | null {
  const changes = originalChanges(row);
  if (changes.length === 0) return null;
  return `Parser originally said: ${changes.map((change) => change.parserValue).join(", ")}`;
}

/**
 * What the reviewer changed the fields to: "Corrected: actor buyer, response
 * narrative", shown on the row beside what the parser originally said.
 */
export function correctedSummary(row: ReviewableRow): string | null {
  const changes = originalChanges(row);
  if (changes.length === 0) return null;
  const parts = changes.map((change) =>
    change.field === "potentialDealbreaker"
      ? `risk ${change.currentValue}`
      : `${change.label.toLowerCase()} ${change.currentValue}`,
  );
  return `Corrected: ${parts.join(", ")}`;
}

export interface CorrectionMarker {
  kind: "added" | "split" | "merged" | "changed" | "reclassified";
  label: string;
}

/**
 * The "corrected" marker a row earns: a field the reviewer changed, a row the
 * reviewer added or split out, or rows merged into it. An accepted row with no
 * other change earns no marker.
 */
export function correctionMarker(row: ReviewableRow): CorrectionMarker | null {
  if (row.introducedBy === "add") return { kind: "added", label: "Added by reviewer" };
  if (row.introducedBy === "split") return { kind: "split", label: "Split from parent row" };
  if (row.mergedFrom && row.mergedFrom.length > 0) {
    return {
      kind: "merged",
      label: `Merged ${row.mergedFrom.length} row${row.mergedFrom.length === 1 ? "" : "s"} into this one`,
    };
  }
  if (originalChanges(row).length > 0) return { kind: "changed", label: "Corrected" };
  if (statusOf(row) === "reclassified") return { kind: "reclassified", label: "Reclassified" };
  return null;
}

/**
 * The correction badge shown beside a row's status pill, or null when the
 * marker would only repeat the status already shown ("Reclassified").
 */
export function correctionBadge(row: ReviewableRow): string | null {
  const marker = correctionMarker(row);
  if (!marker || marker.kind === "reclassified") return null;
  return marker.label;
}

/**
 * The sub-label under the potential-dealbreaker count: "mandatory" when every
 * flagged row is mandatory, "N mandatory" when fewer are. Never repeats the
 * count itself, so the stat cannot misread as "44 mandatory".
 */
export function dealbreakerSubLabel(total: number, mandatory: number): string | null {
  if (total <= 0 || mandatory <= 0) return null;
  if (mandatory >= total) return "mandatory";
  return `${mandatory} mandatory`;
}

/** The correction key to drop when a reviewer undoes a row's correction. */
export function undoTarget(row: Pick<ReviewableRow, "key" | "splitFrom">): string {
  return row.splitFrom ?? row.key;
}

/** True when there is a correction to undo (or a review state to clear). */
export function isUndoable(row: ReviewableRow): boolean {
  return (
    row.corrected === true ||
    statusOf(row) !== "unreviewed" ||
    row.introducedBy === "add" ||
    row.introducedBy === "split"
  );
}

/* ------------------------------------------------------------------ */
/* Split helper                                                        */
/* ------------------------------------------------------------------ */

/** The sentences of a quote, trimmed. One sentence yields a single entry. */
export function splitSentences(quote: string): string[] {
  const matches = quote.match(/[^.!?]+(?:[.!?]+|$)/g) ?? [];
  const sentences = matches.map((part) => part.trim()).filter((part) => part.length > 0);
  return sentences.length > 0 ? sentences : quote.trim().length > 0 ? [quote.trim()] : [];
}

/** Candidate quotes to carve out of a row: its sentences, when there are two or more. */
export function splitCandidates(quote: string): string[] {
  const sentences = splitSentences(quote);
  return sentences.length > 1 ? sentences : [];
}

/**
 * The default text offered for the split form: the last sentence when the
 * quote has more than one, otherwise the whole quote. The reviewer edits it
 * before submitting, and the server refuses anything not word for word.
 */
export function defaultSplitQuote(quote: string): string {
  const candidates = splitCandidates(quote);
  if (candidates.length > 1) return candidates[candidates.length - 1] as string;
  return quote.trim();
}

/** Shorten a quote for a picker label. */
export function quoteSnippet(quote: string, max = 72): string {
  const flat = quote.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1).trimEnd()}…`;
}

/** Type guard for the excluded-row shape the store returns. */
export function isExcludedRow(row: EffectiveRequirement): boolean {
  return typeof row.mergedInto === "string" && row.mergedInto.length > 0;
}
