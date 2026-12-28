/**
 * One canonical model for the binary exports, so the Excel workbook and the
 * Word response skeleton always say the same thing as the Markdown outline.
 *
 * Everything here is a pure function of the export input: the same project
 * always produces the same rows, the same order and the same fingerprints.
 */

import type { RequirementCompliance } from "~/lib/compliance/apply";
import {
  fingerprintMatrix,
  fingerprintSource,
  normaliseQuote,
  normaliseSourceText,
} from "~/lib/fingerprint";
import { COVER_THRESHOLD } from "~/lib/match";
import { locationLabel, sourceLabel } from "~/lib/parser/provenance";
import { correctionLines, reviewCountsLine } from "~/lib/review/apply";
import type { EffectiveRequirement, ReviewCounts, ReviewSummary } from "~/lib/review/types";
import { COVERED_THRESHOLD } from "~/lib/summary/summary";
import type { OutlineInput } from "~/lib/summary/outline";

/** The order the response skeleton groups requirements in. */
export const CATEGORY_ORDER = ["Technical", "Commercial", "Legal", "Experience"] as const;

/** The three values the Compliance Status dropdown offers. */
export const COMPLIANCE_STATUSES = ["Compliant", "Partial", "Non-Compliant"] as const;
export type ComplianceStatus = (typeof COMPLIANCE_STATUSES)[number];

const VERDICT_LABEL: Record<RequirementCompliance["verdict"], string> = {
  met: "Met",
  expiring_soon: "Expiring soon",
  expired: "Expired",
  not_met: "Not met",
  needs_answer: "Needs answer",
};

/** The honesty paragraph from the spec. Never soften it. */
export const COMPLIANCE_NOTE =
  'A "Met" means you told us you hold this, with the reference and expiry you entered. We do ' +
  "not verify certificates with the issuer. A wrong fact produces a wrong verdict: the matrix " +
  "quotes the tender, it does not audit you.";

export const FINGERPRINT_NOTE =
  "Same document, same matrix: the source hash covers the tender text with line breaks, repeated " +
  "spaces, curly quotes and dashes folded to one canonical form; the matrix hash covers every " +
  "row's reference, verbatim quote, category, obligation, word limit, deadline and source " +
  "location, plus, for a row a reviewer corrected, its review status, requirement type, actor, " +
  "response type and risk flag. Re-hash the document and the matrix and compare: a different " +
  "hash means this matrix was not built from that text, or a reviewer has changed it.";

const DASH = "·";

/** One matrix row, as both exports see it. */
export interface ExportRow {
  ref: string;
  category: string;
  obligation: string;
  /** The verbatim quote, byte-identical to the tender. */
  quote: string;
  /** `Page 12 · Sec 2.3 (Line 45)`. */
  source: string;
  /** `page 12 · 4. Evaluation criteria · line 340`. */
  location: string;
  /** Section heading, or null when the row carries none. */
  section: string | null;
  wordLimit: number | null;
  deadline: string | null;
  potentialDealbreaker: boolean;
  potentialDealbreakerReason: string | null;
  /** Evidence coverage, 0–100. */
  coverageScore: number;
  /** The three-value dropdown, prefilled from the coverage band. */
  complianceStatus: ComplianceStatus;
  /** Verdict against the account's compliance profile. */
  verdict: string;
  factLabel: string | null;
  reference: string | null;
  expiresAt: string | null;
  /** True when the quote was found again in the hashed source text. */
  inSource: boolean;
}

export interface ExportGroup {
  category: string;
  rows: ExportRow[];
}

export interface ExportModel {
  projectName: string;
  generatedAt: Date;
  /** `2025-03-01 09:30 UTC`. */
  generatedAtLabel: string;
  sourceFingerprint: string;
  matrixFingerprint: string;
  rows: ExportRow[];
  /** Only categories that hold rows, in the fixed order. */
  groups: ExportGroup[];
  hasCompliance: boolean;
  mandatory: number;
  desirable: number;
  dealbreakers: number;
  /** Review corrections carried into the export; null when nothing was corrected. */
  review: ExportReview | null;
}

/** What the exports print about a reviewer's corrections. */
export interface ExportReview {
  counts: ReviewCounts;
  /** `2 accepted · 1 rejected · 40 unreviewed`. */
  progress: string;
  /** One line per correction: ref, action, what changed, the note. */
  lines: string[];
  /** Rows a reviewer took out of the matrix, verbatim quote kept. */
  excluded: Array<{ ref: string; how: string; quote: string }>;
}

