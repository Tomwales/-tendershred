/**
 * Executive summary for a saved compliance matrix.
 *
 * Pure functions: the same requirements, coverage and clock always produce the
 * same fit score, counts and gap ranking. No LLM, no network, no randomness.
 *
 * The fit score is the weighted mean of per-requirement coverage, where a
 * mandatory row counts three times a desirable one, a tender is won or lost on
 * its mandatory requirements, so a matrix that covers only the nice-to-haves
 * must not look healthy.
 *
 * The gap list holds mandatory rows that are uncovered (below the matcher's
 * cover threshold) or weak (covered, but below the "covered" band). Uncovered
 * rows always rank first; within a band, deadline and word-limit pressure
 * decide the order, then the lower score, then document order.
 */

import { countVerdicts } from "~/lib/compliance/apply";
import type { RequirementCompliance, VerdictCounts } from "~/lib/compliance/apply";
import { COVER_THRESHOLD } from "~/lib/match";
import type { MatchResult } from "~/lib/match";
import type {
  Actor,
  Category,
  Obligation,
  RequirementType,
  ResponseType,
  ReviewStatus,
} from "~/lib/parser/types";

/** At or above this a row is fully covered, not merely matched. */
export const COVERED_THRESHOLD = 70;

/** How much a row counts in the fit score. */
export const MANDATORY_WEIGHT = 3;
export const DESIRABLE_WEIGHT = 1;

const DAY_MS = 86_400_000;

/** The part of a stored requirement the summary reads. */
export interface SummaryRequirement {
  id: string;
  /** Display id: REQ-001, … */
  ref: string;
  quote: string;
  category: Category;
  obligation: Obligation;
  wordLimit: number | null;
  deadlineRaw: string | null;
  deadlineIso: string | null;
  /** Provenance: where the quote sits in the source document. */
  page?: number | null;
  section?: string | null;
  /** Numbering the section heading carries ("2.3"), when it has one. */
  sectionNumber?: string | null;
  line?: number | null;
  /** True when the parser's potential-dealbreaker table fired on this quote. */
  potentialDealbreaker?: boolean;
  /** Which phrase fired, e.g. `Certification or standard: "ISO 27001"`. */
  potentialDealbreakerReason?: string | null;
  /** Requirement type, so the writing estimate counts narrative responses only. */
  requirementType?: RequirementType;
  /** Narrative, evidence or none. */
  responseType?: ResponseType;
  /** Actor the requirement binds; a correction may have changed it. */
  actor?: Actor;
  /** Review state after any correction. */
  reviewStatus?: ReviewStatus;
  /** True when a reviewer's correction touched this row (hashed into the fingerprint). */
  corrected?: boolean;
}

/**
 * Requirement types that cannot be answered with company evidence: deadlines
 * and submission instructions, buyer obligations, evaluation criteria,
 * exemptions and informational clauses. They stay in the matrix, but they are
 * never listed as coverage gaps.
 */
export const GAP_EXCLUDED_REQUIREMENT_TYPES: readonly RequirementType[] = [
  "submission instruction",
  "buyer obligation",
  "evaluation criterion",
  "exemption",
  "informational clause",
];

/**
 * Can this row be answered with company evidence? Decided on the row's
 * requirementType / responseType, never on its quote text. A row the parser
 * left untyped counts towards gaps, so older matrices keep their gap list.
 */
export function countsTowardGaps(row: {
  requirementType?: RequirementType;
  responseType?: ResponseType;
}): boolean {
  if (row.responseType === "none") return false;
  if (
    row.requirementType !== undefined &&
    GAP_EXCLUDED_REQUIREMENT_TYPES.includes(row.requirementType)
  ) {
    return false;
  }
  return true;
}

export type CoverageBand = "covered" | "partial" | "gap";

export function coverageBand(score: number): CoverageBand {
  if (score >= COVERED_THRESHOLD) return "covered";
  if (score >= COVER_THRESHOLD) return "partial";
  return "gap";
}

