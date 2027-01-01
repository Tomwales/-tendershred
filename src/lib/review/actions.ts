/**
 * Review corrections: server actions.
 *
 * Every action resolves the signed-in user from the session on the server
 * (requireUser), then calls `applyReview`, which loads the project only through
 * `store.projects.find(projectId, userId)` so a correction can never be written
 * to another account's project.
 *
 * A correction is written to its own table keyed on the row id. The parsed row
 * is never edited: its verbatim quote, source location and the parser's own
 * values stay exactly as stored, and the correction sits beside them.
 *
 * What is refused, with a plain message:
 *   - a row id that is not in the project's matrix;
 *   - an added or split quote that is not verbatim in the tender text;
 *   - a split quote that is not part of the row being split;
 *   - a merge that names the row itself or a row that is not in the matrix.
 */

import { createServerFn } from "@tanstack/react-start";

import { requireUser } from "~/lib/auth/session";
import { normaliseQuote, normaliseSourceText } from "~/lib/fingerprint";
import { diffMatrices } from "~/lib/amendments/diff";
import type { AmendmentDiff } from "~/lib/amendments/diff";
import { refreshProjectMatrix } from "~/lib/matrix/rederive";
import {
  ACTORS,
  CATEGORIES,
  OBLIGATIONS,
  POLARITIES,
  REQUIREMENT_TYPES,
  RESPONSE_TYPES,
} from "~/lib/parser/types";
import type {
  Actor,
  Category,
  Obligation,
  Polarity,
  RequirementType,
  ResponseType,
  ReviewStatus,
} from "~/lib/parser/types";
import { parseTender } from "~/lib/parser";
import { getStore } from "~/lib/store";
import type { Store, StoredRequirement } from "~/lib/store/types";
import { applyCorrections, applyCorrectionsToAmended, toParsedRequirements } from "./apply";
import { CORRECTION_ACTIONS } from "./types";
import type { Correction, CorrectionAction, CorrectionRowInput } from "./types";

/** The longest note we keep; anything past this is trimmed. */
export const MAX_NOTE_LENGTH = 2000;

/** A validated review request. Built by `readReviewInput` from untrusted input. */
export interface ReviewInput {
  projectId: string;
  requirementId: string;
  /** Null when the caller sent something that is not a review action. */
  action: CorrectionAction | null;
  note: string | null;
  category: Category | null;
  obligation: Obligation | null;
  requirementType: RequirementType | null;
  actor: Actor | null;
  responseType: ResponseType | null;
  potentialDealbreaker: boolean | null;
  /** Fields for the row an `add` or `split` introduces. */
  addedRow: {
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
  } | null;
  mergedFrom: string[];
}

export interface ReviewResult {
  ok: boolean;
  error?: string;
  correction?: Correction;
}

