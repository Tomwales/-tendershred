/** DOCX text extraction via mammoth's raw-text mode (no HTML, no styling). */

import mammoth from "mammoth";

import { ExtractError } from "./types";

export async function extractDocxText(bytes: Uint8Array): Promise<string> {
  try {
    const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    return result.value;
  } catch {
    throw new ExtractError(
      "unreadable",
      "That DOCX could not be opened. Legacy .doc files are not supported. Save it as .docx.",
    );
  }
}
