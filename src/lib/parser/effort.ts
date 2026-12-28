/**
 * Total writing effort implied by a matrix.
 *
 * Deterministic arithmetic, nothing else, and it counts narrative responses
 * only. A row that asks for prose (a narrative response) contributes its stated
 * word limit, or a flat estimate when it states none and is mandatory.
 * Evidence-only, administrative, contractual, buyer, evaluation, deadline and
 * exemption rows are excluded: nobody writes a response to them.
 *
 * The estimate is labelled as an estimate wherever it is shown, and
 * `estimatedCount` says how many rows it covers so a reader can judge it.
 */

import type { Obligation, RequirementType, ResponseType, WritingEffort } from "./types";

/** Words assumed for one mandatory narrative response that states no limit. */
export const ESTIMATED_WORDS_PER_REQUIREMENT = 250;

/** The part of a requirement the effort estimate reads. */
export interface EffortRequirement {
  wordLimit?: number | null;
  obligation: Obligation;
  /** What kind of requirement the row is; absent on rows saved before typing. */
  requirementType?: RequirementType;
  /** Narrative, evidence or none; absent on rows saved before typing. */
  responseType?: ResponseType;
}

/**
 * True when the row is a narrative response, the only kind a person writes
 * prose for. Rows saved before requirement typing carry neither field and fall
 * back to the old rule: a mandatory row with no stated limit was assumed to be
 * a written answer.
 */
export function isNarrativeRequirement(requirement: EffortRequirement): boolean {
  if (requirement.requirementType !== undefined || requirement.responseType !== undefined) {
    if (requirement.responseType !== undefined) return requirement.responseType === "narrative";
    return requirement.requirementType === "narrative response";
  }
  return requirement.obligation === "Mandatory";
}

export function estimateWritingEffort(
  requirements: readonly EffortRequirement[],
): WritingEffort {
  let stated = 0;
  let estimatedCount = 0;

  for (const requirement of requirements) {
    if (!isNarrativeRequirement(requirement)) continue;
    const limit = requirement.wordLimit;
    if (typeof limit === "number" && limit > 0) {
      stated += limit;
      continue;
    }
    if (requirement.obligation === "Mandatory") estimatedCount += 1;
  }

  const estimated = estimatedCount * ESTIMATED_WORDS_PER_REQUIREMENT;
  return { stated, estimated, estimatedCount, total: stated + estimated };
}

/** 12345 → "12,345", without depending on the machine locale. */
export function formatWords(words: number): string {
  return Math.round(words)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
