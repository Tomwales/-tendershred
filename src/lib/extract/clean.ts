/**
 * Text clean-up shared by every extractor.
 *
 * PDF and DOCX extraction produce artefacts that break sentence scanning:
 * hard-wrapped lines, hyphenated word breaks, page numbers, form feeds, and
 * smart quotes. Cleaning is deliberately conservative, it must never change
 * the words of a requirement, only the layout around them, because the matrix
 * shows requirements verbatim.
 *
 * The most important job here is putting wrapped lines back together: a PDF
 * text layer breaks a sentence at the right margin, so "Tenders shall remain
 * valid for one" is followed by "hundred and twenty (120) days". Left as
 * separate lines those become two cut-off quotes; joined they are one
 * requirement.
 */

import { MAX_TEXT_CHARS } from "./types";

const LIGATURES: Array<[RegExp, string]> = [
  [/\ufb00/g, "ff"],
  [/\ufb01/g, "fi"],
  [/\ufb02/g, "fl"],
  [/\ufb03/g, "ffi"],
  [/\ufb04/g, "ffl"],
  [/\ufb05/g, "ft"],
  [/\ufb06/g, "st"],
];

/** Lines that are only a page number, "Page 3 of 12", "- 3 -", "3 / 12". */
const PAGE_NUMBER_LINE = /^(?:[-–—\s]*(?:page\s*)?\d{1,4}(?:\s*(?:of|\/)\s*\d{1,4})?[-–—\s]*)$/i;

/**
 * A page number printed hard against the last word of a line, PDF text layers
 * often give "AUGUST 2021Page 1" or "KARATINAPage 4".
 */
const GLUED_PAGE_NUMBER = /page\s*\d{1,4}(?:\s*(?:of|\/)\s*\d{1,4})?\s*$/i;

/** A line that finishes a sentence. */
const SENTENCE_END = /[.!?;:]["'”’)\]]*$/;

/** A line that ends mid-clause, so the next line almost certainly continues it. */
const CLAUSE_END = /[,–—-]$/;

/** A trailing abbreviation's full stop is not a sentence end. */
const ABBREVIATION_END =
  /(?:\b(?:e\.g|i\.e|etc|viz|approx|no|nos|kshs?|p\.o|mr|mrs|ms|dr|st|co|dept|tel|ref)\.)$/i;

/** A line that opens a new numbered / lettered / bulleted item. */
const LIST_START =
  /^(?:\(?\d{1,3}(?:\.\d{1,3})*\)?[.)]?\s+|\(?[a-z]{1,2}[.)]\s+|[-–—*•‣▪●]\s+)/i;

/** Title or section heading: mostly capitals and short. */
function isHeadingLike(line: string): boolean {
  const letters = line.replace(/[^A-Za-z]/g, "");
  if (letters.length < 3) return false;
  const capitals = (line.match(/[A-Z]/g) ?? []).length;
  return capitals / letters.length >= 0.85 && line.length <= 90;
}

/** Strip a page number glued to the end of a word, leaving the word intact. */
function stripGluedPageNumber(line: string): string {
  const match = GLUED_PAGE_NUMBER.exec(line);
  if (!match || match.index === 0) return line;
  // A spaced "see page 5" is prose; only a glued "2021Page 1" is an artefact.
  if (/\s/.test(line[match.index - 1])) return line;
  return line.slice(0, match.index).trimEnd();
}

/**
 * True when `next` is the continuation of `prev`, i.e. the two lines are one
 * paragraph that the PDF wrapped at the margin.
 */
function continuesOnto(prev: string, next: string): boolean {
  if (SENTENCE_END.test(prev) && !ABBREVIATION_END.test(prev)) return false;
  if (LIST_START.test(next)) return false;

  const nextOpensLower = /^[a-z]/.test(next);

  if (isHeadingLike(prev)) {
    // Headings only continue when the next line unmistakably runs on.
    return nextOpensLower;
  }
  if (nextOpensLower) return true;
  if (CLAUSE_END.test(prev)) return true;
  // Long prose lines that stop without punctuation were cut at the margin.
  return prev.length >= 45;
}

/** Put hard-wrapped lines back into their paragraphs. */
function joinWrappedLines(lines: string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    if (line.length === 0) {
      out.push("");
      continue;
    }
    const prevIndex = out.length - 1;
    const prev = prevIndex >= 0 ? out[prevIndex] : "";
    if (prev.length > 0 && continuesOnto(prev, line)) {
      out[prevIndex] = `${prev} ${line}`;
      continue;
    }
    out.push(line);
  }
  return out;
}

export interface CleanResult {
  text: string;
  truncated: boolean;
  removedPageNumberLines: number;
}

export function cleanText(raw: string): CleanResult {
  let text = raw.replace(/\r\n?/g, "\n").replace(/\u0000/g, "");

  for (const [pattern, replacement] of LIGATURES) {
    text = text.replace(pattern, replacement);
  }

  // Form feeds mark page breaks in PDF text layers; a blank line reads better.
  text = text.replace(/\f/g, "\n\n");

  // Soft hyphen and non-breaking space.
  text = text.replace(/\u00ad/g, "").replace(/\u00a0/g, " ");

  // Re-join words broken across a line by hyphenation: "require-\nment".
  text = text.replace(/([A-Za-z])-\n(?=[a-z])/g, "$1");

  const kept: string[] = [];
  let removedPageNumberLines = 0;

  for (const rawLine of text.split("\n")) {
    const line = stripGluedPageNumber(rawLine.replace(/[ \t]+$/g, "").replace(/^[ \t]+/g, ""));

    if (line.length === 0) {
      kept.push("");
      continue;
    }

    if (line.length <= 24 && PAGE_NUMBER_LINE.test(line)) {
      removedPageNumberLines += 1;
      continue;
    }

    kept.push(line);
  }

  // Rebuild paragraphs: wrapped lines joined, one blank line between blocks.
  let cleaned = joinWrappedLines(kept)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  let truncated = false;
  if (cleaned.length > MAX_TEXT_CHARS) {
    cleaned = cleaned.slice(0, MAX_TEXT_CHARS);
    truncated = true;
  }

  return { text: cleaned, truncated, removedPageNumberLines };
}
