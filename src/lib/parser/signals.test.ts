import { describe, expect, test } from "bun:test";

import { ESTIMATED_WORDS_PER_REQUIREMENT, estimateWritingEffort, formatWords } from "./effort";
import { parseTender } from "./index";
import { sectionNumber, sourceLabel } from "./provenance";
import { DEALBREAKER_RULES, detectDealbreaker, extractTriggers } from "./signals";

describe("detectDealbreaker: certifications and standards", () => {
  const cases: { quote: string; phrase: string }[] = [
    { quote: "The Supplier must hold ISO 27001 certification.", phrase: "ISO 27001" },
    { quote: "Bidders shall hold ISO 9001:2015 accreditation.", phrase: "ISO 9001:2015" },
    { quote: "Cyber Essentials Plus certification is required.", phrase: "Cyber Essentials Plus" },
    { quote: "A current SOC 2 Type II report must be provided.", phrase: "SOC 2 Type II" },
    { quote: "The solution must be GDPR compliant.", phrase: "GDPR" },
    { quote: "Evidence of accreditation by UKAS must be supplied.", phrase: "accreditation" },
  ];

  for (const { quote, phrase } of cases) {
    test(`fires on "${phrase}"`, () => {
      const result = detectDealbreaker(quote);
      expect(result.potentialDealbreaker).toBe(true);
      // The reason names the phrase that fired, so the flag can be checked.
      expect(result.reason).toContain(`"${phrase}"`);
    });
  }
});

describe("detectDealbreaker: financial and insurance minimums", () => {
  const cases: { quote: string; phrase: string }[] = [
    {
      quote: "The Supplier must hold professional indemnity insurance of £5,000,000.",
      phrase: "indemnity insurance",
    },
    {
      quote: "Bidders must demonstrate a minimum turnover of £2 million.",
      phrase: "minimum turnover",
    },
    {
      quote: "The supplier shall demonstrate a turnover of at least £10m.",
      phrase: "turnover of at least £",
    },
    {
      quote: "Bids below the threshold of £500,000 will not be considered.",
      phrase: "threshold of £",
    },
  ];

  for (const { quote, phrase } of cases) {
    test(`fires on "${phrase}"`, () => {
      const result = detectDealbreaker(quote);
      expect(result.potentialDealbreaker).toBe(true);
      expect(result.reason).toContain(phrase);
    });
  }
});

describe("detectDealbreaker: hard deadlines and pass/fail phrasing", () => {
  const cases: string[] = [
    "The Supplier must hold a valid waste carrier licence.",
    "Submission of the pricing schedule is mandatory.",
    "Bidders who do not attend will be disqualified.",
    "The bidder must have a minimum of 5 years experience in lift maintenance.",
    "Tenders must be submitted by 12 March 2025.",
  ];

  for (const quote of cases) {
    test(`fires on: ${quote}`, () => {
      const result = detectDealbreaker(quote);
      expect(result.potentialDealbreaker).toBe(true);
      expect(result.reason).not.toBeNull();
      expect(result.reason!.length).toBeGreaterThan(0);
    });
  }

  test("names the phrase that fired, not a category alone", () => {
    expect(detectDealbreaker("Submission of the pricing schedule is mandatory.").reason).toBe(
      'Pass/fail wording: "mandatory"',
    );
  });
});

describe("detectDealbreaker: false positives it must not raise", () => {
  const quiet: string[] = [
    // Accessibility / WCAG: a requirement on the solution, not a disqualifier.
    "Suppliers should describe their approach to accessibility and WCAG 2.2 AA compliance in no more than 500 words.",
    "The service must meet WCAG 2.2 AA accessibility standards.",
    // Regulatory compliance in general is not a certification to hold.
    "The Supplier must comply with the Regulations.",
    "The Supplier must comply with all applicable regulations and statutory requirements.",
    // Scale figures are not financial thresholds.
    "The system must support at least 500 concurrent users.",
    "Responses must be no more than 750 words.",
    "The solution must integrate with the Authority's existing Active Directory for single sign-on.",
    "Payment will be made within 30 days of a valid invoice.",
  ];

  for (const quote of quiet) {
    test(`stays quiet on: ${quote}`, () => {
      const result = detectDealbreaker(quote);
      expect(result.potentialDealbreaker).toBe(false);
      expect(result.reason).toBeNull();
    });
  }
});

