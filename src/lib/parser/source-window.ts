/**
 * Locating a requirement inside the raw source text.
 *
 * The split-screen viewer shows the tender as it was parsed and highlights the
 * requirement's verbatim quote in it. Nothing new is derived here: the quote,
 * the recorded line and (for a PDF) the page are all already on the row. This
 * module only works out which lines of the source to show and where in them the
 * quote sits, so the pane can scroll to it.
 *
 * Matching collapses whitespace and case but never rewrites the source: the
 * returned offsets point back into the original characters, so the highlighted
 * text is the document's own wording.
 */

import type { PageSpan } from "./provenance";

export interface SourceLine {
  /** 1-based line number in the source text. */
  number: number;
  text: string;
}

/** Where the quote sits, as inclusive character offsets into its lines. */
export interface SourceHighlight {
  startLine: number;
  startOffset: number;
  endLine: number;
  endOffset: number;
}

export interface SourceWindow {
  /** The lines the pane renders, in order. */
  lines: SourceLine[];
  /** 1-based line number of `lines[0]`. */
  firstLine: number;
  /** Total lines in the whole source text. */
  totalLines: number;
  /** The page these lines cover, when a page was asked for and spans had it. */
  page: number | null;
  /** The quote's position, or null when it could not be found in the window. */
  highlight: SourceHighlight | null;
  /** The line to scroll to: the quote's first line, else the recorded line. */
  anchorLine: number;
}

interface Normalised {
  /** Lowercased text with every whitespace run collapsed to one space. */
  text: string;
  /** For each character of `text`, its index in the text it came from. */
  map: number[];
}

/** Lowercase and collapse whitespace, keeping a map back to the originals. */
function normalise(text: string): Normalised {
  let out = "";
  const map: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index] as string;
    if (/\s/.test(character)) {
      // Leading whitespace and runs of it collapse to a single space.
      if (out.length === 0 || out.endsWith(" ")) continue;
      out += " ";
      map.push(index);
      continue;
    }
    out += character.toLowerCase();
    map.push(index);
  }
  if (out.endsWith(" ")) {
    out = out.slice(0, -1);
    map.pop();
  }
  return { text: out, map };
}

/** The line a character index falls on, given each line's start index. */
function lineAt(lineStarts: number[], charIndex: number): number {
  let low = 0;
  let high = lineStarts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((lineStarts[middle] as number) <= charIndex) low = middle;
    else high = middle - 1;
  }
  return low;
}

/**
 * Find `needle` in the haystack, preferring the occurrence nearest `nearLine`.
 * Returns character indices into the joined text, or null.
 */
function findNearest(
  haystack: Normalised,
  needle: string,
  nearLine: number | null,
  lineOf: (charIndex: number) => number,
): { start: number; end: number } | null {
  if (needle.length === 0) return null;
  let best: { start: number; end: number } | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  let from = 0;
  for (;;) {
    const at = haystack.text.indexOf(needle, from);
    if (at === -1) break;
    const startChar = haystack.map[at];
    const endChar = haystack.map[at + needle.length - 1];
    if (startChar !== undefined && endChar !== undefined) {
      const distance =
        nearLine === null ? 0 : Math.abs(lineOf(startChar) - nearLine);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = { start: startChar, end: endChar };
      }
      if (distance === 0) break;
    }
    from = at + 1;
  }
  return best;
}

/**
 * The window of source lines a requirement should open on, and where its quote
 * sits in them.
 *
 * When `page` and `pageSpans` are given the window is that PDF page's lines;
 * otherwise it is the whole text. A quote that cannot be matched exactly falls
 * back to its first 80 normalised characters, then to its first 40, and if
 * neither is found the window still opens on the recorded line, unhighlighted.
 */
export function locateInSource(input: {
  source: string;
  quote: string;
  line?: number | null;
  page?: number | null;
  pageSpans?: PageSpan[];
}): SourceWindow {
  const source = typeof input.source === "string" ? input.source : "";
  const allLines = source.split(/\r\n|\r|\n/);
  const totalLines = Math.max(1, allLines.length);
  const recordedLine =
    typeof input.line === "number" && input.line > 0
      ? Math.min(input.line, totalLines)
      : null;

  let firstLine = 1;
  let lastLine = totalLines;
  let page: number | null = null;

  const spans = input.pageSpans ?? [];
  if (typeof input.page === "number" && input.page > 0 && spans.length > 0) {
    const index = spans.findIndex((span) => span.page === input.page);
    if (index !== -1) {
      const span = spans[index] as PageSpan;
      const next = spans[index + 1];
      const start = Math.max(1, span.startLine);
      const end = next ? Math.max(start, next.startLine - 1) : totalLines;
      if (start <= totalLines) {
        firstLine = start;
        lastLine = Math.min(end, totalLines);
        page = span.page;
      }
    }
  }

  const lines: SourceLine[] = [];
  for (let number = firstLine; number <= lastLine; number += 1) {
    lines.push({ number, text: allLines[number - 1] ?? "" });
  }

  const joined = lines.map((line) => line.text).join("\n");
  const lineStarts: number[] = [];
  let cursor = 0;
  for (const line of lines) {
    lineStarts.push(cursor);
    cursor += line.text.length + 1;
  }

  const haystack = normalise(joined);
  const needle = normalise(input.quote ?? "").text;
  const lineNumberOf = (charIndex: number) =>
    lines[lineAt(lineStarts, charIndex)]?.number ?? 0;

  const match =
    findNearest(haystack, needle, recordedLine, lineNumberOf) ??
    (needle.length > 80
      ? findNearest(haystack, needle.slice(0, 80), recordedLine, lineNumberOf)
      : null) ??
    (needle.length > 40
      ? findNearest(haystack, needle.slice(0, 40), recordedLine, lineNumberOf)
      : null);

  let highlight: SourceHighlight | null = null;
  if (match) {
    const startIndex = lineAt(lineStarts, match.start);
    const endIndex = lineAt(lineStarts, match.end);
    highlight = {
      startLine: (lines[startIndex] as SourceLine).number,
      startOffset: match.start - (lineStarts[startIndex] as number),
      endLine: (lines[endIndex] as SourceLine).number,
      endOffset: match.end - (lineStarts[endIndex] as number),
    };
  }

  const anchorLine = highlight
    ? highlight.startLine
    : recordedLine !== null &&
        recordedLine >= firstLine &&
        recordedLine <= lastLine
      ? recordedLine
      : firstLine;

  return { lines, firstLine, totalLines, page, highlight, anchorLine };
}

/** The three pieces of one source line, split around the highlight. */
export function splitLine(
  line: SourceLine,
  highlight: SourceHighlight | null,
): { before: string; marked: string | null; after: string } {
  if (
    !highlight ||
    line.number < highlight.startLine ||
    line.number > highlight.endLine
  ) {
    return { before: line.text, marked: null, after: "" };
  }
  const start = line.number === highlight.startLine ? highlight.startOffset : 0;
  const end =
    line.number === highlight.endLine
      ? highlight.endOffset
      : line.text.length - 1;
  const from = Math.max(0, Math.min(start, line.text.length));
  const to = Math.max(from, Math.min(end + 1, line.text.length));
  return {
    before: line.text.slice(0, from),
    marked: line.text.slice(from, to),
    after: line.text.slice(to),
  };
}
