/**
 * Applying review corrections to a parsed matrix.
 *
 * Pure: the same stored rows and stored corrections always produce the same
 * effective matrix, so coverage, the summary, the exports, the share link and
 * the fingerprints all agree. No I/O, no clock, no randomness.
 *
 * What a correction may never do:
 *   - rewrite the verbatim quote or the source location of a parsed row;
 *   - hide that the parser said something else: `original` keeps the parser's
 *     values for every field a correction changed;
 *   - drop a row silently: a rejected or merged-away row is returned in
 *     `excluded` with its quote intact, so the exports can list it.
 */

import { matchKey } from "~/lib/amendments/diff";
import type { ParsedRequirement } from "~/lib/parser/types";
import type { StoredRequirement } from "~/lib/store/types";
import { ACTION_LABEL } from "./types";
import type {
  Correction,
  CorrectionAction,
  CorrectionChange,
  EffectiveMatrix,
  EffectiveRequirement,
  RequirementOriginals,
  ReviewCounts,
} from "./types";

function byCreated(a: Correction, b: Correction): number {
  return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}

function originalsOf(row: StoredRequirement): RequirementOriginals {
  return {
    category: row.category,
    obligation: row.obligation,
    requirementType: row.requirementType ?? null,
    actor: row.actor ?? null,
    responseType: row.responseType ?? null,
    potentialDealbreaker: row.potentialDealbreaker === true,
  };
}

/** One parsed row with its correction's field overrides laid on top. */
function applyTo(row: StoredRequirement, correction: Correction | undefined): EffectiveRequirement {
  // No correction: the row is exactly what the parser (or a re-derive) stored.
  if (!correction) return row as EffectiveRequirement;

  const before = originalsOf(row);
  const category = correction.category ?? row.category;
  const obligation = correction.obligation ?? row.obligation;
  const requirementType = correction.requirementType ?? row.requirementType;
  const actor = correction.actor ?? row.actor;
  const responseType = correction.responseType ?? row.responseType;
  const potentialDealbreaker = correction.potentialDealbreaker ?? before.potentialDealbreaker;
  const reviewStatus = correction.reviewStatus ?? row.reviewStatus ?? "unreviewed";

  const changed =
    category !== before.category ||
    obligation !== before.obligation ||
    (requirementType ?? null) !== before.requirementType ||
    (actor ?? null) !== before.actor ||
    (responseType ?? null) !== before.responseType ||
    potentialDealbreaker !== before.potentialDealbreaker;

  const effective: EffectiveRequirement = {
    ...row,
    category,
    obligation,
    requirementType,
    actor,
    responseType,
    potentialDealbreaker,
    // A confirmed or removed risk flag has no phrase behind it, so the parser's
    // reason is kept only when the flag still stands.
    potentialDealbreakerReason: potentialDealbreaker
      ? row.potentialDealbreakerReason ?? null
      : null,
    reviewStatus,
    // A risk flag that restores the parser's own value changes nothing, so it
    // earns no "corrected" marker; an accept earns one only through its status.
    corrected:
      changed ||
      reviewStatus !== "unreviewed" ||
      (correction.action !== "accept" && correction.action !== "risk"),
    original: changed ? before : null,
    // A reviewer who confirmed the risk flag: the row stays "risk-flagged" for
    // the matrix filter even when the parser had not flagged it itself.
    riskFlagged: correction.action === "risk" && correction.potentialDealbreaker === true,
  };
  if (correction.note !== null && correction.note.trim().length > 0) {
    effective.reviewNote = correction.note;
  }
  if (correction.action === "merge" && correction.mergedFrom.length > 0) {
    effective.mergedFrom = [...correction.mergedFrom];
  }
  return effective;
}

/** The second half of a split, carved out of the parent's quote. */
function splitChild(parent: StoredRequirement, correction: Correction): EffectiveRequirement | null {
  const added = correction.addedRow;
  if (!added) return null;
  return {
    id: `split-${parent.id}`,
    projectId: parent.projectId,
    // Sits directly after its parent in the effective matrix; the ordinal is the
    // parent's so document order is preserved.
    ordinal: parent.ordinal,
    ref: `${parent.ref}a`,
    quote: added.quote,
    category: added.category,
    obligation: added.obligation,
    wordLimit: added.wordLimit,
    deadlineRaw: added.deadlineRaw,
    deadlineIso: added.deadlineIso,
    line: added.line,
    page: added.page,
    section: added.section,
    sectionNumber: added.sectionNumber,
    requirementType: added.requirementType ?? undefined,
    actor: added.actor ?? undefined,
    polarity: added.polarity ?? undefined,
    responseType: added.responseType ?? undefined,
    reviewStatus: "accepted",
    extractionReason: null,
    evaluationCriteria: [],
    potentialDealbreaker: added.potentialDealbreaker,
    potentialDealbreakerReason: added.potentialDealbreaker ? added.potentialDealbreakerReason : null,
    triggers: [],
    markers: [],
    corrected: true,
    original: null,
    introducedBy: "split",
    splitFrom: parent.id,
    reviewNote: correction.note && correction.note.trim().length > 0 ? correction.note : null,
  };
}