function oneOf<T extends string>(values: readonly T[], value: unknown): T | null {
  return typeof value === "string" && (values as readonly string[]).includes(value)
    ? (value as T)
    : null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Untrusted input to a validated review request. Anything malformed is dropped. */
export function readReviewInput(input: unknown): ReviewInput {
  const raw = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const rawRow = (typeof raw.addedRow === "object" && raw.addedRow !== null
    ? raw.addedRow
    : null) as Record<string, unknown> | null;
  const wordLimit = rawRow ? Number(rawRow.wordLimit) : NaN;
  return {
    projectId: text(raw.projectId),
    requirementId: text(raw.requirementId),
    action: oneOf(CORRECTION_ACTIONS, raw.action),
    note: text(raw.note).trim().slice(0, MAX_NOTE_LENGTH) || null,
    category: oneOf(CATEGORIES, raw.category),
    obligation: oneOf(OBLIGATIONS, raw.obligation),
    requirementType: oneOf(REQUIREMENT_TYPES, raw.requirementType),
    actor: oneOf(ACTORS, raw.actor),
    responseType: oneOf(RESPONSE_TYPES, raw.responseType),
    potentialDealbreaker:
      typeof raw.potentialDealbreaker === "boolean" ? raw.potentialDealbreaker : null,
    addedRow: rawRow
      ? {
          quote: text(rawRow.quote).trim(),
          category: oneOf(CATEGORIES, rawRow.category),
          obligation: oneOf(OBLIGATIONS, rawRow.obligation),
          requirementType: oneOf(REQUIREMENT_TYPES, rawRow.requirementType),
          actor: oneOf(ACTORS, rawRow.actor),
          responseType: oneOf(RESPONSE_TYPES, rawRow.responseType),
          wordLimit: Number.isInteger(wordLimit) && wordLimit > 0 ? wordLimit : null,
          deadlineRaw: text(rawRow.deadlineRaw).trim() || null,
          deadlineIso: text(rawRow.deadlineIso).trim() || null,
          potentialDealbreaker:
            typeof rawRow.potentialDealbreaker === "boolean" ? rawRow.potentialDealbreaker : null,
          potentialDealbreakerReason: text(rawRow.potentialDealbreakerReason).trim() || null,
        }
      : null,
    mergedFrom: Array.isArray(raw.mergedFrom)
      ? raw.mergedFrom.filter((id): id is string => typeof id === "string" && id.length > 0)
      : [],
  };
}

const DASH_VARIANTS = "\u2010\u2011\u2012\u2013\u2014\u2015";
const SINGLE_QUOTE_VARIANTS = "\u2018\u2019\u201a\u201b";
const DOUBLE_QUOTE_VARIANTS = "\u201c\u201d\u201e\u201f";

function escapeLiteral(ch: string): string {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * A pattern that matches a quote in the source the way the parser folds it:
 * any dash variant for a dash, any curly quote for a straight one, and any
 * whitespace run (including a line break) for whitespace. Every other
 * character must match exactly, so the wording is still verbatim.
 */
function quotePattern(quote: string): RegExp | null {
  const folded = normaliseSourceText(quote);
  if (folded.length === 0) return null;
  let pattern = "";
  for (const ch of folded) {
    if (ch === "-") pattern += `[${DASH_VARIANTS}-]`;
    else if (ch === "'") pattern += `[${SINGLE_QUOTE_VARIANTS}']`;
    else if (ch === '"') pattern += `[${DOUBLE_QUOTE_VARIANTS}"]`;
    else if (ch === " ") pattern += "\\s+";
    else pattern += escapeLiteral(ch);
  }
  return new RegExp(pattern);
}

/**
 * Where a verbatim quote sits in the raw source: the 1-based line it starts on
 * and the exact source text it matched, or null when the wording is not there.
 * The match folds the same differences the parser and fingerprints do (line
 * breaks, repeated spaces, curly quotes, en/em dashes), so a heading or a
 * sentence copied out of a tender with a different dash or quote character is
 * still found; the returned quote is the source's own spelling.
 */
export function findQuoteInSource(
  sourceText: string,
  quote: string,
): { line: number; quote: string } | null {
  const pattern = quotePattern(quote);
  if (!pattern) return null;
  const match = pattern.exec(sourceText);
  if (!match) return null;
  const before = sourceText.slice(0, match.index);
  const line = before.split(/\r\n?|\n/).length;
  return { line, quote: match[0] };
}

/** Which line of the raw source a verbatim quote starts on, or null when not in the text. */
export function lineOfQuote(sourceText: string, quote: string): number | null {
  return findQuoteInSource(sourceText, quote)?.line ?? null;
}

/** Nearest row at or before this line, whose section and page the row inherits. */
function provenanceAt(
  rows: readonly StoredRequirement[],
  line: number,
): { page: number | null; section: string | null; sectionNumber: string | null } {
  let best: StoredRequirement | null = null;
  for (const row of rows) {
    if (row.line <= line && (best === null || row.line > best.line)) best = row;
  }
  return {
    page: best?.page ?? null,
    section: best?.section ?? null,
    sectionNumber: best?.sectionNumber ?? null,
  };
}

/**
 * The review state a correction of this kind leaves the row in. A risk flag or
 * a merge is a correction to the row, not a verdict on it, so those two keep
 * whatever review status the row already had.
 */
function statusFor(action: CorrectionAction, prior: ReviewStatus): ReviewStatus {
  switch (action) {
    case "reject":
      return "rejected";
    case "reclassify":
    case "edit":
    case "split":
      return "reclassified";
    case "risk":
    case "merge":
      return prior;
    default:
      return "accepted";
  }
}

function emptyCorrection(
  input: ReviewInput,
  action: CorrectionAction,
  prior: ReviewStatus,
): Omit<Correction, "id" | "createdAt" | "updatedAt"> {
  return {
    projectId: input.projectId,
    requirementId: input.requirementId,
    action,
    reviewStatus: statusFor(action, prior),
    category: null,
    obligation: null,
    requirementType: null,
    actor: null,
    responseType: null,
    potentialDealbreaker: null,
    note: input.note,
    addedRow: null,
    mergedFrom: [],
  };
}

/** The row a reviewer introduced, with provenance read from the tender text. */
function buildAddedRow(
  input: ReviewInput,
  sourceText: string,
  rows: readonly StoredRequirement[],
  parent: StoredRequirement | null,
): { ok: true; row: CorrectionRowInput } | { ok: false; error: string } {
  const draft = input.addedRow;
  if (!draft || draft.quote.length === 0) {
    return { ok: false, error: "An added row needs the verbatim sentence from the tender." };
  }
  const category = draft.category ?? parent?.category ?? null;
  const obligation = draft.obligation ?? parent?.obligation ?? null;
  if (!category || !obligation) {
    return { ok: false, error: "An added row needs a category and a Mandatory or Desirable flag." };
  }

  let line: number;
  let quote: string;
  if (parent) {
    // A split: the new row is a verbatim slice of the row being split.
    if (!normaliseQuote(parent.quote).includes(normaliseQuote(draft.quote))) {
      return {
        ok: false,
        error: "A split row must quote part of the row it is split from, word for word.",
      };
    }
    line = parent.line;
    quote = draft.quote;
  } else {
    const found = findQuoteInSource(sourceText, draft.quote);
    if (found === null) {
      return { ok: false, error: "That quote does not appear in the tender text." };
    }
    line = found.line;
    // The source's own spelling of the quote, so the stored row is an exact
    // substring even when the reviewer pasted a different dash or quote mark.
    quote = found.quote;
  }

  const where = parent
    ? {
        page: parent.page ?? null,
        section: parent.section ?? null,
        sectionNumber: parent.sectionNumber ?? null,
      }
    : provenanceAt(rows, line);

  return {
    ok: true,
    row: {
      quote,
      category,
      obligation,
      requirementType: draft.requirementType ?? parent?.requirementType ?? "supplier obligation",
      actor: draft.actor ?? parent?.actor ?? "supplier",
      polarity: (parent?.polarity ?? "positive") as Polarity,
      responseType: draft.responseType ?? parent?.responseType ?? "narrative",
      wordLimit: draft.wordLimit ?? null,
      deadlineRaw: draft.deadlineRaw ?? null,
      deadlineIso: draft.deadlineIso ?? null,
      line,
      page: where.page,
      section: where.section,
      sectionNumber: where.sectionNumber,
      potentialDealbreaker: draft.potentialDealbreaker === true,
      potentialDealbreakerReason:
        draft.potentialDealbreaker === true ? draft.potentialDealbreakerReason : null,
    },
  };
}

/**
 * Record a review correction. The core of every review server action, exported
 * so the persistence and isolation tests can exercise it without a browser.
 */
export async function applyReview(
  store: Store,
  userId: string,
  input: ReviewInput,
): Promise<ReviewResult> {
  const project = await store.projects.find(input.projectId, userId);
  if (!project) return { ok: false, error: "Project not found." };
  if (input.action === null) return { ok: false, error: "Unknown review action." };
  const action = input.action;

  const rows = await store.requirements.listByProject(project.id);
  const byId = new Map(rows.map((row) => [row.id, row]));

  if (action === "add") {
    if (input.requirementId.length > 0) {
      return { ok: false, error: "A new row gets its id from the server." };
    }
    const built = buildAddedRow(input, project.sourceText, rows, null);
    if (!built.ok) return built;
    // Imported here, not at the top, so the browser bundle this module is
    // also part of never pulls in a Node builtin.
    const { randomUUID } = await import("node:crypto");
    const correction = emptyCorrection(input, action, "unreviewed");
    correction.requirementId = `add-${randomUUID()}`;
    correction.addedRow = built.row;
    const saved = await store.corrections.upsert(project.id, correction);
    return { ok: true, correction: saved };
  }

  const row = byId.get(input.requirementId);
  if (!row) return { ok: false, error: "Requirement not found in this project." };

  // The correction this row already carries, so an action can keep the row's
  // review status and the reviewer's earlier field overrides.
  const existing =
    (await store.corrections.listByProject(project.id)).find(
      (saved) => saved.requirementId === row.id,
    ) ?? null;
  const priorStatus: ReviewStatus = existing?.reviewStatus ?? row.reviewStatus ?? "unreviewed";
  const correction = emptyCorrection(input, action, priorStatus);

  switch (action) {
    case "accept":
    case "reject":
      break;

    case "reclassify": {
      if (!input.category && !input.obligation && !input.requirementType) {
        return { ok: false, error: "Say what the row should be reclassified as." };
      }
      correction.category = input.category;
      correction.obligation = input.obligation;
      correction.requirementType = input.requirementType;
      break;
    }

    case "edit": {
      if (!input.actor && !input.responseType) {
        return { ok: false, error: "Say what the actor or response type should be." };
      }
      correction.actor = input.actor;
      correction.responseType = input.responseType;
      break;
    }

    case "risk": {
      if (typeof input.potentialDealbreaker !== "boolean") {
        return { ok: false, error: "Confirm or remove the risk flag." };
      }
      // A risk flag changes only the flag: the reviewer's other field
      // overrides and their note stay as they were.
      if (existing) {
        correction.category = existing.category;
        correction.obligation = existing.obligation;
        correction.requirementType = existing.requirementType;
        correction.actor = existing.actor;
        correction.responseType = existing.responseType;
        correction.note = input.note ?? existing.note;
      }
      correction.potentialDealbreaker = input.potentialDealbreaker;
      break;
    }

    case "split": {
      const built = buildAddedRow(input, project.sourceText, rows, row);
      if (!built.ok) return built;
      correction.addedRow = built.row;
      break;
    }

    case "merge": {
      const targets = Array.from(new Set(input.mergedFrom));
      if (targets.length === 0) {
        return { ok: false, error: "Say which rows to merge into this one." };
      }
      if (targets.includes(row.id)) {
        return { ok: false, error: "A row cannot be merged into itself." };
      }
      const missing = targets.filter((id) => !byId.has(id));
      if (missing.length > 0) {
        return { ok: false, error: "One of the rows to merge is not in this project." };
      }
      correction.mergedFrom = targets;
      break;
    }
  }

  const saved = await store.corrections.upsert(project.id, correction);
  return { ok: true, correction: saved };
}

/** Every correction on a project the signed-in user owns. */
export const listProjectCorrections = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      projectId?: unknown;
    };
    return { projectId: text(raw.projectId) };
  })
  .handler(async ({ data }): Promise<{ ok: boolean; error?: string; corrections: Correction[] }> => {
    const user = await requireUser();
    const store = getStore();
    const project = await store.projects.find(data.projectId, user.id);
    if (!project) return { ok: false, error: "Project not found.", corrections: [] };
    return { ok: true, corrections: await store.corrections.listByProject(project.id) };
  });

