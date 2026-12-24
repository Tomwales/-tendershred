/**
 * Shared types for the deterministic tender parser.
 * Pure TypeScript, no network, no LLM, no vector search.
 */

export type { PageSpan } from "./provenance";

export const CATEGORIES = ["Technical", "Commercial", "Legal", "Experience"] as const;
export type Category = (typeof CATEGORIES)[number];

export const OBLIGATIONS = ["Mandatory", "Desirable"] as const;
export type Obligation = (typeof OBLIGATIONS)[number];

export interface Deadline {
  /** The exact phrase found in the source text, e.g. "12 March 2025". */
  raw: string;
  /** ISO date (YYYY-MM-DD) when the phrase is an absolute date, else null. */
  iso: string | null;
}

export interface ParsedRequirement {
  /** Stable display id: REQ-001, REQ-002, … in document order. */
  id: string;
  /** Verbatim slice of the source text, never rewritten. */
  quote: string;
  category: Category;
  obligation: Obligation;
  /** Maximum word count stated for this requirement, when present. */
  wordLimit: number | null;
  deadline: Deadline | null;
  /** 1-based line number in the source text. */
  line: number;
  /** 1-based page in the uploaded document, or null when it has no pages. */
  page: number | null;
  /** Nearest heading above the quote, or null when the text has none. */
  section: string | null;
  /** The numbering that heading carries ("2.3"), or null when it has none. */
  sectionNumber: string | null;
  /** "Page 12 · Sec 2.3 (Line 45)", degrades to the parts the source has. */
  sourceLabel: string;
  /** True when a dealbreaker rule fired on this requirement's own quote. */
  isDealbreaker: boolean;
  /** Which phrase fired, e.g. `Certification or standard: "ISO 27001"`. */
  dealbreakerReason: string | null;
  /** Matched trigger phrases, with offsets into `quote`. */
  triggers: TriggerKeyword[];
  /** Trigger words that made this sentence a requirement (monospace metadata). */
  markers: string[];
}

/** One fixed trigger phrase found inside a quote. Offsets only, text untouched. */
export interface TriggerKeyword {
  /** The phrase exactly as it appears in the quote, e.g. "by 12 March 2025". */
  phrase: string;
  /** Character offset of the phrase's first character in the quote. */
  start: number;
  /** Character offset one past the phrase's last character. */
  end: number;
}

/**
 * How much writing the matrix implies: stated word limits added up, plus an
 * estimate for the open-ended mandatory requirements that state none.
 */
export interface WritingEffort {
  /** Sum of every stated word limit in the matrix. */
  stated: number;
  /** Estimated words for the mandatory requirements with no stated limit. */
  estimated: number;
  /** How many requirements that estimate covers. */
  estimatedCount: number;
  /** stated + estimated. */
  total: number;
}

export interface ParseStats {
  characters: number;
  words: number;
  sentencesScanned: number;
  requirements: number;
  byCategory: Record<Category, number>;
  byObligation: Record<Obligation, number>;
  withWordLimit: number;
  withDeadline: number;
}

export interface ParseResult {
  requirements: ParsedRequirement[];
  stats: ParseStats;
  /** Stated word limits plus the estimate for open-ended mandatory rows. */
  writingEffort: WritingEffort;
  /** Non-fatal notes, e.g. truncation of very long input. */
  notes: string[];
  /** True when the requirement ceiling cut the matrix short. */
  capped: boolean;
  /** Requirements found in the text, including any beyond the ceiling. */
  totalFound: number;
}
