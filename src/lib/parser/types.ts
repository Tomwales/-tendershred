/**
 * Shared types for the deterministic tender parser.
 * Pure TypeScript, no network, no LLM, no vector search.
 */

export type { PageSpan } from "./provenance";

export const CATEGORIES = ["Technical", "Commercial", "Legal", "Experience"] as const;
export type Category = (typeof CATEGORIES)[number];

export const OBLIGATIONS = ["Mandatory", "Desirable"] as const;
export type Obligation = (typeof OBLIGATIONS)[number];

/** What kind of requirement a row is, decided by fixed wording rules. */
export const REQUIREMENT_TYPES = [
  "narrative response",
  "evidence response",
  "supplier obligation",
  "submission instruction",
  "buyer obligation",
  "evaluation criterion",
  "optional action",
  "exemption",
  "informational clause",
] as const;
export type RequirementType = (typeof REQUIREMENT_TYPES)[number];

/** Who the requirement binds. `none` when the sentence names no party. */
export const ACTORS = ["supplier", "bidder", "buyer", "authority", "none"] as const;
export type Actor = (typeof ACTORS)[number];

/** Positive obligation, prohibition (negative) or exemption from a requirement. */
export const POLARITIES = ["positive", "negative", "exempt"] as const;
export type Polarity = (typeof POLARITIES)[number];

/** What the bidder has to produce in response: prose, evidence, or nothing. */
export const RESPONSE_TYPES = ["narrative", "evidence", "none"] as const;
export type ResponseType = (typeof RESPONSE_TYPES)[number];

/** Human review state of a row. The parser always writes "unreviewed". */
export const REVIEW_STATUSES = ["unreviewed", "accepted", "rejected", "reclassified"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/** Why the rules put this sentence in the matrix, and why it got its type. */
export interface ExtractionReason {
  /** Short machine-readable code, e.g. `buyer-obligation`. */
  code: string;
  /** Plain sentence naming the wording that fired, e.g. `Buyer wording: "will provide".` */
  text: string;
}

/** One evaluation criterion with its stated weight, e.g. Technical 60%. */
export interface EvaluationCriterion {
  /** The criterion as the tender words it, e.g. "Technical". */
  name: string;
  /** Stated weight in percent, or null when the text gives none. */
  weight: number | null;
  /** The verbatim phrase the weight was read from. */
  raw: string;
}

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
  /** What kind of requirement this row is. */
  requirementType: RequirementType;
  /** Who the requirement binds. */
  actor: Actor;
  /** Positive obligation, prohibition or exemption. */
  polarity: Polarity;
  /** What the bidder has to produce in response. */
  responseType: ResponseType;
  /** Human review state; the parser always writes "unreviewed". */
  reviewStatus: ReviewStatus;
  /** Why the rules fired on this sentence and gave it this type. */
  extractionReason: ExtractionReason;
  /** True when a potential-dealbreaker rule fired on this requirement's own quote. */
  potentialDealbreaker: boolean;
  /** Which phrase fired, e.g. `Certification or standard: "ISO 27001"`. */
  potentialDealbreakerReason: string | null;
  /** Evaluation criteria and weights stated in this requirement's own quote. */
  evaluationCriteria: EvaluationCriterion[];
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
 * How much writing the matrix implies. Only narrative responses count: stated
 * word limits on narrative rows are added up, plus an estimate for the
 * open-ended mandatory narrative rows that state none. Evidence-only,
 * administrative, contractual, buyer, evaluation, deadline and exemption rows
 * are excluded, because nobody writes prose for them.
 */
export interface WritingEffort {
  /** Sum of every stated word limit on a narrative response. */
  stated: number;
  /** Estimated words for the mandatory narrative responses with no stated limit. */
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
  byType: Record<RequirementType, number>;
  withWordLimit: number;
  withDeadline: number;
}

export interface ParseResult {
  requirements: ParsedRequirement[];
  stats: ParseStats;
  /** Evaluation criteria and weights stated anywhere in the text. */
  evaluationCriteria: EvaluationCriterion[];
  /** Stated word limits plus the estimate for open-ended mandatory narrative rows. */
  writingEffort: WritingEffort;
  /** Non-fatal notes, e.g. truncation of very long input. */
  notes: string[];
  /** True when the requirement ceiling cut the matrix short. */
  capped: boolean;
  /** Requirements found in the text, including any beyond the ceiling. */
  totalFound: number;
}
