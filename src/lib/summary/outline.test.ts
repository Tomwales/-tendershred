import { describe, expect, test } from "bun:test";

import { fingerprintMatrix, fingerprintSource } from "~/lib/fingerprint";
import type { MatchResult } from "~/lib/match";
import type { Evidence } from "~/lib/store/types";
import { buildResponseOutline, outlineFileName } from "./outline";
import type { SummaryRequirement } from "./summary";

const GENERATED = new Date("2025-03-01T09:30:00.000Z");

/** The tender text the two rows were parsed from. */
const SOURCE = [
  "3. Evaluation criteria",
  "The Supplier shall provide hosting | support for the service.",
  "4. Certifications",
  "The Supplier shall hold ISO 27001 certification.",
].join("\n");

const CERT: Evidence = {
  id: "ev-cert",
  userId: "u1",
  title: "ISO 27001 certification",
  type: "certification",
  body: "Certificate 12345, valid until 2026.",
  tags: ["ISO 27001", "accreditation"],
  createdAt: "2025-01-01T00:00:00.000Z",
  updatedAt: "2025-01-01T00:00:00.000Z",
};

const POLICY: Evidence = {
  id: "ev-policy",
  userId: "u1",
  title: "Data protection policy",
  type: "policy",
  body: "Covers GDPR, retention and confidentiality.",
  tags: ["GDPR"],
  createdAt: "2025-01-01T00:00:00.000Z",
  updatedAt: "2025-01-01T00:00:00.000Z",
};

function match(score: number, evidence?: Evidence): MatchResult {
  return {
    score,
    evidenceId: evidence?.id ?? null,
    evidenceTitle: evidence?.title ?? null,
    evidenceType: evidence?.type ?? null,
    keywordScore: score / 100,
    categoryScore: 0,
    matchedTerms: [],
  };
}

const REQUIREMENTS: SummaryRequirement[] = [
  {
    id: "r1",
    ref: "REQ-001",
    quote: "The Supplier shall provide hosting | support for the service.",
    category: "Technical",
    obligation: "Mandatory",
    wordLimit: 200,
    deadlineRaw: "10 March 2025",
    deadlineIso: "2025-03-10",
    page: 4,
    section: "3. Evaluation criteria",
    line: 88,
  },
  {
    id: "r2",
    ref: "REQ-002",
    quote: "The Supplier shall hold ISO 27001 certification.",
    category: "Experience",
    obligation: "Mandatory",
    wordLimit: null,
    deadlineRaw: null,
    deadlineIso: null,
  },
];

const COVERAGE: Record<string, MatchResult> = {
  r1: match(0),
  r2: match(80, CERT),
};

