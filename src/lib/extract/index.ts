/**
 * Server-side document extraction.
 *
 * One entry point: extractDocument() takes an uploaded file's bytes and returns
 * cleaned plain text plus a few facts about the file. Every branch is
 * deterministic code, PDF text layers via pdf.js, DOCX via mammoth, TXT via
 * TextDecoder, so the parser downstream stays reproducible.
 */

import { cleanText } from "./clean";
import type { CleanResult } from "./clean";
import { extractDocxText } from "./docx";
import { extractPdfText } from "./pdf";
import { extractTxtText } from "./txt";
import {
  ExtractError,
  formatBytes,
  MAX_TEXT_CHARS,
  MAX_UPLOAD_BYTES,
} from "./types";
import type { DocumentKind, ExtractionInput, ExtractionResult, PageSpan } from "./types";

export * from "./types";
export { cleanText } from "./clean";

/**
 * Clean the whole document in one pass, the layout repair (re-joining wrapped
 * lines, dropping page-number lines) must see the document as a whole, or a
 * sentence wrapped at a page break stays cut in two.
 *
 * Page starts are then located in the cleaned text by finding each page's own
 * cleaned opening in it, so every requirement can say which page it came from
 * without changing a single character of the parsed text.
 */
function cleanWithPages(rawPages: string[]): {
  text: string;
  pageSpans: PageSpan[];
  removedPageNumberLines: number;
  truncated: boolean;
} {
  const cleaned = cleanText(rawPages.join("\n"));
  const text = cleaned.text;
  const pageSpans: PageSpan[] = [];
  let searchFrom = 0;

  rawPages.forEach((raw, index) => {
    const pageText = cleanText(raw).text;
    if (pageText.length === 0) return;
    const probe = pageText.slice(0, 30);
    let at = text.indexOf(probe, searchFrom);
    if (at < 0) at = text.indexOf(probe);
    if (at < 0) return;
    const startLine = text.slice(0, at).split("\n").length;
    pageSpans.push({ page: index + 1, startLine });
    searchFrom = at + probe.length;
  });

  return {
    text,
    pageSpans,
    removedPageNumberLines: cleaned.removedPageNumberLines,
    truncated: cleaned.truncated,
  };
}

const EXTENSION_KIND: Record<string, DocumentKind> = {
  ".pdf": "pdf",
  ".docx": "docx",
  ".txt": "txt",
  ".text": "txt",
};

/** Some portals send text/plain with no extension at all. */
const MIME_KIND: Record<string, DocumentKind> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/msword": "docx",
  "text/plain": "txt",
};

export const SUPPORTED_LABEL = "PDF, DOCX or TXT";

function extensionOf(fileName: string): string {
  const match = /(\.[a-z0-9]+)$/i.exec(fileName.trim());
  return match ? match[1].toLowerCase() : "";
}

function hasPrefix(bytes: Uint8Array, prefix: number[]): boolean {
  if (bytes.length < prefix.length) return false;
  return prefix.every((byte, index) => bytes[index] === byte);
}

/** `%PDF-` may sit after a few junk bytes in real-world exports. */
function looksLikePdf(bytes: Uint8Array): boolean {
  const window = bytes.subarray(0, Math.min(bytes.length, 1024));
  for (let i = 0; i + 5 <= window.length; i += 1) {
    if (
      window[i] === 0x25 &&
      window[i + 1] === 0x50 &&
      window[i + 2] === 0x44 &&
      window[i + 3] === 0x46 &&
      window[i + 4] === 0x2d
    ) {
      return true;
    }
  }
  return false;
}

export function detectKind(fileName: string, mimeType?: string): DocumentKind {
  const ext = extensionOf(fileName);
  const byExtension = EXTENSION_KIND[ext];
  if (byExtension) return byExtension;

  const byMime = mimeType ? MIME_KIND[mimeType.toLowerCase().split(";")[0].trim()] : undefined;
  if (byMime) return byMime;

  if (ext === ".doc") {
    throw new ExtractError(
      "unsupported_type",
      "Legacy .doc files are not supported. Save it as .docx and upload again.",
    );
  }

  throw new ExtractError(
    "unsupported_type",
    `“${truncateName(fileName)}” is not a supported file. Upload a ${SUPPORTED_LABEL} file.`,
  );
}

function truncateName(fileName: string): string {
  const name = fileName.trim() || "file";
  return name.length > 80 ? `${name.slice(0, 77)}…` : name;
}

/**
 * Extract clean text from one uploaded document.
 * Throws ExtractError with a visitor-readable message on every rejection.
 */
export async function extractDocument(input: ExtractionInput): Promise<ExtractionResult> {
  const fileName = truncateName(input.fileName || "document");
  const kind = detectKind(fileName, input.mimeType);
  const bytes = input.bytes;

  if (bytes.length === 0) {
    throw new ExtractError("empty_file", "That file is empty.");
  }
  if (bytes.length > MAX_UPLOAD_BYTES) {
    throw new ExtractError(
      "too_large",
      `That file is ${formatBytes(bytes.length)}. The limit is ${formatBytes(MAX_UPLOAD_BYTES)}. Split the tender or upload a smaller export.`,
    );
  }

  const notes: string[] = [];
  let raw = "";
  let pages: number | null = null;
  let pageTexts: string[] | null = null;

  if (kind === "pdf") {
    if (!looksLikePdf(bytes)) {
      throw new ExtractError(
        "unreadable",
        "That file is named .pdf but is not a PDF. Check the export and upload again.",
      );
    }
    const result = await extractPdfText(bytes);
    pageTexts = result.pageTexts;
    pages = result.pages;
  } else if (kind === "docx") {
    // A .docx is a ZIP container: PK\x03\x04.
    if (!hasPrefix(bytes, [0x50, 0x4b, 0x03, 0x04])) {
      throw new ExtractError(
        "unreadable",
        "That file is named .docx but is not a Word document. Save it as .docx and upload again.",
      );
    }
    raw = await extractDocxText(bytes);
  } else {
    raw = extractTxtText(bytes);
  }

  const joined = pageTexts
    ? cleanWithPages(pageTexts)
    : (() => {
        const cleaned = cleanText(raw);
        return {
          text: cleaned.text,
          pageSpans: [] as PageSpan[],
          removedPageNumberLines: cleaned.removedPageNumberLines,
          truncated: cleaned.truncated,
        };
      })();

  const text = joined.text;
  if (text.length === 0) {
    throw new ExtractError(
      "no_text",
      kind === "pdf"
        ? "No text layer found in that PDF: it looks like a scan. Export it with searchable text, or upload the DOCX."
        : "No readable text found in that document.",
    );
  }

  if (pages !== null) notes.push(`${pages} page${pages === 1 ? "" : "s"} read.`);
  if (joined.removedPageNumberLines > 0) {
    notes.push(`Removed ${joined.removedPageNumberLines} page-number line(s).`);
  }
  if (joined.truncated) {
    notes.push(`Document truncated to ${MAX_TEXT_CHARS.toLocaleString()} characters.`);
  }

  return {
    kind,
    fileName,
    text,
    pages,
    pageSpans: joined.pageSpans,
    characters: text.length,
    truncated: joined.truncated,
    notes,
  };
}

export { formatBytes } from "./types";
