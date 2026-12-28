/**
 * The Excel export must open in a spreadsheet application, so these tests check
 * the package itself: the parts a reader needs, the frozen header, the dropdown,
 * the colour-coded obligation cells, and the audit appendix carrying the same
 * two SHA-256 fingerprints as the Markdown export.
 */

import { describe, expect, test } from "bun:test";

import { strFromU8, unzipSync } from "fflate";

import { fingerprintMatrix, fingerprintSource } from "~/lib/fingerprint";
import type { Evidence } from "~/lib/store/types";
import type { MatchResult } from "~/lib/match";
import type { OutlineInput } from "~/lib/summary/outline";
import { buildBidReadyXlsx, buildBidReadyXlsxBytes, xlsxFileName } from "./xlsx";
import { buildExportModel } from "./model";

const GENERATED = new Date("2025-03-01T09:30:00.000Z");

const SOURCE = [
  "3. Evaluation criteria",
  "The Supplier shall hold ISO 27001 certification & provide a policy.",
  "4. Pricing",
  "The Supplier should provide <hosting> pricing.",
].join("\n");

const EVIDENCE: Evidence = {
  id: "ev-cert",
  userId: "u1",
  title: "ISO 27001 certification",
  type: "certification",
  body: "Certificate 12345.",
  tags: ["ISO 27001"],
  createdAt: "2025-01-01T00:00:00.000Z",
  updatedAt: "2025-01-01T00:00:00.000Z",
};

function coverage(score: number, title: string | null): MatchResult {
  return {
    score,
    evidenceId: title ? "ev-cert" : null,
    evidenceTitle: title,
    evidenceType: null,
    keywordScore: 0.5,
    categoryScore: 0.5,
    matchedTerms: ["iso"],
  };
}

const INPUT: OutlineInput = {
  projectName: "NHS case management RFP",
  sourceText: SOURCE,
  requirements: [
    {
      id: "r1",
      ref: "REQ-001",
      quote: "The Supplier shall hold ISO 27001 certification & provide a policy.",
      category: "Technical",
      obligation: "Mandatory",
      wordLimit: 500,
      deadlineRaw: "31 March 2026",
      deadlineIso: "2026-03-31",
      page: 12,
      section: "3. Evaluation criteria",
      sectionNumber: "3",
      line: 45,
      potentialDealbreaker: true,
      potentialDealbreakerReason: 'Certification or standard: "ISO 27001"',
    },
    {
      id: "r2",
      ref: "REQ-002",
      quote: "The Supplier should provide <hosting> pricing.",
      category: "Commercial",
      obligation: "Desirable",
      wordLimit: null,
      deadlineRaw: null,
      deadlineIso: null,
      page: null,
      section: "4. Pricing",
      sectionNumber: "4",
      line: 80,
      potentialDealbreaker: false,
      potentialDealbreakerReason: null,
    },
  ],
  coverage: { r1: coverage(82, "ISO 27001 certification"), r2: coverage(20, null) },
  evidence: [EVIDENCE],
  compliance: {
    r1: {
      verdict: "met",
      factType: "cert.iso_27001",
      factLabel: "ISO 27001 certificate",
      factValue: "held",
      reference: "CERT-12345",
      expiresAt: "2026-08-01",
      evidenceAttached: true,
      evidenceName: "iso.pdf",
      reason: "Recorded with a reference and an expiry.",
    },
  },
  generatedAt: GENERATED,
};

function parts(bytes: Uint8Array): Record<string, string> {
  const zip = unzipSync(bytes);
  const out: Record<string, string> = {};
  for (const [name, data] of Object.entries(zip)) out[name] = strFromU8(data);
  return out;
}

const FILE = parts(buildBidReadyXlsx(INPUT));

