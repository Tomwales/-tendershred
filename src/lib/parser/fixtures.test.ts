import { describe, expect, test } from "bun:test";

import { parseTender } from "./index";
import type { ParsedRequirement } from "./types";

function one(text: string): ParsedRequirement {
  const parsed = parseTender(text);
  const row = parsed.requirements[0];
  if (!row) throw new Error(`no requirement parsed from: ${text}`);
  return row;
}

function row(parsed: ParsedRequirement[], needle: string): ParsedRequirement {
  const hit = parsed.requirements.find((r) => r.quote.includes(needle));
  if (!hit) throw new Error(`no requirement containing "${needle}"`);
  return hit;
}

describe("Phase 1 fixtures: requirement type, actor, polarity, response type", () => {
  test("buyer obligation: the Authority will provide access", () => {
    const r = one("The Authority will provide access to the data room.");
    expect(r.requirementType).toBe("buyer obligation");
    expect(r.actor).toBe("authority");
    expect(r.polarity).toBe("positive");
    expect(r.responseType).toBe("none");
    expect(r.potentialDealbreaker).toBe(false);
    expect(r.extractionReason.code).toBe("buyer-obligation");
    expect(r.extractionReason.text.length).toBeGreaterThan(0);
  });

  test("exemption: the Supplier shall not be required to hold a certificate", () => {
    const r = one("The Supplier shall not be required to hold ISO 27001 certification.");
    expect(r.requirementType).toBe("exemption");
    expect(r.actor).toBe("supplier");
    expect(r.polarity).toBe("exempt");
    expect(r.responseType).toBe("none");
    expect(r.potentialDealbreaker).toBe(false);
    expect(r.extractionReason.code).toBe("exemption-wording");
  });

  test("not a disqualifier: no dealbreaker flag", () => {
    const r = one("Non-attendance at the site visit will not be a cause for disqualification.");
    expect(r.potentialDealbreaker).toBe(false);
    expect(r.potentialDealbreakerReason).toBeNull();
    expect(r.requirementType).toBe("informational clause");
    expect(r.polarity).toBe("exempt");
    expect(r.extractionReason.code).toBe("non-disqualifying");
  });

  test("negative supplier obligation: must not subcontract is still a risk", () => {
    const r = one(
      "The Supplier must not subcontract any part of the contract without prior written approval.",
    );
    expect(r.requirementType).toBe("supplier obligation");
    expect(r.actor).toBe("supplier");
    expect(r.polarity).toBe("negative");
    expect(r.responseType).toBe("none");
    expect(r.potentialDealbreaker).toBe(true);
    expect(r.potentialDealbreakerReason ?? "").toContain("Subcontracting restriction");
    expect(r.extractionReason.code).toBe("supplier-prohibition");
  });

  test("optional action with a deadline: bidders may submit questions", () => {
    const r = one("Bidders may submit questions to the Authority by 20 March 2025.");
    expect(r.requirementType).toBe("optional action");
    expect(r.actor).toBe("bidder");
    expect(r.polarity).toBe("positive");
    expect(r.responseType).toBe("none");
    expect(r.deadline).toEqual({ raw: "20 March 2025", iso: "2025-03-20" });
    expect(r.extractionReason.code).toBe("optional-action");
  });

  test("narrative and evidence responses carry their response type", () => {
    const narrative = one(
      "Bidders should describe their approach to data migration in no more than 800 words.",
    );
    expect(narrative.requirementType).toBe("narrative response");
    expect(narrative.responseType).toBe("narrative");
    expect(narrative.wordLimit).toBe(800);

    const evidence = one(
      "Bidders must provide two references from similar projects delivered in the last three years.",
    );
    expect(evidence.requirementType).toBe("evidence response");
    expect(evidence.responseType).toBe("evidence");
  });

  test("submission instruction and contractual clause are neither narrative nor a risk", () => {
    const submission = one("Responses must be submitted by 12 March 2025.");
    expect(submission.requirementType).toBe("submission instruction");
    expect(submission.responseType).toBe("none");

    const contract = one("The contract will be governed by the law of England and Wales.");
    expect(contract.requirementType).toBe("informational clause");
    expect(contract.responseType).toBe("none");
  });
});