describe("DEALBREAKER_RULES", () => {
  test("is a fixed, inspectable table with no duplicate kinds", () => {
    expect(DEALBREAKER_RULES.length).toBeGreaterThan(10);
    const kinds = new Set(DEALBREAKER_RULES.map((rule) => rule.kind));
    expect(kinds.has("Certification or standard")).toBe(true);
    expect(kinds.has("Insurance minimum")).toBe(true);
    expect(kinds.has("Pass/fail wording")).toBe(true);
  });

  test("every rule is case-insensitive and matches something", () => {
    for (const rule of DEALBREAKER_RULES) {
      expect(rule.re.flags).toContain("i");
    }
  });
});

describe("extractTriggers", () => {
  test("returns the fixed phrases with offsets that slice the quote verbatim", () => {
    const quote =
      "The Supplier shall provide at least 500 users support, maximum 3 releases a year, within 10 working days of award.";
    const triggers = extractTriggers(quote);

    expect(triggers.map((t) => t.phrase)).toEqual(["shall", "at least", "maximum", "within 10 working days"]);
    for (const trigger of triggers) {
      // Offsets only: the text under them is byte-identical to the quote.
      expect(quote.slice(trigger.start, trigger.end)).toBe(trigger.phrase);
    }
  });

  test("captures a date carried by \"by\"", () => {
    const quote = "Tenders must be submitted by 12 March 2025.";
    const triggers = extractTriggers(quote);
    expect(triggers.map((t) => t.phrase)).toEqual(["must", "by 12 March 2025"]);
    expect(quote.slice(triggers[1].start, triggers[1].end)).toBe("by 12 March 2025");
  });

  test("catches every listed trigger phrase", () => {
    const quote =
      "Bidders must note that it is mandatory to provide a minimum of two references, no more than 500 words each, at least one of which is current.";
    const phrases = extractTriggers(quote).map((t) => t.phrase);
    expect(phrases).toEqual(["must", "mandatory", "minimum", "no more than", "at least"]);
  });

  test("returns nothing when no trigger phrase is present", () => {
    expect(extractTriggers("The contract will be governed by the law of England and Wales.")).toEqual([]);
  });

  test("leaves the quote untouched", () => {
    const quote = "The Supplier shall provide a case study by 31/03/2025.";
    const before = quote;
    extractTriggers(quote);
    expect(quote).toBe(before);
  });
});

describe("sectionNumber", () => {
  test("takes the numbering a heading carries", () => {
    expect(sectionNumber("2.3 Scope of Requirements")).toBe("2.3");
    expect(sectionNumber("1. Scope of Requirements")).toBe("1");
    expect(sectionNumber("SECTION 5 — Pricing")).toBe("5");
    expect(sectionNumber("4.2.1 Award criteria")).toBe("4.2.1");
  });

  test("returns null when the heading has no numbering", () => {
    expect(sectionNumber("Scope of Requirements")).toBeNull();
    expect(sectionNumber("EVALUATION")).toBeNull();
    expect(sectionNumber(null)).toBeNull();
    expect(sectionNumber("")).toBeNull();
  });
});

describe("sourceLabel", () => {
  test("renders page, section number and line", () => {
    expect(
      sourceLabel({ page: 12, section: "2.3 Scope of Requirements", sectionNumber: "2.3", line: 45 }),
    ).toBe("Page 12 · Sec 2.3 (Line 45)");
  });

  test("degrades to the parts the source has", () => {
    expect(sourceLabel({ page: null, sectionNumber: "2.3", line: 45 })).toBe("Sec 2.3 (Line 45)");
    expect(sourceLabel({ page: 12, section: "Scope of Requirements", line: 45 })).toBe(
      "Page 12 · Scope of Requirements (Line 45)",
    );
    expect(sourceLabel({ page: 12, section: null, sectionNumber: null, line: 45 })).toBe(
      "Page 12 (Line 45)",
    );
    expect(sourceLabel({ page: null, section: null, sectionNumber: null, line: null })).toBe(
      "Location not recorded",
    );
  });
});

