/**
 * Deterministic evidence matching. No LLM, no embeddings, no network.
 *
 *   import { scoreRequirements } from "~/lib/match";
 *   const results = scoreRequirements(requirements, evidence);
 */

export { COVER_THRESHOLD, scoreRequirement, scoreRequirements } from "./score";
export { normaliseToken, tokenize, tokenSequence } from "./tokenize";
export type { EvidenceLike, MatchResult, RequirementLike } from "./types";
