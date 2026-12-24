/**
 * TenderShred deterministic tender parser.
 *
 * Raw tender/RFP text in → structured, scored-ready compliance matrix out.
 * No LLM calls, no vector search, no network: every rule below is inspectable
 * code and every output is reproducible for the same input.
 */

import { classify, detectRequirement } from "./detect";
import { estimateWritingEffort } from "./effort";
import { extractDeadline, extractWordLimit } from "./extract";
import { pageForLine, sectionNumber, sourceLabel } from "./provenance";
import type { PageSpan } from "./provenance";
import { segmentText } from "./segments";
import { detectDealbreaker, extractTriggers } from "./signals";
import type { Category, Obligation, ParseResult, ParseStats, ParsedRequirement } from "./types";
import { CATEGORIES, OBLIGATIONS } from "./types";

export * from "./types";
export type { PageSpan } from "./provenance";
export { pageForLine, locationLabel, sectionNumber, sourceLabel } from "./provenance";
export { detectRequirement, classify, isSubmissionDeadline } from "./detect";
export { extractDeadline, extractWordLimit } from "./extract";
export {
  DEALBREAKER_RULES,
  detectDealbreaker,
  extractTriggers,
} from "./signals";
export type { Dealbreaker, DealbreakerRule } from "./signals";
export {
  ESTIMATED_WORDS_PER_REQUIREMENT,
  estimateWritingEffort,
  formatWords,
} from "./effort";
export type { EffortRequirement } from "./effort";
export { segmentText, splitSentences, stripListMarker, sectionHeading } from "./segments";
export { classifyTrigger, highlightSegments, joinSegments } from "./highlight";
export type { HighlightKind, HighlightSegment } from "./highlight";

/** Hard ceiling so a pasted novel can't stall the server. */
export const MAX_INPUT_CHARS = 200_000;
/**
 * Safety ceiling on extracted requirements. A 93-page works tender yields
 * roughly 550, so this is headroom rather than a working limit, but if a
 * document does hit it, the result says so instead of quietly dropping rows.
 */
export const MAX_REQUIREMENTS = 2000;

export interface ParseOptions {
  maxRequirements?: number;
  /**
   * Where each page of the uploaded document starts in the text being parsed.
   * Supplied by extraction for a PDF; omitted for pasted text and for formats
   * that carry no page numbers, which leaves `page` null on every row.
   */
  pageSpans?: PageSpan[];
}

function normaliseForDedupe(quote: string): string {
  return quote.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function emptyStats(): ParseStats {
  return {
    characters: 0,
    words: 0,
    sentencesScanned: 0,
    requirements: 0,
    byCategory: { Technical: 0, Commercial: 0, Legal: 0, Experience: 0 },
    byObligation: { Mandatory: 0, Desirable: 0 },
    withWordLimit: 0,
    withDeadline: 0,
  };
}

/**
 * Parse raw tender text into a compliance matrix.
 * Pure function: same input always yields the same output.
 */
export function parseTender(rawText: string, options: ParseOptions = {}): ParseResult {
  const notes: string[] = [];
  const maxRequirements = options.maxRequirements ?? MAX_REQUIREMENTS;

  const input = typeof rawText === "string" ? rawText : "";
  const text = input.length > MAX_INPUT_CHARS ? input.slice(0, MAX_INPUT_CHARS) : input;
  if (text.length < input.length) {
    notes.push(`Input truncated to ${MAX_INPUT_CHARS.toLocaleString()} characters.`);
  }

  const segments = segmentText(text);
  const requirements: ParsedRequirement[] = [];
  const seen = new Set<string>();
  let found = 0;

  for (const segment of segments) {
    const detection = detectRequirement(segment.quote, segment.listItem);
    if (!detection.isRequirement || detection.obligation === null) continue;

    const dedupeKey = normaliseForDedupe(segment.quote);
    if (dedupeKey.length === 0 || seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    found += 1;

    // Past the ceiling we keep counting so the user is told what was dropped.
    if (requirements.length >= maxRequirements) continue;

    const { category } = classify(segment.quote);
    const page = pageForLine(options.pageSpans, segment.line);
    const numbering = sectionNumber(segment.section);
    const dealbreaker = detectDealbreaker(segment.quote);
    requirements.push({
      id: `REQ-${String(requirements.length + 1).padStart(3, "0")}`,
      quote: segment.quote,
      category,
      obligation: detection.obligation,
      wordLimit: extractWordLimit(segment.quote),
      deadline: extractDeadline(segment.quote),
      line: segment.line,
      page,
      section: segment.section,
      sectionNumber: numbering,
      sourceLabel: sourceLabel({
        page,
        section: segment.section,
        sectionNumber: numbering,
        line: segment.line,
      }),
      isDealbreaker: dealbreaker.isDealbreaker,
      dealbreakerReason: dealbreaker.reason,
      triggers: extractTriggers(segment.quote),
      markers: detection.markers,
    });
  }

  const capped = found > requirements.length;
  if (capped) {
    notes.push(
      `Showing the first ${requirements.length.toLocaleString()} of ${found.toLocaleString()} requirements found; ${(found - requirements.length).toLocaleString()} not shown. Split the tender into sections to see them all.`,
    );
  }

  const stats = emptyStats();
  stats.characters = text.length;
  stats.words = text.split(/\s+/).filter(Boolean).length;
  stats.sentencesScanned = segments.length;
  stats.requirements = requirements.length;

  for (const req of requirements) {
    stats.byCategory[req.category as Category] += 1;
    stats.byObligation[req.obligation as Obligation] += 1;
    if (req.wordLimit !== null) stats.withWordLimit += 1;
    if (req.deadline !== null) stats.withDeadline += 1;
  }

  if (requirements.length === 0 && text.trim().length > 0) {
    notes.push("No requirement language found: look for \"shall\", \"must\" or \"should\".");
  }

  return { requirements, stats, writingEffort: estimateWritingEffort(requirements), notes, capped, totalFound: found };
}

/** Convenience re-exports so callers can iterate the fixed vocabularies. */
export { CATEGORIES, OBLIGATIONS };
