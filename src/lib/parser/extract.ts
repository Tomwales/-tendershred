/**
 * Deterministic extraction of the two numeric/date attributes of a requirement:
 * word limits and deadlines.
 */

import type { Deadline } from "./types";

const MONTHS: Record<string, number> = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const WORD_LIMIT_PATTERNS: RegExp[] = [
  /\b(?:no\s+more\s+than|not\s+more\s+than|not\s+(?:to\s+)?exceed(?:ing)?|maximum(?:\s+of)?|max\.?|limit\s+of|up\s+to|within)\s+([\d][\d,]{0,6})\s+words?\b/i,
  /\b([\d][\d,]{0,6})\s+words?\s+(?:or\s+(?:fewer|less)|maximum|max\.?|limit)\b/i,
  /\bword\s+limit(?:\s+(?:of|is))?\s*:?\s*([\d][\d,]{0,6})\b/i,
  /\b([\d][\d,]{0,6})[\s-]*word\s+limit\b/i,
  // "in 500 words or so", "(500 words maximum)", "500 words in total"
  /\b([\d][\d,]{0,6})\s+words?\b(?=[^.!?]*\b(?:maximum|max|limit|or\s+less|or\s+fewer|only)\b)/i,
];

function toInt(raw: string): number {
  return Number.parseInt(raw.replace(/,/g, ""), 10);
}

/** Smallest stated word limit in the sentence, or null. */
export function extractWordLimit(sentence: string): number | null {
  const found: number[] = [];
  for (const re of WORD_LIMIT_PATTERNS) {
    for (const m of sentence.matchAll(new RegExp(re.source, `${re.flags}g`))) {
      const n = toInt(m[1]);
      if (Number.isFinite(n) && n > 0 && n <= 100_000) found.push(n);
    }
  }
  if (found.length === 0) return null;
  return Math.min(...found);
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function isoFrom(y: number, m: number, d: number): string | null {
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return `${y}-${pad(m)}-${pad(d)}`;
}

const DAY = String.raw`(\d{1,2})(?:st|nd|rd|th)?`;
const MONTH_NAME = String.raw`(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)`;

const DATE_PATTERNS: {
  re: RegExp;
  build: (m: RegExpExecArray) => { iso: string | null };
}[] = [
  // 2025-03-31
  {
    re: /\b(\d{4})-(\d{2})-(\d{2})\b/,
    build: (m) => ({ iso: isoFrom(+m[1], +m[2], +m[3]) }),
  },
  // 31/03/2025, 31.03.2025, 31-03-25 (day first, UK public sector convention)
  {
    re: /\b(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})\b/,
    build: (m) => {
      const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
      return { iso: isoFrom(year, +m[2], +m[1]) };
    },
  },
  // 12 March 2025 / 12th March 2025 / 12th of March, 2025
  {
    re: new RegExp(String.raw`\b${DAY}\s+(?:of\s+)?${MONTH_NAME}\s*,?\s*(\d{4})\b`, "i"),
    build: (m) => ({ iso: isoFrom(+m[3], MONTHS[m[2].toLowerCase()] ?? 0, +m[1]) }),
  },
  // March 12, 2025 / March 12th 2025
  {
    re: new RegExp(String.raw`\b${MONTH_NAME}\s+${DAY}\s*,?\s*(\d{4})\b`, "i"),
    build: (m) => ({ iso: isoFrom(+m[3], MONTHS[m[1].toLowerCase()] ?? 0, +m[2]) }),
  },
];

/** Dates with no year stated: the day is useful, the ISO date is not knowable. */
const PARTIAL_DATE_PATTERNS: RegExp[] = [
  // 1st September (year given elsewhere, e.g. in a header)
  new RegExp(String.raw`\b${DAY}\s+(?:of\s+)?${MONTH_NAME}\b`, "i"),
  // September 2021, a month is still a deadline
  new RegExp(String.raw`\b${MONTH_NAME}\s+(\d{4})\b`, "i"),
];

// Relative deadlines carry meaning even without a calendar date.
const RELATIVE =
  /\bwithin\s+(\d{1,3})\s+(?:working\s+|business\s+|calendar\s+)?(days?|weeks?|months?)\b/i;

/** First deadline phrase in the sentence, normalised to ISO when absolute. */
export function extractDeadline(sentence: string): Deadline | null {
  let best: { index: number; raw: string; iso: string | null } | null = null;

  for (const { re, build } of DATE_PATTERNS) {
    const m = re.exec(sentence);
    if (!m) continue;
    if (best && m.index >= best.index) continue;
    const { iso } = build(m);
    best = { index: m.index, raw: m[0], iso };
  }

  if (best) return { raw: best.raw, iso: best.iso };

  for (const re of PARTIAL_DATE_PATTERNS) {
    const m = re.exec(sentence);
    if (m) return { raw: m[0], iso: null };
  }

  const rel = RELATIVE.exec(sentence);
  if (rel) return { raw: rel[0], iso: null };

  return null;
}