export interface DeadlinePressure {
  /** Whole days from the reference day to the deadline; null when unparseable. */
  daysUntil: number | null;
  /** Risk points contributed by the deadline. */
  points: number;
  /** Short monospace label for the UI, e.g. "due in 3 days". */
  label: string | null;
}

function startOfUtcDay(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/**
 * Deadline pressure. A date in the past is the worst case (the response window
 * is gone), then today, then the next fortnight, and so on. A deadline that
 * only exists as unparsed text still counts for something.
 */
export function deadlinePressure(
  deadlineIso: string | null,
  deadlineRaw: string | null,
  now: Date,
): DeadlinePressure {
  if (deadlineIso) {
    const ms = Date.parse(`${deadlineIso}T00:00:00.000Z`);
    if (!Number.isNaN(ms)) {
      const daysUntil = Math.round((ms - startOfUtcDay(now)) / DAY_MS);
      const label =
        daysUntil < 0
          ? "deadline passed"
          : daysUntil === 0
            ? "due today"
            : daysUntil === 1
              ? "due tomorrow"
              : daysUntil <= 30
                ? `due in ${daysUntil} days`
                : `due ${deadlineIso}`;
      const points =
        daysUntil < 0
          ? 45
          : daysUntil === 0
            ? 40
            : daysUntil <= 3
              ? 34
              : daysUntil <= 7
                ? 26
                : daysUntil <= 14
                  ? 18
                  : daysUntil <= 30
                    ? 10
                    : 4;
      return { daysUntil, points, label };
    }
  }
  if (deadlineRaw) return { daysUntil: null, points: 6, label: deadlineRaw };
  return { daysUntil: null, points: 0, label: null };
}

export interface WordLimitPressure {
  points: number;
  label: string | null;
}

/** A tight word cap squeezes the answer, so it raises a gap's risk. */
export function wordLimitPressure(wordLimit: number | null): WordLimitPressure {
  if (wordLimit === null) return { points: 0, label: null };
  const label = `${wordLimit}-word cap`;
  if (wordLimit <= 150) return { points: 12, label };
  if (wordLimit <= 300) return { points: 8, label };
  if (wordLimit <= 600) return { points: 4, label };
  return { points: 1, label };
}

export interface GapItem {
  requirementId: string;
  ref: string;
  quote: string;
  category: Category;
  /** Always mandatory, desirable rows are not risks in the same sense. */
  obligation: "Mandatory";
  score: number;
  band: "gap" | "partial";
  /** One sentence explaining why the row is on the list. */
  reason: string;
  /** Higher is riskier; used to order within a band. */
  riskScore: number;
  deadlineLabel: string | null;
  deadline: string | null;
  daysUntilDeadline: number | null;
  wordLimit: number | null;
  evidenceTitle: string | null;
  /** Short uppercase-ready pressure labels for the UI. */
  signals: string[];
}

export interface BandCounts {
  covered: number;
  partial: number;
  gap: number;
}

export interface ExecutiveSummary {
  /** 0–100, weighted towards mandatory requirements. */
  fitScore: number;
  total: number;
  mandatory: number;
  desirable: number;
  counts: BandCounts;
  mandatoryCounts: BandCounts;
  weights: { mandatory: number; desirable: number };
  /** Verdict counts from the compliance profile; all zero when nothing is recorded. */
  compliance: VerdictCounts;
  /** True when at least one row carries a verdict (always false for the demo). */
  hasCompliance: boolean;
  /** Risk-ranked mandatory gaps: uncovered first, then pressure. */
  gaps: GapItem[];
  /**
   * False when the account has no evidence items at all: coverage is not
   * calculated, so the fit score and the gap list must not be shown.
   */
  hasEvidence: boolean;
  /** True when the project has no requirements yet. */
  empty: boolean;
}

/** Caller-supplied facts the summary cannot read from the rows. */
export interface SummaryOptions {
  /** Defaults to true: coverage is calculated unless the caller says otherwise. */
  hasEvidence?: boolean;
}

const EMPTY_MATCH: MatchResult = {
  score: 0,
  evidenceId: null,
  evidenceTitle: null,
  evidenceType: null,
  keywordScore: 0,
  categoryScore: 0,
  matchedTerms: [],
};

function scoreFor(coverage: Record<string, MatchResult>, id: string): MatchResult {
  return coverage[id] ?? EMPTY_MATCH;
}

function emptyCounts(): BandCounts {
  return { covered: 0, partial: 0, gap: 0 };
}

export function buildExecutiveSummary(
  requirements: SummaryRequirement[],
  coverage: Record<string, MatchResult>,
  now: Date = new Date(),
  compliance: Record<string, RequirementCompliance> = {},
  options: SummaryOptions = {},
): ExecutiveSummary {
  const hasEvidence = options.hasEvidence ?? true;
  const counts = emptyCounts();
  const mandatoryCounts = emptyCounts();
  let weightTotal = 0;
  let weightedScore = 0;
  let mandatory = 0;
  let desirable = 0;
  const candidates: Array<{ item: GapItem; index: number }> = [];

  requirements.forEach((requirement, index) => {
    const match = scoreFor(coverage, requirement.id);
    const band = coverageBand(match.score);
    counts[band] += 1;

    const weight =
      requirement.obligation === "Mandatory" ? MANDATORY_WEIGHT : DESIRABLE_WEIGHT;
    if (requirement.obligation === "Mandatory") mandatory += 1;
    else desirable += 1;
    weightTotal += weight;
    weightedScore += match.score * weight;

    if (requirement.obligation !== "Mandatory") return;
    mandatoryCounts[band] += 1;
    if (band === "covered") return;
    // With no evidence library there is nothing to rank: no gap list at all.
    // Rows that cannot be answered with company evidence are never gaps.
    if (!hasEvidence || !countsTowardGaps(requirement)) return;

    const deadline = deadlinePressure(
      requirement.deadlineIso,
      requirement.deadlineRaw,
      now,
    );
    const words = wordLimitPressure(requirement.wordLimit);
    const signals: string[] = [];
    if (band === "gap") signals.push("no evidence");
    else signals.push("weak match");
    if (deadline.label) signals.push(deadline.label);
    if (words.label) signals.push(words.label);

    candidates.push({
      index,
      item: {
        requirementId: requirement.id,
        ref: requirement.ref,
        quote: requirement.quote,
        category: requirement.category,
        obligation: "Mandatory",
        score: match.score,
        band,
        reason:
          band === "gap"
            ? "No evidence item covers this requirement."
            : `Only a weak match (${match.score}%)${match.evidenceTitle ? ` against “${match.evidenceTitle}”` : ""}.`,
        riskScore: 100 - match.score + deadline.points + words.points,
        deadlineLabel: deadline.label,
        deadline: requirement.deadlineIso ?? requirement.deadlineRaw ?? null,
        daysUntilDeadline: deadline.daysUntil,
        wordLimit: requirement.wordLimit,
        evidenceTitle: match.evidenceTitle,
        signals,
      },
    });
  });

  candidates.sort((a, b) => {
    // Uncovered before weak, always.
    if (a.item.band !== b.item.band) return a.item.band === "gap" ? -1 : 1;
    if (a.item.riskScore !== b.item.riskScore) return b.item.riskScore - a.item.riskScore;
    if (a.item.score !== b.item.score) return a.item.score - b.item.score;
    return a.index - b.index;
  });

  return {
    fitScore:
      weightTotal === 0 ? 0 : Math.max(0, Math.min(100, Math.round(weightedScore / weightTotal))),
    total: requirements.length,
    mandatory,
    desirable,
    counts,
    mandatoryCounts,
    weights: { mandatory: MANDATORY_WEIGHT, desirable: DESIRABLE_WEIGHT },
    compliance: countVerdicts(compliance),
    hasCompliance: Object.keys(compliance).length > 0,
    gaps: candidates.map((candidate) => candidate.item),
    hasEvidence,
    empty: requirements.length === 0,
  };
}
