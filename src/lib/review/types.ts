/**
 * Review corrections: what a bid manager changes about a parsed matrix.
 *
 * A correction is stored ALONGSIDE the parsed row, never on top of it: the
 * parsed requirement row keeps its verbatim quote, its source location and the
 * parser's own answer, and the reviewer's decision lives in its own record
 * keyed on the row's id. Applying corrections is a pure function of the stored
 * rows and the stored corrections, so the same project always produces the same
 * effective matrix, exports and fingerprints.
 *
 * One correction per row (the reviewer's current decision), not an append-only
 * log: re-issuing an action replaces that row's correction.
 */

import type {
  Actor,
  Category,
  Obligation,
  Polarity,
  RequirementType,
  ResponseType,
  ReviewStatus,
} from "~/lib/parser/types";
import type { StoredRequirement } from "~/lib/store/types";

/** What a reviewer can do to a row. */
export const CORRECTION_ACTIONS = [
  "accept",
  "reject",
  "reclassify",
  "split",
  "merge",
  "add",
  "edit",
  "risk",
] as const;
export type CorrectionAction = (typeof CORRECTION_ACTIONS)[number];

/** Plain-English label for each action, used in the exports. */
export const ACTION_LABEL: Record<CorrectionAction, string> = {
  accept: "Accepted",
  reject: "Rejected",
  reclassify: "Reclassified",
  split: "Split",
  merge: "Merged",
  add: "Added by reviewer",
  edit: "Edited",
  risk: "Risk flag",
};

/**
 * A row a reviewer introduced: a missed requirement (`add`) or the second half
 * of a split (`split`). Its quote is always verbatim from the tender text.
 */
export interface CorrectionRowInput {
  quote: string;
  category: Category;
  obligation: Obligation;
  requirementType: RequirementType | null;
  actor: Actor | null;
  polarity: Polarity | null;
  responseType: ResponseType | null;
  wordLimit: number | null;
  deadlineRaw: string | null;
  deadlineIso: string | null;
  line: number;
  page: number | null;
  section: string | null;
  sectionNumber: string | null;
  potentialDealbreaker: boolean;
  potentialDealbreakerReason: string | null;
}

/** What the store keeps for one row's review decision. */
export interface Correction {
  id: string;
  projectId: string;
  /**
   * The row this correction is about. A parser row's id, or the `add-…` id of a
   * row the reviewer added. A split's child row is carried inside `addedRow`.
   */
  requirementId: string;
  action: CorrectionAction;
  /** Review state after this correction. */
  reviewStatus: ReviewStatus;
  /** Field overrides; null means "keep what the parser said". */
  category: Category | null;
  obligation: Obligation | null;
  requirementType: RequirementType | null;
  actor: Actor | null;
  responseType: ResponseType | null;
  /** Risk flag override: true confirmed, false removed, null as parsed. */
  potentialDealbreaker: boolean | null;
  /** The reviewer's note, when they wrote one. */
  note: string | null;
  /** For `add` and `split`: the row the reviewer introduced. */
  addedRow: CorrectionRowInput | null;
  /** For `merge`: the rows absorbed into this one. */
  mergedFrom: string[];
  createdAt: string;
  updatedAt: string;
}

/** What a caller supplies when recording a correction. */
export type NewCorrection = Omit<Correction, "id" | "createdAt" | "updatedAt">;

/** What the parser said about a row, kept whenever a correction changes it. */
export interface RequirementOriginals {
  category: Category;
  obligation: Obligation;
  requirementType: RequirementType | null;
  actor: Actor | null;
  responseType: ResponseType | null;
  potentialDealbreaker: boolean;
}

/**
 * One row of the matrix after corrections. The verbatim quote, the source
 * location and the parser's own values are never overwritten: `original` holds
 * what the parser said for every field a correction changed.
 */
export interface EffectiveRequirement extends StoredRequirement {
  reviewStatus: ReviewStatus;
  /** True when a reviewer's correction touched this row (fields, review state or existence). */
  corrected?: boolean;
  /** True when a reviewer confirmed this row as a risk (a `risk` correction). */
  riskFlagged?: boolean;
  /** The parser's values for the fields a correction changed; null when nothing changed. */
  original?: RequirementOriginals | null;
  /** How the row came to exist, for rows a reviewer introduced. */
  introducedBy?: "add" | "split" | null;
  /** For a split child: the row it was carved out of. */
  splitFrom?: string | null;
  /** For a merged row: the refs absorbed into it. */
  mergedFrom?: string[];
  /** For a row absorbed by a merge: the surviving row's id. */
  mergedInto?: string | null;
  /** The reviewer's note, when one was recorded. */
  reviewNote?: string | null;
}

/** Accepted / rejected / unreviewed, plus the rows a reviewer added or merged. */
export interface ReviewCounts {
  /** Every row: parsed rows, added rows and split children, excluded ones included. */
  total: number;
  /** Rows in the matrix after corrections (total minus rejected and merged-away rows). */
  active: number;
  accepted: number;
  rejected: number;
  reclassified: number;
  unreviewed: number;
  /** Rows absorbed into another row by a merge. */
  merged: number;
  /** Rows the reviewer added as missed requirements. */
  added: number;
  /** Rows the reviewer split out of another row. */
  split: number;
}

/** The matrix after corrections. Pure output of `applyCorrections`. */
export interface EffectiveMatrix {
  /** Rows the matrix is made of, in document order. */
  rows: EffectiveRequirement[];
  /** Rows a reviewer took out of the matrix (rejected, or merged away); quote kept. */
  excluded: EffectiveRequirement[];
  /** The corrections that were applied, oldest first. */
  corrections: Correction[];
  counts: ReviewCounts;
}

/** What the exports need to print the review section. */
export interface ReviewSummary {
  counts: ReviewCounts;
  excluded: EffectiveRequirement[];
  corrections: Correction[];
}

/** One change a correction made, ready for an export line. */
export interface CorrectionChange {
  label: string;
  before: string;
  after: string;
}
