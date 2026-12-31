import { describe, expect, test } from "bun:test";

import type { MatchResult } from "~/lib/match";
import {
  COVERED_THRESHOLD,
  MANDATORY_WEIGHT,
  buildExecutiveSummary,
  countsTowardGaps,
  coverageBand,
  deadlinePressure,
  wordLimitPressure,
} from "./summary";
import type { SummaryRequirement } from "./summary";

const NOW = new Date("2025-03-01T09:00:00.000Z");

function match(score: number, evidenceTitle: string | null = null): MatchResult {
  return {
    score,
    evidenceId: evidenceTitle ? `ev-${score}` : null,
    evidenceTitle,
    evidenceType: evidenceTitle ? "case-study" : null,
    keywordScore: score / 100,
    categoryScore: 0,
    matchedTerms: [],
  };
}

function requirement(
  id: string,
  overrides: Partial<SummaryRequirement> = {},
): SummaryRequirement {
  return {
    id,
    ref: `REQ-${id}`,
    quote: `Requirement ${id}`,
    category: "Technical",
    obligation: "Mandatory",
    wordLimit: null,
    deadlineRaw: null,
    deadlineIso: null,
    ...overrides,
  };
}

describe("coverageBand", () => {
  test("splits 0–100 into gap, partial and covered", () => {
    expect(coverageBand(0)).toBe("gap");
    expect(coverageBand(24)).toBe("gap");
    expect(coverageBand(25)).toBe("partial");
    expect(coverageBand(COVERED_THRESHOLD - 1)).toBe("partial");
    expect(coverageBand(COVERED_THRESHOLD)).toBe("covered");
    expect(coverageBand(100)).toBe("covered");
  });
});

describe("deadlinePressure", () => {
  test("ranks a passed deadline worst, then today, then nearer dates", () => {
    const past = deadlinePressure("2025-02-20", null, NOW);
    const today = deadlinePressure("2025-03-01", null, NOW);
    const three = deadlinePressure("2025-03-04", null, NOW);
    const twenty = deadlinePressure("2025-03-21", null, NOW);
    const far = deadlinePressure("2025-09-01", null, NOW);

    expect(past.daysUntil).toBe(-9);
    expect(past.label).toBe("deadline passed");
    expect(past.points).toBeGreaterThan(today.points);
    expect(today.points).toBeGreaterThan(three.points);
    expect(three.points).toBeGreaterThan(twenty.points);
    expect(twenty.points).toBeGreaterThan(far.points);
    expect(today.label).toBe("due today");
    expect(three.label).toBe("due in 3 days");
  });

  test("an unparsed deadline still counts, no deadline does not", () => {
    expect(deadlinePressure(null, "within 30 days", NOW).points).toBeGreaterThan(0);
    expect(deadlinePressure(null, "within 30 days", NOW).daysUntil).toBeNull();
    expect(deadlinePressure(null, null, NOW)).toEqual({ daysUntil: null, points: 0, label: null });
  });
});

describe("wordLimitPressure", () => {
  test("tighter caps add more pressure", () => {
    expect(wordLimitPressure(null).points).toBe(0);
    expect(wordLimitPressure(100).points).toBeGreaterThan(wordLimitPressure(250).points);
    expect(wordLimitPressure(250).points).toBeGreaterThan(wordLimitPressure(500).points);
    expect(wordLimitPressure(500).points).toBeGreaterThan(wordLimitPressure(5000).points);
    expect(wordLimitPressure(150).label).toBe("150-word cap");
  });
});

