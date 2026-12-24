/**
 * Total writing effort implied by a matrix.
 *
 * Deterministic arithmetic, nothing else: stated word limits are added up, and
 * every open-ended mandatory requirement, one with no stated limit, adds a
 * flat estimate. The estimate is labelled as an estimate wherever it is shown,
 * and `estimatedCount` says how many rows it covers so a reader can judge it.
 */

import type { Obligation, WritingEffort } from "./types";

/** Words assumed for one mandatory requirement that states no limit. */
export const ESTIMATED_WORDS_PER_REQUIREMENT = 250;

/** The part of a requirement the effort estimate reads. */
export interface EffortRequirement {
  wordLimit?: number | null;
  obligation: Obligation;
}

export function estimateWritingEffort(
  requirements: readonly EffortRequirement[],
): WritingEffort {
  let stated = 0;
  let estimatedCount = 0;

  for (const requirement of requirements) {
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

/** 12345 → "12,345", without depending on the machine's locale. */
export function formatWords(words: number): string {
  return Math.round(words)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