/** A missed requirement the reviewer added. */
function addedRow(correction: Correction, ref: string): EffectiveRequirement | null {
  const added = correction.addedRow;
  if (!added) return null;
  return {
    id: correction.requirementId,
    projectId: correction.projectId,
    ordinal: Number.MAX_SAFE_INTEGER,
    ref,
    quote: added.quote,
    category: added.category,
    obligation: added.obligation,
    wordLimit: added.wordLimit,
    deadlineRaw: added.deadlineRaw,
    deadlineIso: added.deadlineIso,
    line: added.line,
    page: added.page,
    section: added.section,
    sectionNumber: added.sectionNumber,
    requirementType: added.requirementType ?? undefined,
    actor: added.actor ?? undefined,
    polarity: added.polarity ?? undefined,
    responseType: added.responseType ?? undefined,
    reviewStatus: "accepted",
    extractionReason: null,
    evaluationCriteria: [],
    potentialDealbreaker: added.potentialDealbreaker,
    potentialDealbreakerReason: added.potentialDealbreaker ? added.potentialDealbreakerReason : null,
    triggers: [],
    markers: [],
    corrected: true,
    original: null,
    introducedBy: "add",
    reviewNote: correction.note && correction.note.trim().length > 0 ? correction.note : null,
  };
}

/** Tally the review states across the effective matrix. */
export function reviewCounts(
  rows: readonly EffectiveRequirement[],
  excluded: readonly EffectiveRequirement[],
): ReviewCounts {
  const counts: ReviewCounts = {
    total: rows.length + excluded.length,
    active: rows.length,
    accepted: 0,
    rejected: 0,
    reclassified: 0,
    unreviewed: 0,
    merged: 0,
    added: 0,
    split: 0,
  };
  for (const row of rows) {
    const status = row.reviewStatus ?? "unreviewed";
    if (status === "accepted") counts.accepted += 1;
    else if (status === "rejected") counts.rejected += 1;
    else if (status === "reclassified") counts.reclassified += 1;
    else counts.unreviewed += 1;
    if (row.introducedBy === "add") counts.added += 1;
    if (row.introducedBy === "split") counts.split += 1;
  }
  for (const row of excluded) {
    if (row.mergedInto) counts.merged += 1;
    else counts.rejected += 1;
  }
  return counts;
}

/**
 * The matrix after corrections, in document order: parsed rows with their
 * corrections applied, each split child directly after its parent, then the
 * rows the reviewer added in the order they were recorded.
 */
export function applyCorrections(
  stored: readonly StoredRequirement[],
  corrections: readonly Correction[],
): EffectiveMatrix {
  // Nothing to apply: hand back the stored rows untouched, so a project nobody
  // has reviewed hashes and exports exactly as it did before corrections existed.
  if (corrections.length === 0) {
    const rows = stored as EffectiveRequirement[];
    return { rows, excluded: [], corrections: [], counts: reviewCounts(rows, []) };
  }

  const ordered = corrections.slice().sort(byCreated);
  const byRow = new Map<string, Correction>();
  const additions: Correction[] = [];
  for (const correction of ordered) {
    if (correction.action === "add") additions.push(correction);
    else byRow.set(correction.requirementId, correction);
  }

  // Rows a merge absorbed: they leave the matrix, and their quote stays in the
  // export's record so nothing disappears silently.
  const absorbedInto = new Map<string, string>();
  for (const correction of byRow.values()) {
    if (correction.action !== "merge") continue;
    for (const id of correction.mergedFrom) absorbedInto.set(id, correction.requirementId);
  }

  const rows: EffectiveRequirement[] = [];
  const excluded: EffectiveRequirement[] = [];

  for (const row of stored) {
    const into = absorbedInto.get(row.id);
    if (into) {
      excluded.push({ ...(row as EffectiveRequirement), mergedInto: into });
      continue;
    }
    const correction = byRow.get(row.id);
    if (correction?.action === "reject") {
      excluded.push(applyTo(row, correction));
      continue;
    }
    const effective = applyTo(row, correction);
    rows.push(effective);
    if (correction?.action === "split") {
      const child = splitChild(row, correction);
      if (child) rows.push(child);
    }
  }

  // Missed requirements the reviewer added, appended in the order recorded and
  // numbered NEW-001, NEW-002, … so the reference is stable for a given project.
  let addedCount = 0;
  for (const correction of additions) {
    if (!correction.addedRow) continue;
    // A row the reviewer added may later be merged away into another row.
    const into = absorbedInto.get(correction.requirementId);
    const row = addedRow(correction, `NEW-${String(addedCount + 1).padStart(3, "0")}`);
    if (!row) continue;
    addedCount += 1;
    if (into) excluded.push({ ...row, mergedInto: into });
    else rows.push(row);
  }

  return {
    rows,
    excluded,
    corrections: ordered,
    counts: reviewCounts(rows, excluded),
  };
}