describe("buildExecutiveSummary", () => {
  const requirements = [
    requirement("1", { deadlineIso: "2025-03-04" }),
    requirement("2", { deadlineIso: "2025-06-01" }),
    requirement("3", { deadlineIso: "2025-03-03" }),
    requirement("4"),
    requirement("5", { obligation: "Desirable" }),
  ];
  const coverage: Record<string, MatchResult> = {
    "1": match(0),
    "2": match(0),
    "3": match(40, "NHS case study"),
    "4": match(100, "ISO 27001 certification"),
    "5": match(0),
  };
  const summary = buildExecutiveSummary(requirements, coverage, NOW);

  test("weights the fit score towards mandatory requirements", () => {
    // (0 + 0 + 40 + 100) × 3 + 0 × 1, over 3×4 + 1
    expect(summary.fitScore).toBe(32);
    expect(summary.weights.mandatory).toBe(MANDATORY_WEIGHT);
  });

  test("counts covered, partial and gap rows", () => {
    expect(summary.total).toBe(5);
    expect(summary.mandatory).toBe(4);
    expect(summary.desirable).toBe(1);
    expect(summary.counts).toEqual({ covered: 1, partial: 1, gap: 3 });
    expect(summary.mandatoryCounts).toEqual({ covered: 1, partial: 1, gap: 2 });
    expect(summary.empty).toBe(false);
  });

  test("ranks uncovered mandatory rows first, then deadline pressure", () => {
    expect(summary.gaps.map((gap) => gap.ref)).toEqual(["REQ-1", "REQ-2", "REQ-3"]);
    expect(summary.gaps[0]?.band).toBe("gap");
    expect(summary.gaps[0]?.riskScore).toBeGreaterThan(summary.gaps[1]?.riskScore ?? 0);
    // The weak row has the tightest deadline but still ranks behind both gaps.
    expect(summary.gaps[2]?.band).toBe("partial");
    expect(summary.gaps[2]?.evidenceTitle).toBe("NHS case study");
  });

  test("never lists desirable rows, and never lists covered ones", () => {
    expect(summary.gaps.every((gap) => gap.obligation === "Mandatory")).toBe(true);
    expect(summary.gaps.some((gap) => gap.ref === "REQ-4")).toBe(false);
    expect(summary.gaps.some((gap) => gap.ref === "REQ-5")).toBe(false);
  });

  test("carries the signals the UI shows", () => {
    const first = summary.gaps[0];
    expect(first?.signals).toContain("no evidence");
    expect(first?.signals).toContain("due in 3 days");
    expect(first?.reason).toBe("No evidence item covers this requirement.");
    expect(summary.gaps[2]?.signals).toContain("weak match");
  });

  test("uses word-limit pressure to break ties inside a band", () => {
    const tight = buildExecutiveSummary(
      [
        requirement("1", { wordLimit: 100 }),
        requirement("2"),
      ],
      { "1": match(0), "2": match(0) },
      NOW,
    );
    expect(tight.gaps[0]?.ref).toBe("REQ-1");
    expect(tight.gaps[0]?.signals).toContain("100-word cap");
  });

  test("uses the nearer deadline to break ties at equal scores", () => {
    const ranked = buildExecutiveSummary(
      [
        requirement("1", { deadlineIso: "2025-03-25" }),
        requirement("2", { deadlineIso: "2025-03-02" }),
      ],
      { "1": match(0), "2": match(0) },
      NOW,
    );
    expect(ranked.gaps[0]?.ref).toBe("REQ-2");
  });

  test("an empty matrix scores zero and has no gaps", () => {
    const empty = buildExecutiveSummary([], {}, NOW);
    expect(empty.fitScore).toBe(0);
    expect(empty.empty).toBe(true);
    expect(empty.gaps).toEqual([]);
    expect(empty.counts).toEqual({ covered: 0, partial: 0, gap: 0 });
  });

  test("is deterministic", () => {
    expect(buildExecutiveSummary(requirements, coverage, NOW)).toEqual(summary);
  });

  test("assumes evidence exists unless the caller says otherwise", () => {
    expect(summary.hasEvidence).toBe(true);
  });
});

describe("countsTowardGaps", () => {
  test("keeps the rows a supplier answers with company evidence", () => {
    expect(countsTowardGaps({ requirementType: "narrative response" })).toBe(true);
    expect(countsTowardGaps({ requirementType: "evidence response" })).toBe(true);
    expect(countsTowardGaps({ requirementType: "supplier obligation" })).toBe(true);
    expect(countsTowardGaps({ requirementType: "optional action" })).toBe(true);
    expect(countsTowardGaps({ responseType: "narrative" })).toBe(true);
    expect(countsTowardGaps({ responseType: "evidence" })).toBe(true);
  });

  test("drops rows that cannot be answered with company evidence", () => {
    expect(countsTowardGaps({ requirementType: "submission instruction" })).toBe(false);
    expect(countsTowardGaps({ requirementType: "buyer obligation" })).toBe(false);
    expect(countsTowardGaps({ requirementType: "evaluation criterion" })).toBe(false);
    expect(countsTowardGaps({ requirementType: "exemption" })).toBe(false);
    expect(countsTowardGaps({ requirementType: "informational clause" })).toBe(false);
    expect(countsTowardGaps({ responseType: "none" })).toBe(false);
  });

  test("decides on the type fields, never on the quote wording", () => {
    // A narrative response about payment terms is still answerable.
    expect(
      countsTowardGaps({ requirementType: "narrative response", responseType: "narrative" }),
    ).toBe(true);
    // An untyped row counts, so older matrices keep their gap list.
    expect(countsTowardGaps({})).toBe(true);
  });
});

describe("buildExecutiveSummary gap exclusion", () => {
  const requirements = [
    requirement("1", { requirementType: "narrative response" }),
    requirement("2", { requirementType: "submission instruction" }),
    requirement("3", { requirementType: "buyer obligation" }),
    requirement("4", { requirementType: "evaluation criterion" }),
    requirement("5", { requirementType: "exemption" }),
    requirement("6", { requirementType: "informational clause" }),
    requirement("7", { requirementType: "supplier obligation", responseType: "none" }),
    requirement("8", { requirementType: "evidence response", responseType: "evidence" }),
  ];
  const coverage: Record<string, MatchResult> = Object.fromEntries(
    requirements.map((req) => [req.id, match(0)]),
  );

  test("the gap list keeps only rows company evidence can answer", () => {
    const summary = buildExecutiveSummary(requirements, coverage, NOW);
    expect(summary.gaps.map((gap) => gap.ref)).toEqual(["REQ-1", "REQ-8"]);
  });

  test("excluded rows still count in the matrix totals and bands", () => {
    const summary = buildExecutiveSummary(requirements, coverage, NOW);
    expect(summary.total).toBe(8);
    expect(summary.counts.gap).toBe(8);
    expect(summary.mandatoryCounts.gap).toBe(8);
  });
});

describe("buildExecutiveSummary with no evidence", () => {
  const requirements = [
    requirement("1", { requirementType: "narrative response" }),
    requirement("2", { requirementType: "supplier obligation" }),
  ];
  const summary = buildExecutiveSummary(
    requirements,
    { "1": match(0), "2": match(0) },
    NOW,
    {},
    { hasEvidence: false },
  );

  test("flags that coverage is not calculated and lists no gaps", () => {
    expect(summary.hasEvidence).toBe(false);
    expect(summary.gaps).toEqual([]);
    expect(summary.total).toBe(2);
    expect(summary.empty).toBe(false);
  });
});
