/**
 * Applying the verdict engine to a whole saved matrix.
 *
 * Pure: no I/O, no clock, no network. `evaluateRequirement` decides each row;
 * this module only joins the verdict back to the fact that produced it, counts
 * the verdicts, and works out which projects a fact's expiry puts at risk.
 *
 * Nothing here invents a verdict: a row with no stored fact stays
 * `needs_answer`, and the demo (which has no profile) never calls this at all.
 */

import { factLabel } from "./catalogue";
import { evaluateRequirement } from "./evaluate";
import type { Today } from "./evaluate";
import { matchFactType } from "./match";
import { VERDICTS } from "./types";
import type { ComplianceFact, FactType, Verdict } from "./types";

/** What the matrix column and the export appendix need about one row. */
export interface RequirementCompliance {
  verdict: Verdict;
  factType: FactType | null;
  /** Catalogue label, or null when no fact in the catalogue covers the quote. */
  factLabel: string | null;
  /** The fact's own value, e.g. "£5m", what the account holder recorded. */
  factValue: string | null;
  /** Issuer / policy / certificate number the account holder entered. */
  reference: string | null;
  /** ISO expiry on the fact; null when the fact does not expire or is missing. */
  expiresAt: string | null;
  /** True when the fact holds a real uploaded document (not just a typed name). */
  evidenceAttached: boolean;
  /** The typed evidence file name, the fallback when nothing is uploaded. */
  evidenceName: string | null;
  /** One plain sentence from the engine, shown as-is. */
  reason: string;
}

export interface VerdictCounts {
  met: number;
  expiring_soon: number;
  expired: number;
  not_met: number;
  needs_answer: number;
}

export function emptyVerdictCounts(): VerdictCounts {
  return { met: 0, expiring_soon: 0, expired: 0, not_met: 0, needs_answer: 0 };
}

/** The minimum a requirement must expose to be evaluated. */
export interface ComplianceRequirement {
  id: string;
  quote: string;
}

/** Verdict for every requirement in the matrix, keyed by requirement id. */
export function evaluateProject(
  requirements: readonly ComplianceRequirement[],
  facts: readonly ComplianceFact[],
  today: Today,
): Record<string, RequirementCompliance> {
  const result: Record<string, RequirementCompliance> = {};

  for (const requirement of requirements) {
    const verdict = evaluateRequirement({ quote: requirement.quote }, facts, today);
    const factType = verdict.factType ?? null;
    const fact =
      (verdict.factId ? facts.find((candidate) => candidate.id === verdict.factId) : null) ??
      (factType ? (facts.find((candidate) => candidate.type === factType) ?? null) : null);

    result[requirement.id] = {
      verdict: verdict.verdict,
      factType,
      factLabel: factType ? factLabel(factType) : null,
      factValue: fact?.value?.trim() || null,
      reference: fact?.reference?.trim() || null,
      expiresAt: fact?.expiresAt ?? null,
      evidenceAttached: Boolean(fact?.evidenceKey),
      evidenceName: fact?.evidenceName?.trim() || null,
      reason: verdict.reason,
    };
  }

  return result;
}

/** Counts per verdict across the whole matrix. Always all five keys. */
export function countVerdicts(
  compliance: Record<string, RequirementCompliance> | undefined,
): VerdictCounts {
  const counts = emptyVerdictCounts();
  if (!compliance) return counts;
  for (const entry of Object.values(compliance)) {
    if ((VERDICTS as readonly string[]).includes(entry.verdict)) counts[entry.verdict] += 1;
  }
  return counts;
}

/** True when this quote is a requirement that the given fact type answers. */
export function requirementDependsOn(quote: string, type: FactType): boolean {
  return matchFactType(quote) === type;
}

export interface ProjectQuotes {
  id: string;
  name: string;
  quotes: readonly string[];
}

export interface DependentProject {
  id: string;
  name: string;
  /** How many of the project's requirements this fact type answers. */
  requirementCount: number;
}

/**
 * The projects whose requirements depend on one fact type, newest-agnostic and
 * in the order given. A project with no matching requirement is left out.
 */
export function projectsDependingOn(
  projects: readonly ProjectQuotes[],
  type: FactType,
): DependentProject[] {
  const dependent: DependentProject[] = [];
  for (const project of projects) {
    const count = project.quotes.filter((quote) => requirementDependsOn(quote, type)).length;
    if (count > 0) {
      dependent.push({ id: project.id, name: project.name, requirementCount: count });
    }
  }
  return dependent;
}