describe("Phase 1 fixtures: evaluation criteria and weights", () => {
  test("reads 'Technical 60%' and 'Price 40%'", () => {
    const parsed = parseTender(
      "Proposals will be evaluated on the following criteria.\nTechnical: 60%\nPrice: 40%\n",
    );
    expect(parsed.evaluationCriteria).toEqual([
      { name: "Technical", weight: 60, raw: "Technical: 60%" },
      { name: "Price", weight: 40, raw: "Price: 40%" },
    ]);
  });

  test("reads the percentage-first order too", () => {
    const parsed = parseTender("The evaluation will be weighted 60% technical and 40% price.");
    expect(parsed.evaluationCriteria.map((c) => [c.name, c.weight])).toEqual([
      ["Technical", 60],
      ["Price", 40],
    ]);
  });

  test("an evaluation criterion row is typed and carries its own weights", () => {
    const parsed = parseTender("Proposals must be scored 60% technical and 40% price.");
    const r = row(parsed, "scored");
    expect(r.requirementType).toBe("evaluation criterion");
    expect(r.evaluationCriteria.map((c) => [c.name, c.weight])).toEqual([
      ["Technical", 60],
      ["Price", 40],
    ]);
  });

  test("a percentage that names no criterion is not a weight", () => {
    expect(parseTender("VAT of 20% applies to all invoices.").evaluationCriteria).toEqual([]);
  });
});

describe("Phase 1 fixtures: writing effort counts narrative responses only", () => {
  const TEXT = `The Authority will provide access to the data room.
The Supplier shall not be required to hold ISO 27001 certification.
Bidders must provide two references from similar projects.
Bidders may submit questions to the Authority by 20 March 2025.
The contract will be governed by the law of England and Wales.
Responses must be submitted by 12 March 2025.
Tenders will be scored 60% technical and 40% price.
Bidders should describe their approach to mobilisation in no more than 600 words.
The Supplier shall provide a written method statement.
`;
  const parsed = parseTender(TEXT);

  test("excludes evidence, buyer, evaluation, deadline, exemption and contractual rows", () => {
    const effort = parsed.writingEffort;
    expect(effort.stated).toBe(600);
    // Only the open-ended "provide a written method statement" is estimated.
    expect(effort.estimatedCount).toBe(1);
    expect(effort.total).toBe(600 + 250);
  });

  test("every row carries a review status of unreviewed", () => {
    for (const r of parsed.requirements) expect(r.reviewStatus).toBe("unreviewed");
  });
});

describe("Phase 1 fixtures: tables, several obligations, addenda, unless/except, adjacency", () => {
  test("a flattened form table row keeps its type", () => {
    const parsed = parseTender(
      "Electronic submission: Required. Tenderers may submit more than one tender: Not allowed. Price: 40%",
    );
    const rows = parsed.requirements;
    expect(rows.length).toBeGreaterThanOrEqual(1);
    for (const r of rows) {
      expect(typeof r.requirementType).toBe("string");
      expect(typeof r.actor).toBe("string");
    }
  });

  test("two obligations in one sentence both stay verbatim rows or one row with a reason", () => {
    const parsed = parseTender(
      "The Supplier shall provide a helpdesk and the Authority will provide the office space.",
    );
    expect(parsed.requirements.length).toBe(1);
    const r = parsed.requirements[0];
    expect(r.quote).toBe(
      "The Supplier shall provide a helpdesk and the Authority will provide the office space.",
    );
    expect(r.requirementType).toBe("supplier obligation");
    expect(r.actor).toBe("supplier");
  });

  test("an addendum line is still typed", () => {
    const parsed = parseTender(
      "Addendum 1: The deadline is extended. Tenders must be submitted by 30 April 2025.",
    );
    const r = row(parsed, "30 April 2025");
    expect(r.requirementType).toBe("submission instruction");
    expect(r.deadline?.iso).toBe("2025-04-30");
  });

  test("an unless clause does not turn a dealbreaker into an exemption", () => {
    const r = one(
      "The Supplier must hold ISO 27001 certification unless the Authority agrees otherwise in writing.",
    );
    expect(r.potentialDealbreaker).toBe(true);
    expect(r.polarity).toBe("positive");
  });

  test("an except clause does not exempt the bidder", () => {
    const r = one(
      "Bidders must hold public liability insurance of £5 million except where a framework agreement applies.",
    );
    expect(r.potentialDealbreaker).toBe(true);
    expect(r.requirementType).toBe("supplier obligation");
  });

  test("adjacent buyer and supplier clauses get separate actors and types", () => {
    const parsed = parseTender(
      "The Authority will provide the data room. The Supplier shall complete the pricing schedule.",
    );
    const buyer = row(parsed, "data room");
    const supplier = row(parsed, "pricing schedule");
    expect(buyer.requirementType).toBe("buyer obligation");
    expect(buyer.actor).toBe("authority");
    expect(supplier.requirementType).toBe("supplier obligation");
    expect(supplier.actor).toBe("supplier");
  });
});
