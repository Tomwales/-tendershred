import { describe, expect, test } from "bun:test";

import { buildResponseOutline } from "~/lib/summary/outline";
import { buildExecutiveSummary } from "~/lib/summary/summary";
import type { SummaryRequirement } from "~/lib/summary/summary";

import { countVerdicts, evaluateProject, projectsDependingOn } from "./apply";
import type { ComplianceFact } from "./types";

const TODAY = "2026-12-06";

function fact(overrides: Partial<ComplianceFact> & Pick<ComplianceFact, "type">): ComplianceFact {
  return {
    id: `fact-${overrides.type}`,
    accountId: "acct-1",
    held: true,
    updatedAt: "2026-11-01T09:00:00.000Z",
    ...overrides,
  };
}

function requirement(id: string, quote: string): SummaryRequirement {
  return {
    id,
    ref: id.toUpperCase(),
    quote,
    category: "Legal",
    obligation: "Mandatory",
    wordLimit: null,
    deadlineRaw: null,
    deadlineIso: null,
    line: 1,
    page: null,
    section: null,
  };
}

const REQS = [
  requirement("req-1", "The Supplier shall maintain professional indemnity insurance of £5m."),
  requirement("req-2", "The Supplier shall hold ISO 27001 certification."),
  requirement("req-3", "The Supplier shall provide a safeguarding policy."),
  requirement("req-4", "The solution must export to CSV."),
];

describe("evaluateProject", () => {
  test("gives every requirement a verdict and joins it to the fact that answered it", () => {
    const facts = [
      fact({
        type: "insurance.professional_indemnity",
        value: "£5m",
        reference: "Policy PI-2026-88",
        expiresAt: "2027-02-14",
      }),
      fact({ type: "cert.iso_27001", held: false }),
    ];

    const verdicts = evaluateProject(REQS, facts, TODAY);

    expect(verdicts["req-1"]?.verdict).toBe("met");
    expect(verdicts["req-1"]?.factLabel).toBe("Professional indemnity insurance");
    expect(verdicts["req-1"]?.reference).toBe("Policy PI-2026-88");
    expect(verdicts["req-1"]?.expiresAt).toBe("2027-02-14");

    expect(verdicts["req-2"]?.verdict).toBe("not_met");
    expect(verdicts["req-2"]?.factLabel).toBe("ISO 27001");

    // No fact recorded → needs answer, never a guess.
    expect(verdicts["req-3"]?.verdict).toBe("needs_answer");
    expect(verdicts["req-3"]?.expiresAt).toBeNull();

    // Nothing in the catalogue covers this quote.
    expect(verdicts["req-4"]?.verdict).toBe("needs_answer");
    expect(verdicts["req-4"]?.factLabel).toBeNull();
  });

  test("an expiring fact reads as expiring soon, an expired one as expired", () => {
    const soon = evaluateProject(
      [REQS[0] as SummaryRequirement],
      [fact({ type: "insurance.professional_indemnity", expiresAt: "2027-01-10" })],
      TODAY,
    );
    expect(soon["req-1"]?.verdict).toBe("expiring_soon");

    const gone = evaluateProject(
      [REQS[0] as SummaryRequirement],
      [fact({ type: "insurance.professional_indemnity", expiresAt: "2026-11-30" })],
      TODAY,
    );
    expect(gone["req-1"]?.verdict).toBe("expired");
  });

  test("counts every verdict, and counts zero when there is no profile", () => {
    const verdicts = evaluateProject(
      REQS,
      [
        fact({ type: "insurance.professional_indemnity", expiresAt: "2027-01-10" }),
        fact({ type: "cert.iso_27001", held: false }),
      ],
      TODAY,
    );

    expect(countVerdicts(verdicts)).toEqual({
      met: 0,
      expiring_soon: 1,
      expired: 0,
      not_met: 1,
      needs_answer: 2,
    });
    expect(countVerdicts(undefined)).toEqual({
      met: 0,
      expiring_soon: 0,
      expired: 0,
      not_met: 0,
      needs_answer: 0,
    });
  });
});

describe("projectsDependingOn", () => {
  test("names only the projects whose requirements the fact answers", () => {
    const dependent = projectsDependingOn(
      [
        { id: "p1", name: "NHS case management", quotes: [REQS[0]!.quote, REQS[3]!.quote] },
        { id: "p2", name: "ISO only", quotes: [REQS[1]!.quote] },
      ],
      "insurance.professional_indemnity",
    );

    expect(dependent).toEqual([
      { id: "p1", name: "NHS case management", requirementCount: 1 },
    ]);
  });
});

describe("executive summary and export carry the verdicts", () => {
  const facts = [
    fact({
      type: "insurance.professional_indemnity",
      value: "£5m",
      reference: "Policy PI-2026-88",
      expiresAt: "2027-01-10",
    }),
    fact({ type: "cert.iso_27001", held: false }),
  ];
  const verdicts = evaluateProject(REQS, facts, TODAY);

  test("the summary reports the five counts", () => {
    const summary = buildExecutiveSummary(REQS, {}, new Date(`${TODAY}T00:00:00Z`), verdicts);
    expect(summary.hasCompliance).toBe(true);
    expect(summary.compliance.expiring_soon).toBe(1);
    expect(summary.compliance.not_met).toBe(1);
    expect(summary.compliance.needs_answer).toBe(2);
  });

  test("the export ends with a compliance appendix listing verdict, fact, reference and expiry", () => {
    const markdown = buildResponseOutline({
      projectName: "NHS case management",
      sourceText: REQS.map((r) => r.quote).join("\n"),
      requirements: REQS,
      coverage: {},
      evidence: [],
      compliance: verdicts,
      generatedAt: new Date(`${TODAY}T00:00:00Z`),
    });

    expect(markdown).toContain("## Compliance appendix");
    expect(markdown.indexOf("## Compliance appendix")).toBeGreaterThan(
      markdown.indexOf("## Audit appendix"),
    );
    expect(markdown).toContain(
      "- **REQ-1**: Expiring soon · Professional indemnity insurance · ref Policy PI-2026-88 · expires 2027-01-10",
    );
    expect(markdown).toContain("- **REQ-2**: Not met · ISO 27001");
    expect(markdown).toContain("- **REQ-3**: Needs answer");
    expect(markdown).toContain("Compliance profile:** 0 met · 1 expiring soon · 0 expired");
  });

  test("the demo, no profile, gets needs answer everywhere and no column", () => {
    const summary = buildExecutiveSummary(REQS, {}, new Date(`${TODAY}T00:00:00Z`));
    expect(summary.hasCompliance).toBe(false);
    expect(summary.compliance.needs_answer).toBe(0);
  });
});
