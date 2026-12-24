import { describe, expect, test } from "bun:test";

import { classify, detectRequirement } from "./detect";
import { extractDeadline, extractWordLimit } from "./extract";
import { parseTender } from "./index";
import { splitSentences, stripListMarker } from "./segments";

const TENDER = `Invitation to Tender — Digital Case Management Platform

1. Scope of Requirements
1.1 The Supplier shall provide a cloud-hosted case management system supporting at least 500 concurrent users.
1.2 The solution must integrate with the Authority's existing Active Directory for single sign-on.
1.3 Suppliers should describe their approach to accessibility and WCAG 2.2 AA compliance in no more than 500 words.
1.4 The Supplier will ensure all data is encrypted at rest and in transit.
2. Commercial Requirements
2.1 The total price must be submitted using the pricing schedule and shall be fixed for the first 24 months.
2.2 Payment will be made within 30 days of a valid invoice.
2.3 Bidders should offer a day rate for additional development work.
3. Legal Requirements
3.1 The Supplier must comply with all applicable data protection legislation, including GDPR.
3.2 The Supplier shall indemnify the Authority against any breach of confidentiality.
3.3 The contract will be governed by the law of England and Wales.
4. Experience
4.1 Bidders must provide two references from similar projects delivered in the last three years.
4.2 Suppliers should demonstrate a track record of delivering comparable public sector contracts.
4.3 The Supplier must hold ISO 27001 certification and provide evidence of accreditation.
5. Submission
5.1 Responses must be submitted by 12 March 2025.
5.2 Bidders should provide a written case study, maximum 750 words, no later than 31/03/2025.
`;

describe("segmentText helpers", () => {
  test("strips numbered and bullet markers", () => {
    expect(stripListMarker("1.2 The solution must work.")).toEqual({
      body: "The solution must work.",
      listItem: true,
    });
    expect(stripListMarker("• Provide evidence.")).toEqual({
      body: "Provide evidence.",
      listItem: true,
    });
    expect(stripListMarker("The solution must work.")).toEqual({
      body: "The solution must work.",
      listItem: false,
    });
  });

  test("splits sentences without breaking decimals or abbreviations", () => {
    const parts = splitSentences("The fee is £1.5m. It must be fixed. See e.g. schedule 2.");
    expect(parts.length).toBe(3);
    expect(parts[0]).toBe("The fee is £1.5m.");
    expect(parts[2]).toBe("See e.g. schedule 2.");
  });
});

describe("detectRequirement", () => {
  test("flags binding language as Mandatory", () => {
    for (const s of [
      "The Supplier shall provide a helpdesk.",
      "The solution must be hosted in the UK.",
      "The bidder is required to hold insurance.",
      "It is a requirement that all staff be vetted.",
    ]) {
      expect(detectRequirement(s, false).obligation).toBe("Mandatory");
    }
  });

  test("flags scored language as Desirable", () => {
    for (const s of [
      "Suppliers should describe their approach.",
      "Experience of local government is desirable.",
      "ISO 27001 certification is preferred.",
      "Access to a staging environment would be an advantage.",
    ]) {
      expect(detectRequirement(s, false).obligation).toBe("Desirable");
    }
  });

  test("treats imperative list items as requirements", () => {
    const d = detectRequirement("Provide two references from similar contracts.", true);
    expect(d.isRequirement).toBe(true);
    expect(d.obligation).toBe("Mandatory");
  });

  test("ignores narrative prose", () => {
    for (const s of [
      "The Authority has a budget of approximately £2m.",
      "This document sets out the background to the procurement.",
      "Thank you for your interest in this opportunity.",
    ]) {
      expect(detectRequirement(s, false).isRequirement).toBe(false);
    }
  });

  test("mandatory wins over desirable in the same sentence", () => {
    expect(
      detectRequirement("The Supplier must, where possible, use open standards.", false).obligation,
    ).toBe("Mandatory");
  });

  test("treats negated obligation verbs as Mandatory requirements", () => {
    for (const s of [
      "Bidders cannot vary the contract terms.",
      "Suppliers may not subcontract without written consent.",
      "The Supplier may not use the Authority's name in publicity material.",
      "Bidders can not amend the pricing schedule.",
      "The Supplier is not permitted to resell the data.",
      "The Supplier is prohibited from contacting Authority staff directly.",
      "The Supplier will not store data outside the UK.",
    ]) {
      const detection = detectRequirement(s, false);
      expect({ s, isRequirement: detection.isRequirement, obligation: detection.obligation }).toEqual({
        s,
        isRequirement: true,
        obligation: "Mandatory",
      });
    }
  });
});