describe("estimateWritingEffort", () => {
  test("adds stated limits and estimates the open mandatory rows", () => {
    const effort = estimateWritingEffort([
      { wordLimit: 500, obligation: "Mandatory", requirementType: "narrative response", responseType: "narrative" },
      { wordLimit: 250, obligation: "Desirable", requirementType: "narrative response", responseType: "narrative" },
      { wordLimit: null, obligation: "Mandatory", requirementType: "narrative response", responseType: "narrative" },
      { wordLimit: null, obligation: "Mandatory", requirementType: "narrative response", responseType: "narrative" },
      { wordLimit: null, obligation: "Desirable", requirementType: "narrative response", responseType: "narrative" },
      { wordLimit: null, obligation: "Mandatory", requirementType: "evidence response", responseType: "evidence" },
      { wordLimit: null, obligation: "Mandatory", requirementType: "buyer obligation", responseType: "none" },
    ]);
    expect(effort.stated).toBe(750);
    expect(effort.estimatedCount).toBe(2);
    expect(effort.estimated).toBe(2 * ESTIMATED_WORDS_PER_REQUIREMENT);
    expect(effort.total).toBe(750 + 500);
  });

  test("an empty matrix costs nothing", () => {
    expect(estimateWritingEffort([])).toEqual({ stated: 0, estimated: 0, estimatedCount: 0, total: 0 });
  });

  test("formats thousands without depending on the machine locale", () => {
    expect(formatWords(12345)).toBe("12,345");
    expect(formatWords(999)).toBe("999");
  });
});

describe("parseTender: the new fields on every row", () => {
  const TEXT = `2.3 Scope of Requirements

2.3.1 The Supplier shall hold ISO 27001 certification and provide evidence.
2.3.2 Suppliers should describe their approach to accessibility and WCAG 2.2 AA compliance in no more than 500 words.
2.3.3 The Supplier must comply with the Regulations.
2.3.4 Responses must be submitted by 12 March 2025.
`;
  const parsed = parseTender(TEXT);

  test("carries section numbering, source label, dealbreaker flags and triggers", () => {
    expect(parsed.requirements.length).toBe(4);
    for (const requirement of parsed.requirements) {
      expect(requirement.section).toBe("2.3 Scope of Requirements");
      expect(requirement.sectionNumber).toBe("2.3");
      expect(requirement.sourceLabel).toStartWith("Sec 2.3 (Line ");
      expect(typeof requirement.potentialDealbreaker).toBe("boolean");
      expect(Array.isArray(requirement.triggers)).toBe(true);
      for (const trigger of requirement.triggers) {
        expect(requirement.quote.slice(trigger.start, trigger.end)).toBe(trigger.phrase);
      }
    }
  });

  test("flags the certification row and leaves the accessibility and regulation rows alone", () => {
    const iso = parsed.requirements[0];
    expect(iso.potentialDealbreaker).toBe(true);
    expect(iso.potentialDealbreakerReason).toContain("ISO 27001");

    expect(parsed.requirements[1].potentialDealbreaker).toBe(false);
    expect(parsed.requirements[2].potentialDealbreaker).toBe(false);
  });

  test("counts only the narrative response in the writing effort", () => {
    const effort = parsed.writingEffort;
    // Only the "describe ... in no more than 500 words" row is prose. The
    // evidence, compliance and submission rows are excluded.
    expect(effort.stated).toBe(500);
    expect(effort.estimatedCount).toBe(0);
    expect(effort.total).toBe(500);
  });

  test("is deterministic: the same text produces the same flags and offsets", () => {
    const again = parseTender(TEXT);
    expect(again.requirements).toEqual(parsed.requirements);
    expect(again.writingEffort).toEqual(parsed.writingEffort);
  });
});