/**
 * Accept, reject, reclassify, split, merge, add a missed row, edit actor or
 * response type, or confirm / remove a risk flag. One server action for all
 * eight, dispatched on `action`; the verbatim quote is never touched.
 */
export const applyReviewCorrection = createServerFn({ method: "POST" })
  .validator(readReviewInput)
  .handler(async ({ data }): Promise<ReviewResult> => {
    const user = await requireUser();
    return applyReview(getStore(), user.id, data);
  });

/** Drop a row's correction, returning the row to the parser's own answer. */
export const removeReviewCorrection = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      projectId?: unknown;
      requirementId?: unknown;
    };
    return { projectId: text(raw.projectId), requirementId: text(raw.requirementId) };
  })
  .handler(async ({ data }): Promise<{ ok: boolean; error?: string }> => {
    const user = await requireUser();
    const store = getStore();
    const project = await store.projects.find(data.projectId, user.id);
    if (!project) return { ok: false, error: "Project not found." };
    const removed = await store.corrections.remove(project.id, data.requirementId);
    return removed ? { ok: true } : { ok: false, error: "That row has no correction." };
  });

/**
 * Amendment diff against the reviewed matrix: the corrections are the baseline,
 * so a reclassified obligation or a confirmed risk flag is what the amended
 * document is compared against.
 */
export const getProjectAmendmentDiff = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as {
      projectId?: unknown;
      text?: unknown;
    };
    return { projectId: text(raw.projectId), text: text(raw.text) };
  })
  .handler(
    async ({
      data,
    }): Promise<{ ok: boolean; error?: string; diff?: AmendmentDiff }> => {
      const user = await requireUser();
      if (data.text.trim().length === 0) {
        return { ok: false, error: "Paste the amended tender or addendum to compare." };
      }
      const store = getStore();
      const found = await store.projects.find(data.projectId, user.id);
      if (!found) return { ok: false, error: "Project not found." };

      const { requirements } = await refreshProjectMatrix(store, found);
      const corrections = await store.corrections.listByProject(found.id);
      const matrix = applyCorrections(requirements, corrections);
      const amended = applyCorrectionsToAmended(parseTender(data.text).requirements, matrix);
      return { ok: true, diff: diffMatrices(toParsedRequirements(matrix.rows), amended) };
    },
  );