describe("classify", () => {
  test("routes requirements to the four categories", () => {
    expect(classify("The solution must integrate with the payment API over HTTPS.").category).toBe(
      "Technical",
    );
    expect(classify("The total price must be submitted using the pricing schedule.").category).toBe(
      "Commercial",
    );
    expect(classify("The Supplier must comply with GDPR data protection legislation.").category).toBe(
      "Legal",
    );
    expect(classify("Bidders must provide references from similar projects.").category).toBe(
      "Experience",
    );
  });

  test("applies the priority order Legal > Commercial > Technical > Experience", () => {
    expect(
      classify(
        "The Supplier must not charge hidden onboarding or data export fees without prior written approval.",
      ).category,
    ).toBe("Commercial");
    expect(
      classify(
        "Bidders should state whether they intend to use any subcontractors to deliver core platform components.",
      ).category,
    ).toBe("Legal");
    expect(
      classify(
        "Any subcontracting arrangement must be approved in writing by the Authority prior to execution.",
      ).category,
    ).toBe("Legal");
    expect(
      classify("Experience integrating with webhook event streams and RESTful APIs is desirable.")
        .category,
    ).toBe("Technical");
  });

  test("keeps evidence-of-past-performance wording in Experience", () => {
    expect(
      classify("Experience of delivering RESTful API integrations — provide two case studies.")
        .category,
    ).toBe("Experience");
    expect(classify("The Supplier must hold ISO 27001 certification for cloud hosting.").category).toBe(
      "Experience",
    );
  });

  test("defaults to Technical when nothing matches", () => {
    expect(classify("The Supplier shall cooperate fully.").category).toBe("Technical");
  });

  test("routes submission and clarification deadlines to Commercial", () => {
    expect(classify("Responses must be submitted by 12 March 2025.").category).toBe("Commercial");
    expect(
      classify("All clarification questions must be raised before 28 February 2025.").category,
    ).toBe("Commercial");
    expect(classify("The submission deadline is 12 March 2025.").category).toBe("Commercial");
    expect(classify("Clarification deadline: 2025-02-28.").category).toBe("Commercial");
    expect(classify("Tender returns close at 2025-03-31.").category).toBe("Commercial");
  });

  test("leaves technical service timescales in their own category", () => {
    expect(
      classify("The system must resolve severity 1 incidents within 4 hours.").category,
    ).toBe("Technical");
  });

  test("routes access control, identity and audit logging to Technical", () => {
    for (const s of [
      "The system must provide role-based access control (RBAC) and immutable audit logs retained for at least 7 years.",
      "The solution must provide immutable audit logs retained for at least 7 years.",
      "The platform shall support single sign-on through SAML 2.0.",
      "The solution must enforce multi-factor authentication for all administrator accounts.",
      "Access control must be configurable per workspace by an administrator.",
      "The system must keep an audit trail of every permission change.",
    ]) {
      expect({ s, category: classify(s).category }).toEqual({ s, category: "Technical" });
    }
  });

  test("keeps access-control rows Legal when they cite law or a contract clause", () => {
    for (const s of [
      "Access control must comply with GDPR data protection requirements.",
      "Audit logs must be retained for seven years as required by clause 14.3.",
      "Single sign-on must be configured as set out in the contract terms.",
      "Audit logging must meet HIPAA requirements.",
    ]) {
      expect({ s, category: classify(s).category }).toEqual({ s, category: "Legal" });
    }
  });

  test("routes accessibility and WCAG wording to Technical, not Legal", () => {
    for (const s of [
      "Suppliers should describe their approach to accessibility and WCAG 2.2 AA compliance in no more than 500 words.",
      "The solution must meet WCAG 2.2 AA accessibility compliance.",
      "The system must be accessible to screen reader users.",
      "The platform must comply with the accessibility regulations.",
      "Accessibility compliance must be demonstrated in the design.",
    ]) {
      expect({ s, category: classify(s).category }).toEqual({ s, category: "Technical" });
    }
  });

  test("keeps a bare compliance-with-the-Regulations row Legal", () => {
    for (const s of [
      "The Supplier must comply with the Regulations.",
      "Bidders shall comply with all applicable regulations.",
      "The Supplier must comply with GDPR data protection legislation.",
      "Accessibility must be handled in line with clause 12.",
    ]) {
      expect({ s, category: classify(s).category }).toEqual({ s, category: "Legal" });
    }
  });

  test("routes contract-terms wording to Legal, not Technical", () => {
    for (const s of [
      "Bidders cannot vary the contract terms.",
      "The Supplier must not amend the terms of the contract.",
      "Any variation of the contract must be agreed in writing.",
      "Bidders shall not vary the contract without consent.",
      "The Supplier must comply with every contract clause in the ITT.",
      "Bidders must accept the conditions of contract as drafted.",
      "The Supplier must not vary the agreement terms.",
    ]) {
      expect({ s, category: classify(s).category }).toEqual({ s, category: "Legal" });
    }
  });

  test("leaves a payment API integration requirement Technical", () => {
    expect(
      classify("The solution must integrate with the payment API for settlement.").category,
    ).toBe("Technical");
  });

  test("still routes a plain audit of the supplier's records to Legal", () => {
    expect(
      classify("The Authority may audit the Supplier's records on 14 days' notice.").category,
    ).toBe("Legal");
  });
});

