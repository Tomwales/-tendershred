/**
 * Where a quote sits in the document it came from.
 *
 * A requirement is only auditable if a reader can find it again: page (for a
 * PDF, whose text layer is extracted page by page), section heading, and line.
 * All of it is recorded at parse time and travels with the row.
 */

/** Start of one PDF page inside the cleaned text, as a 1-based line number. */
export interface PageSpan {
  /** 1-based page number in the uploaded document. */
  page: number;
  /** 1-based line in the cleaned text where that page's first line sits. */
  startLine: number;
}

/**
 * The page a given source line falls on, or null when the document has no
 * pages (a pasted tender, a DOCX, a TXT). Spans must be in ascending order.
 */
export function pageForLine(spans: PageSpan[] | undefined, line: number): number | null {
  if (!spans || spans.length === 0) return null;
  let page: number | null = null;
  for (const span of spans) {
    if (span.startLine > line) break;
    page = span.page;
  }
  return page;
}

/**
 * The numbering a section heading carries, or null when it has none.
 * "2.3 Scope of Requirements" → "2.3", "SECTION 5: Pricing" → "5",
 * "Scope of Requirements" → null.
 */
export function sectionNumber(heading: string | null | undefined): string | null {
  if (!heading) return null;
  const match = /^(?:section\s+)?(\d{1,2}(?:\.\d{1,2})*)\b/i.exec(heading.trim());
  return match ? match[1] : null;
}

/**
 * The SOURCE label the matrix shows: "Page 12 · Sec 2.3 (Line 45)".
 *
 * Degrades one part at a time, so a row is never labelled with something the
 * document does not have: no page → "Sec 2.3 (Line 45)"; no numbering →
 * "Page 12 · Scope of Requirements (Line 45)".
 */
export function sourceLabel(location: {
  page?: number | null;
  section?: string | null;
  sectionNumber?: string | null;
  line?: number | null;
}): string {
  const parts: string[] = [];
  if (typeof location.page === "number" && location.page > 0) parts.push(`Page ${location.page}`);
  if (location.sectionNumber) parts.push(`Sec ${location.sectionNumber}`);
  else if (location.section) parts.push(location.section);

  const hasLine = typeof location.line === "number" && location.line > 0;
  const line = hasLine ? ` (Line ${location.line})` : "";
  if (parts.length === 0) return hasLine ? `Line ${location.line}` : "Location not recorded";
  return `${parts.join(" · ")}${line}`;
}

/** "page 12 · 4. Evaluation criteria · line 340", only the parts we know. */
export function locationLabel(location: {
  page?: number | null;
  section?: string | null;
  line?: number | null;
}): string {
  const parts: string[] = [];
  if (typeof location.page === "number" && location.page > 0) parts.push(`page ${location.page}`);
  if (location.section) parts.push(location.section);
  if (typeof location.line === "number" && location.line > 0) parts.push(`line ${location.line}`);
  return parts.length > 0 ? parts.join(" · ") : "location not recorded";
}
