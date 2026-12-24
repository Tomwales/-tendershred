/**
 * What a share link is allowed to show.
 *
 * Built by explicit field mapping rather than by handing the reader the project
 * record: the payload carries the tender's title, its fingerprints, the matrix
 * and the verdicts, and nothing else. No email, no account id, no other
 * projects, no source text, a reader with the link cannot learn who owns it or
 * what else they hold.
 */

import type { RequirementCompliance } from "~/lib/compliance/apply";
import { fingerprintMatrix, fingerprintSource } from "~/lib/fingerprint";
import type { MatchResult } from "~/lib/match";
import type { Category, Obligation, TriggerKeyword } from "~/lib/parser/types";
import type { Project, StoredRequirement } from "~/lib/store/types";
import type { ExecutiveSummary } from "~/lib/summary/summary";

/** Coverage as the matrix column shows it, no evidence ids, no library body. */
export interface SharedCoverage {
  score: number;
  evidenceTitle: string | null;
  evidenceType: string | null;
  matchedTerms: string[];
}

export interface SharedMatrixRow {
  id: string;
  ref: string;
  quote: string;
  category: Category;
  obligation: Obligation;
  wordLimit: number | null;
  page: number | null;
  section: string | null;
  /** Numbering the section heading carries ("2.3"), when it has one. */
  sectionNumber: string | null;
  line: number;
  /** True when the parser's dealbreaker table fired on this row's quote. */
  isDealbreaker: boolean;
  /** Which phrase fired, e.g. `Certification or standard: "ISO 27001"`. */
  dealbreakerReason: string | null;
  /** Trigger offsets into `quote`, so the reader's matrix tints them in place. */
  triggers: TriggerKeyword[];
  deadlineIso: string | null;
  deadlineRaw: string | null;
  coverage: SharedCoverage | null;
  compliance: RequirementCompliance | null;
}

export interface SharedView {
  projectName: string;
  createdAt: string;
  updatedAt: string;
  /** SHA-256 of the normalised tender text. */
  sourceFingerprint: string;
  /** SHA-256 of every matrix row. */
  matrixFingerprint: string;
  /** When this link stops working, ISO 8601. */
  expiresAt: string;
  requirements: SharedMatrixRow[];
  summary: ExecutiveSummary;
  /** True when at least one row carries a compliance verdict. */
  hasCompliance: boolean;
}

function sharedCoverage(match: MatchResult | undefined): SharedCoverage | null {
  if (!match) return null;
  return {
    score: match.score,
    evidenceTitle: match.evidenceTitle,
    evidenceType: match.evidenceType,
    matchedTerms: match.matchedTerms,
  };
}

export function buildSharedView(input: {
  project: Project;
  requirements: StoredRequirement[];
  coverage: Record<string, MatchResult>;
  compliance: Record<string, RequirementCompliance>;
  summary: ExecutiveSummary;
  expiresAt: string;
}): SharedView {
  const rows: SharedMatrixRow[] = input.requirements.map((requirement) => ({
    id: requirement.id,
    ref: requirement.ref,
    quote: requirement.quote,
    category: requirement.category,
    obligation: requirement.obligation,
    wordLimit: requirement.wordLimit,
    page: requirement.page,
    section: requirement.section,
    sectionNumber: requirement.sectionNumber ?? null,
    line: requirement.line,
    isDealbreaker: requirement.isDealbreaker === true,
    dealbreakerReason: requirement.dealbreakerReason ?? null,
    triggers: requirement.triggers ?? [],
    deadlineIso: requirement.deadlineIso,
    deadlineRaw: requirement.deadlineRaw,
    coverage: sharedCoverage(input.coverage[requirement.id]),
    compliance: input.compliance[requirement.id] ?? null,
  }));

  return {
    projectName: input.project.name,
    createdAt: input.project.createdAt,
    updatedAt: input.project.updatedAt,
    sourceFingerprint: fingerprintSource(input.project.sourceText),
    matrixFingerprint: fingerprintMatrix(input.requirements),
    expiresAt: input.expiresAt,
    requirements: rows,
    summary: input.summary,
    hasCompliance: rows.some((row) => row.compliance !== null),
  };
}