describe("extractWordLimit", () => {
  test("reads the common phrasings", () => {
    expect(extractWordLimit("Describe your approach in no more than 500 words.")).toBe(500);
    expect(extractWordLimit("Provide a response, maximum of 1,000 words.")).toBe(1000);
    expect(extractWordLimit("Answer in 300 words or fewer.")).toBe(300);
    expect(extractWordLimit("The word limit is 250 for this question.")).toBe(250);
    expect(extractWordLimit("Use a 750-word limit.")).toBe(750);
  });

  test("returns null when no limit is stated", () => {
    expect(extractWordLimit("The Supplier shall provide a helpdesk.")).toBeNull();
  });

  test("picks the tightest limit when several appear", () => {
    expect(extractWordLimit("Maximum of 900 words, and no more than 600 words per section.")).toBe(
      600,
    );
  });
});

describe("extractDeadline", () => {
  test("normalises absolute dates to ISO", () => {
    expect(extractDeadline("Responses must be submitted by 12 March 2025.")?.iso).toBe(
      "2025-03-12",
    );
    expect(extractDeadline("Submit no later than 31/03/2025.")?.iso).toBe("2025-03-31");
    expect(extractDeadline("Deadline 2025-04-01 for clarifications.")?.iso).toBe("2025-04-01");
    expect(extractDeadline("Due March 12, 2025 at noon.")?.iso).toBe("2025-03-12");
    expect(extractDeadline("Close of play 1st April 2026.")?.iso).toBe("2026-04-01");
  });

  test("keeps relative deadlines verbatim with no ISO date", () => {
    const d = extractDeadline("The Supplier shall mobilise within 10 working days of award.");
    expect(d).toEqual({ raw: "within 10 working days", iso: null });
  });

  test("rejects impossible dates", () => {
    expect(extractDeadline("Due 31/02/2025.")?.iso).toBeNull();
  });

  test("returns null when no deadline is present", () => {
    expect(extractDeadline("The Supplier shall provide a helpdesk.")).toBeNull();
  });
});

