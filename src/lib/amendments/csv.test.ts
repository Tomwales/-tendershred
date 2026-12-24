/**
 * The change log has to survive a spreadsheet: exact columns, RFC 4180 quoting,
 * one row per change in the order the view lists them, and no clock or account
 * anywhere in the output.
 */

import { describe, expect, test } from "bun:test";

import { parseTender } from "~/lib/parser/index";
import { diffMatrices } from "./diff";
import { CHANGE_CSV_COLUMNS, buildChangesCsv, changesCsvFileName, csvCell } from "./csv";

function diffOf(beforeText: string, afterText: string) {
  return diffMatrices(
    parseTender(beforeText).requirements,
    parseTender(afterText).requirements,
  );
}

const BEFORE = [
  "1. Scope",
  "1.1 The Supplier shall provide a hosted case management system for at least 500 users.",
  "1.2 Bidders should provide a written case study, maximum 750 words.",
  "1.3 The Supplier must comply with all applicable data protection legislation.",
].join("\n");

const AFTER = [
  "1. Scope",
  "1.1 The Supplier shall provide a hosted case management system for at least 1,000 users.",
  "1.2 Bidders must provide a written case study, maximum 750 words.",
].join("\n");

function lines(csv: string): string[] {
  return csv.replace(/\r\n$/, "").split("\r\n");
}

describe("csvCell", () => {
  test("leaves plain values alone", () => {
    expect(csvCell("ADDED")).toBe("ADDED");
    expect(csvCell(750)).toBe("750");
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });

  test("quotes commas, quotes and line breaks the RFC 4180 way", () => {
    expect(csvCell("at least 1,000 users")).toBe('"at least 1,000 users"');
    expect(csvCell('The "Supplier" must comply')).toBe('"The ""Supplier"" must comply"');
    expect(csvCell("line one\nline two")).toBe('"line one\nline two"');
  });
});

describe("buildChangesCsv", () => {
  test("a matrix with no changes still exports the header row", () => {
    const csv = buildChangesCsv(diffOf(BEFORE, BEFORE));
    expect(lines(csv)).toEqual([CHANGE_CSV_COLUMNS.join(",")]);
    expect(csv.endsWith("\r\n")).toBe(true);
  });

  test("one row per change, in view order: added, modified, removed", () => {
    const diff = diffOf(BEFORE, AFTER);
    expect(diff.added).toHaveLength(0);
    expect(diff.modified).toHaveLength(2);
    expect(diff.removed).toHaveLength(1);

    const rows = lines(buildChangesCsv(diff));
    expect(rows).toHaveLength(4);
    expect(rows[0]).toBe(CHANGE_CSV_COLUMNS.join(","));
    expect(rows[1].startsWith("MODIFIED,")).toBe(true);
    expect(rows[2].startsWith("MODIFIED,")).toBe(true);
    expect(rows[3].startsWith("REMOVED,")).toBe(true);
  });

  test("old and new values are both present, with the changed fields named", () => {
    const csv = buildChangesCsv(diffOf(BEFORE, AFTER));
    expect(csv).toContain("Verbatim text");
    expect(csv).toContain("Mandatory status");
    expect(csv).toContain("500");
    expect(csv).toContain("1,000");
    expect(csv).toContain(
      '"The Supplier shall provide a hosted case management system for at least 1,000 users."',
    );
    expect(csv).toContain("Desirable");
    expect(csv).toContain("Mandatory");
    expect(csv).toContain("data protection legislation");
  });

  test("an addition leaves the old columns empty and fills the new ones", () => {
    const diff = diffOf(
      "1. Scope\n1.1 The Supplier must provide a hosted service.",
      "1. Scope\n1.1 The Supplier must provide a hosted service.\n2. Security\n2.1 The Supplier must hold Cyber Essentials Plus certification.",
    );
    const csv = buildChangesCsv(diff);
    const added = lines(csv).find((line) => line.startsWith("ADDED,"));
    expect(added).toBeDefined();
    expect(added?.startsWith("ADDED,,REQ-002,")).toBe(true);
    expect(added).toContain("Cyber Essentials Plus");
  });

  test("every row has the same number of fields as the header", () => {
    const csv = buildChangesCsv(diffOf(BEFORE, AFTER));
    for (const line of lines(csv)) {
      // Split on commas that are not inside quotes.
      const cells = line.match(/(?:^|,)(?:"(?:[^"]|"")*"|[^,]*)/g) ?? [];
      expect(cells).toHaveLength(CHANGE_CSV_COLUMNS.length);
    }
  });

  test("is deterministic for the same diff", () => {
    const first = buildChangesCsv(diffOf(BEFORE, AFTER));
    const second = buildChangesCsv(diffOf(BEFORE, AFTER));
    expect(first).toBe(second);
  });
});

describe("changesCsvFileName", () => {
  test("is dated and slugged for any OS", () => {
    expect(changesCsvFileName(new Date("2026-12-14T09:00:00.000Z"))).toBe(
      "tendershred-amendment-changes-2026-12-14.csv",
    );
  });
});
