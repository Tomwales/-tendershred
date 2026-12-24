/** Plain-text extraction. Handles UTF-8 with BOM and UTF-16 from Windows exports. */

import { ExtractError } from "./types";

export function extractTxtText(bytes: Uint8Array): string {
  if (bytes.length === 0) throw new ExtractError("empty_file", "That file is empty.");

  // UTF-16 BOMs (FF FE / FE FF), some tender portals export these.
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  }

  // UTF-8 BOM.
  const body = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf
    ? bytes.subarray(3)
    : bytes;

  try {
    return new TextDecoder("utf-8", { fatal: false }).decode(body);
  } catch {
    throw new ExtractError("unreadable", "That text file could not be decoded.");
  }
}
