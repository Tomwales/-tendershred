/**
 * Fingerprints: "same document, same matrix", checkable.
 *
 * Two SHA-256 hashes are printed in the export header and on the project view:
 *
 *   - the **source** fingerprint, over the tender text with layout removed
 *     (line breaks, runs of spaces, curly quotes and dashes folded to one
 *     canonical form) so a re-wrapped or re-exported copy of the same document
 *     still hashes the same;
 *   - the **matrix** fingerprint, over every row's reference, verbatim quote,
 *     category, obligation, word limit, deadline and source location.
 *
 * Neither depends on the clock, the evidence library or the account, so a
 * reader can re-hash the document and the matrix and compare. Pure functions,
 * no network, no randomness.
 */

import { sha256Hex } from "./sha256";

/** One matrix row as the fingerprint sees it. */
export interface FingerprintRow {
  ref: string;
  quote: string;
  category: string;
  obligation: string;
  wordLimit?: number | null;
  deadlineIso?: string | null;
  deadlineRaw?: string | null;
  page?: number | null;
  section?: string | null;
  line?: number | null;
}

/**
 * Canonical form of a tender document: wording kept, layout discarded.
 * Everything the parser is indifferent to, CRLF, hard wraps, repeated spaces,
 * smart quotes, en/em dashes, is folded so the same document always matches.
 */
export function normaliseSourceText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[\u2018\u2019\u201a\u201b]/g, "'")
    .replace(/[\u201c\u201d\u201e\u201f]/g, '"')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, "-")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Canonical form of one quote: whitespace collapsed, wording untouched. */
export function normaliseQuote(quote: string): string {
  return quote.replace(/\s+/g, " ").trim();
}

/** SHA-256 of the normalised source text. */
export function fingerprintSource(text: string): string {
  return sha256Hex(normaliseSourceText(text));
}

function cell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(/[\t\n\r]+/g, " ");
}

/** The exact text hashed for the matrix: one tab-separated line per row. */
export function matrixCanonicalText(rows: FingerprintRow[]): string {
  return rows
    .map((row) =>
      [
        cell(row.ref),
        normaliseQuote(row.quote),
        cell(row.category),
        cell(row.obligation),
        cell(row.wordLimit),
        cell(row.deadlineIso),
        cell(row.deadlineRaw),
        cell(row.page),
        cell(row.section),
        cell(row.line),
      ].join("\t"),
    )
    .join("\n");
}

/** SHA-256 of every row in the matrix, in document order. */
export function fingerprintMatrix(rows: FingerprintRow[]): string {
  return sha256Hex(matrixCanonicalText(rows));
}
