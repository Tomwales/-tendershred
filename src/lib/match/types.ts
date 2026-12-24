/**
 * Types for the deterministic evidence matcher.
 *
 * Pure data in, pure data out: no network, no LLM, no vector search. The same
 * requirement and the same evidence always produce the same score.
 */

import type { Category } from "~/lib/parser/types";
import type { EvidenceType } from "~/lib/store/types";

/** The part of a requirement the matcher looks at. */
export interface RequirementLike {
  quote: string;
  category: Category;
}

/** The part of an evidence item the matcher looks at. */
export interface EvidenceLike {
  id: string;
  title: string;
  type: EvidenceType;
  body: string;
  tags: string[];
}

export interface MatchResult {
  /** 0–100. Zero when nothing in the library shares a keyword with the row. */
  score: number;
  /** The best-scoring evidence item, or null when nothing clears the floor. */
  evidenceId: string | null;
  evidenceTitle: string | null;
  evidenceType: EvidenceType | null;
  /** Keyword overlap component, 0–1. */
  keywordScore: number;
  /** Category-affinity component, 0–1. */
  categoryScore: number;
  /** Up to six normalised terms that both sides share (monospace metadata). */
  matchedTerms: string[];
}
