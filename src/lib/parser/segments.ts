/**
 * Splits raw tender text into candidate sentences, keeping the exact source
 * slice for each one so requirement quotes stay verbatim.
 */

export interface Segment {
  /** Exact substring of the source text (outer whitespace trimmed). */
  quote: string;
  /** 1-based source line number. */
  line: number;
  /** True when the segment came from a bullet / numbered list item. */
  listItem: boolean;
  /** Nearest heading above this segment, or null when the text has none. */
  section: string | null;
}

/** Wording that makes a line a requirement, so it can never be a heading. */
const OBLIGATION_WORDS =
  /\b(?:shall|must|should|will|may|required|requirement|requires?|provide|submit|ensure|demonstrate|comply|complies|include|state|confirm|supply|evidence)\b/i;

/** "3. Evaluation criteria", "4.2 Award criteria", "SECTION 5: Pricing". */
const NUMBERED_HEADING = /^(?:section\s+)?\d{1,2}(?:\.\d{1,2})*[.:)]?\s+\S/;

function letterCount(line: string): number {
  return (line.match(/[A-Za-z]/g) ?? []).length;
}

function isAllCaps(line: string): boolean {
  const letters = letterCount(line);
  if (letters < 3) return false;
  const capitals = (line.match(/[A-Z]/g) ?? []).length;
  return capitals / letters >= 0.85;
}

/**
 * A heading, conservatively: short, not a sentence, and either set in capitals
 * or numbered like a clause. Anything carrying obligation language is a
 * requirement, not a heading, however it is formatted.
 */
export function sectionHeading(line: string): string | null {
  const trimmed = line.trim().replace(/\s+/g, " ");
  if (trimmed.length < 3 || trimmed.length > 90) return null;
  if (/[.!?;:,]$/.test(trimmed)) return null;
  if (letterCount(trimmed) < 3) return null;
  if (OBLIGATION_WORDS.test(trimmed)) return null;

  const words = trimmed.split(/\s+/).length;
  if (isAllCaps(trimmed) && words <= 12) return trimmed;
  if (NUMBERED_HEADING.test(trimmed) && words <= 10) return trimmed;
  return null;
}

const LIST_MARKER =
  /^(?:[-–—*•‣▪●o]|\(?\d{1,2}(?:\.\d{1,2})*\)?[.)]?|\(?[a-z]\)|\(?[ivx]{1,4}\)|section\s+\d+(?:\.\d+)*[.:)]?)\s+/i;

/** Strip a leading list marker so detection sees the sentence, not "3.2 ". */
export function stripListMarker(line: string): { body: string; listItem: boolean } {
  const m = LIST_MARKER.exec(line);
  if (!m) return { body: line, listItem: false };
  return { body: line.slice(m[0].length), listItem: true };
}

/**
 * Split one line into sentences. A boundary is a sentence terminator followed
 * by whitespace and an upper-case letter, digit or opening bracket, this keeps
 * decimals ("£1.5m"), abbreviations ("e.g. ") and clause numbers intact.
 */
export function splitSentences(line: string): string[] {
  const out: string[] = [];
  let start = 0;
  const re = /[.!?]["')\]]?(?=\s+[A-Z0-9("'“‘])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    const end = m.index + m[0].length;
    out.push(line.slice(start, end));
    start = end;
  }
  out.push(line.slice(start));
  return out.map((s) => s.trim()).filter((s) => s.length > 0);
}

/**
 * A "Label: value" pair, as PDF text extraction renders a form or a table row:
 * "Electronic submission: Required". Two to seven words, then a colon.
 */
const FIELD_LABEL = /^[A-Z][A-Za-z0-9()'’/&-]*(?:\s+[A-Za-z0-9()'’/&-]+){0,6}\s*:/;

/**
 * Split one extracted line into its "Label: value" fields. Only applied when the
 * line carries at least two colons, prose almost never does, a flattened form
 * row always does.
 *
 * The label is the last capitalised word before each colon that is not itself
 * the first word of the field, so a value ending in "9 Months" or "GMT" is kept
 * with its label instead of being cut in half.
 */
export function splitFields(line: string): string[] {
  if ((line.match(/:/g) ?? []).length < 2) return [line];

  const cuts: number[] = [];
  let previousColon = 0;
  for (const match of line.matchAll(/:/g)) {
    const colon = match.index ?? 0;
    const window = line.slice(previousColon, colon);
    const words = [...window.matchAll(/\S+/g)];
    let cut = -1;
    for (let i = words.length - 1; i >= 0; i -= 1) {
      const word = words[i][0];
      if (i === 0) break; // the field's own first word: no boundary here
      if (/^[A-Z]/.test(word)) {
        cut = previousColon + (words[i].index ?? 0);
        break;
      }
    }
    if (cut > 0 && cut > previousColon) cuts.push(cut);
    previousColon = colon + 1;
  }

  if (cuts.length === 0) return [line];

  const parts: string[] = [];
  let start = 0;
  for (const cut of cuts) {
    parts.push(line.slice(start, cut));
    start = cut;
  }
  parts.push(line.slice(start));
  return parts.map((part) => part.trim()).filter((part) => part.length > 0);
}

const STARTS_ITEM =
  /^(?:[-–—*•‣▪●]|\(?\d{1,2}(?:\.\d{1,2})*\)?[.)]?|\(?[a-z]\)|\(?[ivx]{1,4}\))\s+/i;

/**
 * True when `next` continues the sentence left open in `buffer`. PDF line wraps
 * cut sentences in half; without this a requirement arrives as "…for LOT 2:"
 * followed by an orphan fragment.
 */
function isContinuation(buffer: string, next: string): boolean {
  if (!buffer) return false;
  if (/[.!?]["')\]]?\s*$/.test(buffer)) return false;
  if (STARTS_ITEM.test(next)) return false;
  if (FIELD_LABEL.test(next)) return false;
  if (/[:,]\s*$/.test(buffer)) return true;
  // A line that stops mid-word and a line that starts in lower case are the
  // same sentence far more often than not.
  return /[a-z]$/.test(buffer) && /^[a-z]/.test(next);
}

/** Full document → ordered segments with verbatim quotes and line numbers. */
export function segmentText(text: string): Segment[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const segments: Segment[] = [];

  let buffer = "";
  let bufferLine = 0;
  let bufferList = false;
  let bufferSection: string | null = null;
  let section: string | null = null;

  const flush = () => {
    if (!buffer) return;
    for (const field of splitFields(buffer)) {
      for (const sentence of splitSentences(field)) {
        if (sentence.length < 12) continue;
        segments.push({
          quote: sentence,
          line: bufferLine,
          listItem: bufferList,
          section: bufferSection,
        });
      }
    }
    buffer = "";
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flush();
      return;
    }
    if (isContinuation(buffer, trimmed)) {
      buffer = `${buffer} ${trimmed}`;
      return;
    }
    flush();
    // A heading names the section every segment below it belongs to.
    const heading = sectionHeading(trimmed);
    if (heading) section = heading;
    const { body, listItem } = stripListMarker(trimmed);
    buffer = body;
    bufferLine = idx + 1;
    bufferList = listItem;
    bufferSection = section;
  });
  flush();

  return segments;
}
