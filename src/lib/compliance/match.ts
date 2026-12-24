/**
 * Keyword matcher: which fact type, if any, claims a requirement.
 *
 * Case-insensitive, word-boundary, and tolerant of the ways tenders space and
 * hyphenate the same phrase ("Professional-Indemnity", "ISO/IEC 27001").
 * Catalogue order decides ties: the first entry with a hit wins.
 */

import { FACT_CATALOGUE } from "./catalogue";
import type { FactType } from "./types";

/** Escape everything a regex would read as syntax, then loosen the separators. */
function keywordSource(keyword: string): string {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return escaped
    .replace(/\s+/g, "[\\s\\-]+")
    .replace(/\//g, "[\\/\\s\\-]+");
}

/** Build the matcher for one keyword. Boundaries are alphanumeric, not `\b`. */
export function keywordPattern(keyword: string): RegExp {
  return new RegExp(`(?<![a-z0-9])${keywordSource(keyword.toLowerCase())}(?![a-z0-9])`, "i");
}

const PATTERNS: { type: FactType; keyword: string; pattern: RegExp }[] = FACT_CATALOGUE.flatMap(
  (entry) =>
    entry.keywords.map((keyword) => ({
      type: entry.type,
      keyword,
      pattern: keywordPattern(keyword),
    })),
);

/** The keyword that claims `text` for a fact type, or null when none does. */
export function matchKeyword(text: string): { type: FactType; keyword: string } | null {
  const haystack = text.replace(/\s+/g, " ");
  for (const entry of PATTERNS) {
    if (entry.pattern.test(haystack)) return { type: entry.type, keyword: entry.keyword };
  }
  return null;
}

/** Rule 1 of the verdict engine. No match means `needs_answer`. */
export function matchFactType(text: string): FactType | null {
  return matchKeyword(text)?.type ?? null;
}
