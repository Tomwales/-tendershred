/**
 * The worked-example figures as plain data, and the token replacement that
 * keeps them out of typed copy. Copy strings carry tokens like
 * `{{requirements}}`; the routes fill them from the parse at request time.
 */

import type { ParseResult } from "~/lib/parser";

export interface KaruLiftFigures {
  pages: number;
  requirements: number;
  dealbreakers: number;
  mandatory: number;
  desirable: number;
  words: number;
  writingEffort: number;
}

/** The figures for any parse of the Karu tender text and its page count. */
export function karuFiguresFromParse(
  parsed: ParseResult,
  pages: number,
): KaruLiftFigures {
  return {
    pages,
    requirements: parsed.stats.requirements,
    dealbreakers: parsed.requirements.filter((row) => row.potentialDealbreaker)
      .length,
    mandatory: parsed.stats.byObligation.Mandatory,
    desirable: parsed.stats.byObligation.Desirable,
    words: parsed.stats.words,
    writingEffort: parsed.writingEffort.total,
  };
}

/** The figures as display strings (en-US thousands separators), keyed by token. */
export function karuFigureStrings(figures: KaruLiftFigures): Record<string, string> {
  const n = (value: number) => value.toLocaleString("en-US");
  return {
    pages: n(figures.pages),
    requirements: n(figures.requirements),
    dealbreakers: n(figures.dealbreakers),
    mandatory: n(figures.mandatory),
    desirable: n(figures.desirable),
    words: n(figures.words),
    writingEffort: n(figures.writingEffort),
  };
}

/** Replace `{{name}}` tokens in every string inside a value. */
export function fillKaruTokens<T>(value: T, strings: Record<string, string>): T {
  if (typeof value === "string") {
    return value.replace(/\{\{(\w+)\}\}/g, (match, key: string) =>
      key in strings ? strings[key] : match,
    ) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => fillKaruTokens(item, strings)) as unknown as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = fillKaruTokens(item, strings);
    }
    return out as T;
  }
  return value;
}