describe("buildResponseOutline", () => {
  const markdown = buildResponseOutline({
    projectName: "NHS Case Management Tender",
    sourceText: SOURCE,
    requirements: REQUIREMENTS,
    coverage: COVERAGE,
    evidence: [CERT, POLICY],
    generatedAt: GENERATED,
  });

  test("opens with the project and the fit score", () => {
    expect(markdown.startsWith("# Response Outline: NHS Case Management Tender")).toBe(true);
    expect(markdown).toContain("Generated 2025-03-01 09:30 UTC by TenderShred.");
    // (0 × 3 + 80 × 3) / 6
    expect(markdown).toContain("- **Fit score:** 40%");
    expect(markdown).toContain("1 covered · 0 partial · 1 gaps");
  });

  test("ranks the uncovered mandatory requirement first", () => {
    expect(markdown).toContain("## Risk-ranked gaps");
    expect(markdown).toContain("1. **REQ-001**");
    expect(markdown).toContain("No evidence item covers this requirement.");
    expect(markdown).toContain("200-word cap");
    expect(markdown.indexOf("REQ-001")).toBeLessThan(markdown.indexOf("## Compliance matrix"));
  });

  test("exports the full matrix with every column and escaped pipes", () => {
    expect(markdown).toContain(
      "| ID | Verbatim quote | Source | Category | Obligation | Word limit | Deadline | Coverage | Covering evidence |",
    );
    expect(markdown).toContain(
      "| REQ-001 | The Supplier shall provide hosting \\| support for the service. | page 4 · 3. Evaluation criteria · line 88 | Technical | Mandatory | 200 | 2025-03-10 | 0% gap | · |",
    );
    expect(markdown).toContain(
      "| REQ-002 | The Supplier shall hold ISO 27001 certification. | · | Experience | Mandatory | · | · | 80% covered | ISO 27001 certification |",
    );
  });

  test("prints the source and matrix fingerprints in the header", () => {
    expect(markdown).toContain("## Fingerprints");
    const source = /- \*\*Source text \(SHA-256, layout normalised\):\*\* `([0-9a-f]{64})`/.exec(
      markdown,
    );
    const matrix = /- \*\*Compliance matrix \(SHA-256\):\*\* `([0-9a-f]{64})`/.exec(markdown);
    expect(source?.[1]).toHaveLength(64);
    expect(matrix?.[1]).toHaveLength(64);
    // Same document, same matrix: both hashes are reproducible from the inputs.
    expect(markdown).toContain(`\`${fingerprintSource(SOURCE)}\``);
    expect(markdown).toContain(`\`${fingerprintMatrix(REQUIREMENTS)}\``);
    expect(markdown.indexOf("## Fingerprints")).toBeLessThan(
      markdown.indexOf("## Executive summary"),
    );
  });

  test("appends an audit appendix with every quote and its location", () => {
    expect(markdown).toContain("## Audit appendix");
    expect(markdown).toContain("### REQ-001");
    expect(markdown).toContain("- location: page 4 · 3. Evaluation criteria · line 88");
    expect(markdown).toContain("- in source: yes");
    expect(markdown).toContain("> The Supplier shall provide hosting | support for the service.");
    expect(markdown).toContain("### REQ-002");
    expect(markdown).toContain("- location: location not recorded");
    expect(markdown.indexOf("## Audit appendix")).toBeGreaterThan(
      markdown.indexOf("## Evidence appendix"),
    );
  });

  test("appends the evidence cited, with tags and the requirements it covers", () => {
    expect(markdown).toContain("## Evidence appendix");
    expect(markdown).toContain("### ISO 27001 certification");
    expect(markdown).toContain("- id: `ev-cert` · type: certification");
    expect(markdown).toContain("- tags: ISO 27001, accreditation");
    expect(markdown).toContain("- covers: REQ-002 (80%)");
    expect(markdown).toContain("_Not cited: Data protection policy._");
    expect(markdown).not.toContain("### Data protection policy");
  });

  test("an empty matrix still exports a valid outline", () => {
    const empty = buildResponseOutline({
      projectName: "Empty tender",
      sourceText: "",
      requirements: [],
      coverage: {},
      evidence: [],
      generatedAt: GENERATED,
    });
    expect(empty).toContain("- **Fit score:** 0%");
    expect(empty).toContain("_No requirements have been parsed for this project yet._");
    expect(empty).toContain("_No mandatory gaps: every mandatory requirement is covered._");
    expect(empty).toContain("_No evidence item is cited");
  });

  test("is deterministic for a fixed clock", () => {
    const again = buildResponseOutline({
      projectName: "NHS Case Management Tender",
      sourceText: SOURCE,
      requirements: REQUIREMENTS,
      coverage: COVERAGE,
      evidence: [CERT, POLICY],
      generatedAt: GENERATED,
    });
    expect(again).toBe(markdown);
  });
});

describe("outlineFileName", () => {
  test("slugifies the project name and dates the file", () => {
    expect(outlineFileName("NHS Case Management Tender", GENERATED)).toBe(
      "tendershred-response-outline-nhs-case-management-tender-2025-03-01.md",
    );
    expect(outlineFileName("///", GENERATED)).toBe(
      "tendershred-response-outline-tender-2025-03-01.md",
    );
  });
});