const FIELD_LABEL = {
  category: "Category",
  obligation: "Obligation",
  requirementType: "Requirement type",
  actor: "Actor",
  responseType: "Response type",
  potentialDealbreaker: "Potential dealbreaker",
} as const;

/**
 * What a correction changed about a row, comparing the parser's values with the
 * effective ones. Empty for accept, reject, add, split and merge (those are
 * described by the action itself).
 */
export function rowChanges(
  row: EffectiveRequirement,
  action: CorrectionAction,
): CorrectionChange[] {
  const original = row.original;
  if (!original) return [];
  const changes: CorrectionChange[] = [];
  if (row.category !== original.category) {
    changes.push({ label: FIELD_LABEL.category, before: original.category, after: row.category });
  }
  if (row.obligation !== original.obligation) {
    changes.push({
      label: FIELD_LABEL.obligation,
      before: original.obligation,
      after: row.obligation,
    });
  }
  if ((row.requirementType ?? null) !== original.requirementType) {
    changes.push({
      label: FIELD_LABEL.requirementType,
      before: original.requirementType ?? "none",
      after: row.requirementType ?? "none",
    });
  }
  if ((row.actor ?? null) !== original.actor) {
    changes.push({ label: FIELD_LABEL.actor, before: original.actor ?? "none", after: row.actor ?? "none" });
  }
  if ((row.responseType ?? null) !== original.responseType) {
    changes.push({
      label: FIELD_LABEL.responseType,
      before: original.responseType ?? "none",
      after: row.responseType ?? "none",
    });
  }
  if ((row.potentialDealbreaker === true) !== original.potentialDealbreaker) {
    changes.push({
      label: FIELD_LABEL.potentialDealbreaker,
      before: original.potentialDealbreaker ? "flagged" : "not flagged",
      after: row.potentialDealbreaker === true ? "flagged" : "not flagged",
    });
  }
  if (changes.length === 0 && action === "risk") {
    changes.push({
      label: FIELD_LABEL.potentialDealbreaker,
      before: row.potentialDealbreaker === true ? "flagged" : "not flagged",
      after: row.potentialDealbreaker === true ? "flagged" : "not flagged",
    });
  }
  return changes;
}

/** `2 accepted · 1 rejected · 40 unreviewed` for the exports. */
export function reviewCountsLine(counts: ReviewCounts): string {
  const parts = [
    `${counts.accepted} accepted`,
    `${counts.reclassified} reclassified`,
    `${counts.rejected} rejected`,
    `${counts.unreviewed} unreviewed`,
  ];
  if (counts.added > 0) parts.push(`${counts.added} added by reviewer`);
  if (counts.split > 0) parts.push(`${counts.split} split out`);
  if (counts.merged > 0) parts.push(`${counts.merged} merged away`);
  return parts.join(" · ");
}

/**
 * One line per correction, in the order they were recorded: what the reviewer
 * did, which fields moved and from what to what, and their note. The verbatim
 * quote is never touched, so it is not repeated here; the audit appendix has it.
 */
