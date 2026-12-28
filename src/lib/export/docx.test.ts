/**
 * The Word export must open in a word processor, so these tests read the
 * package itself: the parts a reader needs, the category grouping, the heading
 * per requirement, the italic callout carrying the exact quote, the word-limit
 * tag, the placeholder line, and the appendices with their fingerprints.
 */

import { describe, expect, test } from "bun:test";

import { strFromU8, unzipSync } from "fflate";

import { fingerprintMatrix, fingerprintSource } from "~/lib/fingerprint";
import type { MatchResult } from "~/lib/match";
import type { Evidence } from "~/lib/store/types";
import type { OutlineInput } from "~/lib/summary/outline";
import { buildResponseSkeletonDocx, buildResponseSkeletonDocxBytes, docxFileName } from "./docx";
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

const COVERED: MatchResult = {
  score: 82,
  evidenceId: "ev-cert",
  evidenceTitle: "ISO 27001 certification",
  evidenceType: null,
  keywordScore: 0.6,
  categoryScore: 0.4,
  matchedTerms: ["iso"],
};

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
  coverage: { r1: COVERED, r2: { ...COVERED, score: 10, evidenceId: null, evidenceTitle: null } },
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

const FILE = parts(buildResponseSkeletonDocx(INPUT));
const DOC = FILE["word/document.xml"] as string;

describe("response skeleton docx package", () => {
  test("is a zip with the parts a word processor needs", () => {
    expect(Object.keys(FILE)).toContain("[Content_Types].xml");
    expect(Object.keys(FILE)).toContain("_rels/.rels");
    expect(Object.keys(FILE)).toContain("word/document.xml");
    expect(Object.keys(FILE)).toContain("word/_rels/document.xml.rels");
    expect(Object.keys(FILE)).toContain("word/styles.xml");
    expect(FILE["[Content_Types].xml"]).toContain("wordprocessingml.document.main+xml");
    expect(FILE["[Content_Types].xml"]).toContain("wordprocessingml.styles+xml");
  });

  test("the document and styles are well-formed at the root", () => {
    expect(DOC.startsWith('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')).toBe(true);
    expect(DOC).toContain('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">');
    expect(DOC).toContain("</w:document>");
    expect(DOC).toContain("<w:sectPr>");
    // No unescaped ampersand outside an entity: that would break the XML.
    expect(/&(?!(amp|lt|gt|quot|apos|#\d+);)/.test(DOC)).toBe(false);
  });

  test("every style the document uses is defined", () => {
    const styles = FILE["word/styles.xml"] as string;
    for (const style of ["Title", "Subtitle", "Heading1", "Heading2", "Callout", "Meta", "Placeholder", "Note"]) {
      expect(styles).toContain(`w:styleId="${style}"`);
      expect(DOC).toContain(`<w:pStyle w:val="${style}"/>`);
    }
  });
});

describe("the response skeleton body", () => {
  test("groups the requirements by category, in the fixed order", () => {
    expect(DOC).toContain(">Technical requirements (1)<");
    expect(DOC).toContain(">Commercial requirements (1)<");
    expect(DOC.indexOf("Technical requirements")).toBeLessThan(
      DOC.indexOf("Commercial requirements"),
    );
    // A category with no rows is not printed at all.
    expect(DOC).not.toContain("Legal requirements");
    expect(DOC).not.toContain("Experience requirements");
  });

  test("gives each requirement a heading with its ref and obligation", () => {
    expect(DOC).toContain(">[REQ-001] 3. Evaluation criteria (Mandatory)<");
    expect(DOC).toContain(">[REQ-002] 4. Pricing (Desirable)<");
  });

  test("the italic callout holds the exact quote, source and deadline", () => {
    expect(DOC).toContain(">The Supplier shall hold ISO 27001 certification &amp; provide a policy.");
    expect(DOC).toContain("Page 12 · Sec 3 (Line 45) · Deadline: 2026-03-31<");
    expect(DOC).toContain("Sec 4 (Line 80) · Deadline: not stated<");
    // The quote keeps its own characters; only XML metacharacters are escaped.
    expect(DOC).toContain("The Supplier should provide &lt;hosting&gt; pricing.");
  });

  test("carries the word-limit tag and the response placeholder", () => {
    expect(DOC).toContain("[Target Word Limit: 500 words]");
    expect(DOC).toContain("[Target Word Limit: not stated]");
    expect(DOC).toContain("[Insert supplier response here...]");
    expect(DOC).toContain("[Category: Technical]");
    expect(DOC).toContain("[Potential dealbreaker: Certification or standard:");
  });
});

describe("the appendices", () => {
  test("the audit appendix carries both fingerprints and every source location", () => {
    expect(DOC).toContain("Audit appendix: every requirement, with its source location");
    expect(DOC).toContain(fingerprintSource(SOURCE));
    expect(DOC).toContain(fingerprintMatrix(INPUT.requirements));
    expect(DOC).toContain("location: page 12 · 3. Evaluation criteria · line 45");
    expect(DOC).toContain("in source: yes");
  });

  test("the compliance appendix carries the verdict and the honesty note", () => {
    expect(DOC).toContain("Compliance appendix: every requirement, with its verdict");
    expect(DOC).toContain("[REQ-001] Met · ISO 27001 certificate · ref CERT-12345 · expires 2026-08-01");
    expect(DOC).toContain("We do not verify certificates with the issuer");
  });

  test("an empty matrix still produces a readable document", () => {
    const empty = parts(
      buildResponseSkeletonDocx({ ...INPUT, requirements: [], coverage: {}, compliance: {} }),
    );
    const body = empty["word/document.xml"] as string;
    expect(body).toContain("No requirements yet");
    expect(body).toContain("No requirements to audit: the matrix is empty.");
    expect(body).toContain("No requirements to evaluate: the matrix is empty.");
    expect(buildExportModel({ ...INPUT, requirements: [] }).groups.length).toBe(0);
  });
});

describe("determinism and naming", () => {
  test("the same input always produces the same bytes", () => {
    const a = buildResponseSkeletonDocxBytes(buildExportModel(INPUT));
    const b = buildResponseSkeletonDocxBytes(buildExportModel(INPUT));
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });

  test("the file name is a dated, safe .docx", () => {
    expect(docxFileName("NHS case management RFP!", GENERATED)).toBe(
      "tendershred-response-skeleton-nhs-case-management-rfp-2025-03-01.docx",
    );
  });
});
