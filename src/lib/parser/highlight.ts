/**
 * Turning stored trigger offsets into display segments.
 *
 * The quote is the evidence: it must stay byte-identical for export and copy.
 * So highlighting never rewrites it, it only cuts the quote at the offsets the
 * parser recorded, and the segments joined back together are the original
 * string, character for character.
 *
 * Two tints: trigger words that make a sentence a requirement ("shall", "must",
 * "mandatory") and limits or dates a bid has to hit ("minimum", "at least",
 * "by 12 March 2025", "within 14 days").
 */

import type { TriggerKeyword } from "./types";

/** `trigger` = the wording that creates the obligation; `limit` = a bound or a date. */
export type HighlightKind = "trigger" | "limit";

export interface HighlightSegment {
  text: string;
  /** null for the untouched stretches between highlighted phrases. */
  kind: HighlightKind | null;
}

/** Limits and dates are tinted amber; obligation words stay emerald. */
const LIMIT_PHRASES = new Set(["minimum", "maximum", "no more than", "at least"]);

export function classifyTrigger(phrase: string): HighlightKind {
  const normalised = phrase.replace(/\s+/g, " ").trim().toLowerCase();
  if (LIMIT_PHRASES.has(normalised)) return "limit";
  if (normalised.startsWith("by ")) return "limit";
  if (normalised.startsWith("within ")) return "limit";
  if (/\d/.test(normalised)) return "limit";
  return "trigger";
}

/**
 * Cut `quote` at the trigger offsets. Offsets that fall outside the quote or
 * overlap an earlier one are dropped rather than allowed to corrupt the text.
 */
export function highlightSegments(
  quote: string,
  triggers: readonly TriggerKeyword[] = [],
): HighlightSegment[] {
  if (quote.length === 0) return [];

  const usable = triggers
    .filter(
      (trigger) =>
        Number.isInteger(trigger.start) &&
        Number.isInteger(trigger.end) &&
        trigger.start >= 0 &&
        trigger.end <= quote.length &&
        trigger.end > trigger.start,
    )
    .slice()
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const segments: HighlightSegment[] = [];
  let cursor = 0;

  for (const trigger of usable) {
    if (trigger.start < cursor) continue;
    if (trigger.start > cursor) {
      segments.push({ text: quote.slice(cursor, trigger.start), kind: null });
    }
    segments.push({
      text: quote.slice(trigger.start, trigger.end),
      kind: classifyTrigger(trigger.phrase),
    });
    cursor = trigger.end;
  }

  if (cursor < quote.length) segments.push({ text: quote.slice(cursor), kind: null });
  return segments;
}

/** The segments' text joined back together, always the original quote. */
export function joinSegments(segments: readonly HighlightSegment[]): string {
  return segments.map((segment) => segment.text).join("");
}