function buildExportReview(
  summary: ReviewSummary | undefined,
  rows: readonly EffectiveRequirement[],
): ExportReview | null {
  if (!summary || summary.corrections.length === 0) return null;
  return {
    counts: summary.counts,
    progress: reviewCountsLine(summary.counts),
    lines: correctionLines({ rows, excluded: summary.excluded, corrections: summary.corrections }),
    excluded: summary.excluded.map((row) => ({
      ref: row.ref,
      how: row.mergedInto ? "merged into another row" : "rejected",
      quote: row.quote,
    })),
  };
}

function timestamp(date: Date): string {
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

function statusFor(score: number): ComplianceStatus {
  if (score >= COVERED_THRESHOLD) return "Compliant";
  if (score >= COVER_THRESHOLD) return "Partial";
  return "Non-Compliant";
}

export function buildExportModel(input: OutlineInput): ExportModel {
  const { projectName, sourceText, requirements, coverage, generatedAt } = input;
  const compliance = input.compliance ?? {};
  const normalisedSource = normaliseSourceText(sourceText);

  const rows: ExportRow[] = requirements.map((requirement) => {
    const match = coverage[requirement.id];
    const verdict = compliance[requirement.id];
    const score = match?.score ?? 0;
    return {
      ref: requirement.ref,
      category: requirement.category,
      obligation: requirement.obligation,
      quote: requirement.quote,
      source: sourceLabel(requirement),
      location: locationLabel(requirement),
      section: requirement.section ?? null,
      wordLimit: requirement.wordLimit,
      deadline: requirement.deadlineIso ?? requirement.deadlineRaw ?? null,
      potentialDealbreaker: requirement.potentialDealbreaker === true,
      potentialDealbreakerReason: requirement.potentialDealbreakerReason ?? null,
      coverageScore: score,
      complianceStatus: statusFor(score),
      verdict: verdict ? VERDICT_LABEL[verdict.verdict] : "Needs answer",
      factLabel: verdict?.factLabel ?? null,
      reference: verdict?.reference ?? null,
      expiresAt: verdict?.expiresAt ?? null,
      inSource: normalisedSource.includes(normaliseQuote(requirement.quote)),
    };
  });

  const groups: ExportGroup[] = CATEGORY_ORDER.map((category) => ({
    category,
    rows: rows.filter((row) => row.category === category),
  })).filter((group) => group.rows.length > 0);

  // A category the parser can invent that is not in the fixed order still ships.
  const known = new Set<string>(CATEGORY_ORDER);
  const extra = rows.filter((row) => !known.has(row.category));
  if (extra.length > 0) {
    const byCategory = new Map<string, ExportRow[]>();
    for (const row of extra) {
      const bucket = byCategory.get(row.category);
      if (bucket) bucket.push(row);
      else byCategory.set(row.category, [row]);
    }
    for (const [category, categoryRows] of byCategory) groups.push({ category, rows: categoryRows });
  }

  return {
    projectName,
    generatedAt,
    generatedAtLabel: timestamp(generatedAt),
    sourceFingerprint: fingerprintSource(sourceText),
    matrixFingerprint: fingerprintMatrix(requirements),
    rows,
    groups,
    hasCompliance: Object.keys(compliance).length > 0,
    mandatory: requirements.filter((requirement) => requirement.obligation === "Mandatory").length,
    desirable: requirements.filter((requirement) => requirement.obligation === "Desirable").length,
    dealbreakers: requirements.filter((requirement) => requirement.potentialDealbreaker === true).length,
    review: buildExportReview(input.review, rows as EffectiveRequirement[]),
  };
}

/** `·` when a value was not recorded, so no cell is silently blank. */
export function orDash(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return DASH;
  const text = String(value).trim();
  return text.length > 0 ? text : DASH;
}

/** File name safe for any OS: lowercase, hyphenated, dated. */
function slug(projectName: string): string {
  return (
    projectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "tender"
  );
}

export function xlsxFileName(projectName: string, generatedAt: Date): string {
  return `tendershred-bid-ready-matrix-${slug(projectName)}-${generatedAt.toISOString().slice(0, 10)}.xlsx`;
}

export function docxFileName(projectName: string, generatedAt: Date): string {
  return `tendershred-response-skeleton-${slug(projectName)}-${generatedAt.toISOString().slice(0, 10)}.docx`;
}