describe("parseTender", () => {
  const result = parseTender(TENDER);

  test("extracts the expected requirement set", () => {
    expect(result.requirements.length).toBe(15);
    expect(result.stats.requirements).toBe(15);
    expect(result.stats.sentencesScanned).toBeGreaterThanOrEqual(15);
  });

  test("assigns sequential ids in document order", () => {
    expect(result.requirements[0].id).toBe("REQ-001");
    expect(result.requirements.at(-1)?.id).toBe("REQ-015");
  });

  test("quotes are verbatim slices of the source", () => {
    for (const req of result.requirements) {
      expect(TENDER.includes(req.quote)).toBe(true);
    }
    expect(result.requirements[0].quote).toBe(
      "The Supplier shall provide a cloud-hosted case management system supporting at least 500 concurrent users.",
    );
  });

  test("populates category, obligation, word limit and deadline", () => {
    const find = (needle: string) => {
      const hit = result.requirements.find((r) => r.quote.includes(needle));
      if (!hit) throw new Error(`no requirement containing ${needle}`);
      return hit;
    };

    expect(find("integrate with the Authority").category).toBe("Technical");
    expect(find("accessibility and WCAG").category).toBe("Technical");
    expect(find("accessibility and WCAG").obligation).toBe("Desirable");
    expect(find("accessibility and WCAG").wordLimit).toBe(500);
    expect(find("total price must be submitted").category).toBe("Commercial");
    expect(find("Payment will be made").category).toBe("Commercial");
    expect(find("data protection legislation").category).toBe("Legal");
    expect(find("governed by the law").category).toBe("Legal");
    expect(find("two references").category).toBe("Experience");
    expect(find("12 March 2025").deadline).toEqual({ raw: "12 March 2025", iso: "2025-03-12" });
    expect(find("12 March 2025").category).toBe("Commercial");
    expect(find("written case study").wordLimit).toBe(750);
    expect(find("written case study").deadline?.iso).toBe("2025-03-31");
  });

  test("tallies the stats block", () => {
    const { stats } = result;
    expect(stats.byObligation.Mandatory + stats.byObligation.Desirable).toBe(15);
    expect(stats.byCategory.Technical).toBeGreaterThan(0);
    expect(stats.withWordLimit).toBe(2);
    expect(stats.withDeadline).toBe(3);
    expect(stats.words).toBeGreaterThan(100);
  });

  test("is deterministic", () => {
    expect(JSON.stringify(parseTender(TENDER))).toBe(JSON.stringify(parseTender(TENDER)));
  });

  test("handles empty and prose-only input", () => {
    expect(parseTender("").requirements).toEqual([]);
    expect(parseTender("   \n\n ").requirements).toEqual([]);

    const prose = parseTender(
      "The Authority is a local council. We have an annual budget of around £2m and employ 400 people.",
    );
    expect(prose.requirements).toEqual([]);
    expect(prose.notes.length).toBe(1);
  });

  test("deduplicates repeated requirement sentences", () => {
    const dup = parseTender(
      "The Supplier must provide a helpdesk.\nThe Supplier must provide a helpdesk.\nThe Supplier must provide a helpdesk.",
    );
    expect(dup.requirements.length).toBe(1);
  });

  test("caps very long input", () => {
    const huge = "The Supplier must comply. ".repeat(20_000);
    const res = parseTender(huge);
    expect(res.stats.characters).toBeLessThanOrEqual(200_000);
    expect(res.notes.some((n) => n.includes("truncated"))).toBe(true);
  });

  test("says so when the requirement ceiling cuts the matrix short", () => {
    const many = Array.from(
      { length: 30 },
      (_, i) => `The Supplier must deliver item ${i} to the site.`,
    ).join("\n");
    const res = parseTender(many, { maxRequirements: 10 });
    expect(res.requirements.length).toBe(10);
    expect(res.capped).toBe(true);
    expect(res.totalFound).toBe(30);
    expect(res.notes.some((n) => n.includes("first 10 of 30"))).toBe(true);

    const whole = parseTender(many);
    expect(whole.capped).toBe(false);
    expect(whole.totalFound).toBe(30);
  });

  test("reads a closing date that has a comma after the month", () => {
    const res = parseTender(
      "Completed tenders must be delivered on or before 12.00 NOON EAT on 1st September, 2021.",
    );
    expect(res.requirements[0]?.deadline).toEqual({
      raw: "1st September, 2021",
      iso: "2021-09-01",
    });
  });

  test("captures the submission date line that carries no shall or must", () => {
    const res = parseTender(
      "Date and time for submission of Tenders: 1st September, 2021 at 12.00 noon EAT",
    );
    expect(res.requirements.length).toBe(1);
    expect(res.requirements[0]?.category).toBe("Commercial");
    expect(res.requirements[0]?.deadline?.iso).toBe("2021-09-01");
  });

  test("does not invent deadlines from prose that mentions no date", () => {
    const res = parseTender("The Supplier must keep records of every delivery.");
    expect(res.requirements[0]?.deadline).toBeNull();
  });

  test("keeps negated obligations and access-control rows in the matrix", () => {
    const res = parseTender(
      [
        "1.1 The system must provide role-based access control (RBAC) and immutable audit logs retained for at least 7 years.",
        "2.1 Bidders cannot vary the contract terms.",
        "2.2 Suppliers may not subcontract without written consent.",
      ].join("\n"),
    );
    expect(res.requirements.map((r) => ({ quote: r.quote, category: r.category, obligation: r.obligation })))
      .toEqual([
        {
          quote:
            "The system must provide role-based access control (RBAC) and immutable audit logs retained for at least 7 years.",
          category: "Technical",
          obligation: "Mandatory",
        },
        {
          quote: "Bidders cannot vary the contract terms.",
          category: "Legal",
          obligation: "Mandatory",
        },
        {
          quote: "Suppliers may not subcontract without written consent.",
          category: "Legal",
          obligation: "Mandatory",
        },
      ]);
  });
});
