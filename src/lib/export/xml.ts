/**
 * Just enough OOXML to write a real .xlsx / .docx: escaping, ZIP assembly and
 * the shared package parts. No spreadsheet or document library, so the output
 * is byte-for-byte reproducible and there is nothing to keep in step with a
 * dependency.
 */

import { strToU8, zipSync } from "fflate";

/** Characters XML 1.0 forbids: they would make the file unreadable. */
const INVALID_XML = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;

/** Text safe inside an XML element or attribute value. */
export function xml(text: string): string {
  return text
    .replace(INVALID_XML, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

export function part(body: string): string {
  return `${XML_DECL}\n${body}`;
}

/** 1980-01-01 UTC: the earliest timestamp a ZIP entry can carry. Fixed, so the
 * same input always produces byte-identical output. */
const ZIP_EPOCH = Date.UTC(1980, 0, 1);

/** A ZIP of UTF-8 XML parts, deflated, the container both formats use. */
export function zipParts(parts: Record<string, string>): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const [name, body] of Object.entries(parts)) entries[name] = strToU8(body);
  return zipSync(entries, { level: 6, mtime: ZIP_EPOCH });
}

export const RELS_NS = "http://schemas.openxmlformats.org/package/2006/relationships";
export const CONTENT_TYPES_NS = "http://schemas.openxmlformats.org/package/2006/content-types";
export const OFFICE_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
