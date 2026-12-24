/**
 * Document extraction types and limits.
 *
 * Everything here is deterministic: a file in, plain text out. No network, no
 * model calls. The same bytes always produce the same text.
 */

export type DocumentKind = "pdf" | "docx" | "txt";

/** Start of one page inside the cleaned text, as a 1-based line number. */
export interface PageSpan {
  page: number;
  startLine: number;
}

export interface ExtractionInput {
  fileName: string;
  mimeType?: string;
  bytes: Uint8Array;
}

export interface ExtractionResult {
  kind: DocumentKind;
  /** File name as uploaded, trimmed to 200 chars. */
  fileName: string;
  /** Cleaned plain text, ready for the parser. */
  text: string;
  /** PDF page count when known. */
  pages: number | null;
  /** Where each PDF page starts in `text`; empty for formats without pages. */
  pageSpans: PageSpan[];
  characters: number;
  /** True when the text hit MAX_TEXT_CHARS and the tail was dropped. */
  truncated: boolean;
  notes: string[];
}

export type ExtractErrorCode =
  | "unsupported_type"
  | "too_large"
  | "empty_file"
  | "unreadable"
  | "no_text";

/** A rejection the visitor can act on. The message is shown verbatim. */
export class ExtractError extends Error {
  readonly code: ExtractErrorCode;

  constructor(code: ExtractErrorCode, message: string) {
    super(message);
    this.name = "ExtractError";
    this.code = code;
  }
}

/** 10 MB, comfortably above a real tender document, well under a scan dump. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
/** Parser ceiling; longer documents are cut with a note. */
export const MAX_TEXT_CHARS = 200_000;

export const ACCEPTED_EXTENSIONS = [".pdf", ".docx", ".txt"] as const;

/** For <input type="file" accept="…">. */
export const ACCEPT_ATTRIBUTE =
  ".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain";

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