export function correctionLines(matrix: {
  rows?: readonly EffectiveRequirement[];
  excluded: readonly EffectiveRequirement[];
  corrections: readonly Correction[];
}): string[] {
  const rows = matrix.rows ?? [];
  const refs = new Map<string, string>();
  for (const row of rows) refs.set(row.id, row.ref);
  for (const row of matrix.excluded) refs.set(row.id, row.ref);
  for (const row of rows) {
    if (row.splitFrom) refs.set(`split:${row.splitFrom}`, row.ref);
  }
  const byId = new Map<string, EffectiveRequirement>();
  for (const row of rows) byId.set(row.id, row);
  for (const row of matrix.excluded) byId.set(row.id, row);

  const lines: string[] = [];
  for (const correction of matrix.corrections.slice().sort(byCreated)) {
    const ref = refs.get(correction.requirementId) ?? correction.requirementId;
    const row = byId.get(correction.requirementId);
    const parts: string[] = [`${ref} · ${ACTION_LABEL[correction.action]}`];

    if (correction.action === "split") {
      const childRef = refs.get(`split:${correction.requirementId}`);
      if (childRef) parts.push(`new row ${childRef}`);
    }
    if (correction.action === "merge" && correction.mergedFrom.length > 0) {
      parts.push(
        `absorbed ${correction.mergedFrom.map((id) => refs.get(id) ?? id).join(", ")}`,
      );
    }
    if (row) {
      for (const change of rowChanges(row, correction.action)) {
        parts.push(`${change.label}: ${change.before} → ${change.after}`);
      }
    }
    if (correction.note && correction.note.trim().length > 0) {
      parts.push(`note: ${correction.note.trim()}`);
    }
    lines.push(parts.join(" · "));
  }
  return lines;
}

/**
 * Carry the reviewer's corrections onto an amended parse, by quote match.
 *
 * The amended document is parsed fresh, so its rows come back with the parser's
 * own values. A row whose quote matches a row in the reviewed matrix takes the
 * reviewer's field overrides, so the amendment diff does not report a
 * correction as a change; a row the reviewer rejected or merged away stays out
 * of the amended matrix. Anything the amendment changed (a rewritten quote, a
 * new word limit) is left as the parser found it and shows up in the diff.
 */
export function applyCorrectionsToAmended(
  amended: readonly ParsedRequirement[],
  matrix: Pick<EffectiveMatrix, "rows" | "excluded">,
): ParsedRequirement[] {
  const excludedKeys = new Set<string>();
  for (const row of matrix.excluded) {
    const key = matchKey(row.quote);
    if (key.length > 0) excludedKeys.add(key);
  }
  const byKey = new Map<string, EffectiveRequirement>();
  for (const row of matrix.rows) {
    const key = matchKey(row.quote);
    if (key.length > 0) byKey.set(key, row);
  }

  const out: ParsedRequirement[] = [];
  for (const row of amended) {
    const key = matchKey(row.quote);
    if (key.length === 0) {
      out.push(row);
      continue;
    }
    if (excludedKeys.has(key)) continue;
    const corrected = byKey.get(key);
    if (!corrected) {
      out.push(row);
      continue;
    }
    const flagged = corrected.potentialDealbreaker === true;
    out.push({
      ...row,
      category: corrected.category,
      obligation: corrected.obligation,
      requirementType: corrected.requirementType ?? row.requirementType,
      actor: corrected.actor ?? row.actor,
      responseType: corrected.responseType ?? row.responseType,
      reviewStatus: corrected.reviewStatus ?? row.reviewStatus,
      potentialDealbreaker: flagged,
      potentialDealbreakerReason: flagged
        ? corrected.potentialDealbreakerReason ?? row.potentialDealbreakerReason ?? null
        : null,
    });
  }
  return out;
}

/**
 * The effective rows in the shape the amendment diff compares, corrections
 * included: a reclassified obligation or a confirmed risk flag is what the
 * amended document is compared against, not the raw parse.
 */
export function toParsedRequirements(
  rows: readonly EffectiveRequirement[],
): ParsedRequirement[] {
  return rows.map((row) => ({
    id: row.ref,
    quote: row.quote,
    category: row.category,
    obligation: row.obligation,
    wordLimit: row.wordLimit,
    deadline:
      row.deadlineRaw === null && row.deadlineIso === null
        ? null
        : { raw: row.deadlineRaw ?? row.deadlineIso ?? "", iso: row.deadlineIso },
    line: row.line,
    page: row.page ?? null,
    section: row.section ?? null,
    sectionNumber: row.sectionNumber ?? null,
    sourceLabel: "",
    requirementType: row.requirementType ?? "informational clause",
    actor: row.actor ?? "none",
    polarity: row.polarity ?? "positive",
    responseType: row.responseType ?? "none",
    reviewStatus: row.reviewStatus ?? "unreviewed",
    extractionReason: row.extractionReason ?? { code: "reviewed", text: "" },
    potentialDealbreaker: row.potentialDealbreaker === true,
    potentialDealbreakerReason: row.potentialDealbreakerReason ?? null,
    evaluationCriteria: row.evaluationCriteria ?? [],
    triggers: row.triggers ?? [],
    markers: row.markers ?? [],
  }));
}