describe("bid-ready xlsx package", () => {
  test("is a zip with the parts a spreadsheet reader needs", () => {
    expect(Object.keys(FILE)).toContain("[Content_Types].xml");
    expect(Object.keys(FILE)).toContain("_rels/.rels");
    expect(Object.keys(FILE)).toContain("xl/workbook.xml");
    expect(Object.keys(FILE)).toContain("xl/styles.xml");
    expect(Object.keys(FILE)).toContain("xl/worksheets/sheet1.xml");
    expect(Object.keys(FILE)).toContain("xl/worksheets/sheet2.xml");
    expect(Object.keys(FILE)).toContain("xl/worksheets/sheet3.xml");
    expect(FILE["[Content_Types].xml"]).toContain("spreadsheetml.sheet.main+xml");
    expect(FILE["[Content_Types].xml"]).toContain("spreadsheetml.styles+xml");
    expect(FILE["[Content_Types].xml"]).toContain("spreadsheetml.worksheet+xml");
  });

  test("names the three sheets", () => {
    const workbook = FILE["xl/workbook.xml"] as string;
    expect(workbook).toContain('name="Compliance Matrix"');
    expect(workbook).toContain('name="Audit appendix"');
    expect(workbook).toContain('name="Compliance appendix"');
  });

  test("every sheet part is well-formed at the root element", () => {
    for (const name of ["xl/workbook.xml", "xl/styles.xml", "xl/worksheets/sheet1.xml"]) {
      const xml = FILE[name] as string;
      expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')).toBe(true);
      expect(xml).toContain("<");
      // No unescaped ampersand outside an entity: that would break the XML.
      expect(/&(?!(amp|lt|gt|quot|apos|#\d+);)/.test(xml)).toBe(false);
    }
  });
});

describe("the matrix sheet", () => {
  const sheet = FILE["xl/worksheets/sheet1.xml"] as string;

  test("has the ten working columns plus the requirement id", () => {
    for (const header of [
      "Req ID",
      "Dealbreaker?",
      "Category",
      "Verbatim Requirement",
      "Source (Page/Sec/Line)",
      "Mandatory/Desirable",
      "Word Limit",
      "Deadline",
      "Assigned Owner",
      "Compliance Status",
      "Draft Response Notes",
    ]) {
      expect(sheet).toContain(`>${header}<`);
    }
  });

  test("freezes the header row and sizes the columns", () => {
    expect(sheet).toContain('ySplit="1"');
    expect(sheet).toContain('state="frozen"');
    expect(sheet).toContain('customWidth="1"');
    expect(sheet).toContain('<autoFilter ref="A1:K3"/>');
  });

  test("offers the Compliant / Partial / Non-Compliant dropdown on every row", () => {
    expect(sheet).toContain('type="list"');
    expect(sheet).toContain('sqref="J2:J3"');
    expect(sheet).toContain('<formula1>"Compliant,Partial,Non-Compliant"</formula1>');
  });

  test("colour-codes mandatory and desirable and keeps the quote verbatim", () => {
    // Style 3 is the mandatory cell, style 4 the desirable one.
    expect(sheet).toContain('<c r="F2" s="3" t="inlineStr"><is><t xml:space="preserve">Mandatory</t></is></c>');
    expect(sheet).toContain('<c r="F3" s="4" t="inlineStr"><is><t xml:space="preserve">Desirable</t></is></c>');
    // Escaped for XML, but the words are the tender's own.
    expect(sheet).toContain(
      "The Supplier shall hold ISO 27001 certification &amp; provide a policy.",
    );
    expect(sheet).toContain("The Supplier should provide &lt;hosting&gt; pricing.");
  });

  test("leaves Assigned Owner and Draft Response Notes empty and fills the rest", () => {
    expect(sheet).toContain('<c r="I2" s="2"/>');
    expect(sheet).toContain('<c r="K2" s="2"/>');
    expect(sheet).toContain('<c r="G2" s="8"><v>500</v></c>');
    expect(sheet).toContain("Page 12 · Sec 3 (Line 45)");
    expect(sheet).toContain("2026-03-31");
    expect(sheet).toContain('Certification or standard: &quot;ISO 27001&quot;');
    // Prefilled from the coverage band.
    expect(sheet).toContain(">Compliant<");
    expect(sheet).toContain(">Non-Compliant<");
  });
});

describe("the appendices", () => {
  const model = buildExportModel(INPUT);
  const audit = FILE["xl/worksheets/sheet2.xml"] as string;
  const compliance = FILE["xl/worksheets/sheet3.xml"] as string;

  test("the audit sheet carries both fingerprints, as the Markdown export does", () => {
    expect(audit).toContain(fingerprintSource(SOURCE));
    expect(audit).toContain(fingerprintMatrix(INPUT.requirements));
    expect(audit).toContain("Audit appendix");
    expect(audit).toContain("In source");
    expect(audit).toContain(">yes<");
  });

  test("the compliance sheet carries the verdicts and the honesty note", () => {
    expect(compliance).toContain("Compliance appendix");
    expect(compliance).toContain(">Met<");
    expect(compliance).toContain("ISO 27001 certificate");
    expect(compliance).toContain("CERT-12345");
    expect(compliance).toContain("2026-08-01");
    expect(compliance).toContain("We do not verify certificates with the issuer");
    expect(model.rows.length).toBe(2);
  });

  test("an empty matrix still produces a readable workbook", () => {
    const empty = parts(
      buildBidReadyXlsx({ ...INPUT, requirements: [], coverage: {}, compliance: {} }),
    );
    expect(empty["xl/worksheets/sheet1.xml"]).toContain(">Req ID<");
    expect(empty["xl/worksheets/sheet1.xml"]).not.toContain("dataValidations");
  });
});

describe("determinism and naming", () => {
  test("the same input always produces the same bytes", () => {
    const a = buildBidReadyXlsxBytes(buildExportModel(INPUT));
    const b = buildBidReadyXlsxBytes(buildExportModel(INPUT));
    expect(a.byteLength).toBe(b.byteLength);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });

  test("the file name is a dated, safe .xlsx", () => {
    expect(xlsxFileName("NHS case management RFP!", GENERATED)).toBe(
      "tendershred-bid-ready-matrix-nhs-case-management-rfp-2025-03-01.xlsx",
    );
  });
});
