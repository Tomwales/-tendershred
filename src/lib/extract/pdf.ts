/** PDF text layer extraction (no OCR, a scanned PDF has no text to read). */

import { extractText, getDocumentProxy } from "unpdf";

import { ExtractError } from "./types";

export interface PdfExtraction {
  /** Text layer of each page, in order, page boundaries are kept so every
   *  requirement can say which page its quote came from. */
  pageTexts: string[];
  pages: number | null;
}

export async function extractPdfText(bytes: Uint8Array): Promise<PdfExtraction> {
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    pdf = await getDocumentProxy(bytes);
  } catch {
    throw new ExtractError(
      "unreadable",
      "That PDF could not be opened. It may be damaged or password-protected.",
    );
  }

  let pageTexts: string[] = [];
  let pages: number | null = null;
  try {
    const result = await extractText(pdf, { mergePages: false });
    pageTexts = Array.isArray(result.text) ? result.text : [result.text];
    pages = typeof result.totalPages === "number" ? result.totalPages : pageTexts.length;
  } catch {
    throw new ExtractError("unreadable", "The text in that PDF could not be read.");
  }

  return { pageTexts, pages };
}
